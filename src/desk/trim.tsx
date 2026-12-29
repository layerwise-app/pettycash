import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { plural } from '~/core/text';
import { drawTurned, wholeFrame, type Frame, type Photo } from './photo';
import { cx } from './ui';

export type Trim = { turn: number; tilt: number; frames: Frame[] };
export const noTrim: Trim = { turn: 0, tilt: 0, frames: [wholeFrame] };

const least = 0.08;
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

function moved(f: Frame, grip: string, dx: number, dy: number): Frame {
  if (grip === 'all')
    return { ...f, x: clamp(f.x + dx, 0, 1 - f.w), y: clamp(f.y + dy, 0, 1 - f.h) };
  let { x, y, w, h } = f;
  if (grip.includes('w')) {
    const to = clamp(x + dx, 0, x + w - least);
    w += x - to;
    x = to;
  }
  if (grip.includes('e')) w = clamp(w + dx, least, 1 - x);
  if (grip.includes('n')) {
    const to = clamp(y + dy, 0, y + h - least);
    h += y - to;
    y = to;
  }
  if (grip.includes('s')) h = clamp(h + dy, least, 1 - y);
  return { x, y, w, h };
}

const grips: [string, string, string][] = [
  ['nw', '0%', '0%'],
  ['ne', '100%', '0%'],
  ['sw', '0%', '100%'],
  ['se', '100%', '100%']
];

