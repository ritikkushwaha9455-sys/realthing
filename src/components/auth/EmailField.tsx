import { Icon } from '../ui/Icon';

interface EmailFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  label?: string;
  disabled?: boolean;
}

export function EmailField({ id, value, onChange, label = 'Email address', disabled }: EmailFieldProps) {
  return (
    <div className="field">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="relative flex items-center">
        <Icon name="mail" className="input-icon" />
        <input
          id={id}
          type="email"
          required
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          className="input pl-10"
        />
      </div>
    </div>
  );
}
