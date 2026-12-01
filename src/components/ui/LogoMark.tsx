/** The Realfeed "R" mark, redrawn as a vector from the brand logo so it stays sharp at every size. */
export function LogoMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 114 100" className={className} fill="currentColor" aria-hidden="true" focusable="false">
      <rect x="0" y="0" width="52" height="100" />
      <path d="M58 0H84A26 26 0 0 1 84 52H58Z" />
      <path d="M58 57V100H114Z" />
    </svg>
  );
}
