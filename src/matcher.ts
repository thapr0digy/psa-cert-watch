import { createHash } from "node:crypto";
import type { Confidence, Listing, Match, WatchItem } from "./types.js";
import { normalizeCert } from "./store.js";

/** Words that carry no identifying signal for a Pokemon card name. */
const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "of",
  "and",
  "psa",
  "card",
  "pokemon",
  "tcg",
  "graded",
  "grade",
  "gem",
  "mint",
  "holo",
  "foil",
]);

export interface MatchEvaluation {
  matched: boolean;
  reasons: string[];
  confidence: Confidence;
  score: number;
}

/** All digit runs of length >= 6 found in the text (cert numbers are long). */
function extractCandidateCerts(text: string): Set<string> {
  const out = new Set<string>();
  const matches = text.match(/\d[\d\s-]{4,}\d/g) ?? [];
  for (const m of matches) {
    const digits = normalizeCert(m);
    if (digits.length >= 6 && digits.length <= 12) out.add(digits);
  }
  return out;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9#\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Significant tokens from a card name (drop stop words and bare "#"). */
export function significantTokens(cardName: string): string[] {
  return tokenize(cardName).filter(
    (t) => t !== "#" && !STOP_WORDS.has(t) && t.length > 1,
  );
}

/**
 * Evaluate a single listing against a single watch item.
 *
 * Confidence:
 *   high   — the exact cert number appears in the listing text.
 *   medium — the cert isn't visible but every significant name token is present.
 *   low    — most (>=60%) name tokens present; surfaced as a weak lead.
 */
export function evaluate(item: WatchItem, listing: Listing): MatchEvaluation {
  const haystack = `${listing.title} ${listing.description ?? ""}`;
  const reasons: string[] = [];
  let score = 0;

  const cert = normalizeCert(item.certNumber);
  if (cert) {
    const candidates = extractCandidateCerts(haystack);
    if (candidates.has(cert)) {
      reasons.push("cert");
      score += 100;
    }
  }

  const tokens = significantTokens(item.cardName);
  if (tokens.length) {
    const hayTokens = new Set(tokenize(haystack));
    const present = tokens.filter((t) => hayTokens.has(t));
    const ratio = present.length / tokens.length;
    if (ratio >= 0.999) {
      reasons.push("name");
      score += 50;
    } else if (ratio >= 0.6) {
      reasons.push(`name~${Math.round(ratio * 100)}%`);
      score += Math.round(ratio * 30);
    }
  }

  const hasCert = reasons.includes("cert");
  const hasFullName = reasons.includes("name");
  let confidence: Confidence = "low";
  if (hasCert) confidence = "high";
  else if (hasFullName) confidence = "medium";

  // A bare partial-name lead alone is too noisy to report.
  const matched = hasCert || hasFullName;
  return { matched, reasons, confidence, score };
}

export function matchId(watchId: string, listing: Listing): string {
  return createHash("sha1")
    .update(`${watchId}|${listing.source}|${listing.id}`)
    .digest("hex")
    .slice(0, 16);
}

/** Evaluate every listing against every active watch item, returning matches. */
export function findMatches(
  items: WatchItem[],
  listings: Listing[],
): Match[] {
  const out: Match[] = [];
  for (const listing of listings) {
    for (const item of items) {
      const ev = evaluate(item, listing);
      if (!ev.matched) continue;
      out.push({
        id: matchId(item.id, listing),
        watchId: item.id,
        certNumber: item.certNumber,
        cardName: item.cardName,
        source: listing.source,
        listing,
        reasons: ev.reasons,
        confidence: ev.confidence,
        score: ev.score,
        createdAt: new Date().toISOString(),
        notified: false,
        acknowledged: false,
      });
    }
  }
  return out;
}
