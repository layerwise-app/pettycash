import { and, count, eq, ne, sql } from 'drizzle-orm';
import { dayAt, longDay } from '~/core/dates';
import { money } from '~/core/money';
import { emails } from '~/db/schema';
import type { SendEmailInput, SendEmailResult } from '~/lib/email';
import { petty } from '~/petty.config';
import type { Db } from './store';

export type Mailer = {
  db: Db;
  now: number;
  origin: string;
  send: (input: SendEmailInput) => Promise<SendEmailResult>;
};

/** What the page says about an email after the action itself is saved. */
export type EmailOutcome = 'sent' | 'failed' | 'limit' | 'already' | null;

/**
 * Takes 1 of today's places in a single statement, so 2 requests at once
 * can't both take the last one. `once` allows an email a single time.
 */
export async function takePlace(
  db: Db,
  now: number,
  kind: string,
  once: string | null = null
): Promise<{ id: string } | 'limit' | 'already'> {
  const day = dayAt(now, 'UTC');
  const id = crypto.randomUUID();
  await db.run(sql`insert or ignore into ${emails} (id, day, kind, once, status, at)
    select ${id}, ${day}, ${kind}, ${once}, 'counted', ${now}
    where (select count(*) from ${emails} where day = ${day}) < ${petty.limits.emailsPerDay}`);
  const [mine] = await db
    .select({ id: emails.id })
    .from(emails)
    .where(eq(emails.id, id));
  if (mine) return mine;
  if (!once) return 'limit';
  const [before] = await db
    .select({ n: count() })
    .from(emails)
    .where(and(eq(emails.once, once), ne(emails.id, id)));
  return before?.n ? 'already' : 'limit';
}

export const markEmail = (db: Db, id: string, status: 'sent' | 'failed') =>
  db.update(emails).set({ status }).where(eq(emails.id, id));

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

type Letter = {
  sheet: 'white' | 'yellow' | 'pink';
  subject: string;
  title: string;
  /** Printed lines, then the 1 thing a person wrote, in blue. */
  lines: string[];
  quote?: { from: string; text: string };
  link: { label: string; path: string };
  foot?: string;
};

