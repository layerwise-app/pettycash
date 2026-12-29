import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { findDoubles, rateFor, todayIn } from '~/core/book';
import type { LineInput } from '~/core/commands';
import { addDays, daysBetween, isDay, longDay, longMonth, shortDay } from '~/core/dates';
import {
  allocate,
  convert,
  currencies,
  digitsOf,
  money,
  perUnit,
  plainMoney,
  rateText,
  readMoney
} from '~/core/money';
import { checkRules, distanceText, readDistance, unitWord } from '~/core/rules';
import { cleanLine } from '~/core/text';
import type { Expense } from '~/core/types';
import { petty } from '~/petty.config';
import { useDesk, type Piece } from './context';
import { PickButton, takeFiles } from './pickup';
import { BadFile, cutPiece, openFile, pieceOfPdf, type Photo } from './photo';
import { useReceipt, Viewer, DoublePair } from './receipt';
import { RuleNote, Stack } from './sheets';
import { noTrim, Trimmer, type Trim } from './trim';
import { cx, Dialog, Field, Go } from './ui';

type Kind = 'photo' | 'distance' | 'days' | 'none';
type Shot = { photo: Photo; trim: Trim };

/** Everything a person can add: photos in a row, or 1 line without any. */
export function NewLine() {
  const { place, book, go } = useDesk();
  const editing = place.id ? book.expenses.find((e) => e.id === place.id) : undefined;
  const [shots, setShots] = useState<Shot[]>([]);
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [index, setIndex] = useState(0);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState('');
  const [trimming, setTrimming] = useState<number | null>(null);
  const kind = (place.search.kind as Kind | undefined) ?? 'none';

  const open = async (files: File[]) => {
    setOpening(true);
    setProblem('');
    const found: Shot[] = [];
    for (const file of files)
      try {
        found.push({ photo: await openFile(file), trim: noTrim });
      } catch (error) {
        setProblem(error instanceof BadFile ? error.message : 'This file didn’t open. Pick it again.');
      }
    const fresh = (await Promise.all(found.map(cut))).flat();
    setShots((s) => [...s, ...found]);
    setPieces((p) => [...p, ...fresh]);
    setOpening(false);
  };
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const files = takeFiles();
    if (files.length) void open(files);
  });

  // Which photo the current piece was cut from.
  const from = useMemo(() => {
    let left = index;
    for (const [i, shot] of shots.entries()) {
      if (left < shot.trim.frames.length) return { shot: i, frame: left };
      left -= shot.trim.frames.length;
    }
    return null;
  }, [index, shots]);

  const retrim = async (i: number, trim: Trim) => {
    setTrimming(null);
    const shot = shots[i]!;
    const before = shots.slice(0, i).reduce((n, s) => n + s.trim.frames.length, 0);
    const fresh = await cut({ ...shot, trim });
    setPieces((p) => [
      ...p.slice(0, before),
      ...fresh,
      ...p.slice(before + shot.trim.frames.length)
    ]);
    setShots((s) => s.map((old, k) => (k === i ? { ...old, trim } : old)));
    setIndex(before);
  };

  if (place.id && !editing)
    return (
      <Stack sheet='white' className='mx-auto max-w-[560px]'>
        <div className='stub'>
          <h1 className='part-title'>That line isn’t here anymore</h1>
        </div>
        <div className='perforation' />
        <div className='page'>
          <p className='mb-4'>It was taken out, or it belongs to someone else.</p>
          <Go to='sheet' className='btn btn-main'>
            Back to my sheet
          </Go>
        </div>
      </Stack>
    );

  const wantsPhoto = kind === 'photo' && !editing;
  if (wantsPhoto && !pieces.length)
    return (
      <Stack sheet='white' className='mx-auto max-w-[560px]'>
        <div className='stub'>
          <h1 className='part-title'>{opening ? 'Opening the photo…' : 'Add a receipt'}</h1>
        </div>
        <div className='perforation' />
        <div className='page grid gap-3'>
          {problem ? <p className='wrong'>{problem}</p> : null}
          {opening ? (
            <div className='wait-lines' aria-hidden='true'>
              <i className='w-1/2' />
              <i />
              <i className='w-2/3' />
            </div>
          ) : (
            <>
              <PickButton camera className='btn-main btn-big w-full' onFiles={open}>
                Photograph the receipt
              </PickButton>
              <PickButton className='w-full' onFiles={open}>
                Pick photos or PDFs
              </PickButton>
              <Go to='new' search={{ kind: 'none' }} className='words justify-self-start'>
                I have no receipt
              </Go>
            </>
          )}
        </div>
      </Stack>
    );

  const piece = wantsPhoto ? pieces[index]! : null;
  const shot = from && shots[from.shot];
  return (
    <>
      {problem ? <p className='rule wrong mx-auto mb-3 max-w-[1100px]'>{problem}</p> : null}
      <Facts
        key={editing?.id ?? piece?.id ?? kind}
        editing={editing}
        piece={piece}
        kind={editing ? 'none' : kind}
        count={wantsPhoto ? [index + 1, pieces.length] : null}
        onTrim={
          shot?.photo.kind === 'image' ? () => setTrimming(from!.shot) : undefined
        }
        onSaved={() => {
          if (wantsPhoto && index + 1 < pieces.length) {
            setIndex(index + 1);
            window.scrollTo(0, 0);
            return true;
          }
          return false;
        }}
        onLeave={() =>
          editing?.claimId ? go('claim', { id: editing.claimId }) : go('sheet')
        }
      />
      <Dialog
        open={trimming !== null}
        onClose={() => setTrimming(null)}
        title='Turn, straighten, and cut'
        wide
      >
        {trimming !== null && shots[trimming]?.photo.kind === 'image' ? (
          <Trimmer
            photo={shots[trimming].photo}
            start={shots[trimming].trim}
            onDone={(trim) => void retrim(trimming, trim)}
            onCancel={() => setTrimming(null)}
          />
        ) : null}
      </Dialog>
    </>
  );
}

