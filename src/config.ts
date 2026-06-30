import "dotenv/config";
import { z } from "zod";

const Env = z.object({
  SCAN_CRON: z.string().default("*/30 * * * *"),
  SCAN_ON_START: z
    .string()
    .default("true")
    .transform((v) => v.toLowerCase() === "true"),
  PORT: z.coerce.number().default(3000),
  DASHBOARD_API_KEY: z.string().optional(),
  DATA_DIR: z.string().default("./data"),

  DISCORD_WEBHOOK_URL: z.string().optional(),
  SLACK_WEBHOOK_URL: z.string().optional(),

  EBAY_CLIENT_ID: z.string().optional(),
  EBAY_CLIENT_SECRET: z.string().optional(),
  EBAY_MARKETPLACE_ID: z.string().default("EBAY_US"),

  ENABLED_ADAPTERS: z.string().default("ebay,comc,pwcc,goldin,heritage"),
  SCRAPE_DELAY_MS: z.coerce.number().default(1500),
  SCRAPE_USER_AGENT: z
    .string()
    .default(
      "Mozilla/5.0 (compatible; psa-cert-watch/0.1; +https://github.com/thapr0digy/psa-cert-watch)",
    ),
});

export type Config = z.infer<typeof Env> & {
  enabledAdapters: string[];
};

let cached: Config | null = null;

export function getConfig(): Config {
  if (cached) return cached;
  const parsed = Env.parse(process.env);
  const enabledAdapters = parsed.ENABLED_ADAPTERS.split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  cached = { ...parsed, enabledAdapters };
  return cached;
}

export function adapterEnabledInConfig(name: string): boolean {
  const cfg = getConfig();
  return (
    cfg.enabledAdapters.includes("all") ||
    cfg.enabledAdapters.includes(name.toLowerCase())
  );
}
