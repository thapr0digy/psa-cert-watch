import cron from "node-cron";
import { getConfig } from "./config.js";
import { createLogger } from "./logger.js";
import { runScan } from "./scanner.js";
import type { Store } from "./store.js";

const log = createLogger("scheduler");

export function startScheduler(store: Store): cron.ScheduledTask {
  const cfg = getConfig();
  if (!cron.validate(cfg.SCAN_CRON)) {
    throw new Error(`Invalid SCAN_CRON expression: "${cfg.SCAN_CRON}"`);
  }
  log.info(`scheduling scans with cron "${cfg.SCAN_CRON}"`);
  const task = cron.schedule(cfg.SCAN_CRON, () => {
    log.info("scheduled scan triggered");
    runScan(store).catch((err) => log.error(`scheduled scan failed: ${String(err)}`));
  });

  if (cfg.SCAN_ON_START) {
    log.info("running initial scan on start");
    runScan(store).catch((err) => log.error(`initial scan failed: ${String(err)}`));
  }
  return task;
}
