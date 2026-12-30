import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

/** A run of text on one line; nearby runs are joined so a "cell" is one column's content. */
export type PdfCell = { text: string; x: number; right: number };
export type PdfLine = { y: number; cells: PdfCell[] };

const SAME_LINE = 2; // PDF units: runs whose baselines are this close share a line

/** Text of every page as lines (top to bottom) of cells (left to right). */
export async function pdfLines(data: Uint8Array): Promise<PdfLine[][]> {
  // pdf.js takes ownership of (detaches) the buffer; pass a copy so callers can reuse `data`.
  const task = getDocument({ data: data.slice(), useSystemFonts: false });
  const doc = await task.promise;
  const pages: PdfLine[][] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const runs = content.items
      .filter((i) => 'str' in i && i.str.trim())
      .map((i) => {
        const item = i as { str: string; transform: number[]; width: number; height: number };
        const x = item.transform[4]!;
        return { text: item.str, x, right: x + item.width, y: item.transform[5]!, h: item.height };
      })
      .sort((a, b) => b.y - a.y || a.x - b.x);

    const lines: { y: number; runs: typeof runs }[] = [];
    for (const run of runs) {
      const line = lines.find((l) => Math.abs(l.y - run.y) <= SAME_LINE);
      if (line) line.runs.push(run);
      else lines.push({ y: run.y, runs: [run] });
    }
    pages.push(
      lines.map((l) => {
        const cells: PdfCell[] = [];
        for (const run of l.runs.sort((a, b) => a.x - b.x)) {
          const last = cells.at(-1);
          const gap = last ? run.x - last.right : Infinity;
          // A gap under ~one character joins runs into one cell (a space if it's word-sized).
          if (last && gap < run.h * 0.6) {
            last.text += (gap > run.h * 0.15 ? ' ' : '') + run.text;
            last.right = run.right;
          } else cells.push({ text: run.text, x: run.x, right: run.right });
        }
        return {
          y: l.y,
          cells: cells.map((c) => ({ ...c, text: c.text.replace(/\s+/g, ' ').trim() })),
        };
      }),
    );
  }
  await task.destroy();
  return pages;
}
