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

| Adapter     | Source                        | Method        | Reliability |
| ----------- | ----------------------------- | ------------- | ----------- |
| `ebay`      | eBay                          | **Browse API** | High — recommended foundation |
| `comc`      | COMC                          | HTML scrape   | Best-effort |
| `pwcc`      | PWCC Marketplace              | HTML scrape   | Fragile (often client-rendered) |
| `goldin`    | Goldin Auctions               | HTML scrape   | Fragile (often client-rendered) |
| `heritage`  | Heritage Auctions             | HTML scrape   | Best-effort |
| `mercari`   | Mercari                       | HTML scrape   | Fragile (client-rendered) |
| `tcgplayer` | TCGplayer                     | HTML scrape   | Fragile (client-rendered) |
| `facebook`  | Facebook Marketplace          | _stub_        | Requires authenticated browser (not implemented) |

**On scrapers:** the scraper adapters fetch each site's server-rendered search
page and parse it with CSS selectors. Many of these sites render results
client-side (the initial HTML has no listings) or actively block bots, so those
adapters may return zero results until you point them at a headless browser
(e.g. Playwright). The eBay adapter uses a real API and is the most reliable —
**enable eBay first.** Selectors live in
[`src/adapters/sites.ts`](src/adapters/sites.ts) and are easy to tune.

## Quick start

```bash
npm install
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
    index.ts        adapter registry
    ebay.ts         eBay Browse API adapter
    scraper-base.ts generic configurable HTML scraper
    sites.ts        per-site scraper configs (selectors)
    facebook.ts     stub (documents what a real impl needs)
    http.ts         throttled fetch helpers
  public/           dashboard (vanilla HTML/CSS/JS)
```

Adding a marketplace is usually just a new entry in `sites.ts` (search URL +
selectors). For sites with an API or that need a browser, implement the small
`Adapter` interface in `src/types.ts` and register it in `adapters/index.ts`.

## Limitations & notes

- Scraper adapters are inherently brittle and some need a headless browser;
  treat them as best-effort and lean on the eBay API.
- Respect each site's Terms of Service and `robots.txt`, and keep request rates
  polite (`SCRAPE_DELAY_MS`). This tool is intended for legitimate
  loss-recovery / anti-theft use.
- The store is a JSON file — fine for personal/small-scale use. Swap in a real
  database if you scale up.
