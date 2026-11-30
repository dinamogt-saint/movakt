# MovaKT

Landing + sales site for Katerina's 3-lesson posture mini-course. Full spec: docs/SPEC.md. Product context: PRODUCT.md.

- Dev: `npm run dev` (http://localhost:4321)
- All copy lives in src/content/ru.json and src/content/en.json. No hardcoded strings in markup.
- Prices (EUR/RUB, current + crossed-out) and outbound links: src/config.ts only.
- Routes: RU at /ru, EN at /en; `/` redirects by Accept-Language/country. Old /thanks and /access 301 to /ru/....
- Landing pages are server-rendered: currency follows the visitor's country (RU/BY → roubles + Tribute preselected, else euros). Test with `?cur=rub` / `?cur=eur`. EN always shows euros (card only).
- Page: src/components/Landing.astro (takes `t` + `lang`). Service pages use src/components/Shell.astro.
- Design direction contract: .impeccable/surfaces/src-pages-index-astro.md. Palette «Мел и кобальт»: white ground (#fafafb), graphite ink (#15171c), cobalt (#2747d6) only on the lesson numbers. Colour otherwise lives in photos. Square corners, no shadows/gradients, 1px lines, Onest.

## Stage 2 (payments, access)
- Runs on Cloudflare Workers via @astrojs/cloudflare (static pages + server routes). Bindings in wrangler.jsonc, secrets in .dev.vars (template: .dev.vars.example).
- D1: `npx wrangler d1 migrations apply movakt --local` (migrations/).
- No STRIPE_SECRET_KEY → mock checkout (localhost only): purchase + token are created instantly, email is printed to the dev log.
- No RESEND_API_KEY → emails go to the dev log. No BUNNY_* → video placeholders on /watch.
- Signature test: `node --experimental-strip-types src/lib/stripe-sig.test.ts`.
- Deploy: `npx astro build && npx wrangler deploy` → https://movakt.dmrozenbergs.workers.dev. Remote D1 migrations: `npx wrangler d1 migrations apply movakt --remote`.
- Preview has `ALLOW_MOCK_CHECKOUT=1` in wrangler.jsonc vars (free mock checkout). Delete it before launch.
