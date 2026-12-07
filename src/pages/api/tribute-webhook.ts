import type { APIRoute } from 'astro';
import { env, json, recordPurchase, sendTelegramAccess, siteUrl, verifyTributeSignature } from '../../lib/server';

export const prerender = false;

interface Payload {
  product_id?: number | string;
  purchase_id?: number | string;
  amount?: number;
  currency?: string;
  telegram_user_id?: number;
}

const ids = () => (env.TRIBUTE_PRODUCT_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean);

export const POST: APIRoute = async ({ request }) => {
  const body = await request.text();
  const ok = env.TRIBUTE_API_KEY && (await verifyTributeSignature(body, request.headers.get('trbt-signature'), env.TRIBUTE_API_KEY));
  if (!ok) return json({ error: 'bad signature' }, 401);

  const event = JSON.parse(body) as { name?: string; payload?: Payload };
  const p = event.payload ?? {};
  console.log('tribute', event.name, 'product', p.product_id, 'purchase', p.purchase_id);
  // Katya may sell other products on Tribute; only the listed ones open the lessons (unset = every product).
  if (ids().length && !ids().includes(String(p.product_id))) return json({ ok: true });
  if (!p.purchase_id) return json({ ok: true });
  const externalId = `tribute_${p.purchase_id}`;

  if (event.name === 'new_digital_product' && p.telegram_user_id) {
    const { created } = await recordPurchase({
      source: 'tribute', externalId, email: null, telegramUserId: p.telegram_user_id,
      amount: p.amount ?? 0, currency: (p.currency ?? 'rub').toLowerCase(), lang: 'ru',
    });
    // Works only if the buyer already opened the bot; otherwise they get the link on /start.
    if (created) await sendTelegramAccess(p.telegram_user_id, siteUrl(request)).catch((e) => console.error('tribute notify', e));
  } else if (event.name === 'digital_product_refunded') {
    await env.DB.prepare(
      `UPDATE access_tokens SET revoked = 1 WHERE purchase_id = (SELECT id FROM purchases WHERE external_id = ?)`,
    ).bind(externalId).run();
  }
  return json({ ok: true });
};
