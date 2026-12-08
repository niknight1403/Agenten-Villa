import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runAgentTurn, resetProviderChainForTests } from "./agent-engine";
import { fetchWithFallback } from "./_core/llm-router";
import { activeRouteFromConfig } from "./active-route";
import {
  hunterConfig,
  hunterEvidence,
  verifyHunter,
} from "./free-route-hunter";

const sample = {
  prompt: "Ausgabe knapp zusammenfassen",
  history: [],
  mode: "home" as const,
  specialty: "Generalist",
};
const init = { method: "POST", headers: {}, body: "" };
const json = (body: unknown, status = 200, headers?: Record<string, string>) =>
  Response.json(body, { status, headers });

function gateway(chatStatus = 200, stage = "1", tier = "free") {
  return vi.fn(async (url: RequestInfo | URL, options?: RequestInit) => {
    const endpoint = new URL(String(url));
    expect(endpoint.origin).toBe("https://hunter.example.test");
    expect(options?.redirect).toBe("error");
    expect(new Headers(options?.headers).get("X-Route-Hunter-Free-Only")).toBe(
      "1"
    );
    if (endpoint.pathname === "/gateway/health")
      return json({ ok: true, prepaidEnabled: true });
    if (endpoint.pathname === "/gateway/v1/models")
      return json({ data: [{ id: "free" }, { id: "local" }] });
    expect(endpoint.pathname).toBe("/gateway/v1/chat/completions");
    expect(JSON.parse(String(options?.body)).model).toBe("free");
    return json(
      {
        model: "fixture-model",
        choices: [{ message: { content: "Fertige Antwort" } }],
      },
      chatStatus,
      { "X-Route-Hunter-Stage": stage, "X-Route-Hunter-Cost-Tier": tier }
    );
  });
}

describe("Free Route Hunter policy", () => {
  let key = 0;
  beforeEach(() => {
    vi.stubEnv(
      "FREE_ROUTE_HUNTER_BASE_URL",
      "https://hunter.example.test/gateway/v1/"
    );
    vi.stubEnv("FREE_ROUTE_HUNTER_API_KEY", `ordinary-fixture-key-${++key}`);
    vi.stubEnv("FREE_ROUTE_HUNTER_MODEL", "free");
    vi.stubEnv("FREE_ROUTE_HUNTER_ALLOW_LOCAL_FALLBACK", "0");
    vi.stubEnv("OPENROUTER_API_KEY", "existing-direct-provider");
    vi.stubEnv("FREE_TIER_CACHE", "0");
    resetProviderChainForTests();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("verifies Health, the model catalog and real completion protocol before activation", async () => {
    const fetcher = gateway();
    expect(activeRouteFromConfig()).toBe(null);
    const [a, b] = await Promise.all([
      verifyHunter(fetcher),
      verifyHunter(fetcher),
    ]);
    expect(a).toEqual(b);
    expect(a.status).toBe("ready");
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(activeRouteFromConfig()).toBe("free-route-hunter");
    expect(JSON.stringify(hunterEvidence())).not.toContain("fixture-key");
    await expect(
      runAgentTurn(sample, false, { fetcher })
    ).resolves.toMatchObject({
      provider: "free-route-hunter",
      answer: "Fertige Antwort",
    });
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it("blocks partial or unsafe configuration without sending requests to direct cloud providers", async () => {
    vi.stubEnv("FREE_ROUTE_HUNTER_MODEL", "auto");
    const fetcher = gateway();
    vi.stubGlobal("fetch", fetcher);
    expect(hunterConfig()).toBeNull();
    await expect(fetchWithFallback({ model: "paid" }, init)).rejects.toThrow();
    await expect(runAgentTurn(sample, false, { fetcher })).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
    vi.stubEnv("FREE_ROUTE_HUNTER_MODEL", "free");
    vi.stubEnv("FREE_ROUTE_HUNTER_BASE_URL", "http://hunter.example.test");
    expect(hunterConfig()).toBeNull();
  });

  it.each([401, 429, 503])(
    "does not mistake HTTP %s for availability or fall back to cloud",
    async status => {
      const fetcher = gateway(status);
      await expect(runAgentTurn(sample, false, { fetcher })).rejects.toThrow();
      expect(hunterEvidence().status).toBe(
        status === 401 ? "invalid" : "unavailable"
      );
      expect(fetcher).toHaveBeenCalledTimes(3);
    }
  );

  it("rejects a paid route even when the gateway responds successfully", async () => {
    const fetcher = gateway(200, "3", "prepaid_payg");
    await expect(verifyHunter(fetcher)).resolves.toMatchObject({
      status: "unavailable",
      lastSuccessAt: null,
    });
    expect(activeRouteFromConfig()).toBe(null);
  });

  it("forces free even when the core LLM request supplies a different model", async () => {
    const fetcher = gateway();
    vi.stubGlobal("fetch", fetcher);
    await expect(
      fetchWithFallback({ model: "auto", messages: [] }, init)
    ).resolves.toMatchObject({ ok: true });
    expect(fetcher).toHaveBeenCalledTimes(4);
  });
});
