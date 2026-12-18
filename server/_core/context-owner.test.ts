import { afterEach, describe, expect, it, vi } from "vitest";
import type { User } from "../../drizzle/schema";
import { ENV } from "./env";

vi.mock("./sdk", () => ({
  sdk: { authenticateRequest: vi.fn() },
}));

import { sdk } from "./sdk";
import { createContext } from "./context";
import { resolveAgentRole } from "../roles";

function fakeUser(overrides: Partial<User> = {}): User {
  return {
    id: 7,
    openId: "google:fixture",
    name: "Testkonto",
    email: "other@example.test",
    loginMethod: "google-verified",
    role: "user",
    lastSignedIn: new Date(),
    ...overrides,
  } as User;
}

const request = { req: { headers: {} }, res: {} } as unknown as Parameters<typeof createContext>[0];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.mocked(sdk.authenticateRequest).mockReset();
});

describe("authentication at the request boundary", () => {
  it("uses an anonymous context when verified authentication is unavailable", async () => {
    vi.mocked(sdk.authenticateRequest).mockRejectedValue(new Error("No verified session"));
    await expect(createContext(request)).resolves.toMatchObject({ user: null });
  });

  it("does not restore the retired local owner", async () => {
    vi.mocked(sdk.authenticateRequest).mockResolvedValue(fakeUser({ openId: "local:owner", role: "admin" }));
    await expect(createContext(request)).resolves.toMatchObject({ user: null });
  });

  it("does not trust an old admin role or an unverified allowlisted email", async () => {
    vi.stubEnv("AGENT_ADMIN_EMAIL", "owner@example.test");
    vi.mocked(sdk.authenticateRequest).mockResolvedValue(fakeUser({
      loginMethod: "google", email: "owner@example.test", role: "admin",
    }));
    const { user } = await createContext(request);
    expect(user).toMatchObject({ role: "user", email: null });
    expect(resolveAgentRole(user!)).toBe("viewer");
  });

  it("authorizes a verified Google administrator only for the current allowlist", async () => {
    vi.stubEnv("AGENT_ADMIN_EMAIL", "owner@example.test");
    vi.mocked(sdk.authenticateRequest).mockResolvedValue(fakeUser({
      email: "Owner@example.test", role: "user",
    }));
    const { user } = await createContext(request);
    expect(user?.role).toBe("admin");
    vi.stubEnv("AGENT_ADMIN_EMAIL", "replacement@example.test");
    vi.mocked(sdk.authenticateRequest).mockResolvedValue(fakeUser({
      email: "Owner@example.test", role: "admin",
    }));
    expect((await createContext(request)).user?.role).toBe("user");
  });

  it("preserves a deliberately configured authenticated owner and other ordinary roles", async () => {
    const original = ENV.ownerOpenId;
    ENV.ownerOpenId = "trusted:owner";
    try {
      vi.mocked(sdk.authenticateRequest).mockResolvedValue(fakeUser({ openId: "trusted:owner" }));
      expect((await createContext(request)).user?.role).toBe("admin");
      vi.mocked(sdk.authenticateRequest).mockResolvedValue(fakeUser({ role: "operator" }));
      expect((await createContext(request)).user?.role).toBe("operator");
    } finally { ENV.ownerOpenId = original; }
  });
});
