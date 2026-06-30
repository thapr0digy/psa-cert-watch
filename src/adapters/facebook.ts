import type { Adapter, AdapterContext, Listing } from "../types.js";
import { adapterEnabledInConfig } from "../config.js";

/**
 * Facebook Marketplace adapter (stub).
 *
 * Facebook Marketplace cannot be searched anonymously: it requires an
 * authenticated session and aggressively blocks automated access. There is no
 * public API for Marketplace listings. A working implementation needs a
 * logged-in headless browser (e.g. Playwright with a persisted session), which
 * also carries Terms-of-Service considerations.
 *
 * This adapter is intentionally inert. It reports itself disabled so the rest
 * of the system runs cleanly, and documents what a real implementation
 * requires. Wire up a Playwright-based session here if you choose to pursue it.
 */
export class FacebookAdapter implements Adapter {
  readonly name = "facebook";
  readonly label = "Facebook Marketplace";

  disabledReason(): string | null {
    if (!adapterEnabledInConfig(this.name)) return "not in ENABLED_ADAPTERS";
    return "requires an authenticated headless browser session (not implemented)";
  }

  async search(_ctx: AdapterContext): Promise<Listing[]> {
    return [];
  }
}
