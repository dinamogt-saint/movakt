import type { APIRoute } from 'astro';
import { config } from '../../config';
import ru from '../../content/ru.json';
import { env, json, sendTelegramAccess, siteUrl, telegram, telegramSecret } from '../../lib/server';

export const prerender = false;
const b = ru.bot;
const buyButton = { text: b.buy.replace('{price}', String(config.priceRub)), url: config.tributeUrl };
const askButton = { text: b.ask, url: config.telegramDm };

// Opening this URL once points the bot at this site and sets its command menu. Harmless to repeat.
export const GET: APIRoute = async ({ request }) => {
  if (!env.TELEGRAM_BOT_TOKEN) return json({ error: 'TELEGRAM_BOT_TOKEN not set' }, 503);
  const webhook = await telegram('setWebhook', {
    url: `${siteUrl(request)}/api/telegram-webhook`,
    secret_token: await telegramSecret(),
    allowed_updates: ['message'],
  });
  const commands = await telegram('setMyCommands', {
    commands: [
      { command: 'lessons', description: b.cmdLessons },
      { command: 'help', description: b.cmdHelp },
    ],
  });
  return json({ webhook, commands });
};

export const POST: APIRoute = async ({ request }) => {
  if (!env.TELEGRAM_BOT_TOKEN || request.headers.get('x-telegram-bot-api-secret-token') !== (await telegramSecret())) {
    return json({ error: 'forbidden' }, 403);
  }
  const update = (await request.json().catch(() => ({}))) as { message?: { text?: string; chat?: { id: number; type: string } } };
  const chat = update.message?.chat;
  if (!chat || chat.type !== 'private') return json({ ok: true });
  console.log('tg message from', chat.id); // support: match a buyer's complaint to their Telegram id

  if (/^\/help\b/.test(update.message?.text ?? '')) {
    await telegram('sendMessage', { chat_id: chat.id, text: b.help, reply_markup: { inline_keyboard: [[buyButton], [askButton]] } });
    return json({ ok: true });
  }
  // /start, /lessons or any other message: a fresh one-time link if this Telegram id paid, else how to buy.
  if (!(await sendTelegramAccess(chat.id, siteUrl(request)))) {
    await telegram('sendMessage', { chat_id: chat.id, text: b.none, reply_markup: { inline_keyboard: [[buyButton], [askButton]] } });
  }
  return json({ ok: true });
};