/** Turn, straighten, and cut. Each frame becomes a receipt of its own. */
export function Trimmer({
  photo,
  start,
  onDone,
  onCancel
}: {
  photo: Extract<Photo, { kind: 'image' }>;
  start: Trim;
  onDone: (trim: Trim) => void;
  onCancel: () => void;
}) {
  const [trim, setTrim] = useState<Trim>(() =>
    start.frames.length === 1 && start.frames[0] === wholeFrame
      ? { ...start, frames: [{ x: 0.04, y: 0.03, w: 0.92, h: 0.94 }] }
      : start
  );
  const [active, setActive] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const drag = useRef<{ grip: string; x: number; y: number; frame: Frame } | null>(null);
  const [ratio, setRatio] = useState(photo.bitmap.width / photo.bitmap.height);

  useEffect(() => {
    const image = drawTurned(photo.bitmap, trim.turn, trim.tilt, 1200);
    const to = canvas.current!;
    to.width = image.width;
    to.height = image.height;
    to.getContext('2d')!.drawImage(image, 0, 0);
    setRatio(image.width / image.height);
  }, [photo, trim.turn, trim.tilt]);

  const set = (index: number, frame: Frame) =>
    setTrim((t) => ({ ...t, frames: t.frames.map((f, i) => (i === index ? frame : f)) }));

  const down = (e: PointerEvent, index: number, grip: string) => {
    e.stopPropagation();
    e.preventDefault();
    setActive(index);
    drag.current = { grip, x: e.clientX, y: e.clientY, frame: trim.frames[index]! };
    board.current!.setPointerCapture(e.pointerId);
    (e.currentTarget as HTMLElement).focus({ preventScroll: true });
  };
  const move = (e: PointerEvent) => {
    const from = drag.current;
    if (!from) return;
    const box = board.current!.getBoundingClientRect();
    set(
      active,
      moved(from.frame, from.grip, (e.clientX - from.x) / box.width, (e.clientY - from.y) / box.height)
    );
  };
  const press = (e: KeyboardEvent, index: number, grip: string) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    const by = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step]
    }[e.key];
    if (!by) return;
    e.preventDefault();
    set(index, moved(trim.frames[index]!, grip, by[0]!, by[1]!));
  };

  const count = trim.frames.length;
  return (
    <div className='grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]'>
      <div className='grid h-[46vh] min-h-[260px] grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center overflow-hidden bg-[#2b2a26] p-3 lg:h-[72vh]'>
        <div
          ref={board}
          className='relative touch-none'
          style={{
            aspectRatio: ratio,
            maxHeight: '100%',
            maxWidth: '100%',
            [ratio > 1 ? 'width' : 'height']: '100%'
          }}
          onPointerMove={move}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          <canvas ref={canvas} className='block h-full w-full' />
          {trim.frames.map((f, i) => (
            <div
              key={i}
              role='group'
              tabIndex={0}
              aria-label={`Frame ${i + 1}. Arrow keys move it.`}
              onPointerDown={(e) => down(e, i, 'all')}
              onKeyDown={(e) => press(e, i, 'all')}
              onFocus={() => setActive(i)}
              className={cx('absolute cursor-move', i === active ? 'z-10' : 'z-0')}
              style={{
                left: `${f.x * 100}%`,
                top: `${f.y * 100}%`,
                width: `${f.w * 100}%`,
                height: `${f.h * 100}%`,
                border: `3px solid ${i === active ? 'var(--pen)' : '#fff'}`,
                boxShadow: count === 1 ? '0 0 0 2000px rgb(20 19 15 / .55)' : '0 0 0 1.5px #14130f',
                clipPath: count === 1 ? undefined : 'none'
              }}
            >
              <span className='sum absolute left-0 top-0 bg-[var(--pen)] px-2 text-[17px] text-white'>
                {i + 1}
              </span>
              {grips.map(([grip, left, top]) => (
                <button
                  key={grip}
                  type='button'
                  aria-label={`Corner ${grip} of frame ${i + 1}. Arrow keys resize it.`}
                  onPointerDown={(e) => down(e, i, grip)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    press(e, i, grip);
                  }}
                  className='absolute grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center'
                  style={{ left, top, cursor: `${grip}-resize` }}
                >
                  <span className='h-4 w-4 border-2 border-white bg-[var(--pen)]' />
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className='grid content-start gap-4'>
        <div className='flex flex-wrap gap-2'>
          <button
            type='button'
            className='btn btn-small'
            onClick={() => setTrim((t) => ({ ...t, turn: (t.turn + 90) % 360 }))}
          >
            Turn
          </button>
          <button
            type='button'
            className='btn btn-small'
            disabled={count >= 8}
            onClick={() => {
              setTrim((t) => ({
                ...t,
                frames:
                  t.frames.length === 1
                    ? [
                        { x: 0.03, y: 0.05, w: 0.45, h: 0.9 },
                        { x: 0.52, y: 0.05, w: 0.45, h: 0.9 }
                      ]
                    : [...t.frames, { x: 0.3, y: 0.3, w: 0.4, h: 0.4 }]
              }));
              setActive(count);
            }}
          >
            Another receipt in this photo
          </button>
          {count > 1 ? (
            <button
              type='button'
              className='btn btn-small'
              onClick={() => {
                setTrim((t) => ({ ...t, frames: t.frames.filter((_, i) => i !== active) }));
                setActive(0);
              }}
            >
              Take out frame {active + 1}
            </button>
          ) : null}
        </div>
        <label className='grid gap-1'>
          <span className='label'>Straighten, {trim.tilt}°</span>
          <input
            type='range'
            min={-15}
            max={15}
            step={0.5}
            value={trim.tilt}
            onChange={(e) => setTrim((t) => ({ ...t, tilt: Number(e.target.value) }))}
            className='h-11 w-full accent-[var(--pen)]'
          />
        </label>
        <div className='flex flex-wrap gap-2'>
          <button type='button' className='btn btn-main' onClick={() => onDone(trim)}>
            {count > 1 ? `Cut into ${plural(count, 'receipt')}` : 'Use this cut'}
          </button>
          <button type='button' className='btn' onClick={onCancel}>
            Cancel
          </button>
        </div>
        <p className='hint'>Drag a frame around each receipt. The new photos don’t say where or when they were taken.</p>
      </div>
    </div>
  );
}
