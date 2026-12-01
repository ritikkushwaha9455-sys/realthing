interface FormAlertProps {
  message: string | null;
  tone?: 'error' | 'success';
}

/** Inline form message. Newly inserted role="alert"/"status" content is announced by screen readers. */
export function FormAlert({ message, tone = 'error' }: FormAlertProps) {
  if (!message) return null;
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} className={tone === 'error' ? 'alert-error' : 'alert-success'}>
      {message}
    </p>
  );
}
