import { describe, expect, it, vi } from "vitest";
import {
  codeSpaceUrl,
  collectDotWorkspace,
  dotWorkspaceRouter,
} from "./dot-workspace";
import type { TrpcContext } from "./_core/context";

const repo = "niknight1403/Agenten-Villa";
const sha = "a".repeat(40);
const prior = "b".repeat(40);
const response = (data: unknown, status = 200) =>
  Response.json(data, { status });
const run = (
  id: number,
  path: string,
  patch: Record<string, unknown> = {}
) => ({
  id,
  name: "Build",
  path: ".github/workflows/" + path,
  head_sha: sha,
  head_branch: "integration/dot-workspace",
  status: "completed",
  conclusion: "success",
  updated_at: "2026-12-08T02:10:00Z",
  repository: { full_name: repo },
  head_repository: { full_name: repo },
  ...patch,
});

function fixture() {
  return vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const target = new URL(String(url));
    expect(target.origin).toBe("https://api.github.com");
    expect(init?.method).toBe("GET");
    expect(init?.redirect).toBe("error");
    const route = target.pathname.replace(`/repos/${repo}`, "");
    if (route === "") return response({ default_branch: "main" });
    if (route.startsWith("/commits/")) return response({ sha });
    if (route === "/contents") {
      expect(target.searchParams.get("ref")).toBe(sha);
      return response([
        { name: "client", type: "dir" },
        { name: "README.md", type: "file" },
        { name: ".env.local", type: "file" },
        { name: "private.key", type: "file" },
        { name: "symlink", type: "symlink" },
      ]);
    }
    if (route === "/actions/runs") {
      expect(target.searchParams.get("head_sha")).toBe(sha);
      return response({
        workflow_runs: [
          run(90, "dot-web-build.yml", { head_sha: prior }),
          run(80, "dot-web-build.yml", {
            head_repository: { full_name: "a-fork/Agenten-Villa" },
          }),
          run(10, "dot-web-build.yml"),
          run(11, "android-smoke.yml", {
            status: "in_progress",
            conclusion: null,
          }),
        ],
      });
    }
    if (route.endsWith("/jobs"))
      return response({
        jobs: [{ name: "Build", status: "completed", conclusion: "success" }],
      });
    if (route.endsWith("/artifacts"))
      return response({
        artifacts: [
          { id: 33, name: "dot-web-build", expired: false },
          { id: 34, name: "dot-web-build", expired: true },
          { id: 35, name: "agenten-villa-pr-debug-apk", expired: false },
        ],
      });
    return response({}, 404);
  });
}

describe("DOT workspace", () => {
  it("only exposes exact SHA, same-repo runs and allowed successful artifacts", async () => {
    const fetcher = fixture();
    const snapshot = await collectDotWorkspace(
      { sha },
      { repository: repo, token: "fixture-token", fetcher }
    );
    expect(snapshot).toMatchObject({
      sha,
      branch: "integration/dot-workspace",
      builds: { web: { id: 10 }, android: { id: 11, artifacts: [] } },
    });
    expect(snapshot.builds.web?.artifacts).toEqual([
      {
        name: "dot-web-build",
        url: `https://github.com/${repo}/actions/runs/10/artifacts/33`,
      },
    ]);
    expect(snapshot.files).toEqual([
      {
        name: "client",
        kind: "directory",
        url: `https://github.com/${repo}/tree/${sha}/client`,
      },
      {
        name: "README.md",
        kind: "file",
        url: `https://github.com/${repo}/blob/${sha}/README.md`,
      },
    ]);
    expect(snapshot.packs.map(p => p.id)).toContain("dot-build-evidence");
    expect(JSON.stringify(snapshot)).not.toContain("fixture-token");
  });

  it("validates computed links and refuses an unsafe workspace origin", () => {
    expect(codeSpaceUrl("https://my-space.github.dev/")).toBe(
      "https://my-space.github.dev/"
    );
    for (const url of [
      "https://foo.github.dev.bad.test/",
      "http://foo.github.dev/",
      "https://foo.github.dev/?key=x",
      "https://user@foo.github.dev/",
      "https://foo.github.dev:1234/",
    ])
      expect(codeSpaceUrl(url)).toBeNull();
  });

  it("fails closed when the returned SHA does not match the requested SHA", async () => {
    await expect(
      collectDotWorkspace(
        { sha: prior },
        { repository: repo, fetcher: fixture() }
      )
    ).rejects.toMatchObject({ code: "BAD_GATEWAY" });
  });

  it("does not turn a GitHub access error into an empty green result", async () => {
    await expect(
      collectDotWorkspace(
        {},
        {
          repository: repo,
          fetcher: vi.fn(async () => response({ secret: "never return" }, 403)),
        }
      )
    ).rejects.toMatchObject({
      code: "BAD_GATEWAY",
      message: "GitHub-Lesezugriff oder Abfragelimit prüfen.",
    });
  });

  it("requires a real session and admin role before calling GitHub", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    try {
      const anonymous = dotWorkspaceRouter.createCaller({
        user: null,
      } as TrpcContext);
      await expect(anonymous.snapshot({})).rejects.toMatchObject({
        code: "UNAUTHORIZED",
      });
      const viewer = dotWorkspaceRouter.createCaller({
        user: { role: "user", email: "example@example.test" },
      } as TrpcContext);
      await expect(viewer.snapshot({})).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      expect(fetcher).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
