import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { modelCatalog, runOptions, settingsPermission } from '../src/models';
import { agentArguments, agentEnvironment } from '../src/agent';

test('default Claude environment overrides only requested effort and leaves configuration selection to the CLI', () => {
  assert.deepEqual(agentEnvironment('claude'), { CLAUDE_CODE_ENTRYPOINT: 'claude-vscode' });
  assert.deepEqual(agentEnvironment('claude', undefined, { effort: 'high' }), { CLAUDE_CODE_ENTRYPOINT: 'claude-vscode', CLAUDE_CODE_EFFORT_LEVEL: 'high' });
  assert.equal(agentEnvironment('claude', '~/.claude-uni').CLAUDE_CONFIG_DIR, path.join(os.homedir(), '.claude-uni'));
});

test('Codex model suggestions and CLI environment use the selected profile directory', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'copilot-codex-models-'));
  try {
    await fs.writeFile(path.join(dir, 'models_cache.json'), JSON.stringify({ models: [{ visibility: 'list', slug: 'profile-model' }] }));
    const catalog = await modelCatalog({ id: 'codex', name: 'Codex', type: 'codex', command: 'codex', codex_home: dir });
    assert.deepEqual(catalog.models.map(model => model.value), ['profile-model']);
    assert.deepEqual(agentEnvironment('codex', dir), { CODEX_HOME: dir });
    assert.deepEqual(agentEnvironment('codex'), {});
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('model and effort overrides reach both new and resumed CLI sessions', () => {
  for (const session of [undefined, '11111111-1111-4111-8111-111111111111']) {
    const options = { model: 'selected-model', effort: 'high' };
    for (const kind of ['codex', 'claude'] as const) {
      const args = agentArguments(kind, session, [], options);
      assert.equal(args[args.indexOf('--model') + 1], options.model);
      if (kind === 'codex') assert.equal(args[args.indexOf('-c') + 1], 'model_reasoning_effort="high"');
      else { assert.equal(args[args.indexOf('--effort') + 1], 'high'); assert.equal(agentEnvironment(kind, '~/.claude-uni', options).CLAUDE_CODE_EFFORT_LEVEL, 'high'); }
      if (session) assert.ok(args.includes(session));
    }
  }
  assert.ok(!agentArguments('claude').includes('--model')); assert.ok(!agentArguments('codex').includes('-c'));
  assert.throws(() => runOptions({ effort: 'ultra' }, 'claude'), /Invalid/);
  assert.equal(agentArguments('claude')[agentArguments('claude').indexOf('--permission-mode') + 1], 'acceptEdits');
  assert.equal(agentArguments('codex')[agentArguments('codex').indexOf('--sandbox') + 1], 'workspace-write');
  const plan = agentArguments('claude', undefined, [], runOptions({ permission: 'plan' }, 'claude'));
  assert.equal(plan[plan.indexOf('--permission-mode') + 1], 'plan');
  const full = agentArguments('codex', '11111111-1111-4111-8111-111111111111', [], runOptions({ permission: 'danger-full-access' }, 'codex'));
  assert.equal(full[full.indexOf('--sandbox') + 1], 'danger-full-access');
  assert.throws(() => runOptions({ permission: 'bypassPermissions' }, 'codex'), /Invalid permission/);
  assert.throws(() => runOptions({ model: 'bad\nmodel' }, 'codex'), /Invalid/);
});
test('Claude catalogs read each named profile independently', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'copilot-models-'));
  try {
    for (const [name, model] of [['primary', 'primary-model'], ['uni', 'university-model']]) {
      const dir = path.join(temp, name); await fs.mkdir(dir); await fs.writeFile(path.join(dir, 'settings.json'), JSON.stringify({ model, availableModels: [model] }));
      const catalog = await modelCatalog({ id: name, name, type: 'claude', command: 'claude', claude_config_dir: dir });
      assert.deepEqual(catalog.models.map(m => m.value), [model]); assert.ok(catalog.efforts.includes('xhigh'));
    }
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
});
test('the default permission mode comes from each agent\'s own settings', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'copilot-permission-'));
  try {
    const claudeDir = path.join(temp, 'claude'), codexDir = path.join(temp, 'codex'), root = path.join(temp, 'paper');
    const claude = { id: 'claude', name: 'Claude Code', type: 'claude' as const, command: 'claude', claude_config_dir: claudeDir };
    const codex = { id: 'codex', name: 'Codex', type: 'codex' as const, command: 'codex', codex_home: codexDir };
    await fs.mkdir(claudeDir); await fs.mkdir(codexDir); await fs.mkdir(path.join(root, '.claude'), { recursive: true });
    assert.equal(await settingsPermission(claude, root), 'acceptEdits');
    assert.equal(await settingsPermission(codex, root), 'workspace-write');
    await fs.writeFile(path.join(claudeDir, 'settings.json'), JSON.stringify({ permissions: { defaultMode: 'bypassPermissions' } }));
    assert.equal(await settingsPermission(claude, root), 'bypassPermissions');
    assert.equal((await modelCatalog(claude, root)).permission, 'bypassPermissions');
    await fs.writeFile(path.join(root, '.claude', 'settings.local.json'), JSON.stringify({ permissions: { defaultMode: 'plan' } }));
    assert.equal(await settingsPermission(claude, root), 'plan');
    await fs.writeFile(path.join(codexDir, 'config.toml'), 'model = "gpt"\nsandbox_mode = "danger-full-access"\n\n[profiles.safe]\nsandbox_mode = "read-only"\n');
    assert.equal(await settingsPermission(codex), 'danger-full-access');
    await fs.writeFile(path.join(codexDir, 'config.toml'), '[profiles.safe]\nsandbox_mode = "read-only"\n');
    assert.equal(await settingsPermission(codex), 'workspace-write');
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
});
