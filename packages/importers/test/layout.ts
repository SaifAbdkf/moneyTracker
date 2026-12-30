import type { PdfLine } from '../src/pdf.ts';

const CHAR = 5; // PDF units per character column
const LINE = 10; // PDF units per text line

/**
 * Turns `pdftotext -layout` style text into what pdfLines() returns, so parser tests can be
 * written as readable statement snippets. Runs separated by 2+ spaces become separate cells;
 * a form feed (\f) starts a new page.
 */
export function layoutToPages(text: string): PdfLine[][] {
  return text.split('\f').map((page) =>
    page
      .split('\n')
      .map((raw, i) => ({
        y: 10_000 - i * LINE,
        cells: [...raw.matchAll(/\S+(?: \S+)*/g)].map((m) => ({
          text: m[0],
          x: m.index * CHAR,
          right: (m.index + m[0].length) * CHAR,
        })),
      }))
      .filter((l) => l.cells.length),
  );
}
