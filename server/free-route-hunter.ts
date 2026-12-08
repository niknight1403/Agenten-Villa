/** Server-only connection to the separately administered zero-cost gateway. */
export const HUNTER = "free-route-hunter" as const;
const READY_TTL_MS = 60 * 60_000;
const RETRY_TTL_MS = 5 * 60_000;
type Status =
  | "disabled"
  | "not_configured"
  | "unverified"
  | "ready"
  | "invalid"
  | "unavailable";
type HunterConfig = { base: string; key: string; model: "free" | "local" };
type Evidence = {
  status: Status;
  checkedAt: number | null;
  lastSuccessAt: number | null;
};
let snapshot: (Evidence & { config: HunterConfig }) | undefined;
let pending: { config: HunterConfig; run: Promise<Evidence> } | undefined;

export function hunterSelected(): boolean {
  return Boolean(
    process.env.FREE_ROUTE_HUNTER_BASE_URL?.trim() ||
    process.env.FREE_ROUTE_HUNTER_API_KEY?.trim()
  );
}

export function hunterConfig(): HunterConfig | null {
  const key = process.env.FREE_ROUTE_HUNTER_API_KEY?.trim();
  const raw = process.env.FREE_ROUTE_HUNTER_BASE_URL?.trim();
  const model = process.env.FREE_ROUTE_HUNTER_MODEL?.trim() || "free";
  if (
    process.env.PROVIDER_STATUS_FREE_ROUTE_HUNTER?.trim() === "retired" ||
    process.env.PROVIDER_STATUS_FREE_ROUTE_HUNTER?.trim() === "maintenance"
  )
    return null;
  if (
    !raw ||
    !key ||
    !/^[\x21-\x7e]{16,512}$/.test(key) ||
    (model !== "free" && model !== "local")
  )
    return null;
  try {
    const url = new URL(raw);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    const localHttp =
      url.protocol === "http:" &&
      loopback &&
      process.env.FREE_ROUTE_HUNTER_ALLOW_LOOPBACK_HTTP === "1";
    if (
      (!localHttp && url.protocol !== "https:") ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return null;
    const base =
      url.origin + url.pathname.replace(/\/+$/, "").replace(/\/v1$/, "");
    return { base, key, model };
  } catch {
    return null;
  }
}

export function hunterLocalFallback(): boolean {
  if (
    process.env.PROVIDER_STATUS_OLLAMA === "retired" ||
    process.env.PROVIDER_STATUS_OLLAMA === "maintenance"
  )
    return false;
  if (process.env.FREE_ROUTE_HUNTER_ALLOW_LOCAL_FALLBACK !== "1") return false;
  try {
    const url = new URL(process.env.OLLAMA_BASE_URL?.trim() || "");
    return (
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
      ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    );
  } catch {
    return false;
  }
}

function sameConfig(a: HunterConfig | undefined, b: HunterConfig): boolean {
  return a?.base === b.base && a.key === b.key && a.model === b.model;
}

export function hunterEvidence(): Evidence {
  const config = hunterConfig();
  if (!config)
    return {
      status: hunterSelected() ? "not_configured" : "disabled",
      checkedAt: null,
      lastSuccessAt: null,
    };
  if (!snapshot || !sameConfig(snapshot.config, config))
    return { status: "unverified", checkedAt: null, lastSuccessAt: null };
  const { status, checkedAt, lastSuccessAt } = snapshot;
  return {
    status:
      checkedAt !== null &&
      Date.now() - checkedAt <=
        (status === "ready" ? READY_TTL_MS : RETRY_TTL_MS)
        ? status
        : "unverified",
    checkedAt,
    lastSuccessAt,
  };
}

type Endpoint = "/health" | "/v1/models" | "/v1/capabilities" | "/v1/tools" | "/v1/tools/execute" | "/v1/chat/completions";
export function hunterRequest(
  config: HunterConfig,
  endpoint: Endpoint,
  fetcher: typeof fetch,
  payload?: Record<string, unknown>,
  timeoutMs = 12_000
): Promise<Response> {
  const chat = endpoint === "/v1/chat/completions";
  const post = chat || endpoint === "/v1/tools/execute";
  return fetcher(config.base + endpoint, {
    method: post ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${config.key}`,
      "X-Route-Hunter-Free-Only": "1",
      ...(post ? { "Content-Type": "application/json" } : {}),
    },
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
    ...(chat
      ? {
          body: JSON.stringify({
            ...payload,
            model: config.model,
            stream: false,
          }),
        }
      : post ? { body: JSON.stringify(payload) } : {}),
  }).then(
    async response => {
      if (chat && [401, 402, 403, 429, 503].includes(response.status)) {
        recordUnavailable(
          config,
          [401, 403].includes(response.status) ? "invalid" : "unavailable"
        );
      }
      if (chat && response.ok) {
        const stage = response.headers.get("X-Route-Hunter-Stage");
        const tier = response.headers.get("X-Route-Hunter-Cost-Tier");
        if (!(
          (stage === "2" && tier === "free") ||
          (config.model === "free" && stage === "1" && tier === "free")
        )) {
          await response.body?.cancel();
          recordUnavailable(config, "unavailable");
          throw new Error(
            "Free Route Hunter returned no valid free-route evidence"
          );
        }
      }
      return response;
    },
    () => {
      if (chat) recordUnavailable(config, "unavailable");
      throw new Error("Free Route Hunter transport failed");
    }
  );
}

function recordUnavailable(
  config: HunterConfig,
  status: "invalid" | "unavailable"
): void {
  if (!sameConfig(hunterConfig() ?? undefined, config)) return;
  const lastSuccessAt = sameConfig(snapshot?.config, config)
    ? (snapshot?.lastSuccessAt ?? null)
    : null;
  snapshot = { config, status, checkedAt: Date.now(), lastSuccessAt };
}

async function probe(
  config: HunterConfig,
  fetcher: typeof fetch
): Promise<Evidence> {
  let status: Status = "unavailable";
  try {
    for (const endpoint of [
      "/health",
      "/v1/models",
      "/v1/chat/completions",
    ] as const) {
      const response = await hunterRequest(config, endpoint, fetcher, {
        messages: [{ role: "user", content: "Answer in one word: OK." }],
        max_tokens: 16,
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403)
          status = "invalid";
        await response.body?.cancel();
        break;
      }
      const body = await response.json();
      if (endpoint === "/health" && body?.ok !== true) break;
      if (
        endpoint === "/v1/models" &&
        (!Array.isArray(body?.data) ||
          !body.data.some(
            (item: { id?: string } | null) => item?.id === config.model
          ))
      )
        break;
      if (endpoint === "/v1/chat/completions") {
        const content = body?.choices?.[0]?.message?.content;
        if (typeof content === "string" && content.trim()) status = "ready";
      }
    }
  } catch {
    // No upstream error, endpoint or credentials are returned to clients.
  }
  const now = Date.now();
  const lastSuccessAt =
    status === "ready"
      ? now
      : sameConfig(snapshot?.config, config)
        ? (snapshot?.lastSuccessAt ?? null)
        : null;
  const evidence = { status, checkedAt: now, lastSuccessAt };
  if (sameConfig(hunterConfig() ?? undefined, config))
    snapshot = { config, ...evidence };
  return evidence;
}

/** One bounded probe per configuration, shared by guardian and request paths. */
export async function verifyHunter(
  fetcher: typeof fetch = fetch
): Promise<Evidence> {
  const config = hunterConfig();
  if (!config) return hunterEvidence();
  const evidence = hunterEvidence();
  if (evidence.status !== "unverified") return evidence;
  if (pending && sameConfig(pending.config, config)) return pending.run;
  const run = probe(config, fetcher);
  pending = { config, run };
  try {
    return await run;
  } finally {
    if (pending?.run === run) pending = undefined;
  }
}
