/** What a receipt file may be, checked by its bytes and not by its name. */
export type FileKind = 'image/jpeg' | 'application/pdf';

export function sniff(bytes: Uint8Array): FileKind | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg';
  if (String.fromCharCode(...bytes.subarray(0, 5)) === '%PDF-')
    return 'application/pdf';
  return null;
}

/**
 * Drops where and how a photo was taken: EXIF, XMP, IPTC, maker notes, and
 * comments. Pixels, tables, and the color profile stay. Null if it's broken.
 */
export function stripJpeg(bytes: Uint8Array): Uint8Array | null {
  if (sniff(bytes) !== 'image/jpeg') return null;
  const keep: Uint8Array[] = [bytes.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const mark = bytes[at + 1]!;
    if (mark === 0xff) {
      at += 1;
      continue;
    }
    const size = (bytes[at + 2]! << 8) | bytes[at + 3]!;
    const end = at + 2 + size;
    if (size < 2 || end > bytes.length) return null;
    // APP0 is JFIF, APP2 the color profile, APP14 Adobe's color transform.
    const app = mark >= 0xe0 && mark <= 0xef;
    if ((!app && mark !== 0xfe) || mark === 0xe0 || mark === 0xe2 || mark === 0xee)
      keep.push(bytes.subarray(at, end));
    at = end;
    if (mark === 0xda) {
      // The picture itself runs to the end mark. Anything after it goes too.
      let stop = at;
      while (stop + 1 < bytes.length) {
        if (bytes[stop] === 0xff && bytes[stop + 1] === 0xd9) break;
        // Progressive photos have more tables and scans between the data.
        if (
          bytes[stop] === 0xff &&
          bytes[stop + 1] !== 0 &&
          !(bytes[stop + 1]! >= 0xd0 && bytes[stop + 1]! <= 0xd7)
        )
          break;
        stop += 1;
      }
      keep.push(bytes.subarray(at, stop));
      at = stop;
      if (bytes[at + 1] === 0xd9 || at + 1 >= bytes.length) {
        keep.push(new Uint8Array([0xff, 0xd9]));
        const out = new Uint8Array(keep.reduce((n, p) => n + p.length, 0));
        let to = 0;
        for (const part of keep) {
          out.set(part, to);
          to += part.length;
        }
        return out;
      }
    }
  }
  return null;
}

/** A receipt has no business running anything when it is opened. */
export function hasActivePdf(bytes: Uint8Array): boolean {
  const text = new TextDecoder('latin1').decode(bytes);
  return /\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia|XFA)\b/.test(
    text.replace(/#([0-9a-f]{2})/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    )
  );
}

export async function sha256(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const hash = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return [...new Uint8Array(hash)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
