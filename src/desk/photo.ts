import { sha256 } from '~/core/files';
import { petty } from '~/petty.config';
import type { Piece } from './context';

/** A cut in a photo, as parts of its width and height after turning. */
export type Frame = { x: number; y: number; w: number; h: number };
export const wholeFrame: Frame = { x: 0, y: 0, w: 1, h: 1 };

export type Photo =
  | { kind: 'image'; name: string; hash: string; bitmap: ImageBitmap }
  | { kind: 'pdf'; name: string; hash: string; blob: Blob };

export class BadFile extends Error {}

/** Opens a file a person picked, or says in plain words why it can't. */
export async function openFile(file: File): Promise<Photo> {
  if (file.size > petty.limits.fileBytes)
    throw new BadFile(`${file.name} is over 10 MB. Take a smaller photo.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const hash = await sha256(bytes);
  if (String.fromCharCode(...bytes.subarray(0, 5)) === '%PDF-')
    return {
      kind: 'pdf',
      name: file.name,
      hash,
      blob: new Blob([(await cleanPdf(bytes)).slice()], { type: 'application/pdf' })
    };
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { kind: 'image', name: file.name, hash, bitmap };
  } catch {
    throw new BadFile(
      /hei[cf]/i.test(`${file.type} ${file.name}`)
        ? 'This browser can’t read HEIC photos. Set the camera to “Most Compatible”, or send a JPEG.'
        : `${file.name} isn’t a photo or a PDF this browser can read.`
    );
  }
}

/** Takes scripts, automatic actions, and attached files out of a PDF. */
export async function cleanPdf(bytes: Uint8Array): Promise<Uint8Array> {
  const { PDFDocument, PDFDict, PDFName } = await import('pdf-lib');
  try {
    const source = await PDFDocument.load(bytes, { updateMetadata: false });
    // Copying the pages leaves everything else in the old file behind.
    const clean = await PDFDocument.create();
    for (const page of await clean.copyPages(source, source.getPageIndices())) {
      page.node.delete(PDFName.of('AA'));
      page.node.delete(PDFName.of('Annots'));
      clean.addPage(page);
    }
    for (const [ref, object] of clean.context.enumerateIndirectObjects())
      if (object instanceof PDFDict && object.has(PDFName.of('JS'))) clean.context.delete(ref);
    return await clean.save();
  } catch {
    throw new BadFile('This PDF is locked or damaged. Print it to a new PDF, or photograph it.');
  }
}

/** Draws the turned and straightened photo, fitted to `max` pixels. */
export function drawTurned(
  bitmap: ImageBitmap,
  turn: number,
  tilt: number,
  max: number
): HTMLCanvasElement {
  const sideways = turn % 180 !== 0;
  const w = sideways ? bitmap.height : bitmap.width;
  const h = sideways ? bitmap.width : bitmap.height;
  const scale = Math.min(1, max / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#2b2a26';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.imageSmoothingQuality = 'high';
  c.translate(canvas.width / 2, canvas.height / 2);
  c.rotate(((turn + tilt) * Math.PI) / 180);
  const dw = bitmap.width * scale;
  const dh = bitmap.height * scale;
  c.drawImage(bitmap, -dw / 2, -dh / 2, dw, dh);
  return canvas;
}

/**
 * Cuts 1 frame out as a new JPEG. The new file has pixels and nothing else:
 * no place, no time, no phone.
 */
export async function cutPiece(
  photo: Extract<Photo, { kind: 'image' }>,
  turn: number,
  tilt: number,
  frame: Frame
): Promise<Piece> {
  const whole = drawTurned(photo.bitmap, turn, tilt, 6000);
  const w = Math.max(8, Math.round(whole.width * frame.w));
  const h = Math.max(8, Math.round(whole.height * frame.h));
  const scale = Math.min(1, petty.limits.photoPixels / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const c = canvas.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  c.drawImage(whole, whole.width * frame.x, whole.height * frame.y, w, h, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.86));
  if (!blob) throw new BadFile('This photo is too large for the browser. Take a smaller one.');
  const cut = frame.w < 0.98 || frame.h < 0.98;
  return {
    id: crypto.randomUUID(),
    blob,
    name: photo.name,
    // 2 receipts cut from 1 photo aren't the same file.
    hash: cut
      ? await sha256(
          `${photo.hash}|${[frame.x, frame.y, frame.w, frame.h].map((n) => n.toFixed(2)).join('|')}`
        )
      : photo.hash
  };
}

export const pieceOfPdf = (photo: Extract<Photo, { kind: 'pdf' }>): Piece => ({
  id: crypto.randomUUID(),
  blob: photo.blob,
  name: photo.name,
  hash: photo.hash
});
