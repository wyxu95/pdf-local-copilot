import { execFile } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { AgentProfile } from './agents';
import { agentEnvironment, isClaudeSlashCommand } from './agent';
import { launch, localEnvironment, terminate } from './process';

export interface SlashCommand { name: string; description: string; argumentHint?: string }

// The CLI answers the SDK initialize request with its commands and skills without starting a model turn.
export async function claudeSlashCommands(profile: AgentProfile, cwd: string): Promise<SlashCommand[]> {
  const child = launch(profile.command, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'], cwd, agentEnvironment('claude', profile.claude_config_dir));
  const reader = createInterface({ input: child.stdout });
  child.stdin.on('error', () => { /* The CLI may exit before reading the request. */ });
  child.stderr.resume();
  try {
    return await new Promise<SlashCommand[]>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Claude Code did not list its commands.')), 20000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('close', () => { clearTimeout(timer); reject(new Error('Claude Code exited before listing its commands.')); });
      reader.on('line', line => {
        try {
          const message = JSON.parse(line);
          if (message.type !== 'control_response' || message.response?.request_id !== 'commands') return;
          clearTimeout(timer);
          const commands: unknown = message.response.response?.commands;
          resolve((Array.isArray(commands) ? commands : []).filter(command => typeof command?.name === 'string' && isClaudeSlashCommand('/' + command.name))
            .map(command => ({ name: command.name, description: String(command.description || ''), argumentHint: command.argumentHint || undefined })));
        } catch {}
      });
      child.stdin.write(JSON.stringify({ type: 'control_request', request_id: 'commands', request: { subtype: 'initialize' } }) + '\n');
    });
  } finally { reader.close(); await terminate(child); }
}

export function claudeAuthStatus(profile: AgentProfile, cwd: string) {
  const env = { ...localEnvironment(), ...agentEnvironment('claude', profile.claude_config_dir) };
  return new Promise<{ loggedIn: boolean; authMethod?: string; configDirectory?: string }>((resolve, reject) => {
    execFile(profile.command, ['auth', 'status', '--json'], { cwd, env, timeout: 10000 }, (_error, stdout) => {
      try {
        const status = JSON.parse(stdout);
        if (typeof status?.loggedIn === 'boolean') {
          resolve({ loggedIn: status.loggedIn, authMethod: status.authMethod, configDirectory: status.configDirectory });
          return;
        }
      } catch {}
      reject(new Error('Claude Code could not report its authentication status.'));
    });
  });
}

const oauthHosts = new Set(['claude.com', 'claude.ai', 'console.anthropic.com', 'platform.claude.com']);

export function startClaudeLogin(profile: AgentProfile, cwd: string, authorization: (url: URL) => void) {
  const child = launch(profile.command, ['auth', 'login'], cwd, {
    ...agentEnvironment('claude', profile.claude_config_dir), BROWSER: 'false'
  });
  const readOutput = (input: NodeJS.ReadableStream) => createInterface({ input }).on('line', line => {
    for (const candidate of line.matchAll(/https:\/\/[^\s\u0000-\u001f<>"\u007f]+/g)) {
      try {
        const url = new URL(candidate[0]);
        if (oauthHosts.has(url.host) && !url.username && !url.password && /^(?:\/cai)?\/oauth\/authorize\/?$/.test(url.pathname)) authorization(url);
      } catch {}
    }
  });
  const stdout = readOutput(child.stdout), stderr = readOutput(child.stderr);
  child.stdin.on('error', () => { /* Closing the CLI can interrupt a pending write. */ });
  const done = new Promise<boolean>(resolve => {
    child.once('error', () => resolve(false));
    child.once('close', code => { stdout.close(); stderr.close(); resolve(code === 0); });
  });
  return { done, sendCode: (code: string) => child.stdin.end(code + '\n'), stop: () => terminate(child) };
}
