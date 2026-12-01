/** Blue tick for accounts verified by Realfeed admins. Same colours in light and dark mode. */
export function VerifiedBadge({ className = 'h-[17px] w-[17px]' }: { className?: string }) {
  return (
    <span className="relative inline-flex shrink-0 align-middle" title="Verified Account">
      <svg viewBox="0 0 24 24" role="img" aria-label="Verified Account" className={className}>
        <path
          d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"
          fill="#1D9BF0"
          stroke="#1D9BF0"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        <path d="m8.4 12.1 2.5 2.5 4.8-5" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
