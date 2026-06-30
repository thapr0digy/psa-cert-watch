import express, { type NextFunction, type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getConfig } from "./config.js";
import { createLogger } from "./logger.js";
import { buildAdapters } from "./adapters/index.js";
import { notificationsConfigured } from "./notify.js";
import { isScanRunning, runScan } from "./scanner.js";
import type { Store } from "./store.js";

const log = createLogger("server");
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function asyncHandler(
  fn: (req: Request, res: Response) => Promise<unknown>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };
}

export function createServer(store: Store) {
  const cfg = getConfig();
  const app = express();
  app.use(express.json());

  // Optional API-key gate. Static assets stay public so the login prompt loads.
  app.use("/api", (req: Request, res: Response, next: NextFunction) => {
    if (!cfg.DASHBOARD_API_KEY) return next();
    const key = req.header("x-api-key");
    if (key === cfg.DASHBOARD_API_KEY) return next();
    res.status(401).json({ error: "unauthorized" });
  });

  // --- Watchlist ----------------------------------------------------------
  app.get(
    "/api/watchlist",
    asyncHandler(async (_req, res) => {
      res.json(store.getWatchlist());
    }),
  );

  app.post(
    "/api/watchlist",
    asyncHandler(async (req, res) => {
      const { certNumber, cardName, notes, active } = req.body ?? {};
      if (!cardName || typeof cardName !== "string") {
        res.status(400).json({ error: "cardName is required" });
        return;
      }
      if (!certNumber || typeof certNumber !== "string") {
        res.status(400).json({ error: "certNumber is required" });
        return;
      }
      const item = await store.addWatchItem({ certNumber, cardName, notes, active });
      res.status(201).json(item);
    }),
  );

  app.patch(
    "/api/watchlist/:id",
    asyncHandler(async (req, res) => {
      const updated = await store.updateWatchItem(req.params.id, req.body ?? {});
      if (!updated) {
        res.status(404).json({ error: "not found" });
        return;
      }
      res.json(updated);
    }),
  );

  app.delete(
    "/api/watchlist/:id",
    asyncHandler(async (req, res) => {
      const ok = await store.removeWatchItem(req.params.id);
      res.status(ok ? 204 : 404).end();
    }),
  );

  // --- Matches ------------------------------------------------------------
  app.get(
    "/api/matches",
    asyncHandler(async (req, res) => {
      let matches = store.getMatches();
      const { source, confidence, acknowledged } = req.query;
      if (typeof source === "string")
        matches = matches.filter((m) => m.source === source);
      if (typeof confidence === "string")
        matches = matches.filter((m) => m.confidence === confidence);
      if (acknowledged === "true")
        matches = matches.filter((m) => m.acknowledged);
      if (acknowledged === "false")
        matches = matches.filter((m) => !m.acknowledged);
      res.json(matches);
    }),
  );

  app.post(
    "/api/matches/:id/ack",
    asyncHandler(async (req, res) => {
      const acknowledged = req.body?.acknowledged ?? true;
      const updated = await store.setMatchFlags(req.params.id, { acknowledged });
      if (!updated) {
        res.status(404).json({ error: "not found" });
        return;
      }
      res.json(updated);
    }),
  );

  // --- Status & scan ------------------------------------------------------
  app.get(
    "/api/status",
    asyncHandler(async (_req, res) => {
      const adapters = buildAdapters().map((a) => ({
        name: a.name,
        label: a.label,
        disabledReason: a.disabledReason(),
        enabled: a.disabledReason() === null,
      }));
      res.json({
        scanRunning: isScanRunning(),
        lastRun: store.getLastRun(),
        adapters,
        notificationsConfigured: notificationsConfigured(),
        watchlistSize: store.getWatchlist().length,
        cron: cfg.SCAN_CRON,
      });
    }),
  );

  app.post(
    "/api/scan",
    asyncHandler(async (_req, res) => {
      // Kick off a scan but don't block the HTTP response on it.
      runScan(store).catch((err) => log.error(`manual scan failed: ${String(err)}`));
      res.status(202).json({ started: true, alreadyRunning: isScanRunning() });
    }),
  );

  // --- Static dashboard ---------------------------------------------------
  // Works whether running from src/ (tsx dev) or dist/ (compiled).
  const publicDir = [
    path.join(__dirname, "public"),
    path.join(__dirname, "..", "src", "public"),
  ].find((p) => fs.existsSync(p));
  if (publicDir) app.use(express.static(publicDir));
  else log.warn("dashboard static assets not found");

  // Error handler.
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    log.error(err.stack || err.message);
    res.status(500).json({ error: err.message });
  });

  return app;
}
