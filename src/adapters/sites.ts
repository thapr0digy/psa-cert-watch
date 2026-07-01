import type { Adapter } from "../types.js";
import { BrowserScraperAdapter } from "./browser-scraper.js";
import { ScraperAdapter, type ScraperConfig } from "./scraper-base.js";

/**
 * Per-site scraper configurations.
 *
 * IMPORTANT: CSS selectors are the brittle part of any scraper — sites change
 * their markup. Sites that render results entirely client-side are marked
 * `render: true` and go through the Playwright browser adapter (which loads the
 * page, waits for results, and scrolls); the rest are fetched as static HTML.
 * Treat the selectors below as a starting point and tune them against live
 * pages. Each config carries a `note` surfaced on the dashboard.
 */
const SITES: ScraperConfig[] = [
  {
    name: "comc",
    label: "COMC",
    baseUrl: "https://www.comc.com",
    searchUrl: (q) =>
      `https://www.comc.com/Cards/Search?Query=${encodeURIComponent(q)}`,
    selectors: {
      item: ".card-item, .item-card, li.card",
      title: ".card-title, .title, a",
      link: "a",
      price: ".price, .card-price",
      image: "img",
    },
    queryFrom: "names",
    note: "Selectors are approximate; COMC markup changes frequently.",
  },
  {
    name: "pwcc",
    label: "PWCC Marketplace",
    baseUrl: "https://www.pwccmarketplace.com",
    searchUrl: (q) =>
      `https://www.pwccmarketplace.com/search?q=${encodeURIComponent(q)}`,
    selectors: {
      item: ".item-card, .listing-card, [data-testid='item-card']",
      title: ".item-title, .title, h3, a",
      link: "a",
      price: ".price, .item-price",
      image: "img",
    },
    queryFrom: "both",
    render: true,
    scroll: 2,
    note: "Client-rendered; loaded via headless browser.",
  },
  {
    name: "goldin",
    label: "Goldin Auctions",
    baseUrl: "https://goldin.co",
    searchUrl: (q) => `https://goldin.co/search?q=${encodeURIComponent(q)}`,
    selectors: {
      item: ".product-card, .auction-item, [data-testid='product-card']",
      title: ".product-title, .title, h3, a",
      link: "a",
      price: ".price, .current-bid",
      image: "img",
    },
    queryFrom: "both",
    render: true,
    scroll: 2,
    note: "Client-rendered; loaded via headless browser.",
  },
  {
    name: "heritage",
    label: "Heritage Auctions",
    baseUrl: "https://www.ha.com",
    searchUrl: (q) =>
      `https://www.ha.com/c/search-results.zx?N=0&Nty=1&Ntk=SI_Titles&Ntt=${encodeURIComponent(
        q,
      )}`,
    selectors: {
      item: "tr.item-row, .lot-item, .search-result",
      title: ".item-title, .lot-title, a.title, a",
      link: "a",
      price: ".price, .current-bid, .estimate",
      image: "img",
    },
    queryFrom: "both",
    note: "Heritage search markup varies by category; tune selectors as needed.",
  },
  {
    name: "mercari",
    label: "Mercari",
    baseUrl: "https://www.mercari.com",
    searchUrl: (q) =>
      `https://www.mercari.com/search/?keyword=${encodeURIComponent(q)}`,
    selectors: {
      item: "[data-testid='ItemCell'], li[data-testid='SearchResults'] > div",
      title: "[data-testid='ItemName'], .item-name, p",
      link: "a",
      price: "[data-testid='ItemPrice'], .item-price",
      image: "img",
    },
    queryFrom: "names",
    render: true,
    scroll: 3,
    note: "Client-rendered / infinite scroll; loaded via headless browser.",
  },
  {
    name: "tcgplayer",
    label: "TCGplayer",
    baseUrl: "https://www.tcgplayer.com",
    searchUrl: (q) =>
      `https://www.tcgplayer.com/search/all/product?q=${encodeURIComponent(
        q,
      )}&view=grid`,
    selectors: {
      item: ".search-result, .product-card__content, [data-testid='product-card']",
      title: ".product-card__title, .search-result__title, a",
      link: "a",
      price: ".product-card__market-price--value, .price",
      image: "img",
    },
    queryFrom: "names",
    render: true,
    scroll: 2,
    note: "Client-rendered; loaded via headless browser.",
  },
];

export function buildScraperAdapters(): Adapter[] {
  return SITES.map((cfg) =>
    cfg.render ? new BrowserScraperAdapter(cfg) : new ScraperAdapter(cfg),
  );
}
