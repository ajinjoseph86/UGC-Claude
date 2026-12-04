# Card Gallery: online 3D card viewer

A shared online collection of 3D trading cards, built to hold 1,000–10,000 cards.

- **Gallery** (`/`): thumbnail grid with search (name, number, character, set), rarity and finish filters, sorting, and infinite scroll. Filtered views have their own URL, so they can be shared.
- **Card page** (`/card.html?id=…`): the 3D card with Turn, Auto-rotate and Light sliders, plus Flip, Sway and Reset. Each card's reflections come from its own **shine map**, made from your photos, so shiny and matte parts of the card behave like the real thing. Cards with one photo use a finish instead: Matte or Reflection.
- **Admin** (`/admin.html`, needs the admin token):
  - Upload up to 3 photos per side for each card. Cards are found and straightened in the browser, and the angled photos give the shine map.
  - Photos are grouped into cards by file name, by every 3 photos, or one photo per card.
  - Low-confidence photos get a yellow outline: fix them with *Corners*.
  - Number and name are read from file names like `BP01-012 Ultraman Geed 1.jpg`.
  - Edit or delete existing cards.

The site starts empty: add your cards from the admin page.

Everything runs on Cloudflare's free tier:

| Part | Service |
|---|---|
| Pages and JS | Cloudflare Pages (`public/`) |
| API | Pages Functions (`functions/`) |
| Card data | D1 database `cards-db` (`schema.sql`) |
| Card images | R2 bucket `card-images` |

Card images are processed in the browser before upload. The server only stores them; no Claude or other AI API is used.

## Deploy (first time)

You need a free Cloudflare account and Node.js 20 or newer on your computer.

1. Install and sign in:

```bash
cd card-site
```

```bash
npm install
```

```bash
npx wrangler login
```

2. Create the database. Copy the `database_id` it prints into `wrangler.toml`, replacing the zeros.

```bash
npx wrangler d1 create cards-db
```

```bash
npm run db:init:remote
```

3. Create the image bucket. Cloudflare asks you to turn on R2 in the dashboard first; it may ask for a payment method even though usage under 10 GB is free.

```bash
npx wrangler r2 bucket create card-images
```

4. Create the site and set the admin token. Use a long random password: anyone who has it can add and delete cards.

```bash
npx wrangler pages project create card-site --production-branch main
```

```bash
npx wrangler pages secret put ADMIN_TOKEN --project-name card-site
```

5. Publish:

```bash
npm run deploy
```

The site is now at `https://card-site.pages.dev`. Open `/admin.html` and sign in with your token.

**Later updates:** run `npm run deploy` again.

**Already deployed before shine maps were added?** Run this once to add the new columns:

```bash
npm run db:upgrade:remote
```

**Own domain:** Cloudflare dashboard → Workers & Pages → card-site → Custom domains.

**Extra admin protection (recommended):** Cloudflare Zero Trust → Access → add an application for `card-site.pages.dev/admin*` and `/api/admin/*`, allowing only your email. The token check stays in place as well.

**Heavy traffic:** images are served through the `/img/` function, which counts toward the free 100,000 requests a day. To serve them straight from R2 instead, connect a custom domain to the R2 bucket and set `PUBLIC_IMG_BASE` in `wrangler.toml` to that URL.

## Adding cards

**The 3-photo routine** (per side):

1. Put the card flat on a **plain table, mid-grey or dark** (not white: a light card on a white table is hard to find). One lamp on the right, low (about 45°). No flash, no zoom.
2. **Photo 1:** straight down, card filling most of the frame. This is the sharp picture people see.
3. **Photo 2:** from the left, tilted 35–45°, so the lamp's glare shows on the card.
4. **Photo 3:** from the right, tilted 35–45°. Don't move the card or the lamp between photos.
5. Only shoot the back if it differs from the standard back.

Where the glare shows up in one photo but not the others, the card is shiny; where it doesn't change, it's matte. Glare that never reaches part of the card is filled in from the area around it, so let the glare cover as much of the card as you can.

**Grouping photos into cards** (the *Group photos* menu):

- **By file name:** `BP01-012 Ultraman Geed 1.jpg`, `… 2.jpg`, `… 3.jpg`, and `BP01-012 Ultraman Geed back 1.jpg` for the back. The number at the end is ignored; "back" marks back photos.
- **Every 3 photos = 1 card:** for phone photos (`IMG_…`), taken in order: 1st card's 3 photos, then the next card's.
- **Every photo = 1 card:** one photo per card, with the finish you pick (Matte or Reflection).

Each card shows its photos with a **Main** badge on the straightest one (the picture people see) and a preview of the shine map (white = shiny). You can add or remove photos, pick another main photo, or fix corners before uploading. *Shine from photos* can be switched to Matte or Reflection per card.

## Run and test locally

```bash
printf 'ADMIN_TOKEN=local-test-token-123456\n' > .dev.vars
```

```bash
npm run db:init:local
```

```bash
npm run dev
```

The local site runs at http://localhost:8788. In a second terminal, run the browser test. It resets the local database and uses Playwright with Chromium:

```bash
ADMIN_TOKEN=local-test-token-123456 npm test
```
