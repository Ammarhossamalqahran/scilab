import type { Env } from './types';

// Outbound mail. The Worker has no email binding of its own: a workers.dev site cannot use Cloudflare's
// send_email, so this is one HTTP call to a provider whose key lives in the Worker's secrets. Unset key
// means nothing is sent and the caller is told so, rather than the message disappearing.
export type MailResult = { sent: boolean; reason?: string };

export async function sendMail(env: Env, to: string, subject: string, text: string, fetchImpl: typeof fetch = fetch): Promise<MailResult> {
  const key = env.RESEND_API_KEY;
  if (!key) return { sent: false, reason: 'not_configured' };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return { sent: false, reason: 'bad_address' };
  try {
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM || 'Mijharak <onboarding@resend.dev>', to: [to], subject, text }),
    });
    return res.ok ? { sent: true } : { sent: false, reason: `http_${res.status}` };
  } catch (e) {
    return { sent: false, reason: 'network' };
  }
}
