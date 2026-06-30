import * as cheerio from "cheerio";
import type { Adapter, AdapterContext, Listing } from "../types.js";
import { adapterEnabledInConfig } from "../config.js";
import { fetchText, parsePrice } from "./http.js";

export interface ScraperSelectors {
  /** Selector for each result container. */
  item: string;
  /** Title selector, relative to the item container. */
  title: string;
  /** Link selector (an <a>), relative to the item container. */
  link: string;
  /** Optional price selector, relative to the item container. */
  price?: string;
  /** Optional image selector (an <img>), relative to the item container. */
  image?: string;
}

export interface ScraperConfig {
  name: string;
  label: string;
  /** Base origin used to resolve relative URLs, e.g. "https://www.comc.com". */
  baseUrl: string;
  /** Build a search URL from a single query string. */
  searchUrl: (query: string) => string;
  selectors: ScraperSelectors;
  /** Which queries to issue. Defaults to card names. */
  queryFrom?: "names" | "certs" | "both";
  /** Currency code for parsed prices. Defaults to USD. */
  currency?: string;
  /** Optional note shown in status (e.g. "may require a headless browser"). */
  note?: string;
}

/**
 * Generic search-results scraper. Many card marketplaces expose a server-
 * rendered search page we can parse with CSS selectors. Sites that render
 * results purely client-side will return zero items here and need a headless
 * browser instead — that limitation is documented per adapter.
 */
export class ScraperAdapter implements Adapter {
  readonly name: string;
  readonly label: string;
  private cfg: ScraperConfig;

  constructor(cfg: ScraperConfig) {
    this.cfg = cfg;
    this.name = cfg.name;
    this.label = cfg.label;
  }

  disabledReason(): string | null {
    if (!adapterEnabledInConfig(this.name))
      return "not in ENABLED_ADAPTERS";
    return null;
  }

  private queriesFor(ctx: AdapterContext): string[] {
    const mode = this.cfg.queryFrom ?? "names";
    const set = new Set<string>();
    if (mode === "names" || mode === "both")
      ctx.cardNames.forEach((n) => set.add(n));
    if (mode === "certs" || mode === "both")
      ctx.certNumbers.forEach((c) => set.add(c));
    return [...set].filter(Boolean);
  }

  async search(ctx: AdapterContext): Promise<Listing[]> {
    const results: Listing[] = [];
    const seen = new Set<string>();
    for (const query of this.queriesFor(ctx)) {
      const url = this.cfg.searchUrl(query);
      let html: string;
      try {
        html = await fetchText(url);
      } catch (err) {
        ctx.log(`${this.name}: query "${query}" failed: ${String(err)}`);
        continue;
      }
      const parsed = this.parse(html);
      for (const listing of parsed) {
        const key = `${listing.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push(listing);
      }
      ctx.log(`${this.name}: "${query}" -> ${parsed.length} listings`);
    }
    return results;
  }

  private parse(html: string): Listing[] {
    const $ = cheerio.load(html);
    const out: Listing[] = [];
    const now = new Date().toISOString();
    $(this.cfg.selectors.item).each((_, el) => {
      const node = $(el);
      const title = node.find(this.cfg.selectors.title).first().text().trim();
      const linkEl = node.find(this.cfg.selectors.link).first();
      const href = linkEl.attr("href");
      if (!title || !href) return;
      const url = this.absolute(href);
      const price = this.cfg.selectors.price
        ? parsePrice(node.find(this.cfg.selectors.price).first().text())
        : undefined;
      const imageUrl = this.cfg.selectors.image
        ? node.find(this.cfg.selectors.image).first().attr("src") ||
          node.find(this.cfg.selectors.image).first().attr("data-src")
        : undefined;
      out.push({
        source: this.name,
        id: url,
        title,
        url,
        price,
        currency: price !== undefined ? this.cfg.currency ?? "USD" : undefined,
        imageUrl: imageUrl ? this.absolute(imageUrl) : undefined,
        fetchedAt: now,
      });
    });
    return out;
  }

  private absolute(href: string): string {
    try {
      return new URL(href, this.cfg.baseUrl).toString();
    } catch {
      return href;
    }
  }
}
