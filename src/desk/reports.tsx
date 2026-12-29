import { useDesk } from './context';
import { readFilters } from './lines';
import { longMonth, monthOf } from '~/core/dates';
import { money } from '~/core/money';
import { report, type Filters, type ReportBy } from '~/core/reports';
import { plural } from '~/core/text';
import { cx, Field, Go } from './ui';

const tables: [ReportBy, string][] = [
  ['project', 'Project'],
  ['category', 'Category'],
  ['person', 'Person'],
  ['month', 'Month']
];

const toSearch = (filters: Filters) =>
  Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) as Record<string, string>;

/** Honest tables. Every number is a link to exactly the lines behind it. */
export function Reports() {
  const { book, me, place, go } = useDesk();
  const by = tables.find(([id]) => id === place.search.by)?.[0] ?? 'project';
  const { currency } = book.company;
  const only = place.search.only === 'sent' ? 'sent' : 'approved';
  const base: Filters = { ...readFilters(place.search), only, sheet: undefined, text: undefined };
  const result = report(book, by, base);
  const most = Math.max(1, ...result.rows.map((r) => Math.abs(r.total)));
  const months = [...new Set(book.expenses.map((e) => monthOf(e.date)))].sort().reverse();
  const set = (patch: Record<string, string | undefined>) =>
    go('reports', { search: { ...place.search, ...patch }, replace: true });
  const whose =
    me.role === 'employee' ? 'your own lines' : me.role === 'manager' ? 'your lines and your people’s' : 'the whole company';
  return (
    <div>
      <h1 className='page-title mb-1'>Reports</h1>
      <p className='mb-5'>Covers {whose}. Every number opens its lines.</p>
      <div className='mb-5 flex flex-wrap items-end gap-x-8 gap-y-3'>
        <div role='group' aria-label='Report by' className='flex border-[1.5px] max-sm:w-full border-[var(--print)]'>
          {tables.map(([id, word], i) => (
            <button
              key={id}
              type='button'
              aria-pressed={id === by}
              className={cx(
                'min-h-11 px-4 font-semibold max-sm:flex-auto max-sm:px-2',
                i > 0 && 'border-l-[1.5px] border-[var(--print)]',
                id === by ? 'bg-[var(--print)] text-white' : 'on-white hover:underline hover:underline-offset-4'
              )}
              onClick={() => set({ by: id })}
            >
              {word}
            </button>
          ))}
        </div>
        <Field label='Month' className='w-40'>
          <select value={place.search.month ?? ''} onChange={(e) => set({ month: e.target.value || undefined })}>
            <option value=''>All months</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {longMonth(m)}
              </option>
            ))}
          </select>
        </Field>
        {by === 'project' ? null : (
          <Field label='Project' className='w-52'>
            <select value={place.search.project ?? ''} onChange={(e) => set({ project: e.target.value || undefined })}>
              <option value=''>All projects</option>
              {book.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <label className='check'>
          <input
            type='checkbox'
            checked={only === 'sent'}
            onChange={(e) => set({ only: e.target.checked ? 'sent' : undefined })}
          />
          Count lines a manager hasn’t approved yet
        </label>
      </div>
      {result.rows.length ? (
        <div className='sheet on-white px-4 pb-2 lg:px-6'>
          <table className='ledger'>
            <thead>
              <tr>
                <th className='pt-4'>{tables.find(([id]) => id === by)![1]}</th>
                <th aria-hidden='true' className='w-[42%] max-lg:hidden' />
                <th className='num'>Lines</th>
                <th className='num'>{currency}</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    {row.name}
                    <span
                      aria-hidden='true'
                      className={cx('bar mt-1.5 !h-2.5 lg:hidden', row.total < 0 && '!bg-[var(--wrong)]')}
                      style={{ width: `${(Math.abs(row.total) / most) * 100}%` }}
                    />
                  </td>
                  <td className='max-lg:hidden'>
                    <span
                      aria-hidden='true'
                      className={cx('bar', row.total < 0 && '!bg-[var(--wrong)]')}
                      style={{ width: `${(Math.abs(row.total) / most) * 100}%` }}
                    />
                  </td>
                  <td className='num'>
                    <Go to='lines' search={toSearch(row.filters)} aria-label={`${row.name}, ${plural(row.count, 'line')}`} className='sum font-normal'>
                      {row.count}
                    </Go>
                  </td>
                  <td className='num'>
                    <Go to='lines' search={toSearch(row.filters)} aria-label={`${row.name}, ${money(row.total, currency)}. Open the lines.`} className='sum'>
                      {money(row.total, currency)}
                    </Go>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className='font-[650]'>Total</td>
                <td className='max-lg:hidden' />
                <td className='num'>
                  <Go to='lines' search={toSearch(base)} aria-label={`All, ${plural(result.count, 'line')}`} className='sum'>
                    {result.count}
                  </Go>
                </td>
                <td className='num'>
                  <Go to='lines' search={toSearch(base)} aria-label={`Total ${money(result.total, currency)}. Open the lines.`} className='sum text-[22px]'>
                    {money(result.total, currency)}
                  </Go>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <div className='border-[1.5px] border-dashed border-[var(--print)] px-6 py-10'>
          <h2 className='part-title mb-1'>Nothing to add up yet</h2>
          <p>Approved lines are counted here. Try another month, or count the lines that wait for a yes.</p>
        </div>
      )}
      {by === 'project' ? (
        <p className='hint mt-3'>A line split over 2 projects counts once in each, with only its part of the money.</p>
      ) : null}
      {result.unpriced ? (
        <p className='wrong mt-3'>
          {plural(result.unpriced, 'line')} in a currency without a rate {result.unpriced === 1 ? 'is' : 'are'} not in these totals.
        </p>
      ) : null}
    </div>
  );
}
