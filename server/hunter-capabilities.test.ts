import { afterEach, describe, expect, it, vi } from "vitest";
import { hunterCapabilityStatus, syncHunterCapabilities } from "./hunter-capabilities";

describe("Hunter capability sync", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
  it("pulls free metadata and preserves the last valid revision on a failed refresh", async () => {
    vi.stubEnv("FREE_ROUTE_HUNTER_BASE_URL", "https://hunter.example.test");
    vi.stubEnv("FREE_ROUTE_HUNTER_API_KEY", "sync-fixture-unique-key");
    vi.stubEnv("FREE_ROUTE_HUNTER_MODEL", "free");
    vi.stubEnv("PROVIDER_STATUS_FREE_ROUTE_HUNTER", "active");
    vi.useFakeTimers();
    const manifest = { schema_version: 1, catalog_version: "2.1.1", revision: "a".repeat(64),
      policy: "STRICT_FREE_ONLY", live_verified: false, routes: [
        { id: "free_model", kind: "llm", label: "Free", capabilities: ["general"],
          configured_status: "active", execution: "cli_only", free_only: true, cost: 0 }
      ] };
    const fetcher = vi.fn(async (_url: RequestInfo | URL, options?: RequestInit) => {
      expect(new Headers(options?.headers).get("X-Route-Hunter-Free-Only")).toBe("1");
      expect(options?.redirect).toBe("error");
      return Response.json(manifest);
    });
    await Promise.all([syncHunterCapabilities(fetcher), syncHunterCapabilities(fetcher)]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(hunterCapabilityStatus()).toMatchObject({ status: "ready", revision: manifest.revision, routeCount: 1 });
    vi.setSystemTime(Date.now() + 6 * 60_000);
    const invalid = vi.fn(async () => Response.json({ ...manifest, routes: [{ ...manifest.routes[0], cost: 1 }] }));
    await syncHunterCapabilities(invalid);
    expect(hunterCapabilityStatus()).toMatchObject({ status: "stale", revision: manifest.revision, routeCount: 1 });
    vi.stubEnv("FREE_ROUTE_HUNTER_API_KEY", "changed-unique-fixture-key");
    expect(hunterCapabilityStatus()).toMatchObject({ status: "unverified", revision: null, routeCount: 0 });
  });
});
