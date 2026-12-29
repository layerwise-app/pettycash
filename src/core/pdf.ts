import { clockAt, dayAt, longDay } from './dates';
import { lineSummary } from './summary';
import { homeTotal, linesOf, nameOf } from './book';
import { money, rateText } from './money';
import type { Book, Claim, Expense } from './types';

type Load = (receiptId: string) => Promise<Uint8Array>;
/** Draws text the PDF's own fonts can't, such as Japanese, as a picture. */
export type Rasterize = (text: string, bold: boolean, color: string) => Promise<{ png: Uint8Array; width: number; height: number } | null>;

/** 1 claim on paper: its lines, who approved them, and every receipt after. */
export async function claimPdf(
  book: Book,
  claim: Claim,
  load: Load,
  only?: Expense[],
  rasterize?: Rasterize
): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const strong = await pdf.embedFont(StandardFonts.HelveticaBold);
  const black = rgb(0.08, 0.075, 0.06);
  const blue = rgb(0.07, 0.22, 0.78);
  const red = rgb(0.68, 0, 0.11);
  const { currency, timeZone } = book.company;
  const lines = (only ?? linesOf(book, claim.id)).slice().sort((a, b) => a.date.localeCompare(b.date));
  const [W, H, M] = [612, 792, 48];
  pdf.setTitle(`Claim ${claim.no}, ${nameOf(book, claim.memberId)}`);

  let page = pdf.addPage([W, H]);
  let y = H - M;
  const space = (need: number) => {
    if (y - need > M) return;
    page = pdf.addPage([W, H]);
    y = H - M;
  };
  const can = (text: string) => {
    try {
      regular.encodeText(text);
      return true;
    } catch {
      return false;
    }
  };
  const put = async (
    text: string,
    x: number,
    size: number,
    options: { bold?: boolean; color?: typeof black; right?: boolean } = {}
  ) => {
    const font = options.bold ? strong : regular;
    const color = options.color ?? black;
    if (!can(text)) {
      const css = color === blue ? '#1238c8' : color === red ? '#ad001d' : '#14130f';
      const drawn = await rasterize?.(text, !!options.bold, css);
      if (drawn) {
        const image = await pdf.embedPng(drawn.png);
        const h = size * 1.4;
        const w = (drawn.width / drawn.height) * h;
        page.drawImage(image, { x: options.right ? x - w : x, y: y - size * 0.35, width: w, height: h });
        return;
      }
      text = [...text].map((c) => (can(c) ? c : '?')).join('');
    }
    const w = options.right ? font.widthOfTextAtSize(text, size) : 0;
    page.drawText(text, { x: x - w, y, size, font, color });
  };
  const wrap = (text: string, size: number, width: number) => {
    const out: string[] = [];
    let row = '';
    const measure = (t: string) => (can(t) ? regular.widthOfTextAtSize(t, size) : t.length * size * 0.8);
    for (const word of text.replace(/\s+/g, ' ').split(' ')) {
      const next = row ? `${row} ${word}` : word;
      if (measure(next) > width && row) {
        out.push(row);
        row = word;
      } else row = next;
    }
    if (row) out.push(row);
    return out;
  };
  const rule = (weight = 0.75) => {
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: weight, color: black });
  };

  await put(book.company.name, M, 11, { bold: true });
  await put(`Claim ${claim.no}`, W - M, 11, { bold: true, right: true });
  y -= 34;
  await put(nameOf(book, claim.memberId), M, 24, { bold: true });
  await put(money(homeTotal(lines), currency), W - M, 24, { bold: true, right: true });
  y -= 18;
  await put(`Sent ${longDay(dayAt(claim.sentAt, timeZone))} at ${clockAt(claim.sentAt, timeZone)}`, M, 10);
  y -= 16;
  rule(1.5);
  for (const line of lines) {
    const width = W - M * 2 - 170;
    const why = wrap(line.purpose, 10, width);
    const notes = [
      ...line.flags.map((f) => ({ text: `${f.words} ${f.was}`, color: red })),
      ...(line.reason ? [{ text: line.reason, color: blue }] : []),
      ...(line.statement ? [{ text: `No receipt: ${line.statement}`, color: blue }] : [])
    ].flatMap((n) => wrap(n.text, 9.5, W - M * 2 - 66).map((text) => ({ ...n, text })));
    space(46 + (why.length + notes.length) * 13);
    y -= 17;
    await put(longDay(line.date).replace(/^(\w{3})\w*/, '$1').replace(/,.*/, ''), M, 10);
    await put(line.shop.slice(0, 60), M + 66, 11, { bold: true });
    await put(line.homeAmount === null ? 'no rate yet' : money(line.homeAmount, currency), W - M, 11, { bold: true, right: true });
    for (const text of why) {
      y -= 13;
      await put(text, M + 66, 10, { color: blue });
    }
    if (line.currency !== currency && line.rateMicros)
      await put(`${money(line.amount, line.currency)} at ${rateText(line.rateMicros)}`, W - M, 9, { right: true });
    y -= 13;
    await put(lineSummary(book, line), M + 66, 9);
    if (line.account) await put(`Account ${line.account}`, W - M, 9, { right: true });
    for (const note of notes) {
      y -= 13;
      await put(note.text, M + 66, 9.5, { color: note.color });
    }
    y -= 9;
    rule();
  }
  y -= 24;
  space(60);
  await put('Who decided', M, 12, { bold: true });
  const steps = book.approvals
    .filter((a) => lines.some((l) => l.id === a.expenseId))
    .sort((a, b) => a.at - b.at);
  const said = new Set<string>();
  for (const a of steps) {
    const day = `${longDay(dayAt(a.at, timeZone))} at ${clockAt(a.at, timeZone)}`;
    const what =
      a.decision === 'returned'
        ? `sent back ${lines.find((l) => l.id === a.expenseId)?.shop}: ${a.note}`
        : a.step === 'manager'
          ? `approved${a.forId ? ` for ${nameOf(book, a.forId)}` : ''}`
          : a.step === 'owner'
            ? 'approved as the owner'
            : 'checked for the books';
    const text = `${day}: ${nameOf(book, a.memberId)} ${what}`;
    if (said.has(text)) continue;
    said.add(text);
    for (const row of wrap(text, 10, W - M * 2)) {
      space(20);
      y -= 15;
      await put(row, M, 10);
    }
  }

  // Every receipt once, each on its own page, or all pages of a PDF.
  const seen = new Set<string>();
  for (const line of lines) {
    if (!line.receiptId || seen.has(line.receiptId)) continue;
    seen.add(line.receiptId);
    const type = book.receipts.find((r) => r.id === line.receiptId)?.type;
    const title = `${line.shop}, ${longDay(line.date)}, ${money(line.amount, line.currency)}`;
    page = pdf.addPage([W, H]);
    y = H - M;
    await put(`Receipt for claim ${claim.no}: ${title}`, M, 10, { bold: true });
    try {
      const bytes = await load(line.receiptId);
      if (type === 'application/pdf') {
        const other = await PDFDocument.load(bytes);
        for (const copy of await pdf.copyPages(other, other.getPageIndices())) pdf.addPage(copy);
        y -= 16;
        await put(`The original follows, ${other.getPageCount()} page${other.getPageCount() === 1 ? '' : 's'}.`, M, 10);
      } else {
        const image = await pdf.embedJpg(bytes);
        const size = image.scaleToFit(W - M * 2, H - M * 2 - 24);
        page.drawImage(image, { x: (W - size.width) / 2, y: H - M - 20 - size.height, ...size });
      }
    } catch {
      y -= 20;
      await put('This receipt could not be loaded. Export again when you are connected.', M, 11, { color: red });
      throw new Error(`The receipt from ${line.shop} didn’t load.`);
    }
  }
  return pdf.save();
}
