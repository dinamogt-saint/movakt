import type { APIRoute } from 'astro';
import { config } from '../../config';
import { env, issueToken, json, lang, recordPurchase, sendAccessEmail, siteUrl, watchUrl, createCheckoutSession } from '../../lib/server';

export const prerender = false;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const POST: APIRoute = async ({ request }) => {
  const body = (await request.json().catch(() => ({}))) as { email?: string; lang?: string };
  const email = String(body.email ?? '').trim().toLowerCase();
  const l = lang(body.lang);
  if (!EMAIL.test(email) || email.length > 254) return json({ error: 'invalid email' }, 400);
  const base = siteUrl(request);
  const prefix = `/${l}`;

  if (!env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET && config.stripePaymentLink) {
    // Payment Link: Stripe collects the card, the webhook records the purchase; client_reference_id carries the language.
    const link = new URL(config.stripePaymentLink);
    link.searchParams.set('prefilled_email', email);
    link.searchParams.set('locale', l);
    link.searchParams.set('client_reference_id', l);
    return json({ url: link.toString() });
  }

  if (!env.STRIPE_SECRET_KEY) {
    // Mock checkout: localhost, or a preview deploy with ALLOW_MOCK_CHECKOUT=1. Remove that var before launch.
    const host = new URL(request.url).hostname;
    const local = host === 'localhost' || host === '127.0.0.1';
    if (!local && env.ALLOW_MOCK_CHECKOUT !== '1') return json({ error: 'payments not configured' }, 503);
    const externalId = `mock_${crypto.randomUUID()}`;
    const { purchaseId } = await recordPurchase({ source: 'mock', externalId, email, amount: config.priceEur * 100, currency: 'eur', lang: l });
    // the free preview checkout must not become a way to make movakate.com email any address, so it mails only on localhost
    if (local && purchaseId) await sendAccessEmail({ email, lang: l, link: watchUrl(base, await issueToken(purchaseId)) });
    return json({ url: `${prefix}/thanks?session_id=${externalId}` });
  }

  try {
    return json({ url: await createCheckoutSession({ email, lang: l, base }) });
  } catch (e) {
    console.error('checkout', e);
    return json({ error: 'checkout failed' }, 502);
  }
};
