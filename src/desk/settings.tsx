import { useEffect, useRef, useState, type ReactNode } from 'react';
import { isAway, nameOf, todayIn } from '~/core/book';
import { addDays, addMonths, longDay, longMonth, monthOf } from '~/core/dates';
import { currencies, money, plainMoney, rateText, readMoney, readRate } from '~/core/money';
import { limitText, readLimit, ruleWords } from '~/core/rules';
import { type Category, type Rate, type Role, type Rule, type RuleKind } from '~/core/types';
import { petty } from '~/petty.config';
import { useDesk } from './context';
import { People } from './people';
import { cx, Field, Go, useRun } from './ui';

export const roleWords: Record<Role, string> = {
  employee: 'Employee',
  manager: 'Manager',
  bookkeeper: 'Bookkeeper',
  owner: 'Owner'
};

export function Settings() {
  const { me, place } = useDesk();
  const owner = me.role === 'owner';
  const parts: [string, string][] = [
    ['you', 'You'],
    ...(owner
      ? ([
          ['people', 'People'],
          ['rules', 'Rules'],
          ['categories', 'Categories'],
          ['company', 'Company']
        ] as [string, string][])
      : ([['rules', 'Rules']] as [string, string][])),
    ['projects', 'Projects'],
    ['rates', 'Rates']
  ];
  const part = parts.find(([id]) => id === place.search.part)?.[0] ?? 'you';
  return (
    <div className='grid gap-x-12 gap-y-6 lg:grid-cols-[200px_minmax(0,1fr)]'>
      <div>
        <h1 className='page-title mb-4'>Settings</h1>
        <nav aria-label='Settings' className='flex flex-wrap lg:grid'>
          {parts.map(([id, word]) => (
            <Go
              key={id}
              to='settings'
              search={{ part: id }}
              aria-current={id === part ? 'page' : undefined}
              className={cx(
                'inline-flex min-h-11 items-center px-3 font-semibold no-underline',
                id === part ? 'bg-[var(--print)] text-white' : 'hover:underline hover:underline-offset-4'
              )}
            >
              {word}
            </Go>
          ))}
        </nav>
      </div>
      <div className='sheet on-white min-w-0 p-5 lg:p-8'>
        {part === 'you' ? <You /> : null}
        {part === 'people' ? <People /> : null}
        {part === 'rules' ? <Rules /> : null}
        {part === 'categories' ? <Categories /> : null}
        {part === 'projects' ? <Projects /> : null}
        {part === 'rates' ? <Rates /> : null}
        {part === 'company' ? <CompanyPart /> : null}
      </div>
    </div>
  );
}

const Head = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className='mb-5 max-w-[62ch]'>
    <h2 className='part-title mb-1'>{title}</h2>
    {children ? <p>{children}</p> : null}
  </div>
);

