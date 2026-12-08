import { hunterConfig, hunterRequest } from "./free-route-hunter";

type Config = NonNullable<ReturnType<typeof hunterConfig>>;
type Manifest = {
  schema_version: 1;
  catalog_version: string;
  revision: string;
  policy: "STRICT_FREE_ONLY";
  live_verified: false;
  routes: Array<{ id: string; kind: string; free_only: true; cost: 0;
    label: string; capabilities: string[]; configured_status: string; execution: "cli_only" }>;
};
type SyncStatus = { status: "unverified" | "ready" | "stale" | "unavailable"; revision: string | null; routeCount: number; checkedAt: number | null };
let cache: { config: Config; manifest: Manifest; checkedAt: number } | undefined;
let attempt: { config: Config; checkedAt: number; failed: boolean } | undefined;
let pending: { config: Config; run: Promise<void> } | undefined;
const TTL = 5 * 60_000;
const LIMIT = 1024 * 1024;

function same(a: Config | undefined, b: Config): boolean {
  return a?.base === b.base && a.key === b.key && a.model === b.model;
}

function valid(value: unknown): value is Manifest {
  if (!value || typeof value !== "object") return false;
  const m = value as Manifest;
  if (m.schema_version !== 1 || m.policy !== "STRICT_FREE_ONLY" || m.live_verified !== false ||
      typeof m.catalog_version !== "string" || typeof m.revision !== "string" || !/^[a-f0-9]{64}$/.test(m.revision) ||
      !Array.isArray(m.routes) || m.routes.length > 2000) return false;
  const ids = new Set<string>();
  return m.routes.every(r => {
    if (!r || typeof r.id !== "string" || !/^[A-Za-z0-9._-]{1,128}$/.test(r.id) || ids.has(r.id) ||
        !["llm", "api", "mcp", "plugin", "plugins"].includes(r.kind) || r.free_only !== true || r.cost !== 0 ||
        r.execution !== "cli_only" || typeof r.label !== "string" || typeof r.configured_status !== "string" ||
        !Array.isArray(r.capabilities) || !r.capabilities.every(c => typeof c === "string")) return false;
    ids.add(r.id);
    return true;
  });
}

/** Read-only status; not a claim that the advertised tools are executable. */
export function hunterCapabilityStatus(): SyncStatus {
  const config = hunterConfig();
  const old = config && same(cache?.config, config) ? cache : undefined;
  const last = config && same(attempt?.config, config) ? attempt : undefined;
  return { status: old ? (last?.failed || Date.now() - old.checkedAt > TTL * 2 ? "stale" : "ready") : last?.failed ? "unavailable" : "unverified",
    revision: old?.manifest.revision ?? null, routeCount: old?.manifest.routes.length ?? 0, checkedAt: last?.checkedAt ?? null };
}

async function readBounded(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Missing manifest body");
  let size = 0;
  let text = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > LIMIT) throw new Error("Manifest too large");
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function syncHunterCapabilities(fetcher: typeof fetch = fetch): Promise<void> {
  const config = hunterConfig();
  if (!config) return;
  if (pending && same(pending.config, config)) return pending.run;
  if (same(attempt?.config, config) && Date.now() - attempt!.checkedAt < TTL) return;
  const run = (async () => {
    let failed = true;
    try {
      const response = await hunterRequest(config, "/v1/capabilities", fetcher);
      if (!response.ok) { await response.body?.cancel(); return; }
      const manifest = await readBounded(response);
      if (!valid(manifest)) return;
      if (same(hunterConfig() ?? undefined, config)) {
        cache = { config, manifest, checkedAt: Date.now() };
        failed = false;
      }
    } catch { /* retain previous catalog; no credential/error leakage */ }
    finally {
      if (same(hunterConfig() ?? undefined, config)) attempt = { config, checkedAt: Date.now(), failed };
    }
  })();
  pending = { config, run };
  try { await run; } finally { if (pending?.run === run) pending = undefined; }
}
