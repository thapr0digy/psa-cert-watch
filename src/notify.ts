import { getConfig } from "./config.js";
import { createLogger } from "./logger.js";
import type { Match } from "./types.js";

const log = createLogger("notify");

function confidenceColor(c: Match["confidence"]): number {
  if (c === "high") return 0xe53935; // red — strong (cert) match
  if (c === "medium") return 0xfb8c00; // orange
  return 0xfdd835; // yellow
}

function summaryLines(m: Match): string[] {
  const price =
    m.listing.price !== undefined
      ? `${m.listing.currency ?? ""} ${m.listing.price}`.trim()
      : "n/a";
  return [
    `Cert: ${m.certNumber}`,
    `Card: ${m.cardName}`,
    `Source: ${m.source}`,
    `Confidence: ${m.confidence} (${m.reasons.join(", ")})`,
    `Price: ${price}`,
    `Listing: ${m.listing.title}`,
    `URL: ${m.listing.url}`,
  ];
}

async function postDiscord(url: string, matches: Match[]): Promise<void> {
  const embeds = matches.slice(0, 10).map((m) => ({
    title: `PSA ${m.certNumber} — possible match (${m.confidence})`,
    url: m.listing.url || undefined,
    description: m.listing.title.slice(0, 1024),
    color: confidenceColor(m.confidence),
    fields: [
      { name: "Card", value: m.cardName.slice(0, 256), inline: true },
      { name: "Source", value: m.source, inline: true },
      {
        name: "Why",
        value: m.reasons.join(", ") || "—",
        inline: true,
      },
      {
        name: "Price",
        value:
          m.listing.price !== undefined
            ? `${m.listing.currency ?? ""} ${m.listing.price}`.trim()
            : "n/a",
        inline: true,
      },
    ],
    thumbnail: m.listing.imageUrl ? { url: m.listing.imageUrl } : undefined,
    timestamp: m.createdAt,
  }));

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content: `🔎 ${matches.length} possible stolen-card match${
        matches.length === 1 ? "" : "es"
      } found`,
      embeds,
    }),
  });
  if (!res.ok)
    throw new Error(`Discord webhook HTTP ${res.status} ${await res.text()}`);
}

async function postSlack(url: string, matches: Match[]): Promise<void> {
  const blocks: unknown[] = [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: `🔎 ${matches.length} possible stolen-card match(es)`,
      },
    },
  ];
  for (const m of matches.slice(0, 10)) {
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: summaryLines(m)
          .map((l) => `*${l.split(":")[0]}:*${l.slice(l.indexOf(":") + 1)}`)
          .join("\n"),
      },
      ...(m.listing.imageUrl
        ? {
            accessory: {
              type: "image",
              image_url: m.listing.imageUrl,
              alt_text: m.cardName,
            },
          }
        : {}),
    });
    blocks.push({ type: "divider" });
  }
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: `${matches.length} possible stolen-card match(es) found`,
      blocks,
    }),
  });
  if (!res.ok)
    throw new Error(`Slack webhook HTTP ${res.status} ${await res.text()}`);
}

/** True when at least one notification channel is configured. */
export function notificationsConfigured(): boolean {
  const cfg = getConfig();
  return Boolean(cfg.DISCORD_WEBHOOK_URL || cfg.SLACK_WEBHOOK_URL);
}

/**
 * Send the given matches to all configured webhook channels. Returns true if
 * every configured channel accepted the payload (so callers can mark matches
 * as notified). Channels that aren't configured are simply skipped.
 */
export async function notify(matches: Match[]): Promise<boolean> {
  if (!matches.length) return true;
  const cfg = getConfig();
  let allOk = true;

  if (cfg.DISCORD_WEBHOOK_URL) {
    try {
      await postDiscord(cfg.DISCORD_WEBHOOK_URL, matches);
      log.info(`sent ${matches.length} match(es) to Discord`);
    } catch (err) {
      allOk = false;
      log.error(`Discord notify failed: ${String(err)}`);
    }
  }
  if (cfg.SLACK_WEBHOOK_URL) {
    try {
      await postSlack(cfg.SLACK_WEBHOOK_URL, matches);
      log.info(`sent ${matches.length} match(es) to Slack`);
    } catch (err) {
      allOk = false;
      log.error(`Slack notify failed: ${String(err)}`);
    }
  }
  if (!notificationsConfigured()) {
    log.warn(
      "no webhook configured; matches are stored and visible on the dashboard only",
    );
  }
  return allOk;
}
