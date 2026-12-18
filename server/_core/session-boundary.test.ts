import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { ENV } from "./env";
import { sdk } from "./sdk";

describe("session boundaries", () => {
  const original = { appId: ENV.appId, cookieSecret: ENV.cookieSecret };
  beforeEach(() => {
    ENV.appId = "villa-test";
    ENV.cookieSecret = randomUUID();
  });
  afterEach(() => { Object.assign(ENV, original); });

  it("round-trips an account without a display name", async () => {
    const token = await sdk.createSessionToken("google:fixture");
    expect(await sdk.verifySession(token)).toMatchObject({ openId: "google:fixture" });
  });

  it("rejects a valid signature for a different application", async () => {
    const token = await sdk.createSessionToken("google:fixture", { name: "Test" });
    ENV.appId = "another-app";
    expect(await sdk.verifySession(token)).toBeNull();
  });

  it("fails closed when the session secret is blank", async () => {
    const token = await sdk.createSessionToken("google:fixture", { name: "Test" });
    ENV.cookieSecret = "  ";
    await expect(sdk.createSessionToken("google:fixture")).rejects.toThrow("JWT_SECRET");
    expect(await sdk.verifySession(token)).toBeNull();
  });
});
