import { afterEach, describe, expect, it, vi } from "vitest";
import { discoverHunterTools } from "./hunter-tools";

afterEach(() => vi.unstubAllEnvs());
function setup() {
  vi.stubEnv("FREE_ROUTE_HUNTER_BASE_URL", "https://router.example.test/v1");
  vi.stubEnv("FREE_ROUTE_HUNTER_API_KEY", "fixture-key-1234567890");
  vi.stubEnv("FREE_ROUTE_HUNTER_MODEL", "free");
  vi.stubEnv("PROVIDER_STATUS_FREE_ROUTE_HUNTER", "");
}
describe("central stateless workshop tools", () => {
  it("only exposes known free tools and executes the fixed authenticated endpoint", async () => {
    setup();
    const fetcher = vi.fn(async (url: RequestInfo | URL, opts?: RequestInit) => {
      expect(opts?.redirect).toBe("error");
      expect(new Headers(opts?.headers).get("X-Route-Hunter-Free-Only")).toBe("1");
      if (String(url).endsWith("/v1/tools")) return Response.json({ schema_version: 1, tools: [
        { id: "json_check", cost: 0, free_only: true },
        { id: "context_chunk", cost: 1, free_only: false },
        { id: "shell", cost: 0, free_only: true },
      ] });
      expect(String(url)).toBe("https://router.example.test/v1/tools/execute");
      expect(opts?.method).toBe("POST");
      expect(JSON.parse(String(opts?.body))).toEqual({ tool: "json_check", arguments: { text: "{}" } });
      return Response.json({ tool: "json_check", cost: 0, free_only: true, result: { valid: true } });
    });
    const session = await discoverHunterTools(fetcher);
    expect(session?.tools.map(t => t.function.name)).toEqual(["hunter_json_check"]);
    await expect(session?.execute("hunter_json_check", { text: "{}" })).resolves.toEqual({ valid: true });
    await expect(session?.execute("hunter_shell", { text: "ignored" })).rejects.toThrow();
    await expect(session?.execute("hunter_json_check", { text: "{}", schema: {} })).rejects.toThrow();
    vi.stubEnv("FREE_ROUTE_HUNTER_API_KEY", "rotated-key-1234567890");
    await expect(session?.execute("hunter_json_check", { text: "{}" })).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("rejects tool responses without zero-cost evidence", async () => {
    setup();
    const session = await discoverHunterTools(async url => String(url).endsWith("/v1/tools")
      ? Response.json({ schema_version: 1, tools: [{ id: "json_check", cost: 0, free_only: true }] })
      : Response.json({ tool: "json_check", cost: 1, free_only: false, result: { valid: true } }));
    await expect(session?.execute("hunter_json_check", { text: "{}" })).rejects.toThrow();
  });
});
