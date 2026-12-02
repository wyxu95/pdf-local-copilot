const { chromium } = require('playwright-core');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
let browser, page;
const until = async fn => { const deadline = Date.now() + 60000; while (Date.now() < deadline) { if (await fn()) return; await new Promise(resolve => setTimeout(resolve, 200)); } throw new Error('Timed out restoring windows'); };
(async () => {
  const root = process.cwd(), profile = path.join(root, 'output/host/restore-profile-' + Date.now());
  await fs.mkdir(path.join(profile, 'User'), { recursive: true });
  await fs.copyFile(path.join(root, 'output/host/profile/User/settings.json'), path.join(profile, 'User/settings.json'));
  const metadata = path.join(root, 'output/host/paper/.pdf-local-copilot/conversations');
  const conversationFile = path.join(metadata, (await fs.readdir(metadata)).find(name => /^[a-f0-9]{12}\.json$/.test(name)));
  const conversation = JSON.parse(await fs.readFile(conversationFile, 'utf8')), session = conversation.id;
  const project = path.join(root, 'output/host/paper'), tasks = path.join(project, '.pdf-local-copilot/tasks');
  const task = JSON.parse(await fs.readFile(path.join(tasks, (await fs.readdir(tasks)).sort().at(-1), 'task.json'), 'utf8'));
  const main = path.join(project, 'main.tex'), before = await fs.readFile(main, 'utf8');
  const after = before.replace('improves the efficiency', 'improves the clarity'); assert.notEqual(after, before);
  await fs.writeFile(main, after);
  task.ended = false; task.startCommit = require('node:child_process').execFileSync('git', ['rev-parse', 'HEAD'], { cwd: project, encoding: 'utf8' }).trim(); task.reviewCommit = task.startCommit;
  await fs.writeFile(path.join(task.dir, 'task.json'), JSON.stringify(task));
  conversation.task = task; await fs.writeFile(conversationFile, JSON.stringify(conversation));
  const noteRoot = path.dirname(metadata), noteFile = path.join(noteRoot, (await fs.readdir(noteRoot)).find(name => name.endsWith('.json')));
  const saved = JSON.parse(await fs.readFile(noteFile, 'utf8'));
  saved.notes = saved.notes.filter(note => !['reload-macro', 'reload-removed'].includes(note.id));
  for (const [id, quote, number] of [['reload-macro', 'The author can compare versions,', 100], ['reload-removed', 'Removed hypothesis with no remaining PDF text.', 101]]) saved.notes.push({ id, number, page: 0, rects: [[10, 20, 100, 30]], quote, comment: 'Reload annotation regression', source: { file: 'main.tex', line: 1, text: '\\documentclass' }, anchorStatus: 'anchored' });
  await fs.writeFile(noteFile, JSON.stringify(saved));
  const args = [path.join(root, 'output/host/paper'), '--user-data-dir=' + profile, '--extensions-dir=' + path.join(root, 'output/host/extensions'), '--remote-debugging-port=9341', '--skip-welcome', '--skip-release-notes', '--disable-workspace-trust'];
  args.push('--extensionDevelopmentPath=' + (process.env.PDF_COPILOT_VSIX ? path.join(root, 'output/host/driver') : root));
  spawn('/Applications/Visual Studio Code.app/Contents/MacOS/Code', args, { stdio: 'ignore' });
  await until(async () => { try { browser = await chromium.connectOverCDP('http://127.0.0.1:9341'); return true; } catch { return false; } });
  await until(async () => { page = browser.contexts().flatMap(context => context.pages()).find(page => page.url().includes('workbench')); return !!page; });
  await page.getByRole('treeitem', { name: /^main\.tex/ }).dblclick();
  await page.getByRole('button', { name: 'Paper Copilot: Open Paper', exact: true }).click();
  const check = async (selectModel = false) => {
    let pdf, chat;
    await until(async () => { for (const frame of page.frames()) { if (await frame.locator('#paper .page-image').count().catch(() => 0)) pdf = frame; if (await frame.locator('body.chat-only #chat-model').count().catch(() => 0)) chat = frame; } return !!pdf && !!chat; });
    const opus = JSON.stringify(['custom:uclaude', 'opus']);
    if (selectModel) {
      await until(async () => await chat.locator('#chat-model option').count() > 1);
      await chat.locator('#chat-model').selectOption(opus);
      await chat.locator('#chat-effort').selectOption('xhigh');
    }
    await until(async () => await chat.locator('#chat-model').inputValue() === opus);
    assert.equal(await chat.locator('#chat-effort').inputValue(), 'xhigh');
    assert.equal(JSON.parse(await fs.readFile(conversationFile, 'utf8')).id, session);
    assert.equal(await page.getByRole('tab', { name: /^Paper · main\.tex/ }).count(), 1);
    assert.equal(await page.getByRole('tab', { name: /Paper Chat.*main\.tex/ }).count(), 1);
    const paperView = page.getByRole('tab', { name: /^Paper(?:$| -)/ });
    if (await paperView.getAttribute('aria-selected') !== 'true') await paperView.click();
    await until(async () => await page.getByRole('treeitem').filter({ hasText: 'clarity' }).count() > 0);
    await until(async () => {
      const notes = JSON.parse(await fs.readFile(noteFile, 'utf8')).notes;
      return notes.find(note => note.id === 'reload-macro').rects[0][1] > 100 && notes.find(note => note.id === 'reload-removed').anchorStatus === 'orphaned';
    });
    assert.equal(await pdf.locator('.note-marker[data-note-id="reload-macro"]').count(), 1);
    assert.equal(await pdf.locator('.note-marker[data-note-id="reload-removed"]').count(), 0);
  };
  await check(true);
  await page.getByRole('button', { name: 'Open Quick Access', exact: true }).click();
  await page.locator('.quick-input-widget input').fill('>Developer: Reload Window');
  await page.locator('.quick-input-widget:visible .monaco-list-row').filter({ hasText: 'Developer: Reload Window' }).first().click();
  await new Promise(resolve => setTimeout(resolve, 2000)); await check();
  await Promise.race([(await browser.newBrowserCDPSession()).send('Browser.close').catch(() => {}), new Promise(resolve => setTimeout(resolve, 1000))]); await browser.close();
  await new Promise(resolve => setTimeout(resolve, 1500));
  spawn('/Applications/Visual Studio Code.app/Contents/MacOS/Code', args.map(arg => arg.replace('--remote-debugging-port=9341', '--remote-debugging-port=9342')), { stdio: 'ignore' });
  await until(async () => { try { browser = await chromium.connectOverCDP('http://127.0.0.1:9342'); return true; } catch { return false; } });
  await until(async () => { page = browser.contexts().flatMap(context => context.pages()).find(page => page.url().includes('workbench')); return !!page; });
  await check();
  await page.screenshot({ path: 'output/playwright/vscode-restored-panels.png' });
  console.log('PASS: a fresh workspace restores pending review from the project; normal restart and reload preserve PDF, chat, session, agent and model.');
})().catch(async error => { console.error(error); if (page) { console.error((await page.locator('body').innerText().catch(() => '')).slice(-4000)); await page.screenshot({ path: 'output/playwright/restore-failure.png' }).catch(() => {}); } process.exitCode = 1; }).finally(async () => {
  if (browser) { await Promise.race([(await browser.newBrowserCDPSession()).send('Browser.close').catch(() => {}), new Promise(resolve => setTimeout(resolve, 1000))]); await browser.close().catch(() => {}); }
});
