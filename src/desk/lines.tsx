import { useEffect, useState } from 'react';
import { nameOf, sheetOf } from '~/core/book';
import { longMonth, monthOf, shortDay } from '~/core/dates';
import { add, money } from '~/core/money';
import { selectLines, type Filters } from '~/core/reports';
import { plural } from '~/core/text';
import type { Sheet } from '~/core/types';
import { useDesk } from './context';
import { stepWords } from './sheets';
import { cx, Field, Go, Swatch } from './ui';

export const onlyWords: Record<NonNullable<Filters['only']>, string> = {
  approved: 'Approved',
  sent: 'Sent',
  flagged: 'Breaks a rule',
  doubles: 'Looks like a double',
  returned: 'Sent back',
  paid: 'Paid back'
};
const sheets: [Sheet, string][] = [
  ['white', 'White: with the person'],
  ['yellow', 'Yellow: with a manager'],
  ['pink', 'Pink: with the bookkeeper']
];

/** Filters live in the address, so a list can be sent to someone. */
export function readFilters(search: Record<string, string>): Filters {
  return {
    person: search.person,
    project: search.project,
    category: search.category,
    month: search.month,
    sheet: sheets.some(([s]) => s === search.sheet) ? (search.sheet as Sheet) : undefined,
    only: search.only && search.only in onlyWords ? (search.only as Filters['only']) : undefined,
    text: search.text
  };
}

