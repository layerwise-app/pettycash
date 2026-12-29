import { daysBetween } from './dates';
import { digitsOf, money, plainMoney, readMoney } from './money';
import { plural } from './text';
import type { Category, Expense, Flag, Rule } from './types';

type Checked = Pick<
  Expense,
  | 'date'
  | 'categoryId'
  | 'amount'
  | 'homeAmount'
  | 'people'
  | 'nights'
  | 'receiptId'
  | 'correctsId'
>;

const isMoneyRule = (rule: Pick<Rule, 'kind'>) => rule.kind !== 'days';

/** The rule as people read it: "Dinner is up to $45 a person." */
export function ruleWords(
  rule: Pick<Rule, 'words' | 'kind' | 'limit'>,
  currency: string
): string {
  const limit = isMoneyRule(rule)
    ? money(rule.limit, currency, true)
    : String(rule.limit);
  return rule.words.replaceAll('{limit}', limit);
}

/** A limit as a person writes it, in both directions. */
export const limitText = (
  rule: Pick<Rule, 'kind' | 'limit'>,
  currency: string
) =>
  isMoneyRule(rule)
    ? plainMoney(rule.limit, currency).replace(/\.0+$/, '')
    : String(rule.limit);

export function readLimit(
  kind: Rule['kind'],
  text: string,
  currency: string
): number | null {
  if (kind !== 'days') {
    const value = readMoney(text, currency);
    return value !== null && value >= 0 ? value : null;
  }
  return /^\d{1,3}$/.test(text.trim()) ? Number(text) : null;
}

/** Every rule 1 line breaks, in the company's words, with what it was. */
export function checkRules(
  line: Checked,
  rules: Rule[],
  categories: Category[],
  currency: string,
  sentDay: string
): Flag[] {
  // A correction only carries a difference, so no limit applies to it.
  if (line.correctsId) return [];
  const asks = categories.find((c) => c.id === line.categoryId)?.asks ?? null;
  const counted = asks === 'distance' || asks === 'days';
  const flags: Flag[] = [];
  for (const rule of rules) {
    if (!rule.active) continue;
    if (rule.categoryId && rule.categoryId !== line.categoryId) continue;
    let was: string | null = null;
    if (rule.kind === 'days') {
      const days = daysBetween(line.date, sentDay);
      if (days > rule.limit) was = `This was ${plural(days, 'day')}.`;
    } else {
      // Without a rate for the month there is nothing to compare yet.
      const total = line.homeAmount;
      if (total === null) continue;
      const by =
        rule.kind === 'per person'
          ? line.people
          : rule.kind === 'per night'
            ? line.nights
            : 1;
      // Compared without dividing, so no fraction of a cent decides.
      const over = total > rule.limit * Math.max(1, by);
      if (rule.kind === 'receipt over') {
        if (over && !line.receiptId && !counted)
          was = `This was ${money(total, currency, true)}, without one.`;
      } else if (over) {
        const each = Math.ceil(total / Math.max(1, by));
        was = `This was ${money(each, currency, true)}.`;
      }
    }
    if (was)
      flags.push({ ruleId: rule.id, words: ruleWords(rule, currency), was });
  }
  return flags;
}

export const unitWord = (unit: 'mi' | 'km', tenths: number) =>
  unit === 'mi' ? (tenths === 10 ? 'mile' : 'miles') : 'km';

export const distanceText = (tenths: number) =>
  tenths % 10
    ? `${Math.floor(tenths / 10)}.${tenths % 10}`
    : String(tenths / 10);

/** Reads "128" or "128.4" as tenths. */
export function readDistance(text: string): number | null {
  const match = /^(\d{1,5})(?:\.(\d))?$/.exec(text.trim().replace(',', ''));
  if (!match) return null;
  const value = Number(match[1]) * 10 + Number(match[2] ?? 0);
  return value > 0 ? value : null;
}

export { digitsOf };
