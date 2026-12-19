import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { formatCount } from '../../lib/format';
import { formatDay } from '../../services/admin';
import { Icon } from '../ui/Icon';

// Two validated series colours (light / dark): violet = first series, pink = second.
const SERIES_BG = ['bg-[#6D4AFF] dark:bg-[#9D85FF]', 'bg-[#D6246E] dark:bg-[#F0508A]'];
const SERIES_STROKE = ['stroke-[#6D4AFF] dark:stroke-[#9D85FF]', 'stroke-[#D6246E] dark:stroke-[#F0508A]'];
const SERIES_FILL = ['fill-[#6D4AFF] dark:fill-[#9D85FF]', 'fill-[#D6246E] dark:fill-[#F0508A]'];
/** The same violet, lighter, for the tracks and the bars that aren't highlighted. */
const SERIES_SOFT = 'bg-[#6D4AFF]/30 dark:bg-[#9D85FF]/35';

export function Skeleton({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`block animate-pulse rounded-md bg-surface-secondary ${className}`} />;
}

export function SectionTitle({ children, note, action }: { children: ReactNode; note?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-sm pt-sm">
      <div className="min-w-0">
        <h2 className="font-title text-title-lg text-on-surface">{children}</h2>
        {note && <p className="font-body text-body-sm text-on-surface-variant">{note}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatTile({
  icon,
  label,
  value,
  note,
  to,
  loading,
  alert,
}: {
  icon: string;
  label: string;
  value: number | string | null | undefined;
  note?: ReactNode;
  to?: string;
  loading?: boolean;
  alert?: boolean;
}) {
  const growth = typeof note === 'string' && note.startsWith('+');
  const body = (
    <>
      <span className="flex items-center justify-between gap-xs">
        <span className="inline-flex min-w-0 flex-col items-start gap-xs font-body text-body-sm text-on-surface-variant sm:flex-row sm:items-center sm:gap-sm">
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${alert ? 'bg-error/10 text-error' : 'bg-primary/10 text-primary'}`}>
            <Icon name={icon} className="text-[18px]" />
          </span>
          <span className="leading-tight sm:truncate">{label}</span>
        </span>
        {to && <Icon name="chevron_right" className="shrink-0 text-[18px] text-on-surface-variant opacity-0 transition-opacity group-hover:opacity-100" />}
      </span>
      {loading ? (
        <Skeleton className="h-8 w-20" />
      ) : (
        <span className={`font-headline text-[28px] leading-tight tracking-tight tabular-nums ${alert ? 'text-error' : 'text-on-surface'}`}>
          {value === null || value === undefined ? '—' : typeof value === 'number' ? formatCount(value) : value}
        </span>
      )}
      {note && !loading && (
        growth ? (
          <span className="inline-flex self-start rounded-full bg-[#16A34A]/10 px-2 py-0.5 font-label text-label-sm text-[#15803D] dark:bg-[#4ADE80]/15 dark:text-[#86EFAC]">{note}</span>
        ) : (
          <span className="font-body text-body-sm text-on-surface-variant">{note}</span>
        )
      )}
    </>
  );
  const style = `card group flex h-full min-w-0 flex-col gap-sm p-md ${alert ? 'ring-1 ring-error/40' : ''}`;
  return to ? (
    <Link to={to} className={`${style} transition duration-200 hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}>
      {body}
    </Link>
  ) : (
    <div className={style}>{body}</div>
  );
}

export function PanelError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="card flex flex-col gap-sm border-error/40 p-md sm:flex-row sm:items-center">
      <Icon name="error" className="text-[22px] text-error" />
      <p className="flex-1 font-body text-body-md text-on-surface">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="pill-outline self-start">
          <Icon name="refresh" className="text-[16px]" />
          Try again
        </button>
      )}
    </div>
  );
}

interface DayValue {
  day: string;
  value: number;
}

