import { useState } from 'react';
import { Icon } from '../ui/Icon';

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
  placeholder?: string;
  minLength?: number;
  hint?: string;
}

export function PasswordField({ id, label, value, onChange, autoComplete, placeholder, minLength, hint }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const hintId = `${id}-hint`;
  return (
    <div className="field">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="relative flex items-center">
        <Icon name="lock" className="input-icon" />
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          required
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          placeholder={placeholder}
          minLength={minLength}
          aria-describedby={hint ? hintId : undefined}
          className="input pl-10 pr-11"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-controls={id}
          className="icon-btn absolute right-1.5 h-8 w-8"
        >
          <Icon name={visible ? 'visibility_off' : 'visibility'} className="text-[18px]" />
        </button>
      </div>
      {hint && (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      )}
    </div>
  );
}
