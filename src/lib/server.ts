// Server-only helpers: D1 purchases/tokens, Stripe REST, email, lesson video embeds (Bunny or YouTube).
import { env as cfEnv } from 'cloudflare:workers';
import { config } from '../config';
import ru from '../content/ru.json';
import en from '../content/en.json';

export type Lang = 'ru' | 'en';
export interface Env {
  DB: D1Database;
  SITE_URL?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_ID_EUR?: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  BUNNY_LIBRARY_ID?: string;
  BUNNY_TOKEN_KEY?: string;
  BUNNY_VIDEO_IDS?: string;
  YOUTUBE_VIDEO_IDS?: string;
  TRIBUTE_SHARED_TOKEN?: string;
  TRIBUTE_API_KEY?: string;
  TRIBUTE_PRODUCT_IDS?: string;
  TELEGRAM_BOT_TOKEN?: string;
  ALLOW_MOCK_CHECKOUT?: string;
}
export const env = cfEnv as unknown as Env;
export const lang = (v: unknown): Lang => (v === 'en' ? 'en' : 'ru');
export const copy = (l: Lang) => (l === 'en' ? en : ru);
export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const newToken = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
const now = () => new Date().toISOString();

export function siteUrl(request: Request) {
  return (env.SITE_URL || new URL(request.url).origin).replace(/\/$/, '');
}
export const watchUrl = (base: string, token: string) => `${base}/watch/${token}`;

/** Idempotent on external_id: a repeated webhook returns the existing token and created=false. */
export async function recordPurchase(p: {
  source: 'stripe' | 'tribute' | 'mock';
  externalId: string;
  email: string | null;
  amount: number;
  currency: string;
  lang: Lang;
  telegramUserId?: number | null;
}): Promise<{ token: string; created: boolean; purchaseId?: string }> {
  const existing = await tokenForExternalId(p.externalId);
  if (existing) return { token: existing, created: false };
  const id = crypto.randomUUID();
  const token = newToken();
  const ts = now();
  const res = await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO purchases (id, source, external_id, email, telegram_user_id, amount, currency, lang, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, p.source, p.externalId, p.email, p.telegramUserId ?? null, p.amount, p.currency, p.lang, ts),
    env.DB.prepare(
      `INSERT INTO access_tokens (token, purchase_id, created_at)
       SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM purchases WHERE id = ?)`,
    ).bind(token, id, ts, id),
  ]);
  if (!res[0].meta.changes) {
    // lost a race with a parallel delivery of the same event
    return { token: (await tokenForExternalId(p.externalId))!, created: false };
  }
  return { token, created: true, purchaseId: id };
}

export async function tokenForExternalId(externalId: string): Promise<string | null> {
  const row = await env.DB.prepare(
    `SELECT t.token FROM access_tokens t JOIN purchases p ON p.id = t.purchase_id
     WHERE p.external_id = ? AND t.revoked = 0 ORDER BY t.created_at LIMIT 1`,
  ).bind(externalId).first<{ token: string }>();
  return row?.token ?? null;
}

export const SESSION_COOKIE = 'mova_s';
const MAX_DEVICES = 3; // a 4th sign-in signs out the oldest device, so forwarding links costs the buyer their own access

/** A fresh one-time sign-in token for a purchase (emails and resends each get their own). */
export async function issueToken(purchaseId: string): Promise<string> {
  const token = newToken();
  await env.DB.prepare(`INSERT INTO access_tokens (token, purchase_id, created_at) VALUES (?, ?, ?)`).bind(token, purchaseId, now()).run();
  return token;
}

/** shared = the Tribute link (opens lessons directly); fresh/used = a one-time purchase token; null = unknown or revoked. */
export async function tokenState(token: string): Promise<{ kind: 'shared' | 'fresh' | 'used'; lang: Lang } | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  if (env.TRIBUTE_SHARED_TOKEN && token === env.TRIBUTE_SHARED_TOKEN) return { kind: 'shared', lang: 'ru' };
  const row = await env.DB.prepare(
    `SELECT p.lang, t.used_at FROM access_tokens t JOIN purchases p ON p.id = t.purchase_id WHERE t.token = ? AND t.revoked = 0`,
  ).bind(token).first<{ lang: string; used_at: string | null }>();
  return row ? { kind: row.used_at ? 'used' : 'fresh', lang: lang(row.lang) } : null;
}