/** Long ranges are summed per week so bars stay readable. */
function bucket(data: DayValue[]): { points: (DayValue & { end: string })[]; weekly: boolean } {
  if (data.length <= 92) return { points: data.map((item) => ({ ...item, end: item.day })), weekly: false };
  const points: (DayValue & { end: string })[] = [];
  for (let i = 0; i < data.length; i += 7) {
    const slice = data.slice(i, i + 7);
    points.push({ day: slice[0].day, end: slice[slice.length - 1].day, value: slice.reduce((sum, item) => sum + item.value, 0) });
  }
  return { points, weekly: true };
}

const WEEKDAY = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' });

/** One series per day as bars, with hover/tap read-out and a table view. */
export function DayBars({
  title,
  data,
  format = formatCount,
  totalLabel,
  headline,
  note,
  loading,
  unavailable,
}: {
  title: string;
  data: DayValue[];
  format?: (value: number) => string;
  totalLabel?: (total: number) => string;
  /** The big number above the bars; the sum of the bars when left out. */
  headline?: number;
  note?: ReactNode;
  loading?: boolean;
  unavailable?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const { points, weekly } = useMemo(() => bucket(data), [data]);
  const max = Math.max(1, ...points.map((item) => item.value));
  const total = data.reduce((sum, item) => sum + item.value, 0);
  const active = hover !== null ? points[hover] : null;
  const label = (point: DayValue & { end: string }) => (weekly ? `${formatDay(point.day)} – ${formatDay(point.end)}` : formatDay(point.day, true));
  const highlight = hover ?? points.length - 1;
  const dayLabels = points.length <= 14;

  return (
    <section aria-label={title} className="card-section min-w-0">
      <div className="flex flex-col gap-1">
        <h3 className="font-label text-label-lg text-on-surface-variant">{title}</h3>
        {loading ? (
          <Skeleton className="h-8 w-24" />
        ) : !unavailable ? (
          <p className="flex flex-wrap items-baseline gap-x-sm">
            <span className="font-headline text-[28px] leading-tight tracking-tight tabular-nums text-on-surface">{format(headline ?? total)}</span>
            {totalLabel && <span className="font-body text-body-sm text-on-surface-variant">{totalLabel(total)}</span>}
          </p>
        ) : null}
      </div>
      {loading ? (
        <Skeleton className="h-40 w-full" />
      ) : unavailable ? (
        <p className="flex h-36 items-center justify-center rounded-xl bg-surface-secondary px-md text-center font-body text-body-sm text-on-surface-variant">{unavailable}</p>
      ) : (
        <>
          <div className="relative">
            <p aria-live="polite" className="mb-xs h-5 font-body text-body-sm text-on-surface">
              {active ? (
                <>
                  <strong className="font-label tabular-nums">{format(active.value)}</strong> <span className="text-on-surface-variant">· {label(active)}</span>
                </>
              ) : (
                <span className="text-on-surface-variant">{weekly ? 'Per week · ' : ''}Tap or hover a bar</span>
              )}
            </p>
            <div className={`flex h-36 items-end ${points.length > 31 ? 'gap-[2px]' : 'gap-1.5 sm:gap-2'}`} onMouseLeave={() => setHover(null)}>
              {points.map((point, index) => (
                <button
                  key={point.day}
                  type="button"
                  aria-label={`${label(point)}: ${format(point.value)}`}
                  onMouseEnter={() => setHover(index)}
                  onFocus={() => setHover(index)}
                  onClick={() => setHover(index)}
                  className="group relative flex h-full min-w-0 flex-1 items-end justify-center focus-visible:outline-none"
                >
                  <span aria-hidden="true" className={`absolute inset-x-0 bottom-0 mx-auto h-full w-full ${points.length > 31 ? 'rounded-[3px]' : 'max-w-[34px] rounded-full'} bg-surface-secondary`} />
                  <span
                    className={`relative mx-auto w-full ${points.length > 31 ? 'rounded-[3px]' : 'max-w-[34px] rounded-full'} transition-colors ${index === highlight ? SERIES_BG[0] : SERIES_SOFT} group-focus-visible:ring-2 group-focus-visible:ring-primary group-focus-visible:ring-offset-2`}
                    style={{ height: point.value ? `${Math.max(6, (point.value / max) * 100)}%` : '4px' }}
                  />
                </button>
              ))}
            </div>
          </div>
          {dayLabels ? (
            <div className={`flex ${points.length > 31 ? 'gap-[2px]' : 'gap-1.5 sm:gap-2'} font-body text-[11px] text-on-surface-variant`}>
              {points.map((point, index) => (
                <span key={point.day} className={`min-w-0 flex-1 truncate text-center ${index === highlight ? 'font-label text-on-surface' : ''}`}>
                  {index === points.length - 1 && !weekly ? 'Today' : WEEKDAY(point.day)}
                </span>
              ))}
            </div>
          ) : (
            <div className="flex justify-between font-body text-body-sm text-on-surface-variant">
              <span>{points[0] ? formatDay(points[0].day) : ''}</span>
              <span>{points.length ? formatDay(points[points.length - 1].end) : ''}</span>
            </div>
          )}
          {note && <p className="font-body text-body-sm text-on-surface-variant">{note}</p>}
          <DataTable title={title} head={[weekly ? 'Week' : 'Day', title]} rows={points.map((point) => [label(point), format(point.value)])} />
        </>
      )}
    </section>
  );
}

/** One series over time as a soft violet area with a crosshair read-out. */
export function AreaTrend({
  title,
  data,
  format = formatCount,
  totalLabel,
  loading,
  className = '',
}: {
  title: string;
  data: DayValue[];
  format?: (value: number) => string;
  totalLabel?: (total: number) => string;
  loading?: boolean;
  className?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 600;
  const H = 170;
  const max = Math.max(1, ...data.map((item) => item.value));
  const x = (index: number) => (data.length <= 1 ? W / 2 : (index / (data.length - 1)) * W);
  const y = (value: number) => H - 4 - (value / max) * (H - 18);
  const line = data.map((item, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(item.value).toFixed(1)}`).join(' ');
  const area = data.length ? `${line} L${x(data.length - 1).toFixed(1)},${H} L${x(0).toFixed(1)},${H} Z` : '';
  const total = data.reduce((sum, item) => sum + item.value, 0);
  const shown = hover ?? data.length - 1;
  const point = data[shown];

  function onMove(event: React.PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setHover(Math.round(fraction * (data.length - 1)));
  }

  return (
    <section aria-label={title} className={`card-section min-w-0 ${className}`}>
      <div className="flex flex-wrap items-end justify-between gap-sm">
        <div className="flex flex-col gap-1">
          <h3 className="font-label text-label-lg text-on-surface-variant">{title}</h3>
          {loading ? (
            <Skeleton className="h-8 w-24" />
          ) : (
            <p className="flex flex-wrap items-baseline gap-x-sm">
              <span className="font-headline text-[28px] leading-tight tracking-tight tabular-nums text-on-surface">{format(total)}</span>
              {totalLabel && <span className="font-body text-body-sm text-on-surface-variant">{totalLabel(total)}</span>}
            </p>
          )}
        </div>
        {point && !loading && (
          <p aria-live="polite" className="rounded-full bg-surface-secondary px-sm py-1 font-body text-body-sm text-on-surface">
            <strong className="font-label tabular-nums">{format(point.value)}</strong> <span className="text-on-surface-variant">· {formatDay(point.day, true)}</span>
          </p>
        )}
      </div>
      {loading ? (
        <Skeleton className="h-44 w-full" />
      ) : (
        <>
          <div className="relative touch-pan-y" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-44 w-full overflow-visible" role="img" aria-label={`${title}: ${format(total)} in total`}>
              <defs>
                <linearGradient id="admin-area-fill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#6D4AFF" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#6D4AFF" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[0.25, 0.5, 0.75].map((f) => (
                <line key={f} x1="0" x2={W} y1={y(max * f)} y2={y(max * f)} className="stroke-outline-variant" strokeWidth="1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
              ))}
              <path d={area} fill="url(#admin-area-fill)" />
              <path d={line} fill="none" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" className={SERIES_STROKE[0]} />
              {point && <line x1={x(shown)} x2={x(shown)} y1="0" y2={H} className="stroke-outline" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
            </svg>
            {point && (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-[3px] ring-surface ${SERIES_BG[0]}`}
                style={{ left: `${(x(shown) / W) * 100}%`, top: `${(y(point.value) / H) * 100}%` }}
              />
            )}
          </div>
          <div className="flex justify-between font-body text-body-sm text-on-surface-variant">
            <span>{data[0] ? formatDay(data[0].day) : ''}</span>
            <span>{data.length ? formatDay(data[data.length - 1].day) : ''}</span>
          </div>
          <DataTable title={title} head={['Day', title]} rows={data.map((item) => [formatDay(item.day, true), format(item.value)])} />
        </>
      )}
    </section>
  );
}

