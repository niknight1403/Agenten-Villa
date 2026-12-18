import "../orbit-secondary.css";
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Boxes,
  CircleAlert,
  Code2,
  GitCommitHorizontal,
  FileCode2,
  Folder,
  Globe2,
  Loader2,
  MessageSquare,
  Monitor,
  RefreshCw,
  Smartphone,
  Workflow,
} from "lucide-react";
import { trpc } from "@/lib/trpc";

type Build = {
  id: number;
  status: string;
  conclusion: string | null;
  url: string;
  updatedAt: string;
  artifacts: { name: string; url: string }[];
  jobs: { name: string; status: string; conclusion: string | null }[];
};

const panel =
  "min-w-0 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-6";
const quietLink =
  "inline-flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm text-cyan-200 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300";

function externalLink(
  raw: string | null,
  computer = false
): string | undefined {
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.port || url.username || url.password)
      return undefined;
    if (
      url.hostname !== "github.com" &&
      !(computer && /^[a-z0-9][a-z0-9-]*\.github\.dev$/.test(url.hostname))
    )
      return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

function statusLabel(status: string, conclusion: string | null) {
  if (status === "completed") {
    if (conclusion === "success") return "Bestanden";
    if (conclusion === "failure") return "Fehlgeschlagen";
    if (conclusion === "cancelled") return "Abgebrochen";
    if (conclusion === "skipped") return "Übersprungen";
    if (conclusion === "timed_out") return "Zeitlimit erreicht";
    return "Beendet, nicht als Erfolg bestätigt";
  }
  if (status === "in_progress") return "Läuft";
  if (["queued", "requested", "waiting", "pending"].includes(status))
    return "Wartet";
  return "Status nicht bestätigt";
}

