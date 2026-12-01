import { useTheme, type ThemePreference } from '../../lib/theme';
import { Icon } from '../ui/Icon';

const OPTIONS: { value: ThemePreference; label: string; icon: string }[] = [
  { value: 'system', label: 'System', icon: 'devices' },
  { value: 'light', label: 'Light', icon: 'light_mode' },
  { value: 'dark', label: 'Dark', icon: 'dark_mode' },
];

export function AppearanceCard() {
  const [preference, setPreference] = useTheme();
  return (
    <section aria-labelledby="appearance-heading" className="card-section">
      <div>
        <h2 id="appearance-heading" className="font-title text-title-lg text-on-surface">
          Appearance
        </h2>
        <p className="font-body text-body-sm text-on-surface-variant">“System” follows your phone or computer setting.</p>
      </div>
      <div role="radiogroup" aria-labelledby="appearance-heading" className="grid grid-cols-3 gap-sm">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={preference === option.value}
            onClick={() => setPreference(option.value)}
            className="flex flex-col items-center gap-xs rounded border border-outline-variant px-sm py-md font-label text-label-lg text-on-surface-variant transition-colors duration-state-change hover:bg-surface-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-checked:border-primary aria-checked:text-on-surface"
          >
            <Icon name={option.icon} className="text-[22px]" />
            {option.label}
          </button>
        ))}
      </div>
    </section>
  );
}
