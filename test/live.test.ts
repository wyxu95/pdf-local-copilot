import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { PNG } from 'pngjs';
import { LivePreview } from '../src/live';
import type { Frame } from '../src/protocol';

test('real TeXpresso renders text, resolves SyncTeX, prints unsaved edits and rescans disk changes', { timeout: 60000 }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'copilot-native-'));
  const main = path.join(dir, 'main.tex');
  const source = '\\documentclass{article}\n\\begin{document}\nInitial passage for live annotation.\n\\end{document}\n';
  await fs.writeFile(main, source);
  let frame: Frame | undefined, notify: ((value: Frame) => void) | undefined;
  const errors: Error[] = []; let log = '';
  const preview = new LivePreview(path.resolve('native/texpresso'), dir, main, {
    frame: f => { frame = f; notify?.(f); }, state: () => {}, log: s => { log += s; }, error: e => errors.push(e)
  });
  async function next(predicate: (f: Frame) => boolean) {
    if (frame && predicate(frame)) return frame;
    return new Promise<Frame>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`No matching frame. Errors: ${errors.map(e => e.message).join('; ')}\n${log.slice(-5000)}`)), 20000);
      notify = f => { if (predicate(f)) { clearTimeout(timer); notify = undefined; resolve(f); } };
    });
  }
  const text = (f: Frame) => (f.header.characters || []).map(c => String.fromCodePoint(c[0])).join('');
  try {
    await preview.start();
    const first = await next(f => text(f).includes('Initial passage'));
    assert.equal(first.bytes.subarray(1, 4).toString(), 'PNG');
    const c = first.header.characters!.find(c => c[0] === 'I'.codePointAt(0))!;
    const location = await preview.locate(first.header, (c[1] + c[3]) / 2, (c[2] + c[4]) / 2);
    assert.equal(location.file, main); assert.ok(location.line >= 2 && location.line <= 3);
    const point = await preview.position(main, 3); assert.equal(point.page, 0);
    const crop = await preview.capture(0, [c[1] - 2, c[2] - 2, c[3] + 80, c[4] + 2]);
    assert.equal(crop.bytes.subarray(1, 4).toString(), 'PNG'); assert.ok(crop.header.bounds[2] - crop.header.bounds[0] < 100);
    const printed = path.join(dir, 'print.pdf');
    async function printedPages() {
      await preview.exportPdf(printed);
      const copy = new LivePreview(path.resolve('native/texpresso'), dir, main, {
        frame: () => {}, state: () => {}, log: () => {}, error: e => errors.push(e)
      }, { pdf: printed });
      try {
        await copy.start();
        const firstPage = await copy.readPage(0);
        const pages = [text(firstPage)];
        for (let i = 1; i < copy.snapshot().pages; i++) pages.push(text(await copy.readPage(i)));
        return pages;
      } finally { await copy.stop(); }
    }
    const originalPages = await printedPages();
    assert.equal(originalPages.length, 1);
    assert.match(originalPages[0], /Initial passage/);
    preview.update(main, source.replace('Initial passage', 'Unsaved revision').replace('\\end{document}', '\\newpage\nAdded print page.\n\\end{document}'));
    const unsaved = await next(f => f.header.sequence > first.header.sequence && text(f).includes('Unsaved revision'));
    const pages = await printedPages();
    assert.equal(pages.length, 2);
    assert.match(pages[0], /Unsaved revision/);
    assert.doesNotMatch(pages[0], /Initial passage/);
    assert.match(pages[1], /Added print page/);
    assert.equal(await fs.readFile(main, 'utf8'), source);
    await assert.rejects(preview.locate(first.header, 100, 100), /preview is updating/i);
    preview.closeBuffer(main);
    await fs.writeFile(main, source.replace('Initial passage', 'Disk revision'));
    preview.rescan();
    const disk = await next(f => f.header.sequence > unsaved.header.sequence && text(f).includes('Disk revision'));
    const diskPages = await printedPages();
    assert.equal(diskPages.length, 1);
    assert.match(diskPages[0], /Disk revision/);
    await fs.mkdir('output', { recursive: true }); await fs.writeFile('output/native-page.png', disk.bytes);
    assert.deepEqual(errors, []);
  } finally { await preview.stop(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('live pages inherit nested colors and refresh when only the preceding page changes', { timeout: 30000 }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'paper-colors-')), main = path.join(root, 'main.tex');
  const source = String.raw`\documentclass{article}
\usepackage{xcolor}
\pagestyle{empty}
\begin{document}
Start {\color{teal}outer {\color{blue}inner.
\newpage
\noindent Inner} outer} normal.
\newpage
\noindent\textcolor{blue}{Inner} \textcolor{teal}{outer} normal.
\newpage
\noindent\textcolor{blue}{Inner} \textcolor{red}{outer} normal.
\end{document}
`;
  await fs.writeFile(main, source);
  const preview = new LivePreview(path.resolve('native/texpresso'), root, main, {
    frame: () => {}, state: () => {}, log: () => {}, error: assert.fail
  });
  t.after(async () => { await preview.stop(); await fs.rm(root, { recursive: true, force: true }); });
  await preview.start();
  const pixels = async (page: number) => PNG.sync.read((await preview.readPage(page)).bytes).data;
  const teal = await pixels(2), red = await pixels(3);
  assert.ok(!teal.equals(red));
  assert.ok(teal.equals(await pixels(1)), 'Nested colors should continue across the page break');
  preview.update(main, source.replace('teal', 'red'));
  assert.ok(red.equals(await pixels(1)), 'An unchanged page should reflect the new outer color');
});

test('the visible page follows rapid unsaved edits and reports a TeX error until the next successful pass', { timeout: 50000 }, async t => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'paper-preview-'))), main = path.join(root, 'main.tex');
  const source = '\\documentclass{article}\n\\begin{document}\n' + 'Page before.\\newpage\n'.repeat(6) + 'Original passage.\n\\end{document}\n';
  await fs.writeFile(main, source);
  let issue: string | undefined, latest: Frame | undefined;
  const preview = new LivePreview(path.resolve('native/texpresso'), root, main, {
    frame: frame => { latest = frame; }, state: () => {}, log: () => {}, error: assert.fail,
    compileError: message => { issue = message; }
  });
  t.after(async () => { await preview.stop(); await fs.rm(root, { recursive: true, force: true }); });
  const until = async (check: () => boolean) => {
    const end = Date.now() + 15000;
    while (!check()) { assert.ok(Date.now() < end, 'Timed out waiting for live preview'); await new Promise(resolve => setTimeout(resolve, 30)); }
  };
  const rendered = (text: string) => latest?.header.page === 6 && !preview.snapshot().stale && !!latest.header.characters?.map(c => String.fromCodePoint(c[0])).join('').includes(text);
  await preview.start(); await until(() => preview.snapshot().complete && preview.snapshot().pages === 7);
  preview.showPage(6); await until(() => rendered('Original passage'));
  const lookup = preview.readPage(4).catch(() => undefined);
  for (const word of ['First', 'Second', 'Updated']) preview.update(main, source.replace('Original', word));
  await lookup; await until(() => rendered('Updated passage'));
  preview.update(main, source.replace('Original', '\\MissingPaperCommand'));
  await until(() => !!issue); assert.match(issue!, /main\.tex:9: Undefined control sequence/);
  preview.update(main, source.replace('Original', 'Fixed'));
  await until(() => !issue && rendered('Fixed passage'));
  assert.equal(await fs.readFile(main, 'utf8'), source);
});
