import { useId } from 'react';
import { Link } from 'react-router-dom';
import { SCHEDULE_MAX_DAYS, formatScheduleTimeInline, scheduleProblem } from '../../services/scheduled';
import { Icon } from '../ui/Icon';
import { Toggle } from '../ui/Toggle';

const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

interface ScheduleControlProps {
  /** Leave out for an always-on picker (no switch), e.g. when rescheduling. */
  enabled?: boolean;
  onEnabledChange?: (on: boolean) => void;
  value: Date;
  onChange: (at: Date) => void;
  /** Story editor: light text on a dark sheet. */
  dark?: boolean;
  disabled?: boolean;
  label?: string;
  /** Show the "Scheduled content" link under the picker. */
  showLink?: boolean;
  onLink?: () => void;
}

/** iOS-style grouped list: "Schedule" switch, then Date and Time rows with the system pickers. */
export function ScheduleControl({ enabled, onEnabledChange, value, onChange, dark = false, disabled, label = 'Schedule', showLink = true, onLink }: ScheduleControlProps) {
  const ids = useId();
  const on = enabled ?? true;
  const problem = on ? scheduleProblem(value) : null;
  const today = new Date();
  const last = new Date(Date.now() + SCHEDULE_MAX_DAYS * 86_400_000);

  function setDate(day: string) {
    if (!day) return;
    const next = new Date(`${day}T${localTime(value)}`);
    if (!Number.isNaN(next.getTime())) onChange(next);
  }
  function setTime(time: string) {
    if (!time) return;
    const next = new Date(`${localDate(value)}T${time}`);
    if (!Number.isNaN(next.getTime())) onChange(next);
  }

  const group = dark ? 'bg-white/10 text-white' : 'bg-surface-secondary text-on-surface';
  const divider = dark ? 'border-white/10' : 'border-outline-variant';
  const muted = dark ? 'text-white/70' : 'text-on-surface-variant';
  const chip = `rounded-lg px-2.5 py-1.5 font-label text-[15px] tabular-nums outline-none focus-visible:ring-2 disabled:opacity-60 ${
    dark ? 'bg-white/15 text-white [color-scheme:dark] focus-visible:ring-white/70' : 'bg-surface text-on-surface shadow-sm focus-visible:ring-primary'
  }`;

  return (
    <div className="flex flex-col gap-xs">
      <div className={`overflow-hidden rounded-[12px] ${group}`}>
        <div className="flex min-h-[52px] items-center gap-sm px-sm py-2">
          <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[7px] bg-[#5856D6] text-white">
            <Icon name="calendar_today" className="text-[16px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span id={`${ids}-label`} className="block font-label text-[16px] leading-tight">{label}</span>
            <span id={`${ids}-hint`} className={`block font-body text-[13px] leading-tight ${muted}`}>
              {on ? `Shares ${formatScheduleTimeInline(value)}` : 'Share it later, automatically'}
            </span>
          </span>
          {enabled !== undefined && onEnabledChange && (
            <Toggle checked={on} onChange={onEnabledChange} labelledBy={`${ids}-label`} describedBy={`${ids}-hint`} disabled={disabled} />
          )}
        </div>
        {on && (
          <>
            <label className={`flex min-h-[48px] items-center justify-between gap-sm border-t px-sm py-1.5 ${divider}`}>
              <span className="font-body text-[16px]">Date</span>
              <input
                type="date"
                value={localDate(value)}
                min={localDate(today)}
                max={localDate(last)}
                onChange={(event) => setDate(event.target.value)}
                disabled={disabled}
                className={chip}
                aria-describedby={`${ids}-problem`}
              />
            </label>
            <label className={`flex min-h-[48px] items-center justify-between gap-sm border-t px-sm py-1.5 ${divider}`}>
              <span className="font-body text-[16px]">Time</span>
              <input
                type="time"
                value={localTime(value)}
                step={60}
                onChange={(event) => setTime(event.target.value)}
                disabled={disabled}
                className={chip}
                aria-describedby={`${ids}-problem`}
              />
            </label>
          </>
        )}
      </div>
      {on && (
        <p id={`${ids}-problem`} role={problem ? 'alert' : undefined} className={`px-sm font-body text-[13px] leading-snug ${problem ? (dark ? 'text-[#FF8A80]' : 'text-error') : muted}`}>
          {problem ?? (
            <>
              Times are in your time zone. You can change or cancel it any time in{' '}
              {showLink ? (
                <Link to="/scheduled" onClick={onLink} className={`font-label underline ${dark ? 'text-white' : 'text-on-surface'}`}>Scheduled content</Link>
              ) : (
                'Scheduled content'
              )}
              .
            </>
          )}
        </p>
      )}
    </div>
  );
}
