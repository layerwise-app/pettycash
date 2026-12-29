import { useCallback, useEffect, useState } from 'react';
import { nameOf } from '~/core/book';
import { dayAt, longDay } from '~/core/dates';
import { roles, type Member, type Role } from '~/core/types';
import { cancelInvite, getInvitations, invitePerson } from '~/lib/petty.functions';
import type { InvitationRow } from '~/server/service';
import { useDesk } from './context';
import { roleWords } from './settings';
import { cx, Field, useRun } from './ui';

/** Who is in the company, what they may do, and who they send claims to. */
export function People() {
  const { book, live } = useDesk();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className='grid gap-10'>
      <section>
        <h2 className='part-title mb-1'>People</h2>
        <p className='mb-5 max-w-[62ch]'>
          Employees see their own claims. Managers also see their people’s. Bookkeepers see everything a manager has
          approved. Owners see everything. Nobody decides on their own claim.
        </p>
        <ul className='border-t-[1.5px] border-[var(--print)]'>
          {book.members.map((m) => (
            <li key={m.id} className='border-b border-[var(--print)] py-2.5'>
              {open === m.id ? (
                <MemberForm member={m} onDone={() => setOpen(null)} />
              ) : (
                <div className='flex items-baseline justify-between gap-4'>
                  <span className='min-w-0'>
                    <b className={cx('font-[650]', !m.active && 'text-[var(--hint)] line-through')}>{m.name}</b>
                    <span className='block break-words text-[14.5px]'>
                      {m.active ? roleWords[m.role] : 'No access'}
                      {m.managerId ? `, sends claims to ${nameOf(book, m.managerId)}` : ''}
                      {m.email ? `, ${m.email}` : ''}
                    </span>
                  </span>
                  <button type='button' className='words' onClick={() => setOpen(m.id)}>
                    Change
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
      {live ? <Invitations /> : null}
    </div>
  );
}

const leaders = (members: Member[], not?: string) =>
  members.filter((m) => m.active && m.id !== not && (m.role === 'manager' || m.role === 'owner'));

function MemberForm({ member, onDone }: { member: Member; onDone: () => void }) {
  const { book } = useDesk();
  const { run, busy } = useRun();
  const [role, setRole] = useState<Role>(member.role);
  const [managerId, setManager] = useState(member.managerId ?? '');
  const [active, setActive] = useState(member.active);
  return (
    <form
      className='grid gap-4 py-2'
      onSubmit={async (e) => {
        e.preventDefault();
        const outcome = await run({ type: 'save member', memberId: member.id, role, managerId: managerId || null, active });
        if (outcome.ok) onDone();
      }}
    >
      <b className='font-[650]'>{member.name}</b>
      <div className='grid max-w-[560px] gap-4 sm:grid-cols-2'>
        <Field label='Role'>
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {roles.map((r) => (
              <option key={r} value={r}>
                {roleWords[r]}
              </option>
            ))}
          </select>
        </Field>
        <Field label='Sends claims to'>
          <select value={managerId} onChange={(e) => setManager(e.target.value)}>
            <option value=''>An owner</option>
            {leaders(book.members, member.id).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <label className='check'>
        <input type='checkbox' checked={active} onChange={(e) => setActive(e.target.checked)} />
        Can open the company
      </label>
      <div className='flex gap-2'>
        <button className='btn btn-main' disabled={busy}>
          Save
        </button>
        <button type='button' className='btn' onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Invitations() {
  const { book, say, now, live } = useDesk();
  const companyId = book.company.id;
  const [list, setList] = useState<InvitationRow[] | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('employee');
  const [managerId, setManager] = useState('');
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);
  const load = useCallback(async () => {
    const found = await getInvitations({ data: { companyId } });
    setList(found.ok ? found.value : []);
  }, [companyId]);
  useEffect(() => void load(), [load]);
  const open = (list ?? []).filter((i) => !i.usedAt && !i.canceledAt);
  return (
    <section>
      <h2 className='part-title mb-1'>Invite someone</h2>
      <p className='mb-4'>The link works once and stops after 7 days.</p>
      {live?.verified ? null : (
        <p className='rule wrong mb-4'>Confirm your own email address first. Then you can invite people.</p>
      )}
      <form
        className='grid max-w-[720px] items-end gap-4 sm:grid-cols-[1.6fr_1fr_1.2fr_auto]'
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            const done = await invitePerson({ data: { companyId, email, role, managerId: managerId || null } });
            if (!done.ok) return say(done.message, true);
            const { value } = done;
            setLink({ email, url: value.link });
            say(value.email === 'sent' ? value.said : `${value.said} The email didn’t go out, so pass on the link yourself.`);
            setEmail('');
            await load();
          } catch {
            say('No connection. The invitation wasn’t saved.', true);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label='Email'>
          <input type='email' required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label='Role'>
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {roles.map((r) => (
              <option key={r} value={r}>
                {roleWords[r]}
              </option>
            ))}
          </select>
        </Field>
        <Field label='Sends claims to'>
          <select value={managerId} onChange={(e) => setManager(e.target.value)}>
            <option value=''>An owner</option>
            {leaders(book.members).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
        <button className='btn btn-main' disabled={busy || !email || !live?.verified}>
          {busy ? 'Sending…' : 'Invite'}
        </button>
      </form>
      {link ? (
        <div className='mt-4 border-[1.5px] border-[var(--print)] p-4'>
          <p className='mb-1'>The link for {link.email}. It shows here only once.</p>
          <p className='pen break-all'>{link.url}</p>
          <button
            type='button'
            className='words'
            onClick={() => void navigator.clipboard.writeText(link.url).then(() => say('The link is copied.'))}
          >
            Copy the link
          </button>
        </div>
      ) : null}
      {list === null ? (
        <p className='hint mt-4'>Getting the open invitations…</p>
      ) : open.length ? (
        <ul className='mt-5 border-t-[1.5px] border-[var(--print)]'>
          {open.map((i) => (
            <li key={i.id} className='flex items-baseline justify-between gap-4 border-b border-[var(--print)] py-2.5'>
              <span className='min-w-0 break-words'>
                <b className='font-[650]'>{i.email}</b>, {roleWords[i.role].toLowerCase()}
                <span className={cx('block text-[14px]', i.expiresAt < now() && 'wrong')}>
                  {i.expiresAt < now() ? 'Expired' : `Open until ${longDay(dayAt(i.expiresAt, book.company.timeZone))}`}
                </span>
              </span>
              <button
                type='button'
                className='words'
                onClick={async () => {
                  const done = await cancelInvite({ data: { companyId, id: i.id } });
                  say(done.ok ? `The invitation for ${i.email} is canceled.` : done.message, !done.ok);
                  await load();
                }}
              >
                Cancel it
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