/** Part of a whole as a ring, with every slice named in the legend (never colour alone). */
export function Donut({
  title,
  center,
  centerNote,
  slices,
  loading,
  note,
}: {
  title: string;
  center: string;
  centerNote: string;
  /** stroke and fill classes are written out in full so Tailwind generates them. */
  slices: { label: string; value: number; stroke: string; fill: string }[];
  loading?: boolean;
  note?: ReactNode;
}) {
  const total = Math.max(1, slices.reduce((sum, slice) => sum + slice.value, 0));
  const R = 42;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <section aria-label={title} className="card-section min-w-0">
      <h3 className="font-label text-label-lg text-on-surface-variant">{title}</h3>
      {loading ? (
        <Skeleton className="mx-auto h-40 w-40 rounded-full" />
      ) : (
        <div className="flex flex-col items-center gap-md sm:flex-row xl:flex-col 2xl:flex-row">
          <div className="relative h-40 w-40 shrink-0">
            <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label={`${title}: ${center} ${centerNote}`}>
              <circle cx="50" cy="50" r={R} fill="none" strokeWidth="12" className="stroke-surface-secondary" />
              {slices.map((slice) => {
                const length = (slice.value / total) * C;
                const gap = slice.value > 0 && length > 2 ? 1.2 : 0;
                const dash = `${Math.max(0, length - gap)} ${C}`;
                const element = (
                  <circle key={slice.label} cx="50" cy="50" r={R} fill="none" strokeWidth="12" strokeLinecap="butt" strokeDasharray={dash} strokeDashoffset={-offset} className={slice.stroke} />
                );
                offset += length;
                return element;
              })}
            </svg>
            <span className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-headline text-[26px] leading-none tracking-tight text-on-surface">{center}</span>
              <span className="mt-1 max-w-[6.5rem] font-body text-[11px] leading-tight text-on-surface-variant">{centerNote}</span>
            </span>
          </div>
          <ul className="flex w-full min-w-0 flex-col gap-sm">
            {slices.map((slice) => (
              <li key={slice.label} className="flex items-center gap-sm font-body text-body-md">
                <svg width="10" height="10" aria-hidden="true" className="shrink-0"><circle cx="5" cy="5" r="5" className={slice.fill} /></svg>
                <span className="min-w-0 flex-1 truncate text-on-surface">{slice.label}</span>
                <span className="font-label tabular-nums text-on-surface">{formatCount(slice.value)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {note && <p className="font-body text-body-sm text-on-surface-variant">{note}</p>}
    </section>
  );
}

/** Two series over time (e.g. weekly vs monthly active people). One axis; the second line is dashed. */
export function TwoLines({
  title,
  data,
  names,
  loading,
  note,
  format = formatCount,
}: {
  title: string;
  data: { day: string; a: number; b: number }[];
  names: [string, string];
  loading?: boolean;
  note?: ReactNode;
  format?: (value: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 600;
  const H = 160;
  const max = Math.max(1, ...data.flatMap((item) => [item.a, item.b]));
  const x = (index: number) => (data.length <= 1 ? W / 2 : (index / (data.length - 1)) * W);
  const y = (value: number) => H - 6 - (value / max) * (H - 16);
  const path = (key: 'a' | 'b') => data.map((item, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(item[key]).toFixed(1)}`).join(' ');
  const last = data[data.length - 1];
  const active = hover !== null ? data[hover] : null;

  function onMove(event: React.PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setHover(Math.round(fraction * (data.length - 1)));
  }

  return (
    <section aria-label={title} className="card-section min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-sm">
        <h3 className="font-title text-title-md text-on-surface">{title}</h3>
        <div className="flex flex-wrap gap-md font-body text-body-sm text-on-surface">
          {names.map((name, index) => (
            <span key={name} className="inline-flex items-center gap-1.5">
              <svg width="18" height="8" aria-hidden="true">
                <line x1="1" y1="4" x2="17" y2="4" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={index ? '4 3' : undefined} className={SERIES_STROKE[index]} />
              </svg>
              {name}
              {last && !loading && <strong className="font-label tabular-nums">{format(index ? last.b : last.a)}</strong>}
            </span>
          ))}
        </div>
      </div>
      {loading ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <>
          <p aria-live="polite" className="h-5 font-body text-body-sm text-on-surface">
            {active ? (
              <>
                {formatDay(active.day, true)} · {names[0]} <strong className="font-label tabular-nums">{format(active.a)}</strong> · {names[1]}{' '}
                <strong className="font-label tabular-nums">{format(active.b)}</strong>
              </>
            ) : (
              <span className="text-on-surface-variant">Tap or hover the chart</span>
            )}
          </p>
          <div className="relative touch-pan-y" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-40 w-full overflow-visible" role="img" aria-label={`${title}: ${names[0]} ${last?.a ?? 0}, ${names[1]} ${last?.b ?? 0} on the last day`}>
              {[0.25, 0.5, 0.75].map((f) => (
                <line key={f} x1="0" x2={W} y1={y(max * f)} y2={y(max * f)} className="stroke-outline-variant" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              ))}
              <line x1="0" x2={W} y1={H - 6} y2={H - 6} className="stroke-outline" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              <path d={path('b')} fill="none" strokeWidth="2" strokeDasharray="6 4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className={SERIES_STROKE[1]} />
              <path d={path('a')} fill="none" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className={SERIES_STROKE[0]} />
              {active && hover !== null && (
                <line x1={x(hover)} x2={x(hover)} y1="0" y2={H - 6} className="stroke-on-surface-variant" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              )}
            </svg>
            {active && hover !== null && (
              <>
                {(['a', 'b'] as const).map((key, index) => (
                  <span
                    key={key}
                    aria-hidden="true"
                    className={`pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface ${SERIES_BG[index]}`}
                    style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(active[key]) / H) * 100}%` }}
                  />
                ))}
              </>
            )}
          </div>
          <div className="flex justify-between font-body text-body-sm text-on-surface-variant">
            <span>{data[0] ? formatDay(data[0].day) : ''}</span>
            <span>{last ? formatDay(last.day) : ''}</span>
          </div>
          {note && <p className="font-body text-body-sm text-on-surface-variant">{note}</p>}
          <DataTable title={title} head={['Day', ...names]} rows={data.map((item) => [formatDay(item.day, true), format(item.a), format(item.b)])} />
        </>
      )}
    </section>
  );
}

