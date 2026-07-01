import fs from "node:fs";
import path from "node:path";
import type { Browser, BrowserContext, Page } from "playwright";
import { getConfig } from "../config.js";
import { createLogger } from "../logger.js";

const log = createLogger("browser");

let browserPromise: Promise<Browser> | null = null;
let sharedContext: BrowserContext | null = null;

/**
 * Resolve a Chromium executable. Preference order:
 *   1. PLAYWRIGHT_EXECUTABLE_PATH (explicit override)
 *   2. a chrome/headless_shell binary found under PLAYWRIGHT_BROWSERS_PATH
 *      (handles environments that pre-install a browser whose build number
 *      differs from the installed Playwright package)
 *   3. undefined → let Playwright use its own bundled/downloaded browser
 */
export function resolveExecutablePath(): string | undefined {
  const cfg = getConfig();
  if (cfg.PLAYWRIGHT_EXECUTABLE_PATH) return cfg.PLAYWRIGHT_EXECUTABLE_PATH;

  const root = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (root && fs.existsSync(root)) {
    try {
      const dirs = fs
        .readdirSync(root)
        .filter((d) => d.startsWith("chromium"))
        // Prefer full "chromium-*" over "chromium_headless_shell-*".
        .sort((a, b) => (a.includes("headless_shell") ? 1 : -1));
      for (const dir of dirs) {
        const candidates = [
          path.join(root, dir, "chrome-linux", "chrome"),
          path.join(root, dir, "chrome-linux", "headless_shell"),
        ];
        for (const c of candidates) {
          if (fs.existsSync(c)) return c;
        }
      }
    } catch (err) {
      log.warn(`could not scan PLAYWRIGHT_BROWSERS_PATH: ${String(err)}`);
    }
  }
  return undefined;
}

async function launch(): Promise<Browser> {
  // Imported lazily so the whole app doesn't hard-depend on Playwright being
  // present/launchable when browser scraping is disabled.
  const { chromium } = await import("playwright");
  const cfg = getConfig();
  const executablePath = resolveExecutablePath();
  log.info(
    `launching Chromium (headless=${cfg.PLAYWRIGHT_HEADLESS}${
      executablePath ? `, executablePath=${executablePath}` : ""
    })`,
  );
  return chromium.launch({
    headless: cfg.PLAYWRIGHT_HEADLESS,
    executablePath,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
}

async function getContext(): Promise<BrowserContext> {
  if (!browserPromise) browserPromise = launch();
  const browser = await browserPromise;
  if (!sharedContext) {
    sharedContext = await browser.newContext({
      userAgent: getConfig().SCRAPE_USER_AGENT,
      viewport: { width: 1366, height: 900 },
      locale: "en-US",
    });
  }
  return sharedContext;
}

/** Run a function with a fresh page, always closing the page afterward. */
export async function withPage<T>(fn: (page: Page) => Promise<T>): Promise<T> {
  const context = await getContext();
  const page = await context.newPage();
  try {
    return await fn(page);
  } finally {
    await page.close().catch(() => {});
  }
}

/** Close the shared browser/context. Called at the end of each scan. */
export async function closeBrowser(): Promise<void> {
  try {
    if (sharedContext) await sharedContext.close();
  } catch {
    /* ignore */
  }
  sharedContext = null;
  if (browserPromise) {
    try {
      const b = await browserPromise;
      await b.close();
    } catch {
      /* ignore */
    }
    browserPromise = null;
  }
}
