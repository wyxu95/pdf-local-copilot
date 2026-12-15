import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { BuildManager, resolveMain, engineFor } from '../src/build';
import { externalPosition, externalLocation } from '../src/synctex';
import { LivePreview } from '../src/live';
test('configured pdfLaTeX builds render and refresh with BibTeX and external SyncTeX', { timeout: 60000 }, async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'copilot-build-')); const root = await fs.realpath(temp);
  const main = path.join(root, 'main.tex');
  const text = '\\documentclass{article}\n\\ifdefined\\pdftexversion\\else\\errmessage{pdfLaTeX required}\\fi\n\\begin{document}\nA cited result \\cite{sample}.\n\\bibliographystyle{plain}\n\\bibliography{refs}\n\\end{document}\n';
  await fs.writeFile(main, text);
  await fs.writeFile(path.join(root, 'chapter.tex'), '% !TeX root = main.tex\nSome chapter.');
  await fs.writeFile(path.join(root, 'refs.bib'), '@article{sample, author={Test Author}, title={A Resolved Citation}, journal={Test Journal}, year={2024}}');
  const build = new BuildManager(root, main, await engineFor(main, 'pdflatex'), () => {});
  let preview: LivePreview | undefined;
  try {
    assert.equal(await engineFor(main), 'xelatex');
    assert.equal(await engineFor(main, 'xelatex'), 'xelatex');
    assert.equal(build.engine, 'pdflatex');
    assert.deepEqual(await resolveMain(path.join(root, 'chapter.tex'), root), [main]);
    const result = await build.build(); assert.equal(result.engine, 'pdflatex');
    assert.ok((await fs.readFile(path.join(build.directory, 'main.bbl'), 'utf8')).toLowerCase().includes('resolved'));
    const point = await externalPosition(result.pdf, main, 4, root);
    const source = await externalLocation(result.pdf, point.page, point.x, point.y, root);
    assert.equal(source.file, main); assert.ok(source.line >= 3);
    preview = new LivePreview(path.resolve('native/texpresso'), root, main, { frame: () => {}, state: () => {}, log: () => {}, error: error => { throw error; } }, { pdf: result.pdf });
    await preview.start();
    for (const expected of ['A cited result', 'A revised result']) {
      const deadline = Date.now() + 15000;
      while (!preview.lastFrame?.header.characters?.map(char => String.fromCodePoint(char[0])).join('').includes(expected)) {
        assert.ok(Date.now() < deadline, `PDF preview did not render ${expected}`);
        await new Promise(resolve => setTimeout(resolve, 30));
      }
      const location = await preview.locate(preview.lastFrame!.header, point.x, point.y);
      assert.equal(location.file, main);
      if (expected === 'A cited result') {
        preview.buildPending(true);
        await fs.writeFile(main, text.replace('A cited result', 'A revised result'));
        await build.build(); preview.buildPending(false); preview.rescan();
      }
    }
    const before = await fs.readFile(result.pdf);
    await fs.writeFile(main, '\\documentclass{article}\n\\begin{document}\\undefinedcommand\\end{document}');
    await assert.rejects(build.build(), /build failed/); assert.deepEqual(await fs.readFile(result.pdf), before, 'A failed build replaced the last valid PDF');
  } finally { await preview?.stop(); await build.stop(); await fs.rm(temp, { recursive: true, force: true }); }
});
test('explicit TeX engine directives override the configured engine', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'copilot-engine-')), main = path.join(temp, 'main.tex');
  try {
    for (const directive of ['program', 'TS-program']) for (const engine of ['pdflatex', 'xelatex', 'lualatex']) {
      await fs.writeFile(main, `% !TeX ${directive} = ${engine}\n\\documentclass{article}`);
      assert.equal(await engineFor(main, 'pdflatex'), engine);
      assert.equal(await engineFor(main, 'xelatex'), engine);
    }
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
});
test('Biber, project pre-build steps, and the PDF preview backend work together', { timeout: 90000 }, async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'copilot-biber-')), root = await fs.realpath(temp), main = path.join(root, 'main.tex');
  await fs.writeFile(main, '% !TeX program = lualatex\n\\documentclass{article}\n\\usepackage[backend=biber]{biblatex}\n\\addbibresource{refs.bib}\n\\begin{document}\nVisual paper with citation \\cite{sample}.\n\\printbibliography\n\\end{document}\n');
  await fs.writeFile(path.join(root, 'refs.bib'), '@article{sample, author={Test Author}, title={A Biber Reference}, journaltitle={Test Journal}, date={2024}}');
  const build = new BuildManager(root, main, await engineFor(main), () => {}, [{ command: process.execPath, args: ['-e', 'require("fs").writeFileSync("generated.txt", "pre-build ran")'] }]);
  let preview: LivePreview | undefined;
  try {
    const result = await build.build(); assert.equal(result.engine, 'lualatex'); assert.equal(await fs.readFile(path.join(root, 'generated.txt'), 'utf8'), 'pre-build ran');
    assert.match(await fs.readFile(path.join(build.directory, 'main.bbl'), 'utf8'), /sample/);
    let ready!: () => void; const first = new Promise<void>(resolve => { ready = resolve; });
    preview = new LivePreview(path.resolve('native/texpresso'), root, main, { frame: () => ready(), state: () => {}, log: () => {}, error: e => { throw e; } }, { pdf: result.pdf });
    await preview.start(); await Promise.race([first, new Promise((_, reject) => setTimeout(() => reject(new Error('PDF backend did not render.')), 10000))]);
    const position = await preview.position(main, 6); assert.equal(position.page, 0);
    const location = await preview.locate(preview.lastFrame!.header, position.x, position.y); assert.equal(location.file, main);
  } finally { await preview?.stop(); await build.stop(); await fs.rm(temp, { recursive: true, force: true }); }
});
test('a truncated generated aux file recovers even when latexmk remembers a failed run', { timeout: 60000 }, async t => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'paper-aux-'))), main = path.join(root, 'main.tex');
  const build = new BuildManager(root, main, 'xelatex', () => {});
  t.after(async () => { await build.stop(); await fs.rm(root, { recursive: true, force: true }); });
  const source = '\\documentclass{article}\n\\begin{document}\n\\section{Revision}\nUpdated text.\n\\end{document}\n';
  await fs.writeFile(main, source);
  await fs.mkdir(build.directory, { recursive: true });
  const aux = path.join(build.directory, 'main.aux');
  await fs.writeFile(aux, '\\relax\n\\@writefile{toc}{\\contentslin');
  const { spawnSync } = await import('node:child_process');
  const failed = spawnSync('latexmk', ['-pdfxe', '-synctex=1', '-interaction=nonstopmode', '-file-line-error', '-halt-on-error', '-outdir=' + build.directory, 'main.tex'], { cwd: root, encoding: 'utf8' });
  assert.match(failed.stdout, /File ended while scanning use of \\@writefile/);
  const result = await build.build();
  assert.ok((await fs.stat(result.pdf)).size > 0);
  assert.match(await fs.readFile(aux, 'utf8'), /Revision/);
  assert.equal(await fs.readFile(main, 'utf8'), source);
  await fs.writeFile(main, source.replace('Updated text.', '\\MissingControl'));
  for (let i = 0; i < 2; i++) await assert.rejects(build.build(), (e: any) => /main\.tex:4: Undefined control sequence/.test(e.output));
});
