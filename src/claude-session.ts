import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { agentArguments, agentEnvironment, logAgentEvent } from './agent';
import { AgentOutput, contentText, type AgentUpdate } from './agent-output';
import type { AgentProfile } from './agents';
import type { RunOptions } from './models';
import { launch, terminate } from './process';

type Update = (value: AgentUpdate) => void;
interface Callbacks {
  log(text: string): void;
  error(error: Error): void;
  changed(): void;
  user(text: string): void;
  incoming(done: Promise<void>): Update;
}

export class ClaudeSession {
  private child;
  private requests = new Map<string, (error?: Error, value?: any) => void>();
  private seen = new Set<string>();
  private pending = new Set<string>();
  private turn?: { id: string; output: AgentOutput; finish(error?: Error): void };
  private closed = false;
  private epoch?: number;
  readonly ready: Promise<void>;
  url?: string;
  get active() { return this.turn?.id; }

  constructor(readonly profile: AgentProfile, cwd: string, public sessionId: string | undefined, readonly options: RunOptions, private callbacks: Callbacks) {
    const args = agentArguments('claude', sessionId, [], options);
    args.push('--input-format', 'stream-json', '--replay-user-messages');
    const child = this.child = launch(profile.command, args, cwd, agentEnvironment('claude', profile.claude_config_dir, options));
    child.once('error', error => this.fail(error));
    child.stdin.on('error', error => this.fail(error));
    child.stderr.setEncoding('utf8').on('data', text => { callbacks.log(text); this.turn?.output.diagnostic(text); });
    createInterface({ input: child.stdout }).on('line', line => {
      let event;
      try { event = JSON.parse(line); } catch { callbacks.log(line + '\n'); return; }
      this.accept(event);
    });
    child.once('close', (code, signal) => this.fail(new Error(`Claude Code exited (${signal || code}). See Logs.`)));
    this.ready = this.request({ subtype: 'initialize' }).then(() => {});
  }

  private request(request: object): Promise<any> {
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      if (this.closed) return reject(new Error('Claude Code has stopped.'));
      const timeout = setTimeout(() => this.fail(new Error('Claude Code did not answer the control request.')), 45000);
      this.requests.set(id, (error, value) => {
        clearTimeout(timeout); this.requests.delete(id);
        if (error) reject(error); else resolve(value);
      });
      this.child.stdin.write(JSON.stringify({ type: 'control_request', request_id: id, request }) + '\n');
    });
  }

  async toggle() {
    await this.ready;
    const enabled = !this.url;
    const result = await this.request({ subtype: 'remote_control', enabled });
    if (enabled && !/^https:\/\/claude\.ai\/code\/[\w-]+$/.test(result?.session_url || '')) {
      await this.request({ subtype: 'remote_control', enabled: false });
      throw new Error('Claude Code did not return a valid Remote Control session URL.');
    }
    this.url = enabled ? result.session_url : undefined;
    this.epoch = result?.bridge_epoch;
  }

  private begin(update?: Update) {
    let finish!: (error?: Error) => void;
    const done = new Promise<void>((resolve, reject) => { finish = error => error ? reject(error) : resolve(); });
    const output = new AgentOutput(update || this.callbacks.incoming(done));
    this.turn = { id: randomUUID(), output, finish };
    this.callbacks.changed();
    return done;
  }
  send(content: unknown, update: Update) {
    if (this.closed || this.turn) throw new Error('Claude Code is not ready for a new turn.');
    const done = this.begin(update);
    this.supplement(this.active!, content);
    return done;
  }
  supplement(turn: string, content: unknown) {
    if (!this.turn || this.turn.id !== turn || this.closed) throw new Error('The previous turn ended. Send your draft as a new message.');
    const uuid = randomUUID();
    this.pending.add(uuid); this.seen.add(uuid);
    this.child.stdin.write(JSON.stringify({ type: 'user', uuid, session_id: '', parent_tool_use_id: null, message: { role: 'user', content } }) + '\n');
  }
  private finish(error?: Error) {
    const turn = this.turn; if (!turn) return;
    this.turn = undefined; this.pending.clear();
    turn.output.finish(!!error); turn.finish(error); this.callbacks.changed();
  }
  private accept(e: any) {
    if (this.closed) return;
    if (e.type === 'control_response') {
      const r = e.response;
      this.requests.get(r?.request_id)?.(r.subtype === 'success' ? undefined : new Error(r.error || 'Claude control request failed.'), r.response);
      return;
    }
    if (e.type === 'system' && e.subtype === 'bridge_state') {
      if (['failed', 'policy_disabled'].includes(e.state) && (e.bridge_epoch === undefined || e.bridge_epoch === this.epoch)) {
        this.url = undefined; this.callbacks.changed();
        this.callbacks.error(new Error(e.error || e.message || 'Remote Control disconnected. Run /rc to reconnect.'));
      }
      return;
    }
    if (e.type === 'command_lifecycle') {
      // Another input can still be queued inside Claude when the first result arrives.
      if (e.state !== 'queued') this.pending.delete(e.command_uuid);
      return;
    }
    if (e.parent_tool_use_id || e.agent_id) return;
    if (e.type === 'error') { this.fail(new Error(e.message || e.error?.message || 'Claude Code reported a failure.')); return; }
    const init = e.type === 'system' && e.subtype === 'init';
    if ((init || e.type === 'result') && typeof e.session_id === 'string' && /^[\w-]{1,160}$/.test(e.session_id) && this.sessionId !== e.session_id) {
      this.sessionId = e.session_id; this.callbacks.changed();
    }
    const content = e.message?.content;
    const user = e.type === 'user' && !e.isSynthetic && !e.isCompactSummary && !(Array.isArray(content) && content.some(b => b.type === 'tool_result'));
    if (user) {
      this.pending.delete(e.uuid);
      if (e.uuid && this.seen.has(e.uuid)) return;
      if (e.uuid) this.seen.add(e.uuid);
    }
    if (!this.turn && (user || e.type === 'assistant' || init)) this.begin();
    if (user) this.callbacks.user(contentText(content) || 'Remote attachment');
    if (!this.turn) return;
    logAgentEvent(e, this.callbacks.log);
    this.turn.output.accept(e);
    if (e.type === 'result') {
      this.pending.delete(e.user_message_uuid);
      if (e.is_error) this.finish(new Error(e.result || 'Claude Code reported a failure.'));
      else if (e.permission_denials?.length) this.finish(new Error('Claude could not perform some operations because permission was required. See the output.'));
      else if (!this.pending.size || !e.user_message_uuid) this.finish();
    }
  }

  private fail(error: Error) {
    if (this.closed) return;
    const notify = !this.turn && !this.requests.size;
    void this.close(error);
    if (notify) this.callbacks.error(error);
  }
  async close(error = new Error('Run stopped. Partial edits are available for review.')) {
    this.closed = true; this.url = undefined;
    for (const reject of this.requests.values()) reject(error);
    this.finish(error);
    await terminate(this.child);
  }
}
