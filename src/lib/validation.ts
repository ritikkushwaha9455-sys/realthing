export const HANDLE_PATTERN = /^[a-z0-9_]{3,20}$/;
export const MIN_PASSWORD_LENGTH = 8;

/** Turns "@Jamie.Parker" into "jamieparker". */
export function normalizeHandle(input: string): string {
  return input.trim().replace(/^@+/, '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20);
}

export function handleProblem(handle: string): string | null {
  if (handle.length < 3) return 'Use at least 3 characters.';
  if (!HANDLE_PATTERN.test(handle)) return 'Use letters, numbers and underscores only.';
  return null;
}

/** Same-site relative paths only, so ?next= can't send people to another website. */
export function safeNextPath(value: string | null | undefined, fallback = '/'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  return value;
}
