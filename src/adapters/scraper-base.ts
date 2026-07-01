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
  /**
   * When true, render the page in a headless browser (Playwright) before
   * parsing — required for sites that build their results client-side.
   */
  render?: boolean;
  /** Selector to wait for when rendering. Defaults to selectors.item. */
  waitFor?: string;
  /** Number of incremental scrolls to trigger lazy-loaded results. */
  scroll?: number;
}

/**
 * Parse a rendered/static HTML search page into listings using a config's
 * selectors. Shared by the static (cheerio) and browser (Playwright) adapters.
 */
export function parseListings(html: string, cfg: ScraperConfig): Listing[] {
  const $ = cheerio.load(html);
  const out: Listing[] = [];
  const now = new Date().toISOString();
  const absolute = (href: string): string => {
    try {
      return new URL(href, cfg.baseUrl).toString();
    } catch {
      return href;
    }
  };
  $(cfg.selectors.item).each((_, el) => {
    const node = $(el);
    const title = node.find(cfg.selectors.title).first().text().trim();
    const linkEl = node.find(cfg.selectors.link).first();
    const href = linkEl.attr("href");
    if (!title || !href) return;
    const url = absolute(href);
    const price = cfg.selectors.price
      ? parsePrice(node.find(cfg.selectors.price).first().text())
      : undefined;
    const imgEl = cfg.selectors.image
      ? node.find(cfg.selectors.image).first()
      : undefined;
    const imageUrl = imgEl
      ? imgEl.attr("src") || imgEl.attr("data-src")
      : undefined;
    out.push({
      source: cfg.name,
      id: url,
      title,
      url,
      price,
      currency: price !== undefined ? cfg.currency ?? "USD" : undefined,
      imageUrl: imageUrl ? absolute(imageUrl) : undefined,
      fetchedAt: now,
    });
  });
  return out;
}

/** Which queries an adapter should issue for the given context. */
export function queriesFor(
  cfg: Pick<ScraperConfig, "queryFrom">,
  ctx: AdapterContext,
): string[] {
  const mode = cfg.queryFrom ?? "names";
  const set = new Set<string>();
  if (mode === "names" || mode === "both")
    ctx.cardNames.forEach((n) => set.add(n));
  if (mode === "certs" || mode === "both")
    ctx.certNumbers.forEach((c) => set.add(c));
  return [...set].filter(Boolean);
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

  async search(ctx: AdapterContext): Promise<Listing[]> {
    const results: Listing[] = [];
    const seen = new Set<string>();
    for (const query of queriesFor(this.cfg, ctx)) {
      const url = this.cfg.searchUrl(query);
      let html: string;
      try {
        html = await fetchText(url);
      } catch (err) {
        ctx.log(`${this.name}: query "${query}" failed: ${String(err)}`);
        continue;
      }
      const parsed = parseListings(html, this.cfg);
      for (const listing of parsed) {
        if (seen.has(listing.id)) continue;
        seen.add(listing.id);
        results.push(listing);
      }
      ctx.log(`${this.name}: "${query}" -> ${parsed.length} listings`);
    }
    return results;
  }
}
