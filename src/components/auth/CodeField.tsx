interface CodeFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
}

/** The big centred verification-code input from the Stitch "Check your inbox" screen. */
export function CodeField({ id, value, onChange, hint }: CodeFieldProps) {
  return (
    <div className="field">
      <label htmlFor={id} className="field-label">
        Verification code
      </label>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={8}
        required
        autoFocus
        placeholder="0 0 0 0 0 0"
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 8))}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="input py-3.5 text-center font-headline text-title-lg tabular-nums tracking-widest"
      />
      {hint && (
        <p id={`${id}-hint`} className="field-hint">
          {hint}
        </p>
      )}
    </div>
  );
}

export const isValidCode = (code: string) => /^\d{6,8}$/.test(code);