function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Zeitpunkt nicht verfügbar"
    : new Intl.DateTimeFormat("de-DE", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

function BuildCard({
  type,
  build,
}: {
  type: "Web" | "Android";
  build: Build | null;
}) {
  const Icon = type === "Web" ? Globe2 : Smartphone;
  const titleId = type === "Web" ? "dot-web" : "dot-android";
  const runUrl = build ? externalLink(build.url) : undefined;
  return (
    <article className={panel} aria-labelledby={titleId}>
      <h3 id={titleId} className="flex items-center gap-2 font-semibold">
        <Icon size={20} aria-hidden="true" className="shrink-0 text-cyan-300" />{" "}
        {type}-Build
      </h3>
      {!build ? (
        <p className="mt-3 text-sm text-slate-300">
          Für diesen Commit wurde kein passender Workflow-Lauf gefunden.
        </p>
      ) : (
        <>
          <p
            className={`mt-3 font-medium ${build.conclusion === "success" ? "text-emerald-300" : build.conclusion === "failure" ? "text-rose-300" : "text-amber-200"}`}
          >
            {statusLabel(build.status, build.conclusion)}
          </p>
          <p className="mt-1 break-words text-xs text-slate-300">
            Lauf #{build.id} · {dateLabel(build.updatedAt)}
          </p>
          {!!build.jobs.length && (
            <ul
              aria-label={`Jobs im ${type}-Build`}
              className="mt-3 divide-y divide-slate-800 text-sm"
            >
              {build.jobs.map((job, index) => (
                <li
                  className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2"
                  key={`${job.name}-${index}`}
                >
                  <span className="break-all">{job.name}</span>
                  <span className="text-slate-300">
                    {statusLabel(job.status, job.conclusion)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-1">
            {runUrl && (
              <a
                className={quietLink}
                href={runUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Workflow öffnen <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            )}
            {build.artifacts.map((artifact, index) => {
              const url = externalLink(artifact.url);
              return url ? (
                <a
                  key={`${artifact.name}-${index}`}
                  className={`${quietLink} break-all`}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {artifact.name}{" "}
                  <ArrowUpRight
                    size={14}
                    className="shrink-0"
                    aria-hidden="true"
                  />
                </a>
              ) : null;
            })}
          </div>
          {!build.artifacts.length && (
            <p className="mt-1 text-xs text-slate-300">
              Kein verfügbares Download-Artefakt.
            </p>
          )}
        </>
      )}
    </article>
  );
}

export default function DotWorkspace() {
  const [sha, setSha] = useState<string>();
  const [draftSha, setDraftSha] = useState("");
  const [validationError, setValidationError] = useState(false);
  const snapshot = trpc.dotWorkspace.snapshot.useQuery(
    { sha },
    {
      refetchInterval: current =>
        current.state.error?.data?.code === "FORBIDDEN" ? false : 30_000,
      refetchOnMount: "always",
      gcTime: 0,
      refetchIntervalInBackground: false,
      retry: false,
    }
  );
  const data = snapshot.isFetchedAfterMount ? snapshot.data : undefined;
  const forbidden = snapshot.error?.data?.code === "FORBIDDEN";
  const hasWorkspace = Boolean(data) && !forbidden;

  useEffect(() => {
    // Hub deep links can arrive before GitHub data inserts the target section.
    // Key this on availability, so background snapshot polling never jumps scroll.
    if (!hasWorkspace) return;
    const hash = window.location.hash;
    if (hash !== "#dot-builds" && hash !== "#dot-packs") return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [hasWorkspace]);
  const devUrl = externalLink(data?.computer.url ?? null, true);
  const dashboardUrl = externalLink(data?.computer.dashboardUrl ?? null);
  const sourceUrl =
    data &&
    /^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(data.repository) &&
    /^[a-f0-9]{40}$/i.test(data.sha)
      ? `https://github.com/${data.repository}/tree/${data.sha}`
      : undefined;

  function selectCommit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = draftSha.trim().toLowerCase();
    if (value && !/^[a-f0-9]{40}$/.test(value)) {
      setValidationError(true);
      return;
    }
    setValidationError(false);
    if (sha === (value || undefined)) void snapshot.refetch();
    else setSha(value || undefined);
  }

  return (
    <main className="orbit-secondary min-h-screen bg-slate-950 text-slate-100 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:px-8">
      <div className="mx-auto max-w-6xl">
        <a className={quietLink} href="/">
          <ArrowLeft size={16} aria-hidden="true" /> Agenten-Villa
        </a>
        <header className="orbit-secondary-heading mt-4">
          <div className="flex min-w-0 items-center gap-3">
            <img className="orbit-app-mark" src="/icons/orbit-skyline.png" width={52} height={52} alt="" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold tracking-widest text-cyan-200">
                <Code2 size={17} aria-hidden="true" /> DOT DESK
              </div>
              <h1 className="mt-1 break-words text-2xl font-bold tracking-tight sm:text-4xl">
                Entwicklungsbereich
              </h1>
            </div>
          </div>
          <p className="mt-2 max-w-2xl text-sm text-slate-200 sm:text-base">
            Computer öffnen, Projektstand prüfen und Web- und Android-Builds am
            selben Commit verfolgen.
          </p>
          {!forbidden && (
            <nav
              aria-label="Entwicklungsbereiche"
              className="mt-4 flex flex-wrap gap-1"
            >
              <a className={quietLink} href="/core/elite">
                <MessageSquare size={16} aria-hidden="true" /> Missions-Chat
              </a>
              <a className={quietLink} href="/core/controller">
                <Workflow size={16} aria-hidden="true" /> Controller
              </a>
              <a className={quietLink} href="#dot-builds">
                Builds
              </a>
              <a className={quietLink} href="/compute/index.html">GPU und Werkzeuge</a>
              <a className={quietLink} href="#dot-packs">
                Packs
              </a>
            </nav>
          )}
        </header>

        {!forbidden && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-300" role="status">
              {snapshot.isFetching
                ? "GitHub-Status wird abgefragt …"
                : data
                  ? `Stand: ${dateLabel(data.updatedAt)} · Aktualisierung alle 30 Sekunden bei geöffnetem Bildschirm`
                  : "Kein Live-Stand verfügbar"}
            </p>
            <button
              type="button"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm hover:bg-slate-800 disabled:opacity-70"
              onClick={() => void snapshot.refetch()}
              disabled={snapshot.isFetching}
            >
              <RefreshCw size={16} aria-hidden="true" /> Aktualisieren
            </button>
          </div>
        )}

        {snapshot.isFetching && !data && (
          <p className={`${panel} mt-4 flex items-center gap-2`} role="status">
            <Loader2
              className="motion-safe:animate-spin"
              size={18}
              aria-hidden="true"
            />{" "}
            Workspace wird geladen …
          </p>
        )}
        {snapshot.isError && (
          <div
            className="mt-4 flex items-start gap-2 rounded-xl border border-amber-600/70 bg-amber-950 p-4 text-amber-100"
            role="alert"
          >
            <CircleAlert
              className="mt-0.5 shrink-0"
              size={18}
              aria-hidden="true"
            />
            <p>
              {forbidden
                ? "Der DOT-Entwicklungsbereich ist Administratoren vorbehalten."
                : data
                  ? "Live-Abfrage fehlgeschlagen. Die angezeigten Ergebnisse stammen von der letzten erfolgreichen Abfrage."
                  : snapshot.error.data?.code === "NOT_FOUND"
                    ? "Für diese Commit-ID ist im verbundenen Projekt kein Stand verfügbar."
                    : "Der Workspace kann gerade nicht geladen werden. Bitte aktualisieren."}
            </p>
          </div>
        )}

        {!forbidden && (
          <section aria-labelledby="dot-revision" className={`${panel} mt-4`}>
            <h2
              id="dot-revision"
              className="flex items-center gap-2 text-lg font-semibold"
            >
              <GitCommitHorizontal
                size={20}
                aria-hidden="true"
                className="text-cyan-300"
              />{" "}
              Live-Workspace
            </h2>
            {data && (
              <div className="mt-2 text-sm text-slate-200">
                <p className="break-words">
                  {data.repository} · {data.branch}
                </p>
                <code className="break-all text-xs text-cyan-200">
                  {data.sha}
                </code>
                {sourceUrl && (
                  <a
                    className={quietLink}
                    href={sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Quellstand öffnen{" "}
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                )}
              </div>
            )}
            {data && (
              <div className="mt-4">
                <h3 className="text-sm font-semibold">
                  Dateien im gewählten Quellstand
                </h3>
                <p className="mt-1 text-xs text-slate-300">
                  Zeigt die oberste Ebene des gespeicherten Commits. Noch nicht
                  eingecheckte Änderungen sind nur im Editor sichtbar.
                </p>
                {data.files.length ? (
                  <ul
                    aria-label="Dateien des Workspace"
                    className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950"
                  >
                    {data.files.slice(0, 40).map(file => {
                      const Icon =
                        file.kind === "directory" ? Folder : FileCode2;
                      const url = externalLink(file.url);
                      return (
                        <li
                          key={file.name}
                          className="border-b border-slate-800 last:border-b-0"
                        >
                          {url ? (
                            <a
                              className="flex min-h-11 items-center gap-2 break-all rounded-lg px-3 py-2 text-sm text-cyan-100 hover:underline focus-visible:outline-2 focus-visible:outline-cyan-300"
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Icon
                                aria-hidden="true"
                                size={16}
                                className="shrink-0 text-cyan-300"
                              />
                              {file.name}
                              <ArrowUpRight
                                size={14}
                                className="ml-auto shrink-0"
                                aria-hidden="true"
                              />
                            </a>
                          ) : (
                            <span className="flex min-h-11 items-center gap-2 break-all px-3 py-2 text-sm text-slate-300">
                              <Icon
                                aria-hidden="true"
                                size={16}
                                className="shrink-0"
                              />
                              {file.name}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-slate-300">
                    Für diesen Quellstand sind keine Dateien in der Ansicht
                    verfügbar.
                  </p>
                )}
                {data.files.length > 40 && (
                  <p className="mt-1 text-xs text-slate-300">
                    Die ersten 40 Einträge werden angezeigt. Den gesamten Baum
                    findest du unter „Quellstand öffnen“.
                  </p>
                )}
              </div>
            )}
            <form onSubmit={selectCommit} className="mt-4">
              <label htmlFor="dot-commit" className="text-sm text-slate-200">
                Commit-ID (optional)
              </label>
              <div className="mt-1 flex flex-col gap-2 sm:flex-row">
                <input
                  id="dot-commit"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={draftSha}
                  maxLength={40}
                  aria-invalid={validationError}
                  aria-describedby={
                    validationError ? "dot-commit-error" : "dot-commit-hint"
                  }
                  onChange={event => {
                    setDraftSha(event.target.value);
                    setValidationError(false);
                  }}
                  className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 font-mono text-base focus-visible:outline-2 focus-visible:outline-cyan-300"
                />
                <button
                  type="submit"
                  className="min-h-11 rounded-lg bg-cyan-200 px-4 py-2 font-medium text-slate-950 hover:bg-cyan-100"
                >
                  Stand prüfen
                </button>
              </div>
              {validationError ? (
                <p id="dot-commit-error" className="mt-1 text-sm text-rose-200">
                  Gib die vollständige Commit-ID mit 40 Hex-Zeichen ein.
                </p>
              ) : (
                <p id="dot-commit-hint" className="mt-1 text-xs text-slate-300">
                  Leer lassen, um den aktuellen Stand des Standard-Branches zu
                  verfolgen.
                </p>
              )}
            </form>
          </section>
        )}

        {data && !forbidden && (
          <>
            <section aria-labelledby="dot-computer" className={`${panel} mt-4`}>
              <h2
                id="dot-computer"
                className="flex items-center gap-2 text-lg font-semibold"
              >
                <Monitor
                  size={20}
                  aria-hidden="true"
                  className="text-cyan-300"
                />{" "}
                Computer
              </h2>
              <p className="mt-2 text-sm text-slate-300">
                {devUrl
                  ? "Editor, Terminal und Vorschau laufen in der verbundenen Browser-IDE."
                  : "Es ist keine Browser-IDE verbunden. Vorhandene Arbeitsplätze verwaltest du in GitHub Codespaces."}
              </p>
              <div className="mt-2 flex flex-wrap gap-1">
                {devUrl && (
                  <a
                    className={`${quietLink} orbit-secondary-action`}
                    href={devUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Computer öffnen{" "}
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                )}
                {dashboardUrl && (
                  <a
                    className={quietLink}
                    href={dashboardUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Codespaces verwalten{" "}
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-300">
                Agenten-Villa legt keine Codespaces an und startet keinen
                kostenpflichtigen Dienst im Hintergrund.
              </p>
            </section>

            <section
              id="dot-builds"
              aria-labelledby="dot-builds-heading"
              className="mt-7 scroll-mt-4"
            >
              <h2
                className="mb-3 text-xl font-semibold"
                id="dot-builds-heading"
              >
                Builds und Prüfläufe
              </h2>
              <div className="grid gap-3 md:grid-cols-2">
                <BuildCard type="Web" build={data.builds.web} />
                <BuildCard type="Android" build={data.builds.android} />
              </div>
              <p className="mt-3 text-xs text-slate-300">
                Ein erfolgreicher Build ist kein Release und kein Nachweis für
                ein Live-Deployment.
              </p>
            </section>

            <section
              id="dot-packs"
              aria-labelledby="dot-packs-heading"
              className="mt-7 scroll-mt-4"
            >
              <h2
                id="dot-packs-heading"
                className="flex items-center gap-2 text-xl font-semibold"
              >
                <Boxes size={21} aria-hidden="true" className="text-cyan-300" />{" "}
                Packs und Werkzeuge
              </h2>
              <p className="mb-3 mt-1 text-sm text-slate-300">
                Der Katalog übernimmt die vorhandenen Berechtigungen. Die
                Ansicht installiert keine Fremdwerkzeuge.
              </p>
              {data.packs.length ? (
                <div className="grid gap-3 md:grid-cols-2">
                  {data.packs.map(pack => (
                    <details className={panel} key={pack.id}>
                      <summary className="min-h-11 cursor-pointer py-2 font-medium text-cyan-200 break-words">
                        {pack.name}
                      </summary>
                      <p className="text-sm text-slate-200">{pack.purpose}</p>
                      <p className="mt-3 text-sm font-semibold">
                        Berechtigungen
                      </p>
                      <ul className="list-disc space-y-1 pl-5 text-sm text-slate-300">
                        {pack.permissions.map(permission => (
                          <li key={permission}>{permission}</li>
                        ))}
                      </ul>
                      <p className="mt-3 text-sm font-semibold">Grenzen</p>
                      <ul className="list-disc space-y-1 pl-5 text-sm text-slate-300">
                        {pack.limits.map(limit => (
                          <li key={limit}>{limit}</li>
                        ))}
                      </ul>
                    </details>
                  ))}
                </div>
              ) : (
                <p className={panel}>
                  Der Server meldet keine freigegebenen Packs.
                </p>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