function You() {
  const { book, me, now, live } = useDesk();
  const { run, busy } = useRun();
  const today = todayIn(book, now());
  const leads = me.role === 'manager' || me.role === 'owner';
  const away = isAway(me, today);
  const others = book.members.filter(
    (m) => m.active && m.id !== me.id && (m.role === 'manager' || m.role === 'owner')
  );
  const [until, setUntil] = useState(me.awayUntil ?? addDays(today, 7));
  const [standIn, setStandIn] = useState(me.standInId ?? others[0]?.id ?? '');
  return (
    <div className='grid gap-9'>
      <section>
        <Head title={me.name} />
        <dl className='grid max-w-[560px] grid-cols-[150px_minmax(0,1fr)] gap-y-1.5'>
          {live ? (
            <>
              <dt>Email</dt>
              <dd className='break-all'>{live.email}</dd>
            </>
          ) : null}
          <dt>Company</dt>
          <dd>{book.company.name}</dd>
          <dt>Role</dt>
          <dd>{roleWords[me.role]}</dd>
          <dt>Your claims go to</dt>
          <dd>{me.managerId ? nameOf(book, me.managerId) : 'An owner'}</dd>
        </dl>
      </section>
      {leads ? (
        <section>
          <Head title='While you’re away'>
            {away
              ? `${nameOf(book, me.standInId)} has your pile through ${longDay(me.awayUntil!)}.`
              : 'Hand your pile to someone until a day you pick. Their own claims still go to somebody else.'}
          </Head>
          {others.length ? (
            <form
              className='flex flex-wrap items-end gap-x-6 gap-y-4'
              onSubmit={(e) => {
                e.preventDefault();
                void run({ type: 'hand over', until, standInId: standIn });
              }}
            >
              <Field label='Who stands in' className='w-56'>
                <select value={standIn} onChange={(e) => setStandIn(e.target.value)}>
                  {others.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label='Through' className='w-44'>
                <input type='date' min={today} value={until} onChange={(e) => setUntil(e.target.value)} />
              </Field>
              <button className='btn btn-main' disabled={busy || !until}>
                {away ? 'Change it' : 'Hand over the pile'}
              </button>
              {away ? (
                <button type='button' className='btn' disabled={busy} onClick={() => void run({ type: 'hand over', until: null, standInId: null })}>
                  I’m back
                </button>
              ) : null}
            </form>
          ) : (
            <p className='hint'>There is no other manager or owner yet to stand in for you.</p>
          )}
        </section>
      ) : null}
      {live ? (
        <section className='grid justify-items-start gap-4'>
          {live.companies.length > 1 ? (
            <Field label='Open another company' className='w-72'>
              <select value={book.company.id} onChange={(e) => live.switchTo(e.target.value)}>
                {live.companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          <button type='button' className='btn' onClick={live.signOut}>
            Sign out
          </button>
        </section>
      ) : null}
      <p className='text-[14px]'>
        <a href='https://layerwise.app' target='_blank' rel='noopener noreferrer' className='underline-offset-[3px]'>
          Powered by Layerwise
        </a>
      </p>
    </div>
  );
}

const kindWords: Record<RuleKind, string> = {
  'per person': 'The amount for each person',
  'per night': 'The amount for each night',
  'per line': 'The whole amount',
  'receipt over': 'No receipt above this amount',
  days: 'Days until it’s sent'
};

function Rules() {
  const { book, me } = useDesk();
  const [open, setOpen] = useState<string | null>(null);
  const owner = me.role === 'owner';
  const { currency } = book.company;
  return (
    <>
      <Head title='Rules'>
        {owner
          ? 'Write each rule the way you’d say it. {limit} turns into the amount. A rule never stops anyone: it stands beside the line and asks for a reason.'
          : 'If a line breaks 1 of these, the rule stands beside it and you write why. It can still go.'}
      </Head>
      <ul className='border-t-[1.5px] border-[var(--print)]'>
        {book.rules.map((rule) =>
          open === rule.id ? (
            <li key={rule.id} className='border-b border-[var(--print)] py-4'>
              <RuleForm rule={rule} onDone={() => setOpen(null)} />
            </li>
          ) : owner || rule.active ? (
            <li key={rule.id} className='flex items-baseline justify-between gap-4 border-b border-[var(--print)] py-3'>
              <span>
                <span className={cx('text-[17px] font-semibold', !rule.active && 'text-[var(--hint)] line-through')}>
                  {ruleWords(rule, currency)}
                </span>
                <span className='block text-[14px] text-[var(--hint)]'>
                  {kindWords[rule.kind]}, {book.categories.find((c) => c.id === rule.categoryId)?.name ?? 'every line'}
                  {rule.active ? '' : ', off'}
                </span>
              </span>
              {owner ? (
                <button type='button' className='words' onClick={() => setOpen(rule.id)}>
                  Change
                </button>
              ) : null}
            </li>
          ) : null
        )}
      </ul>
      {owner ? (
        open === 'new' ? (
          <div className='pt-5'>
            <RuleForm onDone={() => setOpen(null)} />
          </div>
        ) : (
          <button type='button' className='btn mt-5' onClick={() => setOpen('new')}>
            Add a rule
          </button>
        )
      ) : null}
    </>
  );
}

function RuleForm({ rule, onDone }: { rule?: Rule; onDone: () => void }) {
  const { book } = useDesk();
  const { run, busy } = useRun();
  const { currency } = book.company;
  const id = useRef(rule?.id ?? crypto.randomUUID());
  const [words, setWords] = useState(rule?.words ?? '');
  const [kind, setKind] = useState<RuleKind>(rule?.kind ?? 'per line');
  const [categoryId, setCategory] = useState(rule?.categoryId ?? '');
  const [limit, setLimit] = useState(rule ? limitText(rule, currency) : '');
  const [active, setActive] = useState(rule?.active ?? true);
  const value = readLimit(kind, limit, currency);
  return (
    <form
      className='grid max-w-[620px] gap-4'
      onSubmit={async (e) => {
        e.preventDefault();
        if (value === null) return;
        const outcome = await run({
          type: 'save rule',
          id: id.current,
          words,
          kind,
          categoryId: categoryId || null,
          limit: value,
          active
        });
        if (outcome.ok) onDone();
      }}
    >
      <Field
        label='The rule, in your words'
        hint={
          words && value !== null
            ? `People read: ${ruleWords({ words, kind, limit: value }, currency)}`
            : 'Write {limit} where the amount goes.'
        }
      >
        <input autoFocus value={words} maxLength={160} placeholder='Dinner is up to {limit} a person.' onChange={(e) => setWords(e.target.value)} />
      </Field>
      <div className='grid gap-4 sm:grid-cols-3'>
        <Field label='What is checked'>
          <select value={kind} onChange={(e) => setKind(e.target.value as RuleKind)}>
            {Object.entries(kindWords).map(([k, w]) => (
              <option key={k} value={k}>
                {w}
              </option>
            ))}
          </select>
        </Field>
        <Field label={kind === 'days' ? 'Limit in days' : `Limit in ${currency}`}>
          <input inputMode='decimal' className='sum' value={limit} onChange={(e) => setLimit(e.target.value)} />
        </Field>
        <Field label='For'>
          <select value={categoryId} onChange={(e) => setCategory(e.target.value)}>
            <option value=''>Every line</option>
            {book.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <label className='check'>
        <input type='checkbox' checked={active} onChange={(e) => setActive(e.target.checked)} />
        This rule is on
      </label>
      <Buttons busy={busy} ready={!!words.trim() && value !== null} onCancel={onDone} />
    </form>
  );
}

const Buttons = ({ busy, ready, onCancel }: { busy: boolean; ready: boolean; onCancel: () => void }) => (
  <div className='flex gap-2'>
    <button className='btn btn-main' disabled={busy || !ready}>
      {busy ? 'Saving…' : 'Save'}
    </button>
    <button type='button' className='btn' onClick={onCancel}>
      Cancel
    </button>
  </div>
);

function Categories() {
  const { book } = useDesk();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <Head title='Categories'>The account code fills itself in on every new line. The bookkeeper can still change it.</Head>
      <ul className='border-t-[1.5px] border-[var(--print)]'>
        {book.categories.map((c) =>
          open === c.id ? (
            <li key={c.id} className='border-b border-[var(--print)] py-4'>
              <CategoryForm category={c} onDone={() => setOpen(null)} />
            </li>
          ) : (
            <li key={c.id} className='grid grid-cols-[minmax(0,1fr)_64px_auto] items-baseline gap-4 border-b border-[var(--print)] py-2.5'>
              <span className={cx('font-semibold', !c.active && 'text-[var(--hint)] line-through')}>{c.name}</span>
              <span className='sum font-normal'>{c.account}</span>
              <button type='button' className='words' onClick={() => setOpen(c.id)}>
                Change
              </button>
            </li>
          )
        )}
      </ul>
      {open === 'new' ? (
        <div className='pt-5'>
          <CategoryForm onDone={() => setOpen(null)} />
        </div>
      ) : (
        <button type='button' className='btn mt-5' onClick={() => setOpen('new')}>
          Add a category
        </button>
      )}
    </>
  );
}

function CategoryForm({ category, onDone }: { category?: Category; onDone: () => void }) {
  const { run, busy } = useRun();
  const id = useRef(category?.id ?? crypto.randomUUID());
  const [name, setName] = useState(category?.name ?? '');
  const [account, setAccount] = useState(category?.account ?? '');
  const [asks, setAsks] = useState<string>(category?.asks ?? '');
  const [active, setActive] = useState(category?.active ?? true);
  return (
    <form
      className='grid max-w-[620px] gap-4'
      onSubmit={async (e) => {
        e.preventDefault();
        const outcome = await run({
          type: 'save category',
          id: id.current,
          name,
          account,
          asks: (asks || null) as Category['asks'],
          active
        });
        if (outcome.ok) onDone();
      }}
    >
      <div className='grid gap-4 sm:grid-cols-[2fr_1fr_1.4fr]'>
        <Field label='Name'>
          <input autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label='Account code'>
          <input className='sum' value={account} maxLength={24} onChange={(e) => setAccount(e.target.value)} />
        </Field>
        {category ? null : (
          <Field label='Also ask for'>
            <select value={asks} onChange={(e) => setAsks(e.target.value)}>
              <option value=''>Nothing else</option>
              <option value='people'>People</option>
              <option value='nights'>Nights</option>
            </select>
          </Field>
        )}
      </div>
      <label className='check'>
        <input type='checkbox' checked={active} onChange={(e) => setActive(e.target.checked)} />
        People can pick it
      </label>
      <Buttons busy={busy} ready={!!name.trim()} onCancel={onDone} />
    </form>
  );
}

function Projects() {
  const { book, me } = useDesk();
  const { run, busy } = useRun();
  const [name, setName] = useState('');
  const can = me.role !== 'employee';
  return (
    <>
      <Head title='Projects'>
        {can ? 'What the money is for. Finished projects can be closed, and their lines stay.' : 'What your lines can be for.'}
      </Head>
      <ul className='border-t-[1.5px] border-[var(--print)]'>
        {book.projects.map((p) => (
          <li key={p.id} className='flex items-baseline justify-between gap-4 border-b border-[var(--print)] py-2.5'>
            <span className={cx('font-semibold', !p.active && 'text-[var(--hint)] line-through')}>{p.name}</span>
            {can ? (
              <button type='button' className='words' disabled={busy} onClick={() => void run({ type: 'save project', id: p.id, name: p.name, active: !p.active })}>
                {p.active ? 'Close' : 'Open again'}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {can ? (
        <form
          className='mt-5 flex max-w-[520px] items-end gap-4'
          onSubmit={async (e) => {
            e.preventDefault();
            const outcome = await run({ type: 'save project', id: crypto.randomUUID(), name, active: true });
            if (outcome.ok) setName('');
          }}
        >
          <Field label='New project' className='flex-1'>
            <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          </Field>
          <button className='btn' disabled={busy || !name.trim()}>
            Add
          </button>
        </form>
      ) : null}
    </>
  );
}

/** 1 rate, typed by a person. Nothing is looked up anywhere. */
export function RateForm({ kind, code: fixed, month: fixedMonth }: { kind: Rate['kind']; code?: string; month?: string }) {
  const { book, now } = useDesk();
  const { run, busy } = useRun();
  const today = todayIn(book, now());
  const home = book.company.currency;
  const [code, setCode] = useState(fixed ?? Object.keys(currencies).find((c) => c !== home)!);
  const [month, setMonth] = useState(fixedMonth ?? monthOf(today));
  const [from, setFrom] = useState(today);
  const [text, setText] = useState('');
  const micros = readRate(text);
  const months = Array.from({ length: 14 }, (_, i) => monthOf(addMonths(today, -i)));
  if (fixedMonth && !months.includes(fixedMonth)) months.push(fixedMonth);
  return (
    <form
      className='flex flex-wrap items-end gap-x-5 gap-y-3'
      onSubmit={async (e) => {
        e.preventDefault();
        if (!micros) return;
        const outcome = await run({
          type: 'set rate',
          id: crypto.randomUUID(),
          kind,
          code: kind === 'currency' ? code : '',
          from: kind === 'currency' ? `${month}-01` : from,
          micros
        });
        if (outcome.ok) setText('');
      }}
    >
      {kind === 'currency' ? (
        <>
          {fixed ? null : (
            <Field label='Currency' className='w-28'>
              <select value={code} onChange={(e) => setCode(e.target.value)}>
                {Object.keys(currencies).filter((c) => c !== home).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
          )}
          {fixedMonth ? null : (
            <Field label='Month' className='w-44'>
              <select value={month} onChange={(e) => setMonth(e.target.value)}>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {longMonth(m)}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </>
      ) : (
        <Field label='Starts on' className='w-44'>
          <input type='date' value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
      )}
      <Field
        label={
          kind === 'currency'
            ? `1 ${code} in ${home}`
            : kind === 'mileage'
              ? `${home} per ${book.company.distanceUnit === 'mi' ? 'mile' : 'km'}`
              : `${home} per day`
        }
        className='w-32'
      >
        <input inputMode='decimal' className='sum' placeholder={kind === 'currency' ? '0.7312' : kind === 'mileage' ? '0.725' : '38'} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <button className='btn' disabled={busy || !micros}>
        Save the rate
      </button>
    </form>
  );
}

function Rates() {
  const { book, me } = useDesk();
  const keeps = me.role === 'bookkeeper' || me.role === 'owner';
  const list = (kind: Rate['kind']) =>
    book.rates.filter((r) => r.kind === kind).sort((a, b) => b.from.localeCompare(a.from) || b.at - a.at);
  const section = (kind: Rate['kind'], title: string, words: string) => (
    <section>
      <Head title={title}>{words}</Head>
      {list(kind).length ? (
        <table className='ledger mb-4 max-w-[620px]'>
          <thead>
            <tr>
              <th>{kind === 'currency' ? 'Month' : 'From'}</th>
              <th className='num'>Rate</th>
              <th>Typed by</th>
            </tr>
          </thead>
          <tbody>
            {list(kind).map((r) => (
              <tr key={r.id}>
                <td className='!py-2'>{kind === 'currency' ? `${longMonth(r.from)}, ${r.code}` : longDay(r.from)}</td>
                <td className='num sum !py-2'>{rateText(r.micros)}</td>
                <td className='!py-2'>{nameOf(book, r.typedBy)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className='hint mb-4'>None yet.</p>
      )}
      {keeps ? <RateForm kind={kind} /> : null}
    </section>
  );
  return (
    <div className='grid gap-10'>
      {petty.parts.mileage
        ? section('mileage', 'Mileage', 'Each drive uses the rate of its own date. A new rate never changes a drive that was already saved.')
        : null}
      {petty.parts.allowances ? section('allowance', 'Daily allowance', 'For each day away, by the first day.') : null}
      {petty.parts.foreignCurrencies
        ? section('currency', 'Other currencies', 'The bookkeeper types 1 rate for each month. Petty Cash doesn’t look rates up.')
        : null}
    </div>
  );
}

function CompanyPart() {
  const { book } = useDesk();
  const { run, busy } = useRun();
  const { company } = book;
  const [name, setName] = useState(company.name);
  const [limit, setLimit] = useState(plainMoney(company.ownerLimit, company.currency));
  const [timeZone, setZone] = useState(company.timeZone);
  const [zones, setZones] = useState([company.timeZone]);
  useEffect(() => setZones(Intl.supportedValuesOf('timeZone')), []);
  const amount = readMoney(limit, company.currency);
  return (
    <form
      className='grid max-w-[520px] gap-5'
      onSubmit={(e) => {
        e.preventDefault();
        if (amount !== null) void run({ type: 'save company', name, ownerLimit: amount, timeZone });
      }}
    >
      <Head title='Company' />
      <Field label='Name'>
        <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field
        label={`Claims above this need the owner as well, in ${company.currency}`}
        hint={amount === null ? 'Type an amount, like 500.' : `A claim of more than ${money(amount, company.currency, true)} goes to the manager, then to an owner, then to the bookkeeper.`}
      >
        <input inputMode='decimal' className='sum' value={limit} onChange={(e) => setLimit(e.target.value)} />
      </Field>
      <Field label='Time zone'>
        <select value={timeZone} onChange={(e) => setZone(e.target.value)}>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
      </Field>
      <p className='hint'>The company counts in {currencies[company.currency]?.name}s.</p>
      <button className='btn btn-main justify-self-start' disabled={busy || !name.trim() || amount === null}>
        Save
      </button>
    </form>
  );
}

