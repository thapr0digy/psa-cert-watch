import type { Adapter, AdapterContext, Listing } from "../types.js";
import { adapterEnabledInConfig, getConfig } from "../config.js";

const OAUTH_URL = "https://api.ebay.com/identity/v1/oauth2/token";
const BROWSE_URL = "https://api.ebay.com/buy/browse/v1/item_summary/search";
const SCOPE = "https://api.ebay.com/oauth/api_scope";

interface EbayItemSummary {
  itemId?: string;
  legacyItemId?: string;
  title?: string;
  itemWebUrl?: string;
  image?: { imageUrl?: string };
  price?: { value?: string; currency?: string };
  condition?: string;
  shortDescription?: string;
}

interface BrowseResponse {
  itemSummaries?: EbayItemSummary[];
  total?: number;
}

/**
 * eBay Browse API adapter. Uses the OAuth2 client-credentials flow to obtain an
 * application token, then searches item summaries. This is the most reliable
 * source because eBay is the dominant PSA marketplace and exposes a real API.
 *
 * Get credentials at https://developer.ebay.com/ (Production keyset) and set
 * EBAY_CLIENT_ID / EBAY_CLIENT_SECRET.
 */
export class EbayAdapter implements Adapter {
  readonly name = "ebay";
  readonly label = "eBay";
  private token: { value: string; expiresAt: number } | null = null;

  disabledReason(): string | null {
    if (!adapterEnabledInConfig(this.name)) return "not in ENABLED_ADAPTERS";
    const cfg = getConfig();
    if (!cfg.EBAY_CLIENT_ID || !cfg.EBAY_CLIENT_SECRET)
      return "missing EBAY_CLIENT_ID / EBAY_CLIENT_SECRET";
    return null;
  }

  private async getToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 60_000)
      return this.token.value;
    const cfg = getConfig();
    const basic = Buffer.from(
      `${cfg.EBAY_CLIENT_ID}:${cfg.EBAY_CLIENT_SECRET}`,
    ).toString("base64");
    const res = await fetch(OAUTH_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        scope: SCOPE,
      }),
    });
    if (!res.ok) {
      throw new Error(
        `eBay OAuth failed: HTTP ${res.status} ${await res.text()}`,
      );
    }
    const json = (await res.json()) as {
      access_token: string;
      expires_in: number;
    };
    this.token = {
      value: json.access_token,
      expiresAt: Date.now() + json.expires_in * 1000,
    };
    return this.token.value;
  }

  private async searchQuery(
    query: string,
    ctx: AdapterContext,
  ): Promise<Listing[]> {
    const cfg = getConfig();
    const token = await this.getToken();
    const url = `${BROWSE_URL}?${new URLSearchParams({
      q: query,
      // PSA cards are trading cards; this category narrows noise. 183454 =
      // "CCG Individual Cards". Remove the filter by clearing the param if it
      // proves too narrow for your region.
      category_ids: "183454",
      limit: "50",
    })}`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        "X-EBAY-C-MARKETPLACE-ID": cfg.EBAY_MARKETPLACE_ID,
        "Content-Type": "application/json",
      },
    });
    if (!res.ok) {
      ctx.log(`ebay: query "${query}" -> HTTP ${res.status}`);
      return [];
    }
    const json = (await res.json()) as BrowseResponse;
    const now = new Date().toISOString();
    const items = json.itemSummaries ?? [];
    ctx.log(`ebay: "${query}" -> ${items.length} listings`);
    return items.map((it) => {
      const id = it.itemId || it.legacyItemId || it.itemWebUrl || it.title || "";
      return {
        source: this.name,
        id,
        title: it.title ?? "",
        url: it.itemWebUrl ?? "",
        price: it.price?.value ? Number.parseFloat(it.price.value) : undefined,
        currency: it.price?.currency,
        imageUrl: it.image?.imageUrl,
        description: [it.condition, it.shortDescription]
          .filter(Boolean)
          .join(" "),
        fetchedAt: now,
      } satisfies Listing;
    });
  }

  async search(ctx: AdapterContext): Promise<Listing[]> {
    // Search by both the cert number (often in the title) and the card name.
    const queries = new Set<string>();
    for (const cert of ctx.certNumbers) queries.add(`PSA ${cert}`);
    for (const name of ctx.cardNames) queries.add(name);

    const all: Listing[] = [];
    const seen = new Set<string>();
    for (const q of queries) {
      try {
        const listings = await this.searchQuery(q, ctx);
        for (const l of listings) {
          if (!l.id || seen.has(l.id)) continue;
          seen.add(l.id);
          all.push(l);
        }
      } catch (err) {
        ctx.log(`ebay: query "${q}" failed: ${String(err)}`);
      }
    }
    return all;
  }
}