async function cut({ photo, trim }: Shot): Promise<Piece[]> {
  if (photo.kind === 'pdf') return [pieceOfPdf(photo)];
  return Promise.all(trim.frames.map((f) => cutPiece(photo, trim.turn, trim.tilt, f)));
}

type Step = 'amount' | 'date' | 'shop' | 'why' | null;

function Facts({
  editing,
  piece,
  kind,
  count,
  onTrim,
  onSaved,
  onLeave
}: {
  editing?: Expense;
  piece: Piece | null;
  kind: Kind;
  count: [number, number] | null;
  onTrim?: () => void;
  /** True when there is another receipt to go on with. */
  onSaved: () => boolean;
  onLeave: () => void;
}) {
  const desk = useDesk();
  const { book, me, now, run, add, attach, say, go } = desk;
  const { company } = book;
  const today = todayIn(book, now());
  const mine = useMemo(
    () =>
      book.expenses
        .filter((e) => e.memberId === me.id && e.step !== 'void' && !e.correctsId)
        .sort((a, b) => b.createdAt - a.createdAt),
    [book.expenses, me.id]
  );
  const categories = book.categories.filter((c) => c.active || c.id === editing?.categoryId);
  const projects = book.projects.filter(
    (p) => p.active || editing?.splits.some((s) => s.projectId === p.id)
  );
  const counted = categories.find((c) => c.asks === (kind as string));

  const [currency, setCurrency] = useState(editing?.currency ?? company.currency);
  const [amountText, setAmountText] = useState(
    editing && !editing.distanceTenths && !editing.days
      ? plainMoney(editing.amount, editing.currency)
      : ''
  );
  const [date, setDate] = useState(editing?.date ?? today);
  const [shop, setShop] = useState(editing?.shop ?? '');
  const [purpose, setPurpose] = useState(editing?.purpose ?? '');
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? counted?.id ?? '');
  const [projectId, setProjectId] = useState(
    editing?.splits[0]?.projectId ?? mine[0]?.splits[0]?.projectId ?? projects[0]?.id ?? ''
  );
  const [splits, setSplits] = useState<{ projectId: string; text: string }[]>(
    editing && editing.splits.length > 1
      ? editing.splits.map((s) => ({
          projectId: s.projectId,
          text: plainMoney(s.amount, editing.currency)
        }))
      : []
  );
  const [shares, setShares] = useState<{ memberId: string; text: string }[]>([]);
  const [people, setPeople] = useState(editing?.people ?? 1);
  const [nights, setNights] = useState(editing?.nights ?? 1);
  const [days, setDays] = useState(editing?.days || 1);
  const [fromPlace, setFrom] = useState(editing?.fromPlace ?? '');
  const [toPlace, setTo] = useState(editing?.toPlace ?? '');
  const [distance, setDistance] = useState(
    editing?.distanceTenths ? distanceText(editing.distanceTenths) : ''
  );
  const [statement, setStatement] = useState(editing?.statement ?? '');
  const [reason, setReason] = useState(editing?.reason ?? '');
  const [newPiece, setNewPiece] = useState<Piece | null>(null);
  const [step, setStep] = useState<Step>(
    editing || kind === 'distance' || kind === 'days' ? null : 'amount'
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  // 1 line keeps 1 id, however often the button is pressed or a phone retries.
  const ids = useRef({ line: editing?.id ?? crypto.randomUUID(), claim: crypto.randomUUID() });

  const category = categories.find((c) => c.id === categoryId);
  const asks = category?.asks ?? null;
  const isCounted = asks === 'distance' || asks === 'days';
  const typed = readMoney(amountText, currency);
  const tenths = readDistance(distance) ?? 0;
  const rate =
    asks === 'distance' || asks === 'days'
      ? rateFor(book.rates, asks === 'distance' ? 'mileage' : 'allowance', '', date)
      : undefined;
  const amount = isCounted
    ? rate
      ? perUnit(asks === 'distance' ? tenths : days * 10, rate.micros, company.currency)
      : null
    : typed;
  const used = isCounted ? company.currency : currency;
  const monthRate =
    used === company.currency ? null : rateFor(book.rates, 'currency', used, date);
  const home =
    amount === null
      ? null
      : used === company.currency
        ? amount
        : monthRate
          ? convert(amount, used, company.currency, monthRate.micros)
          : null;

  const shownPiece = newPiece ?? piece;
  const localUrl = useMemo(
    () => (shownPiece ? URL.createObjectURL(shownPiece.blob) : null),
    [shownPiece]
  );
  useEffect(() => () => void (localUrl && URL.revokeObjectURL(localUrl)), [localUrl]);
  const savedUrl = useReceipt(shownPiece ? null : (editing?.receiptId ?? null));
  const hasReceipt = !!shownPiece || !!editing?.receiptId;
  const isPdf =
    shownPiece?.blob.type === 'application/pdf' ||
    (!shownPiece && book.receipts.find((r) => r.id === editing?.receiptId)?.type === 'application/pdf');

  const flags = isDay(date)
    ? checkRules(
        {
          date,
          categoryId,
          amount: amount ?? 0,
          homeAmount: home,
          people,
          nights,
          receiptId: hasReceipt ? 'yes' : null,
          correctsId: null
        },
        book.rules,
        book.categories,
        company.currency,
        today
      )
    : [];
  const noReceiptRule = (id: string) =>
    book.rules.find((r) => r.id === id)?.kind === 'receipt over';
  // Without a receipt the statement is the reason, so nobody writes it twice.
  const needsReason = flags.some((f) => !(statement.trim() && noReceiptRule(f.ruleId)));

  const draft: Expense | null =
    amount && shop
      ? {
          ...(editing ?? ({} as Expense)),
          id: ids.current.line,
          memberId: me.id,
          amount,
          currency: used,
          date,
          shop,
          purpose,
          correctsId: null,
          step: editing?.step ?? 'draft',
          shareGroup: editing?.shareGroup ?? null,
          distanceTenths: asks === 'distance' ? tenths : 0,
          days: asks === 'days' ? days : 0,
          receiptId: shownPiece ? shownPiece.id : (editing?.receiptId ?? null)
        }
      : null;
  const double =
    draft &&
    findDoubles({
      expenses: [...book.expenses.filter((e) => e.id !== draft.id), draft],
      receipts: shownPiece
        ? [...book.receipts, { id: shownPiece.id, hash: shownPiece.hash } as never]
        : book.receipts
    }).find((d) => d.a.id === draft.id || d.b.id === draft.id);
  const twin = double && (double.a.id === draft!.id ? double.b : double.a);

  const shops = useMemo(() => {
    const seen = new Map<string, Expense>();
    for (const line of [...mine, ...book.expenses])
      if (!line.distanceTenths && !line.days && line.step !== 'void' && !seen.has(line.shop))
        seen.set(line.shop, line);
    return [...seen.values()];
  }, [mine, book.expenses]);
  const typedShop = shop.trim().toLowerCase();
  const fitting = shops.filter(
    (l) => !typedShop || l.shop.toLowerCase().includes(typedShop)
  );
  const pickShop = (line: Expense) => {
    setShop(line.shop);
    if (!categoryId && categories.some((c) => c.id === line.categoryId))
      setCategoryId(line.categoryId);
    setStep('why');
  };

  const order: Step[] = ['amount', 'date', 'shop', 'why'];
  const next = (from: Step) => {
    if (from === 'shop' && !categoryId) {
      const last = shops.find((l) => l.shop.toLowerCase() === typedShop);
      if (last) setCategoryId(last.categoryId);
    }
    setStep(order[order.indexOf(from) + 1] ?? null);
  };

  const partOf = (text: string) => readMoney(text, used) ?? 0;
  const splitLeft = (amount ?? 0) - splits.reduce((n, s) => n + partOf(s.text), 0);
  const sharesLeft = (amount ?? 0) - shares.reduce((n, s) => n + partOf(s.text), 0);

  const missing = !amount
    ? asks === 'distance'
      ? rate
        ? 'Type the distance.'
        : `There is no mileage rate for ${isDay(date) ? longDay(date) : 'that day'}. Ask your bookkeeper.`
      : 'Type the amount.'
    : !isDay(date)
      ? 'Pick the date.'
      : asks === 'distance' && !(cleanLine(fromPlace) && cleanLine(toPlace))
        ? 'Type where you started and where you went.'
        : !isCounted && !cleanLine(shop)
          ? 'Type the shop.'
          : !cleanLine(purpose)
            ? 'Say what it was for.'
            : !category
              ? 'Pick a category.'
              : splits.length && splitLeft !== 0
                ? `The split is off by ${money(Math.abs(splitLeft), used)}.`
                : shares.some((s) => !s.memberId || !partOf(s.text)) || (shares.length && sharesLeft <= 0)
                  ? 'Check who paid which part.'
                  : '';

  const save = async (sendNow: boolean) => {
    if (busy) return;
    setProblem('');
    if (missing) {
      setProblem(missing);
      setStep(!amount ? 'amount' : !isDay(date) ? 'date' : !isCounted && !shop.trim() ? 'shop' : 'why');
      return;
    }
    if ((sendNow || editing?.step === 'returned') && needsReason && !reason.trim()) {
      setProblem('Add a reason next to the rule. Then it can go.');
      return;
    }
    setBusy(true);
    const line: LineInput = {
      id: ids.current.line,
      date,
      shop,
      purpose,
      categoryId,
      currency: used,
      amount: amount!,
      splits: splits.length
        ? splits.map((s) => ({ projectId: s.projectId, amount: partOf(s.text) }))
        : [{ projectId, amount: amount! }],
      people: asks === 'people' ? people : 1,
      nights: asks === 'nights' ? nights : 1,
      days: asks === 'days' ? days : 0,
      fromPlace,
      toPlace,
      distanceTenths: tenths,
      receiptId: shownPiece?.id ?? editing?.receiptId ?? null,
      statement,
      reason,
      shares: shares.length
        ? shares.map((s) => ({
            lineId: crypto.randomUUID(),
            memberId: s.memberId,
            amount: partOf(s.text)
          }))
        : undefined
    };
    try {
      if (editing) {
        if (newPiece) {
          const stored = await attach(newPiece);
          if (!stored.ok) return setProblem(stored.said);
        }
        const outcome = await run({
          type: 'save line',
          line,
          seen: editing.rev,
          again: sendNow
        });
        if (!outcome.ok) return setProblem(outcome.said);
        say(outcome.said);
        return onLeave();
      }
      const outcome = await add({
        id: line.id,
        piece: shownPiece,
        command: { type: 'save line', line, seen: 0 },
        claimId: sendNow ? ids.current.claim : null
      });
      if (!outcome.ok) return setProblem(outcome.said);
      say(outcome.said);
      if (!onSaved()) {
        if (sendNow) go('sheet', { search: { sent: ids.current.claim } });
        else go('sheet');
      }
    } finally {
      setBusy(false);
    }
  };

  const recent = Array.from({ length: 6 }, (_, i) => addDays(today, -i));
  const dayName = (day: string) => {
    const ago = daysBetween(day, today);
    return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : shortDay(day);
  };

  const title = editing
    ? editing.step === 'returned'
      ? 'Fix the line'
      : 'Change the line'
    : kind === 'distance'
      ? 'Mileage'
      : kind === 'days'
        ? 'Daily allowance'
        : count && count[1] > 1
          ? `Receipt ${count[0]} of ${count[1]}`
          : hasReceipt
            ? 'What does it say?'
            : 'No receipt';

  const viewer = shownPiece ? (
    <Viewer url={localUrl} pdf={isPdf} alt='The receipt you just added' className='facts-photo' />
  ) : editing?.receiptId ? (
    <Viewer url={savedUrl} pdf={isPdf} alt={`Receipt from ${editing.shop}`} className='facts-photo' />
  ) : null;

  return (
    <div className={cx('facts', !viewer && 'facts-alone')}>
      {viewer ? (
        <div className='facts-left'>
          {viewer}
          <div className='viewer-side'>
            {onTrim ? (
              <button type='button' className='btn btn-small' onClick={onTrim}>
                Turn or cut
              </button>
            ) : null}
            {editing ? (
              <PickButton
                className='btn-small'
                onFiles={(files) =>
                  void openFile(files[0]!)
                    .then((photo) => cut({ photo, trim: noTrim }))
                    .then(([p]) => setNewPiece(p!))
                    .catch((e: Error) => setProblem(e.message))
                }
              >
                Use another photo
              </PickButton>
            ) : null}
          </div>
        </div>
      ) : null}

      <Stack sheet='white'>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save(false);
          }}
        >
          <div className='stub'>
            <h1 className='part-title'>{title}</h1>
            <button type='button' className='words' onClick={onLeave}>
              Cancel
            </button>
          </div>
          <div className='perforation' />
          <div className='page grid gap-0 !pt-1'>
            {editing?.step === 'returned' ? (
              <p className='rule my-3'>
                <span className='wrong block'>Sent back:</span>
                <span className='pen'>{editing.returnReason}</span>
              </p>
            ) : editing && !['draft', 'manager'].includes(editing.step) ? (
              <p className='rule my-3 font-semibold'>
                This line is approved. If you change the amount, date, shop, category, or receipt,
                it goes back to the first step.
              </p>
            ) : null}

            {isCounted ? null : (
              <Fact
                name='Amount'
                open={step === 'amount'}
                onOpen={() => setStep('amount')}
                value={
                  typed === null ? '' : <span className='sum text-[26px]'>{money(typed, currency)}</span>
                }
              >
                <div className='flex items-end gap-3'>
                  <label className='min-w-0 flex-1'>
                    <span className='sr-only'>Amount</span>
                    <input
                      data-fact='amount'
                      className='write sum !text-[34px] !font-bold'
                      inputMode='none'
                      autoComplete='off'
                      autoFocus={!editing}
                      placeholder={digitsOf(currency) ? '0.00' : '0'}
                      value={amountText}
                      onChange={(e) => setAmountText(e.target.value.replace(/[^\d.,-]/g, ''))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && typed) {
                          e.preventDefault();
                          next('amount');
                        }
                      }}
                    />
                  </label>
                  {petty.parts.foreignCurrencies ? (
                    <label className='w-24'>
                      <span className='sr-only'>Currency</span>
                      <select className='write' value={currency} onChange={(e) => setCurrency(e.target.value)}>
                        {Object.keys(currencies).map((code) => (
                          <option key={code}>{code}</option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                </div>
                {amountText && typed === null ? (
                  <p className='wrong mt-1'>
                    {digitsOf(currency)
                      ? 'Type it like 61.00.'
                      : `${currencies[currency]!.name} has no cents. Type it like 6100.`}
                  </p>
                ) : null}
                <Pad
                  point={digitsOf(currency) > 0}
                  onKey={(key) =>
                    setAmountText((t) =>
                      key === 'back'
                        ? t.slice(0, -1)
                        : key === '.' && t.includes('.')
                          ? t
                          : (t.split('.')[1]?.length ?? 0) >= digitsOf(currency) && t.includes('.')
                            ? t
                            : t + key
                    )
                  }
                />
                <button
                  type='button'
                  className='btn btn-main mt-2 w-full'
                  disabled={!typed}
                  onClick={() => next('amount')}
                >
                  Next: the date
                </button>
              </Fact>
            )}

            <Fact
              name={asks === 'days' ? 'First day' : 'Date'}
              open={step === 'date'}
              onOpen={() => setStep('date')}
              value={isDay(date) ? longDay(date) : ''}
            >
              <div className='keys' role='group' aria-label='Recent days'>
                {recent.map((day) => (
                  <button
                    key={day}
                    type='button'
                    className='key'
                    aria-pressed={day === date}
                    onClick={() => {
                      setDate(day);
                      next(isCounted ? 'shop' : 'date');
                    }}
                  >
                    {dayName(day)}
                  </button>
                ))}
              </div>
              <Field label='Another day' className='mt-3 max-w-[220px]'>
                <input data-fact='date' type='date' max={today} value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <button type='button' className='btn btn-main mt-3 w-full' disabled={!isDay(date)} onClick={() => next(isCounted ? 'shop' : 'date')}>
                {isCounted ? 'Next' : 'Next: the shop'}
              </button>
            </Fact>

            {asks === 'distance' ? (
              <div className='grid gap-x-5 gap-y-3 border-b border-[var(--print)] py-4 sm:grid-cols-2'>
                <Field label='From'>
                  <input autoFocus={!editing} value={fromPlace} onChange={(e) => setFrom(e.target.value)} />
                </Field>
                <Field label='To'>
                  <input value={toPlace} onChange={(e) => setTo(e.target.value)} />
                </Field>
                <Field label={`Distance in ${company.distanceUnit === 'mi' ? 'miles' : 'km'}, there and back`}>
                  <input inputMode='decimal' value={distance} onChange={(e) => setDistance(e.target.value.replace(/[^\d.]/g, ''))} />
                </Field>
                <p className='self-end pb-2'>
                  {rate ? (
                    <>
                      <span className='hint'>
                        {distanceText(tenths)} {unitWord(company.distanceUnit, tenths)} at {currencies[company.currency]?.sign}
                        {rateText(rate.micros)}, the rate since {longDay(rate.from)}
                      </span>
                      <span className='sum block text-[26px]'>{money(amount ?? 0, company.currency)}</span>
                    </>
                  ) : (
                    <span className='wrong'>No mileage rate for that day yet.</span>
                  )}
                </p>
              </div>
            ) : null}
            {asks === 'days' ? (
              <div className='flex flex-wrap items-end justify-between gap-4 border-b border-[var(--print)] py-4'>
                <Count label='Days away' value={days} onChange={setDays} max={60} />
                <p className='text-right'>
                  {rate ? (
                    <>
                      <span className='hint'>
                        {currencies[company.currency]?.sign}
                        {rateText(rate.micros)} a day
                      </span>
                      <span className='sum block text-[26px]'>{money(amount ?? 0, company.currency)}</span>
                    </>
                  ) : (
                    <span className='wrong'>No allowance rate for that day yet.</span>
                  )}
                </p>
              </div>
            ) : null}

            {isCounted ? null : (
              <Fact name='Shop' open={step === 'shop'} onOpen={() => setStep('shop')} value={shop}>
                <label>
                  <span className='sr-only'>Shop</span>
                  <input
                    data-fact='shop'
                    className='write'
                    autoComplete='off'
                    placeholder='Type a name, or tap one'
                    value={shop}
                    onChange={(e) => setShop(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (shop.trim()) next('shop');
                      }
                    }}
                  />
                </label>
                <div className='keys mt-3' role='group' aria-label='Last shops'>
                  {fitting.slice(0, 7).map((line) => (
                    <button key={line.shop} type='button' className='key' onClick={() => pickShop(line)}>
                      {line.shop}
                    </button>
                  ))}
                </div>
                <button type='button' className='btn btn-main mt-3 w-full' disabled={!shop.trim()} onClick={() => next('shop')}>
                  Next: what for
                </button>
              </Fact>
            )}

            <Fact
              name='What for'
              open={step === 'why' || isCounted}
              onOpen={() => setStep('why')}
              value={
                purpose || category ? (
                  <>
                    {purpose}
                    <span className='block text-[14px] font-normal text-[var(--hint)]'>
                      {[
                        category?.name,
                        splits.length
                          ? 'Split over projects'
                          : projects.find((p) => p.id === projectId)?.name
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </>
                ) : (
                  ''
                )
              }
            >
              <label>
                <span className='sr-only'>What for</span>
                <input
                  data-fact='why'
                  className='write'
                  autoComplete='off'
                  maxLength={160}
                  placeholder='A few words, like “hinges for act 1”'
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                />
              </label>
              {isCounted ? null : (
                <fieldset className='mt-4'>
                  <legend className='label mb-1.5'>Category</legend>
                  <div className='keys'>
                    {categories
                      .filter((c) => c.asks !== 'distance' && c.asks !== 'days')
                      .map((c) => (
                        <button
                          key={c.id}
                          type='button'
                          className='key !min-h-[42px] !px-3 !text-[15px]'
                          aria-pressed={c.id === categoryId}
                          onClick={() => setCategoryId(c.id)}
                        >
                          {c.name}
                        </button>
                      ))}
                  </div>
                </fieldset>
              )}
              {asks === 'people' ? (
                <Count label='People at the table' value={people} onChange={setPeople} max={200} className='mt-4' />
              ) : null}
              {asks === 'nights' ? (
                <Count label='Nights' value={nights} onChange={setNights} max={90} className='mt-4' />
              ) : null}
              {splits.length ? (
                <SplitRows
                  legend='Split over projects'
                  rows={splits.map((s) => ({ id: s.projectId, text: s.text }))}
                  options={projects.map((p) => [p.id, p.name])}
                  left={splitLeft}
                  currency={used}
                  onChange={(rows) => setSplits(rows.map((r) => ({ projectId: r.id, text: r.text })))}
                  onStop={() => {
                    setProjectId(splits[0]!.projectId);
                    setSplits([]);
                  }}
                />
              ) : (
                <Field label='Project' className='mt-4'>
                  <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {shares.length ? (
                <SplitRows
                  legend='Parts that coworkers paid'
                  rows={shares.map((s) => ({ id: s.memberId, text: s.text }))}
                  options={book.members.filter((m) => m.active && m.id !== me.id).map((m) => [m.id, m.name])}
                  left={sharesLeft}
                  leftWord='Your part'
                  currency={used}
                  onChange={(rows) => setShares(rows.map((r) => ({ memberId: r.id, text: r.text })))}
                  onStop={() => setShares([])}
                />
              ) : null}
              {petty.parts.splits && amount && (!splits.length || !shares.length) ? (
                <div className='mt-1 flex flex-wrap gap-x-5'>
                  {!splits.length && projects.length > 1 ? (
                    <button
                      type='button'
                      className='words'
                      onClick={() => {
                        const parts = allocate(amount, [1, 1]);
                        const other = projects.find((p) => p.id !== projectId)!;
                        setSplits([
                          { projectId, text: plainMoney(parts[0]!, used) },
                          { projectId: other.id, text: plainMoney(parts[1]!, used) }
                        ]);
                      }}
                    >
                      Split over 2 projects
                    </button>
                  ) : null}
                  {!shares.length && !editing && !isCounted && book.members.filter((m) => m.active).length > 1 ? (
                    <button
                      type='button'
                      className='words'
                      onClick={() =>
                        setShares([{ memberId: '', text: plainMoney(allocate(amount, [1, 1])[1]!, used) }])
                      }
                    >
                      A coworker paid part of it
                    </button>
                  ) : null}
                </div>
              ) : null}
              {!hasReceipt && !isCounted ? (
                <Field
                  label='No receipt? Say what happened to it'
                  className='mt-4'
                  hint='This statement stands in for the paper.'
                >
                  <textarea rows={2} maxLength={300} value={statement} onChange={(e) => setStatement(e.target.value)} />
                </Field>
              ) : null}
              {!hasReceipt && !isCounted && editing ? (
                <PickButton
                  className='btn-small mt-2'
                  onFiles={(files) =>
                    void openFile(files[0]!)
                      .then((photo) => cut({ photo, trim: noTrim }))
                      .then(([p]) => setNewPiece(p!))
                      .catch((e: Error) => setProblem(e.message))
                  }
                >
                  Add the receipt after all
                </PickButton>
              ) : null}
            </Fact>

            {used !== company.currency && amount ? (
              <p className='hint pt-3'>
                {monthRate
                  ? `${money(home!, company.currency)} at ${rateText(monthRate.micros)}, the rate for ${longMonth(date)}.`
                  : `Your bookkeeper hasn’t set a ${used} rate for ${longMonth(isDay(date) ? date : today)} yet. You can send this anyway.`}
              </p>
            ) : null}
            {flags.length && amount ? (
              <div className='pt-4'>
                <RuleNote flags={flags}>
                  {needsReason ? (
                    <Field label='Your reason' className='mt-2'>
                      <textarea data-fact='reason' rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
                    </Field>
                  ) : null}
                </RuleNote>
              </div>
            ) : null}
            {twin ? (
              <div className='pt-4'>
                <DoublePair
                  line={draft!}
                  double={{
                    lineId: draft!.id,
                    otherId: twin.id,
                    why: double!.why,
                    open: true,
                    who: book.members.find((m) => m.id === twin.memberId)?.name ?? '',
                    date: twin.date,
                    shop: twin.shop,
                    amount: twin.amount,
                    currency: twin.currency
                  }}
                />
                <p className='hint mt-1'>If both are real, keep going. Your manager sees them side by side.</p>
              </div>
            ) : null}

            {problem ? (
              <p role='alert' className='wrong pt-4'>
                {problem}
              </p>
            ) : null}
            <div className='grid gap-2 pt-5 sm:grid-cols-2'>
              {editing?.step === 'returned' ? (
                <>
                  <button type='button' className='btn btn-main' disabled={busy} onClick={() => void save(true)}>
                    {busy ? 'Sending…' : 'Save and send again'}
                  </button>
                  <button type='submit' className='btn' disabled={busy}>
                    Save for later
                  </button>
                </>
              ) : editing ? (
                <button type='submit' className='btn btn-main' disabled={busy}>
                  {busy ? 'Saving…' : 'Save the line'}
                </button>
              ) : (
                <>
                  <button type='submit' className='btn btn-main' disabled={busy}>
                    {busy ? 'Saving…' : 'Put it on my sheet'}
                  </button>
                  <button type='button' className='btn' disabled={busy} onClick={() => void save(true)}>
                    Send it right now
                  </button>
                </>
              )}
            </div>
          </div>
        </form>
      </Stack>
    </div>
  );
}

/** 1 of the 4 facts: a printed name, a written value, and big keys. */
function Fact({
  name,
  value,
  open,
  onOpen,
  children
}: {
  name: string;
  value: ReactNode;
  open: boolean;
  onOpen: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const was = useRef(open);
  useEffect(() => {
    if (open && !was.current) {
      ref.current?.querySelector<HTMLElement>('input:not([type=date]), .key')?.focus({ preventScroll: true });
      ref.current?.scrollIntoView({ block: 'nearest' });
    }
    was.current = open;
  }, [open]);
  return (
    <div className='border-b border-[var(--print)]' data-open={open}>
      {open ? (
        <div ref={ref} className='fact pb-4 pt-3'>
          <p className='label mb-1.5'>{name}</p>
          {children}
        </div>
      ) : (
        <button
          type='button'
          className='grid min-h-[56px] w-full grid-cols-[84px_minmax(0,1fr)_auto] items-center gap-3 py-2 text-left hover:bg-[#f2f3f1]'
          onClick={onOpen}
        >
          <span className='label'>{name}</span>
          <span className='pen min-w-0 break-words text-[17px]'>
            {value || <span className='font-normal text-[var(--hint)]'>Not filled in</span>}
          </span>
          <span className='text-[14px] font-semibold underline underline-offset-2'>
            {value ? 'Change' : 'Fill in'}
          </span>
        </button>
      )}
    </div>
  );
}

function Pad({ point, onKey }: { point: boolean; onKey: (key: string) => void }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', point ? '.' : '00', '0', 'back'];
  return (
    <div className='pad mt-3' role='group' aria-label='Number keys'>
      {keys.map((key) => (
        <button
          key={key}
          type='button'
          aria-label={key === 'back' ? 'Delete the last digit' : key === '.' ? 'Point' : key}
          // The number field keeps the cursor, so keys and keyboard mix.
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => onKey(key)}
        >
          {key === 'back' ? '←' : key}
        </button>
      ))}
    </div>
  );
}

function Count({
  label,
  value,
  onChange,
  max,
  className
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  max: number;
  className?: string;
}) {
  return (
    <div className={className} role='group' aria-label={label}>
      <span className='label mb-1.5 block'>{label}</span>
      <div className='flex w-max items-stretch border-[1.5px] border-[var(--print)] bg-white'>
        <button type='button' aria-label='1 fewer' className='h-12 w-12 text-[24px] font-bold hover:bg-[#e9ecff] disabled:text-[var(--hint)]' disabled={value <= 1} onClick={() => onChange(value - 1)}>
          −
        </button>
        <output className='sum pen grid min-w-14 place-items-center border-x-[1.5px] border-[var(--print)] px-3 text-[22px]'>
          {value}
        </output>
        <button type='button' aria-label='1 more' className='h-12 w-12 text-[24px] font-bold hover:bg-[#e9ecff]' disabled={value >= max} onClick={() => onChange(value + 1)}>
          +
        </button>
      </div>
    </div>
  );
}

function SplitRows({
  legend,
  rows,
  options,
  left,
  leftWord,
  currency,
  onChange,
  onStop
}: {
  legend: string;
  rows: { id: string; text: string }[];
  options: [string, string][];
  left: number;
  leftWord?: string;
  currency: string;
  onChange: (rows: { id: string; text: string }[]) => void;
  onStop: () => void;
}) {
  const set = (i: number, patch: Partial<{ id: string; text: string }>) =>
    onChange(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const free = options.find(([id]) => !rows.some((r) => r.id === id));
  return (
    <fieldset className='mt-4'>
      <legend className='label'>{legend}</legend>
      {rows.map((row, i) => (
        <div key={i} className='grid grid-cols-[minmax(0,1fr)_110px] gap-4'>
          <select aria-label={`Name ${i + 1}`} className='write' value={row.id} onChange={(e) => set(i, { id: e.target.value })}>
            {row.id ? null : <option value=''>Pick someone</option>}
            {options
              .filter(([id]) => id === row.id || !rows.some((r) => r.id === id))
              .map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
          </select>
          <input
            aria-label={`Part ${i + 1}`}
            inputMode='decimal'
            className='write sum text-right'
            value={row.text}
            onChange={(e) => set(i, { text: e.target.value })}
          />
        </div>
      ))}
      <p className={cx('flex justify-between pt-2 text-[15px]', !leftWord && left !== 0 && 'wrong')}>
        <span>{leftWord ?? (left === 0 ? 'Adds up' : left > 0 ? 'Still to split' : 'Too much by')}</span>
        <span className='sum'>{money(leftWord ? left : Math.abs(left), currency)}</span>
      </p>
      <div className='flex gap-5'>
        {free ? (
          <button
            type='button'
            className='words'
            onClick={() => onChange([...rows, { id: leftWord ? '' : free[0], text: '' }])}
          >
            Add another
          </button>
        ) : null}
        <button type='button' className='words' onClick={onStop}>
          Don’t split
        </button>
      </div>
    </fieldset>
  );
}
