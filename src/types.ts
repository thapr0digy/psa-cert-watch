/** A single item watched for across marketplaces. */
export interface WatchItem {
  /** Internal unique id. */
  id: string;
  /** PSA certificate number (digits; stored normalized). */
  certNumber: string;
  /** Human-readable card name, e.g. "Charizard 1999 Base Set Holo #4". */
  cardName: string;
  /** Optional free-text notes (e.g. case reference, owner contact). */
  notes?: string;
  /** When inactive, the item is skipped during scans. */
  active: boolean;
  createdAt: string;
}

/** A normalized listing returned by an adapter. */
export interface Listing {
  /** Adapter / marketplace name, e.g. "ebay". */
  source: string;
  /** Stable id within the source. Falls back to the URL when none exists. */
  id: string;
  title: string;
  url: string;
  price?: number;
  currency?: string;
  imageUrl?: string;
  /** Any extra text we can match against (description, subtitle, seller). */
  description?: string;
  /** ISO timestamp when we fetched it. */
  fetchedAt: string;
}

export type Confidence = "high" | "medium" | "low";

/** A listing that matched one of the watched items. */
export interface Match {
  /** Deterministic id derived from watchId + source + listing id. */
  id: string;
  watchId: string;
  certNumber: string;
  cardName: string;
  source: string;
  listing: Listing;
  /** Why it matched, e.g. ["cert", "name"]. */
  reasons: string[];
  confidence: Confidence;
  score: number;
  createdAt: string;
  notified: boolean;
  /** Set when a human has reviewed/handled the match. */
  acknowledged: boolean;
}

export interface AdapterContext {
  /** Distinct cert numbers to search for. */
  certNumbers: string[];
  /** Distinct card names to search for. */
  cardNames: string[];
  /** All active watch items (for adapters that want richer queries). */
  watchItems: WatchItem[];
  log: (msg: string) => void;
}

/** A marketplace data source. */
export interface Adapter {
  /** Stable lowercase identifier, e.g. "ebay". */
  name: string;
  /** Human-facing label. */
  label: string;
  /**
   * Returns null when the adapter is ready, or a reason string explaining why
   * it cannot run (e.g. missing credentials). Used for status reporting.
   */
  disabledReason(): string | null;
  /** Fetch candidate listings for the given queries. */
  search(ctx: AdapterContext): Promise<Listing[]>;
}

export interface RunReport {
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  adapters: AdapterRunResult[];
  listingsSeen: number;
  newMatches: number;
}

export interface AdapterRunResult {
  name: string;
  label: string;
  ok: boolean;
  listings: number;
  skipped?: string;
  error?: string;
}
