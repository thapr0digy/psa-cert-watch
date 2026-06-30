import type { Adapter } from "../types.js";
import { EbayAdapter } from "./ebay.js";
import { FacebookAdapter } from "./facebook.js";
import { buildScraperAdapters } from "./sites.js";

/** Build the full set of known adapters (enabled or not). */
export function buildAdapters(): Adapter[] {
  return [
    new EbayAdapter(),
    ...buildScraperAdapters(),
    new FacebookAdapter(),
  ];
}

/** Adapters that are actually runnable right now (no disabledReason). */
export function activeAdapters(): Adapter[] {
  return buildAdapters().filter((a) => a.disabledReason() === null);
}
