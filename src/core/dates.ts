/** Days are "2026-05-14". Moments are milliseconds. The company has 1 clock. */
const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

export function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(+date) && date.toISOString().slice(0, 10) === text;
}

/** "May 14, 2026" */
export function longDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return `${months[month! - 1]} ${date}, ${year}`;
}

/** "May 14" */
export function shortDay(day: string): string {
  const [, month, date] = day.split('-').map(Number);
  return `${months[month! - 1]!.slice(0, 3)} ${date}`;
}

/** "May 2026", from a day or a month */
export function longMonth(day: string): string {
  const [year, month] = day.split('-').map(Number);
  return `${months[month! - 1]} ${year}`;
}

export const monthOf = (day: string) => day.slice(0, 7);

export function dayAt(moment: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(moment);
}

export function clockAt(moment: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit'
  })
    .format(moment)
    .replace(/\u202f/g, ' ');
}

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export const addDays = (day: string, days: number) =>
  new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);

export function addMonths(day: string, count: number): string {
  const [year, month] = day.split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1 + count, 1))
    .toISOString()
    .slice(0, 10);
}

/** "today at 9:41 AM", "yesterday", "May 14" (with a year when it differs) */
export function since(moment: number, now: number, timeZone: string): string {
  const day = dayAt(moment, timeZone);
  const today = dayAt(now, timeZone);
  const days = daysBetween(day, today);
  if (days <= 0) return `today at ${clockAt(moment, timeZone)}`;
  if (days === 1) return 'yesterday';
  return day.slice(0, 4) === today.slice(0, 4) ? shortDay(day) : longDay(day);
}

export function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
