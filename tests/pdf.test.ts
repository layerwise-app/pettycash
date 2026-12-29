import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { expect, test } from 'vitest';
import { hasActivePdf } from '~/core/files';
import { claimPdf } from '~/core/pdf';
import { cleanPdf } from '~/desk/photo';
import { sampleBook } from '~/sample/build';

async function scripted() {
  const pdf = await PDFDocument.create();
  pdf.addPage([300, 400]).drawText('Total $61.00', { x: 40, y: 300 });
  pdf.addPage([300, 400]);
  pdf.addJavaScript('open', 'app.alert(1)');
  return pdf.save({ useObjectStreams: false });
}

test('a script in a PDF is taken out, and its pages stay', async () => {
  const bad = await scripted();
  expect(hasActivePdf(bad)).toBe(true);
  const clean = await cleanPdf(bad);
  expect(hasActivePdf(clean)).toBe(false);
  expect((await PDFDocument.load(clean)).getPageCount()).toBe(2);
  await expect(cleanPdf(new TextEncoder().encode('%PDF-1.4 no'))).rejects.toThrow('locked or damaged');
});

test('the PDF of a claim ends with every receipt, photo or PDF', async () => {
  const book = sampleBook();
  const claim = book.claims.find((c) => book.expenses.filter((e) => e.claimId === c.id && e.receiptId).length > 1)!;
  const lines = book.expenses.filter((e) => e.claimId === claim.id);
  const [first] = lines.filter((l) => l.receiptId);
  book.receipts = book.receipts.map((r) => (r.id === first!.receiptId ? { ...r, type: 'application/pdf' } : r));
  const pdfReceipt = await cleanPdf(await scripted());
  const read = async (id: string) =>
    id === first!.receiptId ? pdfReceipt : new Uint8Array(readFileSync(`public/sample/receipts/${id}.jpg`));
  const made = await PDFDocument.load(await claimPdf(book, claim, read, lines));
  const photos = lines.filter((l) => l.receiptId).length - 1;
  expect(made.getPageCount()).toBeGreaterThanOrEqual(1 + photos + 2);
});
