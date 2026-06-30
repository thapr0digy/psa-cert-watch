import { ScraperAdapter, type ScraperConfig } from "./scraper-base.js";

/**
 * Per-site scraper configurations.
 *
 * IMPORTANT: CSS selectors are the brittle part of any scraper — sites change
 * their markup and some render results entirely client-side (in which case the
 * server HTML we fetch contains no listings and these return zero results;
 * those need a headless browser such as Playwright). Treat the selectors below
 * as a starting point and tune them against live pages. Each config carries a
 * `note` describing its known limitations, surfaced on the dashboard.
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
    note: "PWCC is largely client-rendered; may require a headless browser.",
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
    note: "Goldin is largely client-rendered; may require a headless browser.",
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
    note: "Mercari renders results client-side; a headless browser is usually required.",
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
    note: "TCGplayer is client-rendered; a headless browser or their API is required for results.",
  },
];

export function buildScraperAdapters(): ScraperAdapter[] {
  return SITES.map((cfg) => new ScraperAdapter(cfg));
}
