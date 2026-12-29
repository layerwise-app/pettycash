/**
 * Money is a whole number of the currency's own smallest unit: cents for
 * dollars, yen for yen. No function here ever holds an amount as a fraction.
 */
type Currency = { digits: number; sign: string; name: string };

export const currencies: Record<string, Currency> = {
  USD: { digits: 2, sign: '$', name: 'US dollar' },
  CAD: { digits: 2, sign: 'CA$', name: 'Canadian dollar' },
  MXN: { digits: 2, sign: 'MX$', name: 'Mexican peso' },
  EUR: { digits: 2, sign: '€', name: 'Euro' },
  GBP: { digits: 2, sign: '£', name: 'British pound' },
  JPY: { digits: 0, sign: '¥', name: 'Japanese yen' },
  AUD: { digits: 2, sign: 'A$', name: 'Australian dollar' },
  NZD: { digits: 2, sign: 'NZ$', name: 'New Zealand dollar' },
  CHF: { digits: 2, sign: 'CHF ', name: 'Swiss franc' },
  SEK: { digits: 2, sign: 'SEK ', name: 'Swedish krona' },
  KRW: { digits: 0, sign: '₩', name: 'South Korean won' },
  KWD: { digits: 3, sign: 'KWD ', name: 'Kuwaiti dinar' }
};

export const isCurrency = (code: string) => Object.hasOwn(currencies, code);
export const digitsOf = (code: string) => currencies[code]?.digits ?? 2;

/** The largest amount 1 line can have, far below where whole numbers end. */
export const MAX_AMOUNT = 99_999_999_999;

/** Plain digits for files: 118407 becomes "1184.07", 500 yen stays "500". */
export function plainMoney(amount: number, currency: string): string {
  const digits = digitsOf(currency);
  const minus = amount < 0 ? '-' : '';
  const all = String(Math.abs(amount)).padStart(digits + 1, '0');
  if (!digits) return minus + all;
  return `${minus}${all.slice(0, -digits)}.${all.slice(-digits)}`;
}

/** For people: "$1,184.07". `short` drops an empty ".00", as in "$45". */
export function money(amount: number, currency: string, short = false): string {
  const [whole = '0', part] = plainMoney(Math.abs(amount), currency).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const tail = part && !(short && /^0+$/.test(part)) ? `.${part}` : '';
  const sign = currencies[currency]?.sign ?? `${currency} `;
  return `${amount < 0 ? '-' : ''}${sign}${grouped}${tail}`;
}

/** Reads "1,184.07" as 118407. Anything unclear gives null, never a guess. */
export function readMoney(text: string, currency: string): number | null {
  const clean = text.trim().replace(/[\s$€£¥₩]/g, '');
  const match = /^(-?)(\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d*))?$/.exec(clean);
  if (!match || (!match[2] && !match[3])) return null;
  const digits = digitsOf(currency);
  const part = match[3] ?? '';
  if (part.length > digits) return null;
  const value = Number(
    (match[2] ?? '0').replaceAll(',', '') + part.padEnd(digits, '0')
  );
  if (!Number.isSafeInteger(value) || value > MAX_AMOUNT) return null;
  return match[1] && value ? -value : value;
}

/** Splits an amount by weight. The parts always add up to the amount. */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!weights.length || sum <= 0) return weights.map(() => 0);
  const sign = total < 0 ? -1 : 1;
  const whole = BigInt(Math.abs(total));
  const parts = weights.map((weight, index) => {
    const share = whole * BigInt(weight);
    return {
      index,
      value: Number(share / BigInt(sum)),
      rest: Number(share % BigInt(sum))
    };
  });
  let left = Math.abs(total) - parts.reduce((a, p) => a + p.value, 0);
  for (const part of [...parts].sort(
    (a, b) => b.rest - a.rest || a.index - b.index
  )) {
    if (left <= 0) break;
    part.value += 1;
    left -= 1;
  }
  return parts.map((part) => sign * part.value || 0);
}

/** Rates are whole millionths: "0.7312" is 731200. */
export const RATE_ONE = 1_000_000;

export function readRate(text: string): number | null {
  const match = /^(\d{1,6})?(?:\.(\d{1,6}))?$/.exec(text.trim());
  if (!match || (!match[1] && !match[2])) return null;
  const value = Number((match[1] ?? '0') + (match[2] ?? '').padEnd(6, '0'));
  return value > 0 ? value : null;
}

export function rateText(micros: number): string {
  const text = (micros / RATE_ONE).toFixed(6).replace(/0+$/, '');
  const [whole, part = ''] = text.split('.');
  return `${whole}.${part.padEnd(2, '0')}`;
}

function roundDivide(value: bigint, by: bigint): number {
  const negative = value < 0n;
  const size = negative ? -value : value;
  const rounded = (size * 2n + by) / (by * 2n);
  return Number(negative ? -rounded : rounded);
}

/** Foreign amount to company currency. Half a cent rounds away from zero. */
export function convert(
  amount: number,
  from: string,
  to: string,
  rateMicros: number
): number {
  const up = 10n ** BigInt(digitsOf(to));
  const down = 10n ** BigInt(digitsOf(from));
  return roundDivide(
    BigInt(amount) * BigInt(rateMicros) * up,
    BigInt(RATE_ONE) * down
  );
}

/** Whole units of `tenths / 10 * rate`: miles times money per mile. */
export function perUnit(
  tenths: number,
  rateMicros: number,
  currency: string
): number {
  return roundDivide(
    BigInt(tenths) * BigInt(rateMicros) * 10n ** BigInt(digitsOf(currency)),
    10n * BigInt(RATE_ONE)
  );
}

export const add = (amounts: number[]) => amounts.reduce((a, b) => a + b, 0);
