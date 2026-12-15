const levels = ['part', 'chapter', 'section', 'subsection', 'subsubsection', 'paragraph', 'subparagraph'];

export function latexFolds(lines: string[]) {
  const ranges: [number, number][] = [];
  const sections: { start: number; level: number }[] = [], environments: { start: number; name: string }[] = [];
  let paragraph = -1;
  function add(start: number, end: number) {
    while (end > start && !lines[end].trim()) end--;
    if (end > start) ranges.push([start, end]);
  }
  function finishSections(level: number, end: number) {
    while (sections.length && sections.at(-1)!.level >= level) add(sections.pop()!.start, end);
  }
  for (let i = 0; i <= lines.length; i++) {
    const text = lines[i]?.trim() || '';
    const heading = /^\\(part|chapter|section|subsection|subsubsection|paragraph|subparagraph)\*?\s*[\[{]/.exec(text);
    const env = /^\\(begin|end)\s*\{([^}]+)\}/.exec(text);
    if (!text || text.startsWith('%') || heading || env) {
      if (paragraph >= 0) add(paragraph, i - 1);
      paragraph = -1;
    } else if (paragraph < 0 && !environments.length) paragraph = i;
    if (heading) {
      const level = levels.indexOf(heading[1]);
      finishSections(level, i - 1); sections.push({ start: i, level });
    }
    if (env?.[2] === 'document') finishSections(0, i - 1);
    else if (env?.[1] === 'begin') environments.push({ start: i, name: env[2] });
    else if (env && environments.at(-1)?.name === env[2]) add(environments.pop()!.start, i);
  }
  finishSections(0, lines.length - 1);
  return ranges.sort((a, b) => a[0] - b[0]);
}
