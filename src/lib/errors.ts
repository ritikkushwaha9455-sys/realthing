interface MaybeError {
  code?: string;
  name?: string;
  message?: string;
}

const AUTH_MESSAGES: Record<string, string> = {
  user_banned: 'This account has been blocked by Realfeed. Contact support if you think this is a mistake.',
  invalid_credentials: 'That email and password don’t match. Try again or reset your password.',
  email_not_confirmed: 'Confirm your email first. We’ve sent you a new code.',
  user_already_exists: 'An account with this email already exists. Log in instead.',
  email_exists: 'An account with this email already exists. Log in instead.',
  over_email_send_rate_limit: 'Too many emails sent. Wait a minute, then try again.',
  over_request_rate_limit: 'Too many attempts. Wait a moment, then try again.',
  otp_expired: 'That code is wrong or has expired. Check the latest email or request a new code.',
  otp_disabled: 'No account uses that email yet. Create an account instead.',
  signup_disabled: 'New sign-ups are turned off right now.',
  same_password: 'Choose a password you haven’t used here before.',
  weak_password: 'Choose a stronger password: at least 8 characters.',
};

const DB_MESSAGES: Record<string, string> = {
  '23505': 'That’s already taken.',
  '42501': 'You don’t have permission to do that.',
  PGRST116: 'That couldn’t be found. It may have been deleted.',
};

const TECHNICAL = /permission denied|row-level security|violates|relation |function |column |syntax|constraint|null value|duplicate key|invalid input/i;
const isFriendly = (message: string) => /^[A-Z]/.test(message) && !TECHNICAL.test(message) && message.length < 200;

function isNetworkError(error: MaybeError) {
  return error.name === 'AuthRetryableFetchError' || /failed to fetch|networkerror|load failed/i.test(error.message ?? '');
}

/** Short, actionable message for anything that can go wrong talking to Supabase. */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (!error) return fallback;
  const err = error as MaybeError;
  if (err.code && AUTH_MESSAGES[err.code]) return AUTH_MESSAGES[err.code];
  // Messages written for people in our database functions (e.g. "This account isn’t accepting new messages.")
  if (err.code && /^(42501|22023|22001|P0002|53400|P0001)$/.test(err.code) && err.message && isFriendly(err.message)) return err.message;
  if (err.code && DB_MESSAGES[err.code]) return DB_MESSAGES[err.code];
  if (isNetworkError(err)) return 'Can’t reach realfeed. Check your connection and try again.';
  if (error instanceof Error && error.message && !/^[A-Z_]+$/.test(error.message)) return error.message;
  return fallback;
}
