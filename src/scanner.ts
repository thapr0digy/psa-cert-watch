import { buildAdapters } from "./adapters/index.js";
import { closeBrowser } from "./adapters/browser.js";
import { createLogger } from "./logger.js";
import { findMatches } from "./matcher.js";
import { notify } from "./notify.js";
import type { Store } from "./store.js";
import type {
  AdapterContext,
  AdapterRunResult,
  Listing,
  Match,
  RunReport,
} from "./types.js";

const log = createLogger("scanner");

let scanInFlight: Promise<RunReport> | null = null;

/**
 * Run one full scan: query every runnable adapter, match results against the
 * active watchlist, persist new matches, and notify. Concurrent calls share the
 * same in-flight run so the scheduler and a manual "scan now" can't overlap.
 */
export function runScan(store: Store): Promise<RunReport> {
  if (scanInFlight) {
    log.info("scan already in progress; returning the in-flight run");
    return scanInFlight;
  }
  scanInFlight = doScan(store)
    .finally(() => closeBrowser())
    .finally(() => {
      scanInFlight = null;
    });
  return scanInFlight;
}

export function isScanRunning(): boolean {
  return scanInFlight !== null;
}

async function doScan(store: Store): Promise<RunReport> {
  const startedAt = new Date();
  const items = store.getActiveWatchlist();
  const ctx: AdapterContext = {
    certNumbers: [...new Set(items.map((i) => i.certNumber).filter(Boolean))],
    cardNames: [...new Set(items.map((i) => i.cardName).filter(Boolean))],
    watchItems: items,
    log: (m) => log.info(m),
  };

  const adapterResults: AdapterRunResult[] = [];
  const allListings: Listing[] = [];

  if (!items.length) {
    log.warn("watchlist is empty; nothing to scan");
  }

  for (const adapter of buildAdapters()) {
    const disabled = adapter.disabledReason();
    if (disabled) {
      adapterResults.push({
        name: adapter.name,
        label: adapter.label,
        ok: true,
        listings: 0,
        skipped: disabled,
      });
      continue;
    }
    if (!items.length) {
      adapterResults.push({
        name: adapter.name,
        label: adapter.label,
        ok: true,
        listings: 0,
        skipped: "empty watchlist",
      });
      continue;
    }
    try {
      const listings = await adapter.search(ctx);
      allListings.push(...listings);
      adapterResults.push({
        name: adapter.name,
        label: adapter.label,
        ok: true,
        listings: listings.length,
      });
    } catch (err) {
      log.error(`adapter ${adapter.name} failed: ${String(err)}`);
      adapterResults.push({
        name: adapter.name,
        label: adapter.label,
        ok: false,
        listings: 0,
        error: String(err),
      });
    }
  }

  // Release the headless browser (if any adapter launched it) before the
  // matching/notify phase, which needs no browser.
  await closeBrowser();

  // Match, dedupe against previously seen matches, and collect new ones.
  const candidates = findMatches(items, allListings);
  const fresh: Match[] = [];
  for (const m of candidates) {
    if (store.hasMatch(m.id)) continue;
    const added = await store.upsertMatch(m);
    if (added) fresh.push(m);
  }

  // Record every listing we processed (useful for auditing / future dedupe).
  for (const l of allListings) {
    if (!store.hasSeenListing(l.source, l.id))
      await store.markListingSeen(l.source, l.id);
  }

  if (fresh.length) {
    log.info(`found ${fresh.length} new match(es)`);
    const ok = await notify(fresh);
    if (ok) {
      for (const m of fresh) await store.setMatchFlags(m.id, { notified: true });
    }
  } else {
    log.info("no new matches");
  }

  const finishedAt = new Date();
  const report: RunReport = {
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    adapters: adapterResults,
    listingsSeen: allListings.length,
    newMatches: fresh.length,
  };
  await store.setLastRun(report);
  return report;
}
