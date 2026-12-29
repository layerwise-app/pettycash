/** Text people type is text. Scripts, tags, and control marks are dropped. */
export function cleanText(value: unknown, max = 500): string {
  if (typeof value !== 'string') return '';
  let text = value.normalize('NFC');
  // Repeat, so "<scr<script>ipt>" can't put itself back together.
  for (let previous = ''; previous !== text; ) {
    previous = text;
    text = text
      .replace(/<(script|style|iframe|object|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<\/?[a-z!][^>]*>?/gi, '');
  }
  return (
    text
      // Control marks and the invisible ones that flip reading direction.
      // oxlint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ')
      .trim()
      .slice(0, max)
  );
}

/** For text that belongs on 1 line. */
export const cleanLine = (value: unknown, max = 120) =>
  cleanText(value, max * 2)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

export function listNames(names: string[]): string {
  if (names.length < 2) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}`;
}
