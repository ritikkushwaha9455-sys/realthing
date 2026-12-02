import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { formatCount } from '../../lib/format';
import { formatDay } from '../../services/admin';
import { Icon } from '../ui/Icon';

// Two validated series colours (light / dark): blue = first series, orange = second.
const SERIES_BG = ['bg-[#1D84D6] dark:bg-[#3B9AEA]', 'bg-[#E8590C] dark:bg-[#E2692A]'];
const SERIES_STROKE = ['stroke-[#1D84D6] dark:stroke-[#3B9AEA]', 'stroke-[#E8590C] dark:stroke-[#E2692A]'];
const SERIES_FILL = ['fill-[#1D84D6] dark:fill-[#3B9AEA]', 'fill-[#E8590C] dark:fill-[#E2692A]'];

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
  const body = (
    <>
      <span className="inline-flex items-center gap-xs font-body text-body-sm text-on-surface-variant">
        <Icon name={icon} className={`text-[16px] ${alert ? 'text-error' : ''}`} />
        <span className="truncate">{label}</span>
      </span>
      {loading ? (
        <Skeleton className="h-7 w-16" />
      ) : (
        <span className={`font-headline text-headline-md tabular-nums ${alert ? 'text-error' : 'text-on-surface'}`}>
          {value === null || value === undefined ? '—' : typeof value === 'number' ? formatCount(value) : value}
        </span>
      )}
      {note && !loading && <span className="font-body text-body-sm text-on-surface-variant">{note}</span>}
    </>
  );
  const style = `card flex h-full min-w-0 flex-col gap-1 p-md ${alert ? 'border-error/60' : ''}`;
  return to ? (
    <Link to={to} className={`${style} transition-colors hover:border-on-surface-variant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}>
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

/** One series per day as bars, with hover/tap read-out and a table view. */
export function DayBars({
  title,
  data,
  format = formatCount,
  totalLabel,
  note,
  loading,
  unavailable,
}: {
  title: string;
  data: DayValue[];
  format?: (value: number) => string;
  totalLabel?: (total: number) => string;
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

  return (
    <section aria-label={title} className="card-section min-w-0">
      <div className="flex items-baseline justify-between gap-md">
        <h3 className="font-title text-title-md text-on-surface">{title}</h3>
        {!loading && !unavailable && <span className="shrink-0 font-body text-body-sm text-on-surface-variant">{totalLabel ? totalLabel(total) : format(total)}</span>}
      </div>
      {loading ? (
        <Skeleton className="h-36 w-full" />
      ) : unavailable ? (
        <p className="flex h-36 items-center justify-center rounded-md bg-surface-secondary px-md text-center font-body text-body-sm text-on-surface-variant">{unavailable}</p>
      ) : (
        <>
          <div className="relative">
            <p aria-live="polite" className="h-5 font-body text-body-sm text-on-surface">
              {active ? (
                <>
                  <strong className="font-label tabular-nums">{format(active.value)}</strong> <span className="text-on-surface-variant">· {label(active)}</span>
                </>
              ) : (
                <span className="text-on-surface-variant">{weekly ? 'Per week · ' : ''}Tap or hover a bar</span>
              )}
            </p>
            <div className="flex h-32 items-end gap-[2px] border-b border-outline-variant" onMouseLeave={() => setHover(null)}>
              {points.map((point, index) => (
                <button
                  key={point.day}
                  type="button"
                  aria-label={`${label(point)}: ${format(point.value)}`}
                  onMouseEnter={() => setHover(index)}
                  onFocus={() => setHover(index)}
                  onClick={() => setHover(index)}
                  className="group flex h-full min-w-0 flex-1 items-end focus-visible:outline-none"
                >
                  <span
                    className={`mx-auto w-full max-w-[28px] rounded-t-[4px] ${SERIES_BG[0]} ${hover === null || hover === index ? 'opacity-100' : 'opacity-40'} group-focus-visible:ring-2 group-focus-visible:ring-primary`}
                    style={{ height: point.value ? `${Math.max(3, (point.value / max) * 100)}%` : '1px' }}
                  />
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-between font-body text-body-sm text-on-surface-variant">
            <span>{points[0] ? formatDay(points[0].day) : ''}</span>
            <span>{points.length ? formatDay(points[points.length - 1].end) : ''}</span>
          </div>
          {note && <p className="font-body text-body-sm text-on-surface-variant">{note}</p>}
          <DataTable title={title} head={[weekly ? 'Week' : 'Day', title]} rows={points.map((point) => [label(point), format(point.value)])} />
        </>
      )}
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
  const barColor = level === 'critical' ? 'bg-error' : level === 'warning' ? 'bg-[#B45309] dark:bg-[#F59E0B]' : 'bg-primary';
  return (
    <section aria-label={label} className="card flex min-w-0 flex-col gap-sm p-md">
      <div className="flex items-center justify-between gap-sm">
        <span className="inline-flex items-center gap-xs font-label text-label-lg text-on-surface">
          <Icon name={icon} className="text-[18px] text-on-surface-variant" />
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
              className="h-2 overflow-hidden rounded-full bg-surface-secondary"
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

export { SERIES_BG, SERIES_FILL };
