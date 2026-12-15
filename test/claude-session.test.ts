import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ClaudeSession } from '../src/claude-session';
import type { AgentUpdate } from '../src/agent-output';

test('Claude Remote Control and immediate messages share the resumed process and skip local echoes', { timeout: 10000 }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'paper-rc-')), command = path.join(root, 'claude');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(command, `#!/usr/bin/env node
const fs = require('node:fs'), emit = m => console.log(JSON.stringify(m));
fs.writeFileSync('start', JSON.stringify([process.argv.slice(2), process.env.CLAUDE_CONFIG_DIR]));
require('node:readline').createInterface({input:process.stdin}).on('line', line => {
  const m = JSON.parse(line), r = m.request;
  fs.appendFileSync('received', line+'\\n');
  if (r) {
    const response = r.subtype === 'initialize' ? {remote_control_available:true} : r.enabled ? {session_url:'https://claude.ai/code/session_test',bridge_epoch:7} : {};
    emit({type:'control_response',response:{request_id:m.request_id,subtype:'success',response}});
    return;
  }
  emit({type:'command_lifecycle',state:'started',command_uuid:m.uuid});
  emit({type:'user',uuid:m.uuid,message:m.message,isReplay:true});
  if (m.message.content === 'first') return;
  emit({type:'result',session_id:'original',result:'local reply'});
  emit({type:'user',uuid:'phone',message:{role:'user',content:'from phone'},isReplay:true});
  emit({type:'user',uuid:'phone',message:{role:'user',content:'from phone'},isReplay:true});
  emit({type:'user',message:{content:[{type:'tool_result',tool_use_id:'tool',content:'ok'}]}});
  emit({type:'result',session_id:'original',result:'remote reply'});
});
`, { mode: 0o755 });
  const users: string[] = [], outputs: AgentUpdate[] = [], options = { model: 'opus', permission: 'plan' };
  let reply!: () => void;
  const received = new Promise<void>(resolve => { reply = resolve; });
  const session = new ClaudeSession({ id: 'claude', type: 'claude', name: 'Claude', command, claude_config_dir: root }, root, 'original', options, {
    log: () => {}, error: assert.fail, changed: () => {},
    user: text => users.push(text),
    incoming: done => { void done.then(reply); return update => outputs.push(update); }
  });
  t.after(() => session.close());
  await session.ready;
  const first = session.send('first', update => outputs.push(update));
  await session.toggle();
  assert.equal(session.url, 'https://claude.ai/code/session_test');
  const current = session.active;
  assert.ok(current);
  session.supplement(current, 'second');
  await first; await received;
  assert.deepEqual(users, ['from phone']);
  assert.ok(outputs.some(update => update.text === 'local reply'));
  assert.equal(outputs.at(-1)?.text, 'remote reply');
  assert.equal(outputs.at(-1)?.activities[0]?.output, 'ok');
  assert.throws(() => session.supplement(current, 'late'), /ended/);
  await session.toggle();
  assert.equal(session.url, undefined);
  const [args, config] = JSON.parse(await fs.readFile(path.join(root, 'start'), 'utf8'));
  assert.ok(args.includes('--replay-user-messages')); assert.equal(args[args.indexOf('--resume')+1], 'original'); assert.equal(config, root);
  const sent = (await fs.readFile(path.join(root, 'received'), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(sent.map(m => m.request || m.message.content), [{subtype:'initialize'}, 'first', {subtype:'remote_control',enabled:true}, 'second', {subtype:'remote_control',enabled:false}]);
});

test('Claude waits for a pending supplement and keeps the local turn after a Remote Control error', { timeout: 10000 }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'paper-local-')), command = path.join(root, 'claude');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(command, `#!/usr/bin/env node
const emit = m => console.log(JSON.stringify(m));
let first;
require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
  const m = JSON.parse(line);
  if (m.request) {
    const reply = m.request.subtype === 'initialize' ? {subtype:'success',response:{}} : {subtype:'error',error:'Disabled by policy'};
    emit({type:'control_response',response:{request_id:m.request_id,...reply}});
  } else if (!first) {
    first = m.uuid;
    emit({type:'system',subtype:'init',session_id:'local-id'});
  } else {
    emit({type:'command_lifecycle',state:'queued',command_uuid:m.uuid});
    emit({type:'result',user_message_uuid:first,result:'initial'});
    setTimeout(() => emit({type:'result',user_message_uuid:m.uuid,result:'follow-up'}), 30);
  }
});
`, { mode: 0o755 });
  const session = new ClaudeSession({ id: 'claude', type: 'claude', name: 'Claude', command }, root, undefined, {}, {
    log: () => {}, error: assert.fail, changed: () => {}, user: assert.fail, incoming: () => assert.fail('Unexpected remote turn')
  });
  t.after(() => session.close());
  await session.ready;
  let answer = '';
  const done = session.send('one', update => { answer = update.text; });
  await assert.rejects(session.toggle(), /Disabled by policy/);
  assert.equal(session.url, undefined);
  assert.equal(session.sessionId, 'local-id');
  session.supplement(session.active!, 'two');
  await done;
  assert.equal(answer, 'initial\n\nfollow-up');
  assert.equal(session.active, undefined);
});

test('Claude startup failures reject initialization and release the child', { timeout: 5000 }, async t => {
  const session = new ClaudeSession({ id: 'claude', type: 'claude', name: 'Claude', command: path.join(os.tmpdir(), 'paper-missing-claude-cli') }, os.tmpdir(), undefined, {}, {
    log: () => {}, error: assert.fail, changed: () => {}, user: assert.fail, incoming: () => assert.fail('Unexpected remote turn')
  });
  t.after(() => session.close());
  await assert.rejects(session.ready, /ENOENT/);
});