/** Spends a one-time token and opens a device session; null if the token was already used, unknown or revoked. */
export async function redeemToken(token: string): Promise<string | null> {
  const ts = now();
  const row = await env.DB.prepare(
    `UPDATE access_tokens SET used_at = ?, last_used_at = ? WHERE token = ? AND used_at IS NULL AND revoked = 0 AND purchase_id IS NOT NULL
     RETURNING purchase_id`,
  ).bind(ts, ts, token).first<{ purchase_id: string }>();
  if (!row) return null;
  const id = newToken();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO sessions (id, purchase_id, created_at) VALUES (?, ?, ?)`).bind(id, row.purchase_id, ts),
    env.DB.prepare(
      `DELETE FROM sessions WHERE purchase_id = ? AND id NOT IN
       (SELECT id FROM sessions WHERE purchase_id = ? ORDER BY created_at DESC LIMIT ${MAX_DEVICES})`,
    ).bind(row.purchase_id, row.purchase_id),
  ]);
  return id;
}

/** Purchase language for a signed-in device, or null. A purchase whose tokens are all revoked loses its sessions too. */
export async function sessionLang(id: string | undefined): Promise<Lang | null> {
  if (!id || !/^[A-Za-z0-9_-]{20,64}$/.test(id)) return null;
  const row = await env.DB.prepare(
    `SELECT p.lang FROM sessions s JOIN purchases p ON p.id = s.purchase_id
     WHERE s.id = ? AND EXISTS (SELECT 1 FROM access_tokens t WHERE t.purchase_id = p.id AND t.revoked = 0)`,
  ).bind(id).first<{ lang: string }>();
  return row ? lang(row.lang) : null;
}

// ---------- Stripe (REST, no SDK) ----------

export async function createCheckoutSession(opts: { email: string; lang: Lang; base: string }) {
  const t = copy(opts.lang);
  const p = new URLSearchParams({
    mode: 'payment',
    customer_email: opts.email,
    locale: opts.lang,
    success_url: `${opts.base}/${opts.lang}/thanks?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${opts.base}/${opts.lang}#price`,
    'metadata[lang]': opts.lang,
    'consent_collection[terms_of_service]': 'required',
    'custom_text[terms_of_service_acceptance][message]': t.mail.waiverCheckout,
  });
  if (env.STRIPE_PRICE_ID_EUR) {
    p.set('line_items[0][price]', env.STRIPE_PRICE_ID_EUR);
  } else {
    p.set('line_items[0][price_data][currency]', 'eur');
    p.set('line_items[0][price_data][unit_amount]', String(config.priceEur * 100));
    p.set('line_items[0][price_data][product_data][name]', t.price.title);
  }
  p.set('line_items[0][quantity]', '1');
  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: p,
  });
  const data = (await res.json()) as { url?: string; error?: { message: string } };
  if (!res.ok || !data.url) throw new Error(data.error?.message ?? `stripe ${res.status}`);
  return data.url;
}

import { hex, verifyStripeSignature, verifyTributeSignature } from './stripe-sig';
export { verifyStripeSignature, verifyTributeSignature };

// ---------- email ----------

export async function sendAccessEmail(opts: { email: string; lang: Lang; link: string }) {
  const m = copy(opts.lang).mail;
  const tg = config.telegram;
  const text = [m.hello, '', m.body, opts.link, '', m.tips, tg, '', m.bye, m.sign].join('\n');
  // Copy is ours and the link is a URL-safe token, so nothing here needs escaping.
  const p = 'margin:0 0 16px;font:16px/1.5 -apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#15171c';
  const html = `<div style="max-width:520px">
<p style="${p}">${m.hello}</p>
<p style="${p}">${m.body}</p>
<p style="margin:0 0 24px"><a href="${opts.link}" style="display:inline-block;padding:14px 28px;background:#15171c;color:#fafafb;text-decoration:none;font:600 16px/1 -apple-system,Segoe UI,Roboto,Arial,sans-serif">${m.open}</a></p>
<p style="${p}">${m.tips} <a href="${tg}" style="color:#2747d6">${tg.replace('https://', '')}</a></p>
<p style="${p}">${m.bye}<br>${m.sign}</p>
</div>`;
  if (!env.RESEND_API_KEY) {
    // shortcut: no Resend key locally, so the email goes to the dev log; set RESEND_API_KEY to send for real.
    console.log(`[mail → ${opts.email}] ${m.subject}\n${text}`);
    return;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: opts.email, reply_to: config.email, subject: m.subject, text, html }),
  });
  if (!res.ok) throw new Error(`resend ${res.status}: ${await res.text()}`);
}

// ---------- Bunny Stream ----------

// ---------- Telegram bot (Tribute buyers get their personal link here) ----------

/** Webhook secret derived from the bot token, so there is no extra secret to manage. */
export async function telegramSecret() {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`movakt-tg:${env.TELEGRAM_BOT_TOKEN}`))).slice(0, 48);
}

export async function telegram(method: string, body: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json() as Promise<{ ok: boolean; description?: string }>;
}

/** Sends a fresh one-time link if this Telegram user has a live Tribute purchase. False = no purchase found. */
export async function sendTelegramAccess(chatId: number, base: string): Promise<boolean> {
  const row = await env.DB.prepare(
    `SELECT p.id FROM purchases p WHERE p.telegram_user_id = ?
     AND EXISTS (SELECT 1 FROM access_tokens t WHERE t.purchase_id = p.id AND t.revoked = 0)
     ORDER BY p.created_at DESC LIMIT 1`,
  ).bind(chatId).first<{ id: string }>();
  if (!row) return false;
  const b = ru.bot;
  const r = await telegram('sendMessage', {
    chat_id: chatId,
    text: b.access,
    reply_markup: { inline_keyboard: [[{ text: b.open, url: watchUrl(base, await issueToken(row.id)) }]] },
  });
  if (!r.ok) console.error('telegram sendMessage', chatId, r.description);
  return true;
}

const idList = (v?: string) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/** Lesson iframe URLs: Bunny (signed) when configured, else unlisted YouTube, else null (placeholder). */
export async function lessonEmbeds(count: number): Promise<(string | null)[]> {
  const ids = idList(env.BUNNY_VIDEO_IDS);
  const lib = env.BUNNY_LIBRARY_ID;
  if (!lib || !ids.length) {
    // shortcut: unlisted YouTube IDs are visible in the page source and can be shared; move to Bunny before launch.
    const yt = idList(env.YOUTUBE_VIDEO_IDS);
    return Array.from({ length: count }, (_, i) =>
      yt[i] ? `https://www.youtube-nocookie.com/embed/${yt[i]}?rel=0&modestbranding=1&playsinline=1` : null,
    );
  }
  const key = env.BUNNY_TOKEN_KEY;
  const expires = Math.floor(Date.now() / 1000) + 6 * 3600;
  return Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const id = ids[i];
      if (!lib || !id) return null;
      const base = `https://iframe.mediadelivery.net/embed/${lib}/${id}?autoplay=false&preload=false`;
      if (!key) return base;
      const sig = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key + id + expires)));
      return `${base}&token=${sig}&expires=${expires}`;
    }),
  );
}
