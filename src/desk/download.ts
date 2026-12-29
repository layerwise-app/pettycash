import { zipSync } from 'fflate';
import { claimPdf, type Rasterize } from '~/core/pdf';
import { makeCsv, receiptName } from '~/core/csv';
import type { Book, Claim, Expense } from '~/core/types';

type Load = (receiptId: string) => Promise<Uint8Array>;

export function saveFile(name: string, data: string | Uint8Array, type: string) {
  const blob = new Blob([typeof data === 'string' ? data : data.slice()], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const rasterize: Rasterize = async (text, bold, color) => {
  const canvas = document.createElement('canvas');
  const font = `${bold ? '700 ' : ''}48px 'Libre Franklin Variable', sans-serif`;
  const measure = canvas.getContext('2d')!;
  measure.font = font;
  canvas.width = Math.ceil(measure.measureText(text).width) + 4;
  canvas.height = 68;
  const c = canvas.getContext('2d')!;
  c.font = font;
  c.fillStyle = color;
  c.fillText(text, 2, 50);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done));
  if (!blob) return null;
  return { png: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
};

export const saveCsv = (book: Book, lines: Expense[], columns: string[], name: string) =>
  saveFile(`${name}.csv`, makeCsv(book, lines, columns), 'text/csv;charset=utf-8');

export async function savePdf(book: Book, claim: Claim, load: Load, lines?: Expense[]) {
  saveFile(`claim-${claim.no}.pdf`, await claimPdf(book, claim, load, lines, rasterize), 'application/pdf');
}

/** Receipts named by date, person, and amount, 1 PDF for each claim, and the CSV. */
export async function makeZip(
  book: Book,
  lines: Expense[],
  columns: string[],
  load: Load,
  onStep: (done: number, of: number) => void = () => {}
): Promise<Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  const papers = lines.filter((l) => l.receiptId);
  const claims = book.claims.filter((c) => lines.some((l) => l.claimId === c.id));
  const of = papers.length + claims.length;
  let done = 0;
  // Each photo is loaded once, for its own file and for the PDF.
  const kept = new Map<string, Promise<Uint8Array>>();
  const get: Load = (id) => {
    const found = kept.get(id) ?? load(id);
    kept.set(id, found);
    return found;
  };
  for (const line of papers) {
    files[`receipts/${receiptName(book, line)}`] = await get(line.receiptId!);
    onStep(++done, of);
  }
  for (const claim of claims) {
    const own = lines.filter((l) => l.claimId === claim.id);
    files[`claims/claim-${claim.no}.pdf`] = await claimPdf(book, claim, get, own, rasterize);
    onStep(++done, of);
  }
  files['lines.csv'] = new TextEncoder().encode(makeCsv(book, lines, columns));
  // Photos and PDFs are already small, so they are stored as they are.
  return zipSync(files, { level: 0 });
}
