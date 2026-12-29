# MovaKT

Landing + sales site for Katerina's 3-lesson posture mini-course. Full spec: docs/SPEC.md. Product context: PRODUCT.md.

- Dev: `npm run dev` (http://localhost:4321)
- All copy lives in src/content/ru.json and src/content/en.json. No hardcoded strings in markup.
- Prices (EUR/RUB, current + crossed-out) and outbound links: src/config.ts only.
- Routes: RU at /ru, EN at /en; `/` redirects by Accept-Language/country. Old /thanks and /access 301 to /ru/....
- Currency (RU and EN): both prices are in the markup (Money.astro) and `<html data-cur>` picks one before paint. Order: `?cur=rub|eur` (testing) > the visitor's €/₽ switch (localStorage) > Russian/Belarusian device time zone (survives a VPN) > Cloudflare country RU/BY > euros. Roubles preselect Tribute in the pay dialog; both methods are offered on both languages.
- Page: src/components/Landing.astro (takes `t` + `lang`). Service pages use src/components/Shell.astro.
- Design direction contract: .impeccable/surfaces/src-pages-index-astro.md. Palette «Мел и кобальт»: white ground (#fafafb), graphite ink (#15171c), cobalt (#2747d6) only on the lesson numbers. Colour otherwise lives in photos. Square corners, no shadows/gradients, 1px lines, Onest.

## Stage 2 (payments, access)
- Runs on Cloudflare Workers via @astrojs/cloudflare (static pages + server routes). Bindings in wrangler.jsonc, secrets in .dev.vars (template: .dev.vars.example).
- D1: `npx wrangler d1 migrations apply movakt --local` (migrations/).
- No STRIPE_SECRET_KEY → mock checkout (localhost only): purchase + token are created instantly, email is printed to the dev log.
- No RESEND_API_KEY → emails go to the dev log. No BUNNY_* → video placeholders on /watch.
- Signature test: `node --experimental-strip-types src/lib/stripe-sig.test.ts`.
- Deploy: `npx astro build && npx wrangler deploy` → https://movakt.dmrozenbergs.workers.dev. Remote D1 migrations: `npx wrangler d1 migrations apply movakt --remote`.
- Card payments: with STRIPE_WEBHOOK_SECRET set (and no STRIPE_SECRET_KEY) the dialog sends buyers to Katya's Stripe Payment Link (config.stripePaymentLink) with prefilled email, locale and client_reference_id=lang; the webhook grants access. In Stripe: webhook → /api/stripe-webhook (checkout.session.completed, checkout.session.async_payment_succeeded); Payment Link after-payment redirect → <site>/thanks?session_id={CHECKOUT_SESSION_ID}.
- Tribute (RU): Tribute posts `new_digital_product` / `digital_product_refunded` to /api/tribute-webhook (trbt-signature = HMAC of the body with TRIBUTE_API_KEY; TRIBUTE_PRODUCT_IDS in wrangler.jsonc vars limits which products count; unset since 2026-12-29, when OzL (194417) was deleted and the link went back to the old product web.tribute.tg/p/LNb, whose id is not known yet). The purchase is stored with the buyer's telegram_user_id. The product's after-purchase message links to our bot; any message to the bot @movakate_bot (/api/telegram-webhook, TELEGRAM_BOT_TOKEN) except /help replies with a fresh one-time /watch link if that Telegram id paid, else buy/ask buttons. Open GET /api/telegram-webhook once after setting the token: it registers the webhook and the /lessons, /help menu. The old shared multi-use link (TRIBUTE_SHARED_TOKEN) was deleted 2026-12-18. A new one was set 2026-12-29 only for Tribute moderation to review the lessons: delete the secret once the product is approved.
- Access (card buyers): every /watch/<token> link is one-time. GET shows a button (mail scanners must not spend it); POST spends the token, creates a `sessions` row and sets the `mova_s` cookie (path /watch, 1 year), then /watch shows the lessons. Max 3 devices per purchase; a 4th sign-in drops the oldest. The thanks page, the purchase email and each /access resend use separate tokens. Revoking all of a purchase's tokens also kills its sessions.
- Sign-ups go to Telegram (config.diagnosticsChat: chat with Katya, message prefilled; config.courseChannel: pre-sign-up channel). Old /ru|en/book and /ru|en/waitlist 302 there. The old form backend (api/lead, admin/leads) was removed; the D1 `leads` table is left unused.
- Videos: Bunny Stream library MOVA (BUNNY_LIBRARY_ID, BUNNY_VIDEO_IDS in lesson order, BUNNY_TOKEN_KEY: all secrets). Library allows only movakate.com + workers.dev, embed and CDN token auth on, direct play off; embeds are signed for 6 h. YOUTUBE_VIDEO_IDS is the fallback when Bunny is unset.
- Mock checkout is off in production (ALLOW_MOCK_CHECKOUT removed 2026-12-07; mock purchases' tokens revoked). It still works on localhost.
