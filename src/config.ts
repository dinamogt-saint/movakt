// Single place to change prices and outbound links.
export const config = {
  priceEur: 9, // what Stripe charges
  priceEurOld: 18, // shown crossed out
  priceRub: 990, // Tribute product price (set the same in Tribute)
  priceRubOld: 1800, // shown crossed out
  tributeUrl: 'https://web.tribute.tg/p/OzL',
  // Katya's Stripe Payment Link; used once STRIPE_WEBHOOK_SECRET is set (the webhook is what grants access).
  stripePaymentLink: 'https://buy.stripe.com/fZu5kwbsn9Qv89UgOufUQ04',
  // Visitors from these countries see roubles and pay via Tribute by default.
  rubCountries: ['RU', 'BY'],
  diagnosticsEur: 50,
  diagnosticsBuyerEur: 35, // posture check price for people who bought the 3 lessons
  // sign-ups go straight to Telegram: a chat with Katya with the message prefilled, and the course pre-sign-up channel
  diagnosticsChat: 'https://t.me/m/Jesi5SlTNTlk',
  courseChannel: 'https://t.me/+MEPYbXfRhWxhODI0',
  instagram: 'https://www.instagram.com/kate.himicheva/',
  telegram: 'https://t.me/katerinahim', // channel
  telegramDm: 'https://t.me/katerinahimicheva', // Katya's personal chat: questions, reviews
  email: 'hellomovakate@gmail.com',
};

export type Currency = 'eur' | 'rub';

export const prices = (c: Currency) =>
  c === 'rub'
    ? { now: `${config.priceRub} ₽`, old: `${config.priceRubOld} ₽` }
    : { now: `€${config.priceEur}`, old: `€${config.priceEurOld}` };

// Country from Cloudflare (request.cf / CF-IPCountry header); falls back to EUR.
export function currencyFor(request: Request): Currency {
  const cf = (request as Request & { cf?: { country?: string } }).cf;
  const country = (cf?.country || request.headers.get('cf-ipcountry') || '').toUpperCase();
  return config.rubCountries.includes(country) ? 'rub' : 'eur';
}
