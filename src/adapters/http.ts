import { getConfig } from "../config.js";

let lastRequestAt = 0;

/** Politely throttle scraper requests to one per SCRAPE_DELAY_MS, globally. */
async function throttle(): Promise<void> {
  const { SCRAPE_DELAY_MS } = getConfig();
  const wait = lastRequestAt + SCRAPE_DELAY_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequestAt = Date.now();
}

export interface FetchOptions {
  /** Skip the global scraper throttle (for API calls with their own limits). */
  noThrottle?: boolean;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export async function fetchText(
  url: string,
  opts: FetchOptions = {},
): Promise<string> {
  if (!opts.noThrottle) await throttle();
  const cfg = getConfig();
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    opts.timeoutMs ?? 20000,
  );
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": cfg.SCRAPE_USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        ...opts.headers,
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchJson<T = unknown>(
  url: string,
  opts: FetchOptions = {},
): Promise<T> {
  const text = await fetchText(url, {
    ...opts,
    headers: { Accept: "application/json", ...opts.headers },
  });
  return JSON.parse(text) as T;
}

/** Parse a human price string like "$1,299.00" into a number. */
export function parsePrice(input?: string | null): number | undefined {
  if (!input) return undefined;
  const cleaned = input.replace(/[^0-9.]/g, "");
  if (!cleaned) return undefined;
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : undefined;
}
