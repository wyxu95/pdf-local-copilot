import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';

test('on a remote host the PDF opens in the local browser through a one-time URL', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'copilot-print-')), pdf = path.join(temp, 'main paper.pdf');
  await fs.writeFile(pdf, '%PDF-1.4 fixture');
  const opened: string[] = [];
  const vscode = {
    env: { remoteName: 'ssh-remote', asExternalUri: async (uri: URL) => uri, openExternal: async (uri: URL) => { opened.push(uri.toString()); return true; } },
    Uri: { parse: (value: string) => new URL(value) },
    window: { setStatusBarMessage: () => {} }
  };
  const bundle = await build({ entryPoints: ['src/print.ts'], bundle: true, platform: 'node', format: 'cjs', write: false, external: ['vscode'] });
  const module = { exports: {} as typeof import('../src/print') };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)((name: string) => name === 'vscode' ? vscode : require(name), module, module.exports);
  try {
    await module.exports.printPdf(pdf);
    assert.equal(opened.length, 1);
    const url = new URL(opened[0]);
    assert.equal(url.hostname, '127.0.0.1'); assert.match(url.pathname, /^\/[0-9a-f]{32}\/main%20paper\.pdf$/);
    const response = await fetch(url, { headers: { connection: 'close' } });
    assert.equal(response.headers.get('content-type'), 'application/pdf');
    assert.equal(await response.text(), '%PDF-1.4 fixture');
    assert.equal((await fetch(new URL('/main%20paper.pdf', url), { headers: { connection: 'close' } })).status, 404);
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
});
