import type { APIRoute } from 'astro';
import { config } from '../../config';
import ru from '../../content/ru.json';
import { env, json, sendTelegramAccess, siteUrl, telegram, telegramSecret } from '../../lib/server';

export const prerender = false;

// Opening this URL once points the bot at this site. Harmless to repeat: it can only set this same webhook.
export const GET: APIRoute = async ({ request }) => {
  if (!env.TELEGRAM_BOT_TOKEN) return json({ error: 'TELEGRAM_BOT_TOKEN not set' }, 503);
  return json(await telegram('setWebhook', {
    url: `${siteUrl(request)}/api/telegram-webhook`,
    secret_token: await telegramSecret(),
    allowed_updates: ['message'],
  }));
};

export const POST: APIRoute = async ({ request }) => {
  if (!env.TELEGRAM_BOT_TOKEN || request.headers.get('x-telegram-bot-api-secret-token') !== (await telegramSecret())) {
    return json({ error: 'forbidden' }, 403);
  }
  const update = (await request.json().catch(() => ({}))) as { message?: { chat?: { id: number; type: string } } };
  const chat = update.message?.chat;
  if (!chat || chat.type !== 'private') return json({ ok: true });
  console.log('tg message from', chat.id); // support: match a buyer's complaint to their Telegram id
  // Any message counts as /start: the buyer gets a fresh one-time link, or instructions if no payment is on file.
  if (!(await sendTelegramAccess(chat.id, siteUrl(request)))) {
    await telegram('sendMessage', {
      chat_id: chat.id,
      text: ru.bot.none.replace('{buy}', config.tributeUrl).replace('{help}', config.telegram),
      link_preview_options: { is_disabled: true },
    });
  }
  return json({ ok: true });
};
