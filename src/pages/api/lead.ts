import type { APIRoute } from 'astro';
import { env, json, lang } from '../../lib/server';

export const prerender = false;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TG = /^[A-Za-z0-9_]{4,32}$/; // Telegram usernames: 5–32 chars; allow 4 for old ones
const LIMIT = 5; // per hour per IP
const clean = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (clean(b.website, 100)) return json({ ok: true }); // honeypot: bots fill the hidden field
  const type = b.type === 'course' ? 'course' : b.type === 'diagnostics' ? 'diagnostics' : null;
  const firstName = clean(b.firstName, 80);
  const lastName = clean(b.lastName, 80);
  const email = clean(b.email, 254).toLowerCase();
  const telegram = clean(b.telegram, 40).replace(/^@/, '').replace(/^(https?:\/\/)?t\.me\//, '');
  if (!type || !firstName || !lastName || !EMAIL.test(email) || (telegram && !TG.test(telegram))) {
    return json({ error: 'invalid' }, 400);
  }

  // shortcut: check-then-insert like resend-link; a burst can slip past the limit.
  const ip = request.headers.get('cf-connecting-ip') ?? clientAddress ?? 'unknown';
  const since = new Date(Date.now() - 3600_000).toISOString();
  const seen = await env.DB.prepare(`SELECT COUNT(*) AS n FROM resend_requests WHERE key = ? AND created_at > ?`)
    .bind(`lead:${ip}`, since).first<{ n: number }>();
  if ((seen?.n ?? 0) >= LIMIT) return json({ error: 'limited' }, 429);

  const ts = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO resend_requests (key, created_at) VALUES (?, ?)`).bind(`lead:${ip}`, ts),
    env.DB.prepare(
      `INSERT INTO leads (id, type, first_name, last_name, email, telegram, lang, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(crypto.randomUUID(), type, firstName, lastName, email, telegram || null, lang(b.lang), ts),
  ]);
  console.log(`[lead] ${type} ${firstName} ${lastName} ${email} ${telegram ? '@' + telegram : ''}`);
  return json({ ok: true });
};