export function Lines() {
  const { book, me, place, go, all, showAll, mode } = useDesk();
  const filters = readFilters(place.search);
  const parts = selectLines(book, filters);
  const { currency } = book.company;
  const [text, setText] = useState(filters.text ?? '');
  const [shown, setShown] = useState(60);
  const key = JSON.stringify(filters);
  useEffect(() => setShown(60), [key]);
  useEffect(() => {
    if ((filters.text ?? '') === text) return;
    const timer = setTimeout(
      () => go('lines', { search: { ...place.search, text: text || undefined }, replace: true }),
      250
    );
    return () => clearTimeout(timer);
  }, [text, filters.text, go, place.search]);
  const set = (name: string, value: string) =>
    go('lines', { search: { ...place.search, [name]: value || undefined }, replace: true });
  const people = book.members.filter((m) => book.expenses.some((e) => e.memberId === m.id));
  const months = [...new Set(book.expenses.map((e) => monthOf(e.date)))].sort().reverse();
  const active = Object.entries(filters).filter(([, v]) => v).length;
  const total = add(parts.map((p) => p.home ?? 0));
  const unpriced = parts.filter((p) => p.home === null).length;

  const pick = (label: string, name: string, options: [string, string][]) => (
    <Field label={label}>
      <select value={place.search[name] ?? ''} onChange={(e) => set(name, e.target.value)}>
        <option value=''>All</option>
        {options.map(([id, word]) => (
          <option key={id} value={id}>
            {word}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    <div>
      <h1 className='page-title mb-4'>Lines</h1>
      <details className='mb-5 lg:hidden'>
        <summary className='min-h-11 cursor-pointer py-2 font-semibold underline underline-offset-[3px]'>
          {active ? `${plural(active, 'filter')} on` : 'Filter'}
        </summary>
        <div className='grid grid-cols-2 gap-x-5 gap-y-3 pt-2'>{filterFields()}</div>
      </details>
      <div className='mb-5 hidden gap-5 lg:grid lg:grid-cols-7'>{filterFields()}</div>

      <div className='flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 pb-2'>
        <p aria-live='polite'>
          {plural(parts.length, 'line')}
          {active ? (
            <button type='button' className='words ml-4' onClick={() => { setText(''); go('lines', { replace: true }); }}>
              Clear the filters
            </button>
          ) : null}
        </p>
        <p>
          Together <span className='sum text-[22px]'>{money(total, currency)}</span>
          {unpriced ? <span className='hint'> without {unpriced} in a currency that has no rate yet</span> : null}
        </p>
      </div>
      {parts.length ? (
        <div className='sheet on-white px-4 lg:px-5'>
          <table className='ledger ledger-stack'>
            <thead>
              <tr>
                <th className='w-[70px] pt-4'>Date</th>
                <th>Shop and what for</th>
                <th>Person</th>
                <th>Category</th>
                <th>Where it is</th>
                <th className='num'>Amount</th>
              </tr>
            </thead>
            <tbody>
              {parts.slice(0, shown).map(({ line, amount, home }) => (
                <tr key={line.id}>
                  <td className='order-3 whitespace-nowrap text-[14px] lg:order-none'>{shortDay(line.date)}</td>
                  <td className='order-1 lg:order-none'>
                    {line.claimId ? (
                      <Go to='claim' id={line.claimId} search={{ line: line.id }} className='font-[650] underline-offset-[3px] hover:decoration-2'>
                        {line.shop}
                      </Go>
                    ) : (
                      <Go to='sheet' className='font-[650] underline-offset-[3px] hover:decoration-2'>
                        {line.shop}
                      </Go>
                    )}
                    <span className='pen block text-[15px]'>{line.purpose}</span>
                    {line.flags.length ? <span className='wrong block text-[14px]'>{line.flags[0]!.words}</span> : null}
                  </td>
                  <td className={cx('order-5 text-[15px] lg:order-none', me.role === 'employee' && 'max-lg:!hidden')}>
                    {nameOf(book, line.memberId)}
                  </td>
                  <td className='text-[15px] max-lg:!hidden'>
                    {book.categories.find((c) => c.id === line.categoryId)?.name}
                  </td>
                  <td className='order-4 text-right text-[14.5px] lg:order-none lg:text-left'>
                    <span className='inline-flex items-center gap-2'>
                      <Swatch sheet={sheetOf(line.step)} />
                      {stepWords[line.step]}
                    </span>
                  </td>
                  <td className='num order-2 lg:order-none'>
                    <span className='sum'>{home === null ? money(amount, line.currency) : money(home, currency)}</span>
                    {line.currency !== currency && home !== null ? (
                      <span className='block text-[13px]'>{money(amount, line.currency)}</span>
                    ) : null}
                    {amount !== line.amount ? (
                      <span className='block text-[13px]'>of {money(line.amount, line.currency)}</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className='border-[1.5px] border-dashed border-[var(--print)] px-6 py-10'>
          <h2 className='part-title mb-1'>{active ? 'No line fits these filters' : 'No lines yet'}</h2>
          <p>
            {active
              ? 'Clear 1 of them and look again.'
              : me.role === 'bookkeeper'
                ? 'Lines show up here once a manager has approved them.'
                : 'Lines show up here once somebody adds a receipt.'}
          </p>
        </div>
      )}
      <div className='mt-4 flex flex-wrap items-center gap-4'>
        {parts.length > shown ? (
          <button type='button' className='btn' onClick={() => setShown(shown + 120)}>
            Show {Math.min(120, parts.length - shown)} more
          </button>
        ) : null}
        {mode === 'live' && !all ? (
          <button type='button' className='words' onClick={showAll}>
            Also show paid lines older than 13 months
          </button>
        ) : null}
      </div>
    </div>
  );

  function filterFields() {
    return (
      <>
        <Field label='Find' className='max-lg:col-span-2'>
          <input type='search' value={text} placeholder='Shop, words, person' onChange={(e) => setText(e.target.value)} />
        </Field>
        {people.length > 1 ? pick('Person', 'person', people.map((m) => [m.id, m.name])) : null}
        {pick('Project', 'project', book.projects.map((p) => [p.id, p.name]))}
        {pick('Category', 'category', book.categories.map((c) => [c.id, c.name]))}
        {pick('Month', 'month', months.map((m) => [m, longMonth(m)]))}
        {pick('Sheet', 'sheet', sheets)}
        {pick('Only', 'only', Object.entries(onlyWords))}
      </>
    );
  }
}

