import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, router } from "./_core/trpc";
import { GITHUB_REPOSITORY } from "./github-tools";
import { getPackCatalog } from "./pack-catalog";
import { requireRole } from "./roles";

const shaSchema = z
  .string()
  .regex(/^[0-9a-f]{40}$/i)
  .transform(s => s.toLowerCase());
const repositorySchema = z
  .string()
  .regex(/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i)
  .refine(s => s.split("/").every(p => p !== "." && p !== ".."));
const refSchema = z.string().min(1).max(255);
const positiveId = z.number().int().positive().safe();
const runSchema = z.object({
  id: positiveId,
  name: z.string().max(512),
  path: z.string().max(512).optional(),
  head_sha: shaSchema,
  head_branch: refSchema.nullable(),
  status: z.string().max(50).nullable(),
  conclusion: z.string().max(50).nullable(),
  updated_at: z.string().datetime(),
  repository: z.object({ full_name: repositorySchema }),
  head_repository: z.object({ full_name: repositorySchema }).nullable(),
});
const buildNames = {
  web: {
    path: ".github/workflows/dot-web-build.yml",
    artifacts: ["dot-web-build"],
  },
  android: {
    path: ".github/workflows/android-smoke.yml",
    artifacts: ["agenten-villa-pr-debug-apk"],
  },
} as const;
const jobsSchema = z.object({
  jobs: z
    .array(
      z.object({
        name: z.string().max(512),
        status: z.string().max(50),
        conclusion: z.string().max(50).nullable(),
      })
    )
    .max(25),
});
const artifactsSchema = z.object({
  artifacts: z
    .array(
      z.object({
        id: positiveId,
        name: z.string().max(512),
        expired: z.boolean(),
      })
    )
    .max(25),
});

export function codeSpaceUrl(
  value = process.env.DOT_CODESPACE_URL
): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      !/^[a-z0-9-]+\.github\.dev$/i.test(url.hostname) ||
      url.username ||
      url.password ||
      url.port ||
      url.search ||
      url.hash ||
      url.pathname !== "/"
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}

type Options = {
  repository?: string;
  token?: string;
  fetcher?: typeof fetch;
  computerUrl?: string;
};

async function request<T extends z.ZodType>(
  repository: string,
  endpoint: string,
  schema: T,
  token: string | undefined,
  fetcher: typeof fetch
): Promise<z.output<T>> {
  let res: Response;
  try {
    res = await fetcher(
      `https://api.github.com/repos/${repository}${endpoint}`,
      {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(8_000),
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      }
    );
  } catch {
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: "Die Verbindung zu GitHub ist fehlgeschlagen.",
    });
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined);
    const message =
      res.status === 401 || res.status === 403 || res.status === 429
        ? "GitHub-Lesezugriff oder Abfragelimit prüfen."
        : res.status === 404
          ? "GitHub hat das Projekt oder den Commit nicht gefunden."
          : "Build-Status ist bei GitHub momentan nicht verfügbar.";
    throw new TRPCError({ code: "BAD_GATEWAY", message });
  }
  try {
    return schema.parse(await res.json());
  } catch {
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: "GitHub lieferte keinen gültigen Build-Nachweis.",
    });
  }
}

