import type { ReactNode } from 'react';
import { Icon } from './Icon';

interface StatusCardProps {
  icon: string;
  title: string;
  text?: string;
  action?: ReactNode;
  spin?: boolean;
  className?: string;
}

/** Loading, empty and error states, all in the same card style. */
export function StatusCard({ icon, title, text, action, spin, className = '' }: StatusCardProps) {
  return (
    <div
      role={spin ? 'status' : undefined}
      className={`card flex flex-col items-center gap-sm px-lg py-2xl text-center ${className}`}
    >
      <Icon name={icon} className={`text-[28px] text-accent ${spin ? 'animate-spin' : ''}`} />
      <p className="font-title text-title-lg text-on-surface">{title}</p>
      {text && <p className="max-w-sm text-pretty font-body text-body-md text-on-surface-variant">{text}</p>}
      {action && <div className="mt-sm">{action}</div>}
    </div>
  );
}

export function LoadingCard({ label = 'Loading…' }: { label?: string }) {
  return <StatusCard icon="progress_activity" title={label} spin />;
}
