// Weekly digest — a Supabase Edge Function (runs on Supabase, NOT on GitHub Pages).
// Sends each opted-in person a Sunday summary of posts from people they follow, via Resend.
//
// Secrets (set with `supabase secrets set ...`, never commit them):
//   RESEND_API_KEY  – Resend API key with sending access
//   DIGEST_FROM     – e.g. "realfeed. <digest@realfeed.sbs>" (domain must be verified in Resend)
//   CRON_SECRET     – long random string; the cron job sends it in the x-cron-secret header
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.

import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const SITE_URL = 'https://realfeed.sbs';
const BATCH_SIZE = 100; // Resend batch API limit

interface DigestPost {
  id: string;
  type: string;
  body: string;
  author: string;
  handle: string;
}

interface DigestRow {
  user_id: string;
  email: string;
  display_name: string;
  posts: DigestPost[] | null;
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function renderEmail(row: DigestRow, posts: DigestPost[]) {
  const items = posts
    .map(
      (post) => `
        <tr><td style="padding:16px 0;border-bottom:1px solid #E5E5EA;">
          <p style="margin:0 0 4px;font-size:13px;color:#6E6E73;">${escapeHtml(post.author)} · @${escapeHtml(post.handle)}</p>
          <p style="margin:0 0 8px;font-size:16px;line-height:24px;color:#1D1D1F;">${escapeHtml(post.body)}</p>
          <a href="${SITE_URL}/post/${post.id}" style="font-size:14px;font-weight:600;color:#9E0B32;">Open on realfeed.</a>
        </td></tr>`,
    )
    .join('');

  return `<!doctype html><html><body style="margin:0;background:#FAFAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="100%" style="max-width:560px;background:#FFFFFF;border:1px solid #E5E5EA;border-radius:20px;" cellpadding="0" cellspacing="0">
      <tr><td style="padding:32px;">
        <p style="margin:0 0 4px;font-size:20px;font-weight:700;color:#1D1D1F;">realfeed.</p>
        <h1 style="margin:16px 0 8px;font-size:24px;line-height:30px;color:#1D1D1F;">Your week, ${escapeHtml(row.display_name)}.</h1>
        <p style="margin:0 0 8px;font-size:14px;color:#6E6E73;">A few moments from people you follow.</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${items}</table>
        <p style="margin:24px 0 0;font-size:13px;color:#6E6E73;">
          You get this because the weekly digest is on.
          <a href="${SITE_URL}/settings#notifications" style="color:#6E6E73;">Turn it off in Settings</a>.
        </p>
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
}

Deno.serve(async (req) => {
  const cronSecret = Deno.env.get('CRON_SECRET');
  if (!cronSecret || req.headers.get('x-cron-secret') !== cronSecret) {
    return new Response('Unauthorized', { status: 401 });
  }

  const resendKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('DIGEST_FROM');
  if (!resendKey || !from) {
    return new Response('RESEND_API_KEY and DIGEST_FROM must be set', { status: 500 });
  }

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  const { data, error } = await supabase.rpc('weekly_digest_batch');
  if (error) {
    console.error('weekly_digest_batch failed', error);
    return new Response('Could not load digest data', { status: 500 });
  }

  const emails = (data as DigestRow[])
    .filter((row) => row.posts && row.posts.length > 0)
    .map((row) => ({
      from,
      to: [row.email],
      subject: 'Your week on realfeed.',
      html: renderEmail(row, row.posts!),
      headers: { 'List-Unsubscribe': `<${SITE_URL}/settings#notifications>` },
    }));

  let sent = 0;
  for (let i = 0; i < emails.length; i += BATCH_SIZE) {
    const batch = emails.slice(i, i + BATCH_SIZE);
    const response = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(batch),
    });
    if (!response.ok) {
      console.error('Resend batch failed', response.status, await response.text());
      continue;
    }
    sent += batch.length;
    await new Promise((resolve) => setTimeout(resolve, 1000)); // stay well under Resend rate limits
  }

  return Response.json({ recipients: emails.length, sent });
});