export async function collectDotWorkspace(
  input: { sha?: string },
  opts: Options = {}
) {
  const repository = repositorySchema.parse(
    opts.repository ?? GITHUB_REPOSITORY
  );
  const token =
    opts.token ??
    (process.env.DOT_GITHUB_READ_TOKEN?.trim() ||
      process.env.GITHUB_TOKEN?.trim());
  const fetcher = opts.fetcher ?? fetch;
  const read = <T extends z.ZodType>(path: string, schema: T) =>
    request(repository, path, schema, token, fetcher);
  const chosen = input.sha ? shaSchema.parse(input.sha) : undefined;
  const info = await read("", z.object({ default_branch: refSchema }));
  const revision = await read(
    `/commits/${encodeURIComponent(chosen ?? info.default_branch)}`,
    z.object({ sha: shaSchema })
  );
  if (chosen && revision.sha !== chosen)
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: "Der GitHub-Commit stimmt nicht mit der Auswahl überein.",
    });
  const sha = revision.sha;
  const [{ workflow_runs }, entries] = await Promise.all([
    read(
      `/actions/runs?head_sha=${sha}&per_page=30`,
      z.object({ workflow_runs: z.array(runSchema).max(30) })
    ),
    read(
      `/contents?ref=${sha}`,
      z
        .array(
          z.object({ name: z.string().max(255), type: z.string().max(40) })
        )
        .max(1000)
    ),
  ]);
  const exact = workflow_runs
    .filter(
      run =>
        run.head_sha === sha &&
        run.repository.full_name.toLowerCase() === repository.toLowerCase() &&
        run.head_repository?.full_name.toLowerCase() ===
          repository.toLowerCase()
    )
    .sort((a, b) => b.id - a.id);
  const selectedBranch = chosen
    ? (exact.find(run => run.head_branch)?.head_branch ?? null)
    : info.default_branch;
  const repoUrl = `https://github.com/${repository}`;
  async function build(kind: keyof typeof buildNames) {
    const definition = buildNames[kind];
    const run = exact.find(v => v.path?.split("@")[0] === definition.path);
    if (!run) return null;
    const [jobData, artifactData] = await Promise.all([
      read(`/actions/runs/${run.id}/jobs?per_page=25`, jobsSchema),
      read(`/actions/runs/${run.id}/artifacts?per_page=25`, artifactsSchema),
    ]);
    const url = `${repoUrl}/actions/runs/${run.id}`;
    return {
      id: run.id,
      status: run.status ?? "unknown",
      conclusion: run.conclusion,
      url,
      updatedAt: run.updated_at,
      jobs: jobData.jobs,
      artifacts:
        run.status === "completed" && run.conclusion === "success"
          ? artifactData.artifacts
              .filter(
                a =>
                  !a.expired &&
                  definition.artifacts.some(name => name === a.name)
              )
              .map(a => ({ name: a.name, url: `${url}/artifacts/${a.id}` }))
          : [],
    };
  }
  const [web, android] = await Promise.all([build("web"), build("android")]);
  return {
    repository,
    sha,
    branch: selectedBranch ?? "detached",
    updatedAt: new Date().toISOString(),
    computer: {
      url: codeSpaceUrl(opts.computerUrl),
      dashboardUrl: "https://github.com/codespaces",
    },
    builds: { web, android },
    files: entries
      .filter(
        entry =>
          (entry.type === "file" || entry.type === "dir") &&
          !/[\/\\\u0000-\u001f]/.test(entry.name) &&
          !/^(?:\.env(?:\.|$)|credentials|secrets|id_rsa)|\.(?:pem|key|p12|keystore)$/i.test(
            entry.name
          ) &&
          entry.name !== "." &&
          entry.name !== ".."
      )
      .sort(
        (a, b) =>
          Number(b.type === "dir") - Number(a.type === "dir") ||
          a.name.localeCompare(b.name)
      )
      .slice(0, 60)
      .map(entry => ({
        name: entry.name,
        kind: entry.type === "dir" ? ("directory" as const) : ("file" as const),
        url: `${repoUrl}/${entry.type === "dir" ? "tree" : "blob"}/${sha}/${encodeURIComponent(entry.name)}`,
      })),
    packs: getPackCatalog()
      .filter(
        pack =>
          pack.enabledByDefault &&
          ["developer", "tool", "system", "feature"].includes(pack.kind)
      )
      .map(({ id, name, purpose, permissions, limits }) => ({
        id,
        name,
        purpose,
        permissions,
        limits,
      })),
  };
}

type Snapshot = Awaited<ReturnType<typeof collectDotWorkspace>>;
const cache = new Map<string, { expires: number; value: Promise<Snapshot> }>();
function cachedSnapshot(input: { sha?: string }) {
  const key = input.sha ?? "default";
  const now = Date.now();
  const previous = cache.get(key);
  if (previous && previous.expires > now) return previous.value;
  for (const [k, item] of Array.from(cache.entries())) if (item.expires <= now) cache.delete(k);
  if (cache.size >= 24)
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Zu viele GitHub-Abfragen; bitte kurz warten.",
    });
  const value = collectDotWorkspace(input).catch(error => {
    // Limit retry bursts for upstream faults without showing cache as fresh.
    setTimeout(() => {
      if (cache.get(key)?.value === value) cache.delete(key);
    }, 10_000).unref();
    throw error;
  });
  const auth = Boolean(
    process.env.DOT_GITHUB_READ_TOKEN?.trim() ||
    process.env.GITHUB_TOKEN?.trim()
  );
  cache.set(key, { expires: now + (auth ? 30_000 : 480_000), value });
  return value;
}

export const dotWorkspaceRouter = router({
  snapshot: protectedProcedure
    .input(z.object({ sha: shaSchema.optional() }))
    .query(({ input, ctx }) => {
      requireRole(ctx.user, "admin");
      return cachedSnapshot(input);
    }),
});