function render(letter: Letter, origin: string) {
  const { colors } = petty;
  const href = new URL(letter.link.path, origin).toString();
  const font = "font-family:'Libre Franklin',Arial,sans-serif";
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:${colors.desk};padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:${colors[letter.sheet]};border:1px solid ${colors.print}">
<tr><td style="${font};font-size:13px;font-weight:700;color:${colors.print};padding:14px 24px;border-bottom:2px dotted ${colors.print}">${escape(petty.name)}</td></tr>
<tr><td style="padding:24px">
<h1 style="font-family:'Hepta Slab',Rockwell,Georgia,serif;font-size:24px;line-height:1.25;margin:0 0 16px;color:${colors.print}">${escape(letter.title)}</h1>
${letter.lines.map((line) => `<p style="${font};font-size:16px;line-height:1.5;margin:0 0 12px;color:${colors.print}">${escape(line)}</p>`).join('\n')}
${letter.quote ? `<p style="${font};font-size:16px;line-height:1.5;margin:0 0 12px;padding:12px 0;border-top:1px solid ${colors.print};border-bottom:1px solid ${colors.print};color:${colors.pen}">${escape(letter.quote.text)}<br><span style="font-size:13px;color:${colors.hint}">${escape(letter.quote.from)}</span></p>` : ''}
<p style="margin:20px 0 4px"><a href="${escape(href)}" style="${font};display:inline-block;background:${colors.print};color:#ffffff;font-size:16px;font-weight:700;text-decoration:none;padding:13px 20px">${escape(letter.link.label)}</a></p>
${letter.foot ? `<p style="${font};font-size:13px;line-height:1.5;margin:16px 0 0;color:${colors.hint}">${escape(letter.foot)}</p>` : ''}
</td></tr></table></td></tr></table></body></html>`;
  const text = [
    letter.title,
    '',
    ...letter.lines,
    ...(letter.quote
      ? ['', `${letter.quote.from}: ${letter.quote.text}`]
      : []),
    '',
    `${letter.link.label}: ${href}`,
    ...(letter.foot ? ['', letter.foot] : [])
  ].join('\n');
  return { subject: letter.subject, html, text };
}

async function deliver(
  mailer: Mailer,
  kind: string,
  to: string,
  letter: Letter,
  once: string | null = null
): Promise<EmailOutcome> {
  try {
    const place = await takePlace(mailer.db, mailer.now, kind, once);
    if (typeof place === 'string') return place;
    const { error } = await mailer
      .send({ to, ...render(letter, mailer.origin) })
      .catch((cause: unknown) => ({
        error: { code: 'send_failed', message: String(cause) }
      }));
    if (error) console.warn(`[email] ${kind}: ${error.code} ${error.message}`);
    await markEmail(mailer.db, place.id, error ? 'failed' : 'sent');
    return error ? 'failed' : 'sent';
  } catch (cause) {
    // The action is already saved. An email never undoes it.
    console.warn(`[email] ${kind}: ${String(cause)}`);
    return 'failed';
  }
}

export const sendInvitation = (
  mailer: Mailer,
  to: string,
  data: { company: string; from: string; role: string; token: string; until: string }
) =>
  deliver(mailer, 'invitation', to, {
    sheet: 'white',
    subject: `${data.from} invited you to ${data.company} on ${petty.name}`,
    title: `Join ${data.company}`,
    lines: [
      `${data.from} added you as ${/^[aeio]/.test(data.role) ? 'an' : 'a'} ${data.role}.`,
      'You photograph a receipt, type 4 things, and send it. Then you see who has it until the money comes back.'
    ],
    link: { label: 'Join the company', path: `/join/${data.token}` },
    foot: `The link works once and stops on ${longDay(data.until)}.`
  });

export const sendReturned = (
  mailer: Mailer,
  to: string,
  data: { from: string; reason: string; shop: string; amount: string; no: number; claimId: string }
) =>
  deliver(mailer, 'returned', to, {
    sheet: 'white',
    subject: `1 line of claim ${data.no} is back with you`,
    title: `${data.shop}, ${data.amount}`,
    lines: [
      `${data.from} sent back 1 line of claim ${data.no}. The other lines go on without it.`
    ],
    quote: { from: data.from, text: data.reason },
    link: { label: 'Fix the line', path: `/dashboard/claim/${data.claimId}` }
  });

export const sendPaid = (
  mailer: Mailer,
  to: string,
  data: { total: number; currency: string; lines: number; paidOn: string; company: string }
) =>
  deliver(mailer, 'paid', to, {
    sheet: 'pink',
    subject: `${money(data.total, data.currency)} paid back on ${longDay(data.paidOn)}`,
    title: `${money(data.total, data.currency)} is on its way back to you`,
    lines: [
      `${data.company} paid ${data.lines === 1 ? '1 line' : `${data.lines} lines`} on ${longDay(data.paidOn)}.`,
      `${petty.name} only keeps the record. The payment itself comes from your company, the way it always does.`
    ],
    link: { label: 'See what was paid', path: '/dashboard/lines?only=paid' }
  });

/** At most 1 a day for each manager, however many claims arrive. */
export const sendArrived = (
  mailer: Mailer,
  to: string,
  data: { memberId: string; from: string; total: string; day: string }
) =>
  deliver(
    mailer,
    'arrived',
    to,
    {
      sheet: 'yellow',
      subject: `${data.from} sent you a claim`,
      title: `A claim from ${data.from}: ${data.total}`,
      lines: ['The yellow sheet is with you now.'],
      link: { label: 'Open your pile', path: '/dashboard/pile' },
      foot: 'This is the only email about new claims today. Anything else that arrives waits in your pile.'
    },
    `arrived:${data.memberId}:${data.day}`
  );
