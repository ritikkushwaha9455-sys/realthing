/** 3–30 of a–z, 0–9, _ and . — no dot at the start/end and no ".." (same rules as the database). */
export const HANDLE_PATTERN = /^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9._]{3,30}$/;
export const HANDLE_RULES = 'Use 3–30 characters: letters, numbers, underscores, or periods.';
export const MIN_PASSWORD_LENGTH = 8;

/** Turns "@Jamie.Parker" into "jamie.parker". */
export function normalizeHandle(input: string): string {
  return input.trim().replace(/^@+/, '').toLowerCase().replace(/[^a-z0-9._]/g, '').slice(0, 30);
}

export function handleProblem(handle: string): string | null {
  if (!HANDLE_PATTERN.test(handle)) return HANDLE_RULES;
  return null;
}

/** Same-site relative paths only, so ?next= can't send people to another website. */
export function safeNextPath(value: string | null | undefined, fallback = '/'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  return value;
}
