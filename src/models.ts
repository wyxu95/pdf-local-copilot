import fs from 'node:fs/promises';
import path from 'node:path';
import { claudeConfigDir, codexConfigDir, type AgentKind, type AgentProfile } from './agents';

export interface RunOptions { model?: string; effort?: string; permission?: string }
export interface ModelOption { value: string; label: string; efforts: string[] }
export interface ModelCatalog { models: ModelOption[]; efforts: string[]; permission: string }
export const effortLevels = (kind: AgentKind) => kind === 'codex' ? ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'] : ['low', 'medium', 'high', 'xhigh', 'max'];
// Paper Chat has no approval prompt, so every mode runs without asking.
export const permissionModes: Record<AgentKind, { value: string; label: string }[]> = {
  claude: [{ value: 'acceptEdits', label: 'Edit automatically' }, { value: 'plan', label: 'Plan only' }, { value: 'bypassPermissions', label: 'Full access' }],
  codex: [{ value: 'workspace-write', label: 'Edit workspace' }, { value: 'read-only', label: 'Read only' }, { value: 'danger-full-access', label: 'Full access' }]
};
export const fallbackPermission: Record<AgentKind, string> = { claude: 'acceptEdits', codex: 'workspace-write' };
// Claude ignores a settings-level bypassPermissions under an editor entrypoint, so Paper Chat reads the configured default and passes it explicitly.
export async function settingsPermission(profile: AgentProfile, root?: string): Promise<string> {
  const known = (value: unknown) => typeof value === 'string' && permissionModes[profile.type].some(mode => mode.value === value) ? value : undefined;
  let mode: string | undefined;
  if (profile.type === 'claude') {
    const files = [path.join(claudeConfigDir(profile.claude_config_dir), 'settings.json'), ...(root ? [path.join(root, '.claude', 'settings.json'), path.join(root, '.claude', 'settings.local.json')] : [])];
    for (const file of files) try { mode = known(JSON.parse(await fs.readFile(file, 'utf8'))?.permissions?.defaultMode) ?? mode; } catch {}
  } else {
    try {
      const topLevel = (await fs.readFile(path.join(codexConfigDir(profile.codex_home), 'config.toml'), 'utf8')).split(/^\s*\[/m)[0];
      mode = known(/^\s*sandbox_mode\s*=\s*["']([^"']+)["']/m.exec(topLevel)?.[1]);
    } catch {}
  }
  return mode ?? fallbackPermission[profile.type];
}
export function runOptions(value: unknown, kind: AgentKind): RunOptions {
  const { model = '', effort = '', permission = '' } = (value || {}) as RunOptions;
  if (typeof permission !== 'string' || permission && !permissionModes[kind].some(mode => mode.value === permission)) throw new Error('Invalid permission mode.');
  if (typeof model !== 'string' || model.length > 200 || /[\u0000-\u001f]/.test(model) || typeof effort !== 'string' || effort && ![...effortLevels(kind), ...(kind === 'codex' ? ['none', 'minimal'] : [])].includes(effort)) throw new Error('Invalid model or reasoning effort.');
  return { model: model.trim(), effort, ...(permission ? { permission } : {}) };
}
export async function modelCatalog(profile: AgentProfile, root?: string): Promise<ModelCatalog> {
  const efforts = effortLevels(profile.type), models: ModelOption[] = [];
  if (profile.type === 'codex') {
    try {
      const cache = JSON.parse(await fs.readFile(path.join(codexConfigDir(profile.codex_home), 'models_cache.json'), 'utf8'));
      for (const model of cache.models || []) if (model.visibility === 'list' && typeof model.slug === 'string') models.push({ value: model.slug, label: model.display_name || model.slug, efforts: model.supported_reasoning_levels?.map((level: { effort: string }) => level.effort) || efforts });
    } catch { /* A custom model can also be entered before the CLI caches its catalog. */ }
  } else {
    let settings: { model?: string; availableModels?: string[]; modelSettings?: Record<string, unknown> } = {};
    try { settings = JSON.parse(await fs.readFile(path.join(claudeConfigDir(profile.claude_config_dir), 'settings.json'), 'utf8')); } catch {}
    const names = settings.availableModels || ['opus', 'sonnet', 'haiku', 'fable', 'opus[1m]', 'sonnet[1m]', ...Object.keys(settings.modelSettings || {})];
    for (const value of new Set([...(settings.model ? [settings.model] : []), ...names])) models.push({ value, label: value, efforts });
  }
  return { models, efforts, permission: await settingsPermission(profile, root) };
}
