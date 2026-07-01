import type { Adapter, AdapterContext, Listing } from "../types.js";
import { adapterEnabledInConfig, getConfig } from "../config.js";
import { createLogger } from "../logger.js";
import { withPage } from "./browser.js";
import {
  parseListings,
  queriesFor,
  type ScraperConfig,
} from "./scraper-base.js";

const log = createLogger("browser-scraper");

/**
 * Playwright-backed scraper for sites that render their search results
 * client-side (PWCC, Goldin, Mercari, TCGplayer, ...). It loads the search
 * page in a real headless browser, waits for results to appear, optionally
 * scrolls to trigger lazy loading, then reuses the shared selector-based
 * parser on the rendered HTML.
 */
export class BrowserScraperAdapter implements Adapter {
  readonly name: string;
  readonly label: string;
  private cfg: ScraperConfig;

  constructor(cfg: ScraperConfig) {
    this.cfg = cfg;
    this.name = cfg.name;
    this.label = cfg.label;
  }

  disabledReason(): string | null {
    if (!adapterEnabledInConfig(this.name)) return "not in ENABLED_ADAPTERS";
    if (!getConfig().ENABLE_BROWSER)
      return "browser scraping disabled (set ENABLE_BROWSER=true)";
    return null;
  }

  async search(ctx: AdapterContext): Promise<Listing[]> {
    const results: Listing[] = [];
    const seen = new Set<string>();
    for (const query of queriesFor(this.cfg, ctx)) {
      try {
        const html = await this.render(query);
        const parsed = parseListings(html, this.cfg);
        for (const listing of parsed) {
          if (seen.has(listing.id)) continue;
          seen.add(listing.id);
          results.push(listing);
        }
        ctx.log(`${this.name}: "${query}" -> ${parsed.length} listings`);
      } catch (err) {
        ctx.log(`${this.name}: query "${query}" failed: ${String(err)}`);
      }
    }
    return results;
  }

  private async render(query: string): Promise<string> {
    const cfg = this.cfg;
    const url = cfg.searchUrl(query);
    const navTimeout = getConfig().BROWSER_NAV_TIMEOUT_MS;
    return withPage(async (page) => {
      page.setDefaultTimeout(navTimeout);
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: navTimeout });

      // Wait for results to appear; tolerate timeout (page may legitimately
      // have zero results) and fall back to whatever rendered.
      const waitSelector = cfg.waitFor ?? cfg.selectors.item;
      try {
        await page.waitForSelector(waitSelector, { timeout: navTimeout });
      } catch {
        log.debug(`${this.name}: "${waitSelector}" not found for "${query}"`);
      }

      // Scroll to trigger lazy-loaded / infinite-scroll results.
      const steps = cfg.scroll ?? 0;
      for (let i = 0; i < steps; i++) {
        await page.evaluate(() => window.scrollBy(0, window.innerHeight));
        await page.waitForTimeout(600);
      }

      return page.content();
    });
  }
}
