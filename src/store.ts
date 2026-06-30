import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getConfig } from "./config.js";
import type { Match, RunReport, WatchItem } from "./types.js";

interface StoreData {
  watchlist: WatchItem[];
  matches: Match[];
  /** Listing ids we've already processed, keyed "source:id". */
  seenListings: Record<string, string>;
  lastRun: RunReport | null;
}

const EMPTY: StoreData = {
  watchlist: [],
  matches: [],
  seenListings: {},
  lastRun: null,
};

/**
 * Tiny JSON-file-backed store. Keeps everything in memory and persists with an
 * atomic write (temp file + rename) so a crash can't corrupt the file. Writes
 * are serialized through a promise chain to avoid interleaving.
 */
export class Store {
  private data: StoreData = structuredClone(EMPTY);
  private file: string;
  private writeChain: Promise<void> = Promise.resolve();
  private loaded = false;

  constructor(dataDir = getConfig().DATA_DIR) {
    this.file = path.resolve(dataDir, "store.json");
  }

  async load(): Promise<void> {
    if (this.loaded) return;
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    try {
      const raw = await fs.readFile(this.file, "utf8");
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      this.data = { ...structuredClone(EMPTY), ...parsed };
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      await this.persist();
    }
    this.loaded = true;
  }

  private persist(): Promise<void> {
    const snapshot = JSON.stringify(this.data, null, 2);
    this.writeChain = this.writeChain.then(async () => {
      const tmp = `${this.file}.${randomUUID()}.tmp`;
      await fs.writeFile(tmp, snapshot, "utf8");
      await fs.rename(tmp, this.file);
    });
    return this.writeChain;
  }

  // --- Watchlist -----------------------------------------------------------
  getWatchlist(): WatchItem[] {
    return structuredClone(this.data.watchlist);
  }

  getActiveWatchlist(): WatchItem[] {
    return this.data.watchlist.filter((w) => w.active).map((w) => ({ ...w }));
  }

  async addWatchItem(
    input: Pick<WatchItem, "certNumber" | "cardName"> &
      Partial<Pick<WatchItem, "notes" | "active">>,
  ): Promise<WatchItem> {
    const certNumber = normalizeCert(input.certNumber);
    const item: WatchItem = {
      id: randomUUID(),
      certNumber,
      cardName: input.cardName.trim(),
      notes: input.notes?.trim() || undefined,
      active: input.active ?? true,
      createdAt: new Date().toISOString(),
    };
    this.data.watchlist.push(item);
    await this.persist();
    return { ...item };
  }

  async updateWatchItem(
    id: string,
    patch: Partial<Pick<WatchItem, "certNumber" | "cardName" | "notes" | "active">>,
  ): Promise<WatchItem | null> {
    const item = this.data.watchlist.find((w) => w.id === id);
    if (!item) return null;
    if (patch.certNumber !== undefined)
      item.certNumber = normalizeCert(patch.certNumber);
    if (patch.cardName !== undefined) item.cardName = patch.cardName.trim();
    if (patch.notes !== undefined) item.notes = patch.notes.trim() || undefined;
    if (patch.active !== undefined) item.active = patch.active;
    await this.persist();
    return { ...item };
  }

  async removeWatchItem(id: string): Promise<boolean> {
    const before = this.data.watchlist.length;
    this.data.watchlist = this.data.watchlist.filter((w) => w.id !== id);
    if (this.data.watchlist.length === before) return false;
    await this.persist();
    return true;
  }

  // --- Matches -------------------------------------------------------------
  getMatches(): Match[] {
    return structuredClone(this.data.matches);
  }

  hasMatch(id: string): boolean {
    return this.data.matches.some((m) => m.id === id);
  }

  async upsertMatch(match: Match): Promise<boolean> {
    const existing = this.data.matches.find((m) => m.id === match.id);
    if (existing) return false;
    this.data.matches.unshift(match);
    await this.persist();
    return true;
  }

  async setMatchFlags(
    id: string,
    flags: Partial<Pick<Match, "notified" | "acknowledged">>,
  ): Promise<Match | null> {
    const m = this.data.matches.find((x) => x.id === id);
    if (!m) return null;
    Object.assign(m, flags);
    await this.persist();
    return { ...m };
  }

  // --- Seen listings (dedupe) ---------------------------------------------
  hasSeenListing(source: string, id: string): boolean {
    return Boolean(this.data.seenListings[`${source}:${id}`]);
  }

  async markListingSeen(source: string, id: string): Promise<void> {
    this.data.seenListings[`${source}:${id}`] = new Date().toISOString();
    await this.persist();
  }

  // --- Run report ----------------------------------------------------------
  getLastRun(): RunReport | null {
    return this.data.lastRun ? structuredClone(this.data.lastRun) : null;
  }

  async setLastRun(report: RunReport): Promise<void> {
    this.data.lastRun = report;
    await this.persist();
  }
}

/** Strip everything but digits — PSA cert numbers are numeric. */
export function normalizeCert(value: string): string {
  return (value || "").replace(/\D+/g, "");
}