function DataTable({ title, head, rows }: { title: string; head: string[]; rows: string[][] }) {
  return (
    <details className="font-body text-body-sm text-on-surface-variant">
      <summary className="cursor-pointer select-none hover:text-on-surface">Show as table</summary>
      <div className="mt-xs max-h-56 overflow-auto rounded-md border border-outline-variant">
        <table className="w-full text-left">
          <caption className="sr-only">{title}</caption>
          <thead className="sticky top-0 bg-surface-secondary text-on-surface">
            <tr>
              {head.map((cell) => (
                <th key={cell} scope="col" className="px-sm py-1 font-label">
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row[0]} className="border-t border-outline-variant">
                {row.map((cell, index) => (
                  <td key={index} className={`px-sm py-1 tabular-nums ${index ? 'text-on-surface' : ''}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** Horizontal bars for a short ranked list. */
export function BarList({
  title,
  items,
  empty,
  format = formatCount,
  loading,
}: {
  title: string;
  items: { label: string; value: number; note?: string; icon?: string }[];
  empty: string;
  format?: (value: number) => string;
  loading?: boolean;
}) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <section aria-label={title} className="card-section min-w-0">
      <h3 className="font-title text-title-md text-on-surface">{title}</h3>
      {loading ? (
        <div className="flex flex-col gap-sm">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-5 w-full" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="font-body text-body-md text-on-surface-variant">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-sm">
          {items.map((item) => (
            <li key={item.label} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-sm font-body text-body-md">
                <span className="inline-flex min-w-0 items-center gap-xs text-on-surface">
                  {item.icon && <Icon name={item.icon} className="text-[16px] text-on-surface-variant" />}
                  <span className="truncate">{item.label}</span>
                  {item.note && <span className="shrink-0 text-body-sm text-on-surface-variant">{item.note}</span>}
                </span>
                <span className="shrink-0 font-label tabular-nums text-on-surface">{format(item.value)}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-secondary">
                <div className={`h-full rounded-full ${SERIES_BG[0]}`} style={{ width: `${Math.max(item.value ? 2 : 0, (item.value / max) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** How much of a plan limit is used. Status always comes with an icon and words, never colour alone. */
export function UsageMeter({
  icon,
  label,
  used,
  limit,
  format,
  note,
  loading,
}: {
  icon: string;
  label: string;
  used: number | null;
  limit: number | null;
  format: (value: number) => string;
  note?: ReactNode;
  loading?: boolean;
}) {
  const pct = used !== null && limit ? (used / limit) * 100 : null;
  const level = pct === null ? 'none' : pct >= 95 ? 'critical' : pct >= 80 ? 'warning' : 'ok';
  const barColor = level === 'critical' ? 'bg-error' : level === 'warning' ? 'bg-[#B45309] dark:bg-[#F59E0B]' : 'bg-[linear-gradient(90deg,#6D4AFF,#D6246E)] dark:bg-[linear-gradient(90deg,#9D85FF,#F0508A)]';
  return (
    <section aria-label={label} className="card flex min-w-0 flex-col gap-sm p-md">
      <div className="flex items-center justify-between gap-sm">
        <span className="inline-flex items-center gap-sm font-label text-label-lg text-on-surface">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon name={icon} className="text-[18px]" />
          </span>
          {label}
        </span>
        {level === 'warning' && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#B45309]/10 px-2 py-0.5 font-label text-label-sm text-[#92400E] dark:text-[#FBBF24]">
            <Icon name="warning" className="text-[14px]" />
            Near limit
          </span>
        )}
        {level === 'critical' && (
          <span className="inline-flex items-center gap-1 rounded-full bg-error/10 px-2 py-0.5 font-label text-label-sm text-error">
            <Icon name="error" className="text-[14px]" />
            At limit
          </span>
        )}
      </div>
      {loading ? (
        <Skeleton className="h-8 w-full" />
      ) : (
        <>
          <p className="font-body text-body-md text-on-surface">
            <strong className="font-headline text-headline-md tabular-nums">{used === null ? '—' : format(used)}</strong>
            {limit ? <span className="text-on-surface-variant"> of {format(limit)}</span> : null}
          </p>
          {pct !== null && (
            <div
              role="meter"
              aria-label={`${label} used`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(Math.min(100, pct))}
              aria-valuetext={`${Math.round(pct)}%`}
              className="h-2.5 overflow-hidden rounded-full bg-surface-secondary"
            >
              <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.min(100, Math.max(pct > 0 ? 1 : 0, pct))}%` }} />
            </div>
          )}
          {pct !== null && <p className="font-body text-body-sm text-on-surface-variant">{pct < 1 && pct > 0 ? 'Less than 1%' : `${Math.round(pct)}%`} used</p>}
        </>
      )}
      {note && <div className="font-body text-body-sm text-on-surface-variant">{note}</div>}
    </section>
  );
}

export { SERIES_BG, SERIES_FILL, SERIES_SOFT };
