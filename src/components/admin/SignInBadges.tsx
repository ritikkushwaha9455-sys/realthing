const LABELS: Record<string, string> = { google: 'Google', email: 'Email' };

/** Small pills showing how a member signs in (Google, Email, or both). */
export function SignInBadges({ providers }: { providers: string[] }) {
  const list = providers.length ? providers : ['email'];
  return (
    <span className="inline-flex flex-wrap gap-1">
      {list.map((provider) => (
        <span
          key={provider}
          className={`rounded-full px-2 py-0.5 font-label text-label-sm ${
            provider === 'google' ? 'bg-brand-lime text-on-brand-lime' : 'bg-surface-secondary text-on-surface-variant'
          }`}
        >
          {LABELS[provider] ?? provider}
        </span>
      ))}
    </span>
  );
}
