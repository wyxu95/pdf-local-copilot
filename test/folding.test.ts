import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latexFolds } from '../src/folding';

test('LaTeX headings, environments and unindented paragraphs have nested folding ranges', () => {
  const lines = [
    '\\begin{document}', '\\section{Setup}', 'First line.', 'Second line.', '',
    '\\subsection*{Inputs}', '% Note', '\\emph{Files.}', 'One.', 'Two.', '',
    '\\begin{table}', 'Row', '\\end{table}', '', '\\section{Results}', 'Text.', '\\end{document}'
  ];
  assert.deepEqual(latexFolds(lines), [[1,13], [2,3], [5,13], [7,9], [11,13], [15,16]]);
});
