#!/usr/bin/env node
import { promises as fs } from "node:fs";
import { getConfig } from "./config.js";
import { createLogger } from "./logger.js";
import { runScan } from "./scanner.js";
import { startScheduler } from "./scheduler.js";
import { createServer } from "./server.js";
import { Store } from "./store.js";

const log = createLogger("main");

async function main() {
  const command = process.argv[2] ?? "serve";
  const store = new Store();
  await store.load();

  if (command === "scan") {
    log.info("running a one-off scan");
    const report = await runScan(store);
    log.info(
      `scan complete in ${report.durationMs}ms: ${report.listingsSeen} listings, ${report.newMatches} new match(es)`,
    );
    process.exit(0);
  }

  if (command === "import") {
    const file = process.argv[3];
    if (!file) {
      log.error("usage: import <path-to-watchlist.json>");
      process.exit(1);
    }
    const raw = await fs.readFile(file, "utf8");
    const items = JSON.parse(raw) as Array<{
      certNumber: string;
      cardName: string;
      notes?: string;
      active?: boolean;
    }>;
    let added = 0;
    for (const it of items) {
      if (!it.cardName || !it.certNumber) {
        log.warn(`skipping entry missing certNumber/cardName: ${JSON.stringify(it)}`);
        continue;
      }
      await store.addWatchItem(it);
      added += 1;
    }
    log.info(`imported ${added} watch item(s)`);
    process.exit(0);
  }

  if (command === "serve") {
    const cfg = getConfig();
    const app = createServer(store);
    app.listen(cfg.PORT, () => {
      log.info(`dashboard listening on http://localhost:${cfg.PORT}`);
    });
    startScheduler(store);
    return;
  }

  log.error(`unknown command "${command}". Use "serve" or "scan".`);
  process.exit(1);
}

main().catch((err) => {
  log.error(`fatal: ${err?.stack || String(err)}`);
  process.exit(1);
});
