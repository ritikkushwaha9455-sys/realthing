// Supabase Edge Function `push` — phone notifications for calls and messages.
// Deploy (done for you by `npm run setup:push`):
//   npx supabase functions deploy push --project-ref YOUR-REF --no-verify-jwt
// See handler.ts for what it does and which secrets it needs.

import { createHandler } from './handler.ts';

Deno.serve(createHandler((name) => Deno.env.get(name)));
