# PSA Cert Watch

Monitor online marketplaces for **PSA-graded Pokémon cards** by **certificate
number** and **card name**, to help identify cards that may have been stolen and
flag them for reporting.

You provide a watchlist of PSA cert numbers + card names. The tool periodically
searches supported marketplaces, matches listings against your watchlist, and
alerts you (Discord/Slack webhook) while surfacing every hit on a web dashboard.

> ⚠️ **Matches are leads, not proof.** A cert number appearing in a listing does
> not by itself prove theft. Always verify the certificate at
> [psacard.com/cert](https://www.psacard.com/cert), confirm ownership, and work
> with the marketplace and law enforcement before making accusations.

---

## How matching works

For every listing, the engine compares against each active watch item:

- **Cert match → high confidence.** The exact cert number (digits only, so
  `1234-5678`, `PSA 12345678`, etc. all normalize the same) appears in the
  listing title or description.
- **Name match → medium confidence.** The cert isn't visible, but every
  significant word of the card name is present (common words like `psa`, `holo`,
  `mint`, `pokemon` are ignored).
- **Partial name → low.** Most (≥60%) name tokens present; surfaced as a weak
  lead only when combined with other signals — a bare partial name alone is not
  reported, to keep noise down.

Cert numbers are the strong signal because PSA buyers/sellers routinely put the
cert number in the listing so it can be looked up.

## Supported marketplaces

| Adapter     | Source                        | Method             | Reliability |
| ----------- | ----------------------------- | ------------------ | ----------- |
| `ebay`      | eBay                          | **Browse API**     | High — recommended foundation |
| `comc`      | COMC                          | Static HTML scrape | Best-effort |
| `heritage`  | Heritage Auctions             | Static HTML scrape | Best-effort |
| `pwcc`      | PWCC Marketplace              | **Headless browser** | Best-effort |
| `goldin`    | Goldin Auctions               | **Headless browser** | Best-effort |
| `mercari`   | Mercari                       | **Headless browser** | Best-effort |
| `tcgplayer` | TCGplayer                     | **Headless browser** | Best-effort |
| `facebook`  | Facebook Marketplace          | _stub_             | Requires authenticated browser (not implemented) |

**On scrapers.** Two scraping strategies are used:

- **Static** (`comc`, `heritage`) — fetch the server-rendered search page and
  parse it with CSS selectors. Fast and cheap.
- **Headless browser** (`pwcc`, `goldin`, `mercari`, `tcgplayer`) — these sites
  build their results client-side, so a plain HTTP fetch returns an empty shell.
  These adapters load the page in a real headless Chromium (Playwright), wait
  for results to render, scroll to trigger lazy loading, then parse the rendered
  HTML with the same selectors. Controlled by `ENABLE_BROWSER` (default on).

The eBay adapter uses a real API and is still the most reliable — **enable eBay
first.** Selectors and per-site render settings live in
[`src/adapters/sites.ts`](src/adapters/sites.ts) and are easy to tune.

### Headless browser setup

Browser scraping needs a Chromium binary. Install it once:

```bash
npx playwright install chromium
```

The tool auto-detects a Chromium under `PLAYWRIGHT_BROWSERS_PATH` if one is
preinstalled; otherwise set `PLAYWRIGHT_EXECUTABLE_PATH` to a specific binary,
or let Playwright use its bundled download. Set `ENABLE_BROWSER=false` to turn
off browser scraping entirely (the browser-backed adapters then self-disable and
say so on the dashboard). `PLAYWRIGHT_HEADLESS` and `BROWSER_NAV_TIMEOUT_MS`
tune headless mode and per-navigation timeout.

## Quick start

```bash
npm install
npx playwright install chromium   # for the headless-browser adapters
cp .env.example .env        # then edit .env
npm run build

# Optional: bulk-load a watchlist (see config/watchlist.example.json)
node dist/index.js import config/watchlist.example.json

# Run the dashboard + scheduler
npm start                   # http://localhost:3000
```

For development without a build step:

```bash
npm run serve               # dashboard + scheduler via tsx
npm run scan                # run a single scan and exit
```

## Configuration

All configuration is via environment variables (see [`.env.example`](.env.example)).
Highlights:

- `EBAY_CLIENT_ID` / `EBAY_CLIENT_SECRET` — eBay Browse API credentials from
  [developer.ebay.com](https://developer.ebay.com/) (Production keyset). Without
  these, the eBay adapter self-disables.
- `ENABLED_ADAPTERS` — comma-separated adapter names, or `all`.
  Default: `ebay,comc,pwcc,goldin,heritage`.
- `DISCORD_WEBHOOK_URL` / `SLACK_WEBHOOK_URL` — where new matches are pushed.
  Leave blank to use the dashboard only.
- `SCAN_CRON` — scan schedule (default every 30 minutes).
- `DASHBOARD_API_KEY` — when set, the dashboard/API require an `x-api-key`
  header (the browser prompts once and remembers it).
- `DATA_DIR` — where the JSON store (watchlist, matches, dedupe state) lives.

Adapters and notifiers self-disable when their prerequisites are missing, so the
tool always runs cleanly — the dashboard's **Status** panel shows exactly which
sources are active and why others are off.

## Dashboard

`http://localhost:<PORT>` provides:

- **Status** — schedule, last scan, per-adapter active/disabled state,
  notification status.
- **Watchlist** — add/remove cards, toggle active, add case notes.
- **Matches** — every hit with a confidence badge, source, price, reason,
  thumbnail, and a link to the listing; filter by confidence/review state and
  mark matches as reviewed.
- **Scan now** — trigger an immediate scan.

## CLI

```bash
node dist/index.js serve                       # dashboard + scheduler (default)
node dist/index.js scan                        # one-off scan
node dist/index.js import <watchlist.json>     # bulk-add watch items
```

## Architecture

```
src/
  index.ts          CLI entry (serve | scan | import)
  config.ts         env parsing/validation (zod)
  store.ts          JSON-file store (watchlist, matches, dedupe) — atomic writes
  matcher.ts        cert/name matching engine
  scanner.ts        orchestrates adapters → matcher → store → notify
  scheduler.ts      cron loop
  notify.ts         Discord/Slack webhook notifiers
  server.ts         Express dashboard + REST API
  adapters/
    index.ts          adapter registry
    ebay.ts           eBay Browse API adapter
    scraper-base.ts   static (cheerio) scraper + shared parse/query helpers
    browser.ts        shared headless Chromium manager (Playwright)
    browser-scraper.ts Playwright scraper for client-rendered sites
    sites.ts          per-site scraper configs (selectors + render flags)
    facebook.ts       stub (documents what a real impl needs)
    http.ts           throttled fetch helpers
  public/           dashboard (vanilla HTML/CSS/JS)
```

Adding a marketplace is usually just a new entry in `sites.ts` (search URL +
selectors, plus `render: true` if the site is client-rendered — that routes it
through the Playwright adapter automatically). For sites with an API, implement
the small `Adapter` interface in `src/types.ts` and register it in
`adapters/index.ts`.

## Limitations & notes

- Scraper adapters (static and browser-rendered) are inherently brittle:
  selectors break when sites change markup, and anti-bot measures can block
  headless traffic. Treat them as best-effort and lean on the eBay API.
- Respect each site's Terms of Service and `robots.txt`, and keep request rates
  polite (`SCRAPE_DELAY_MS`). This tool is intended for legitimate
  loss-recovery / anti-theft use.
- The store is a JSON file — fine for personal/small-scale use. Swap in a real
  database if you scale up.
