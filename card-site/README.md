# Card Gallery: online 3D card viewer

A shared online collection of 3D trading cards, built to hold 1,000–10,000 cards.

- **Gallery** (`/`): thumbnail grid with search (name, number, character, set), rarity and finish filters, sorting, and infinite scroll. Filtered views have their own URL, so they can be shared.
- **Card page** (`/card.html?id=…`): the 3D card with Turn, Auto-rotate and Light sliders, plus Flip, Sway and Reset. Two finishes: Matte (no shine) and Reflection (glossy coat with glare).
- **Admin** (`/admin.html`, needs the admin token):
  - Batch upload: drop many photos and each card is found and straightened in the browser.
  - Low-confidence photos are flagged "Check corners".
  - Number and name are read from file names like `BP01-012 Ultraman Geed.jpg`.
  - Edit or delete existing cards.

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

6. (Optional) Add the two starter cards:

```bash
SITE=https://card-site.pages.dev ADMIN_TOKEN=your-token npm run seed
```

**Later updates:** run `npm run deploy` again.

**Own domain:** Cloudflare dashboard → Workers & Pages → card-site → Custom domains.

**Extra admin protection (recommended):** Cloudflare Zero Trust → Access → add an application for `card-site.pages.dev/admin*` and `/api/admin/*`, allowing only your email. The token check stays in place as well.

**Heavy traffic:** images are served through the `/img/` function, which counts toward the free 100,000 requests a day. To serve them straight from R2 instead, connect a custom domain to the R2 bucket and set `PUBLIC_IMG_BASE` in `wrangler.toml` to that URL.

## Adding cards

- Shoot each card flat on a plain table, from straight above, with the card filling a good part of the frame.
- **Fronts only** mode uses the standard red back for every card. This is best for normal cards, and the standard back looks cleaner than a back photo.
- **Front + back pairs** mode pairs files in file-name order: 1st front, 2nd back, 3rd front, and so on. Use it only for cards with a different back.
- Tiles marked **Check corners** need a look: open *Adjust corners* and drag the dots onto the card's corners.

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
