import "../orbit-secondary.css";
import { ForgeMissionPanel } from "@/components/ForgeMissionPanel";
import type { ForgeOptions, ForgeVerification } from "@shared/forge";
import { FormEvent, useRef, useState } from "react";
import {
  ArrowLeft,
  Boxes,
  CheckCircle2,
  Github,
  Loader2,
  PlayCircle,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "@/const";
import { QueryState } from "@/components/QueryState";
import { flowErrorMessage } from "@/lib/queryFlow";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

export default function EliteMission() {
  const { isAuthenticated, loading } = useAuth({
    redirectOnUnauthenticated: true,
    redirectPath: "/login",
  });
  const requestedVillaId = Number(new URLSearchParams(window.location.search).get("villaId"));
  const villaId = Number.isSafeInteger(requestedVillaId) && requestedVillaId > 0 ? requestedVillaId : null;
  const villasQuery = trpc.villa.list.useQuery(undefined, { enabled: isAuthenticated });
  const selectedVilla = villasQuery.data?.find(villa => villa.id === villaId);
  const [prompt, setPrompt] = useState("");
  const [forge, setForge] = useState<ForgeOptions>({ strategy: "OPTIMIZE", productReview: false, memory: [] });
  const pendingMissionKey = useRef<{ signature: string; key: string } | null>(null);
  const [historyId, setHistoryId] = useState<number | null>(null);
  const [immediateResult, setLastResult] = useState<{
    answer: string;
    completed: boolean;
    branch: string | null;
    githubActions: number;
    model: string;
    verification?: ForgeVerification;
    missionId?: number;
    pullRequest:
      | { number?: number; url?: string; branch?: string; headSha?: string }
      | null;
  } | null>(null);

  const statusQuery = trpc.agent.status.useQuery(undefined, {
    enabled: isAuthenticated,
    refetchInterval: query => query.state.data?.freeRouteHunter ? 15_000 : false,
    refetchOnWindowFocus: true,
  });
  const controlMutation = trpc.agent.setState.useMutation({
    onSuccess: () => statusQuery.refetch(),
    onError: error => toast.error(error.message),
  });
  const missionMutation = trpc.agent.eliteMission.useMutation({
    onError: error => toast.error(error.message),
  });

  const status = statusQuery.data;
  const isAdmin = Boolean(status?.isAdmin);
  const runsQuery = trpc.agent.eliteMissionRuns.useQuery(undefined, {
    enabled: isAuthenticated && isAdmin,
    refetchOnWindowFocus: true,
  });
  const restartMutation = trpc.agent.restartInterruptedMission.useMutation({
    onError: error => toast.error(error.message),
  });
  const historyQuery = trpc.agent.eliteMissionRun.useQuery({ id: historyId ?? 0 }, {
    enabled: isAuthenticated && isAdmin && historyId !== null,
    retry: false,
  });
  const historicalResult = historyId === null ? null : historyQuery.data?.result;
  const lastResult = historyId === null ? immediateResult : historicalResult ? {
    answer: historicalResult.answer,
    completed: Boolean(historicalResult.completed),
    branch: historicalResult.branch ?? null,
    githubActions: historicalResult.githubActions ?? 0,
    model: historicalResult.model,
    verification: historicalResult.verification,
    missionId: historyId,
    pullRequest: historicalResult.pullRequest ?? null,
  } : null;
  const canRefreshCi = Boolean(lastResult?.missionId && lastResult.pullRequest?.headSha && lastResult.verification);
  const missionCi = trpc.agent.eliteMissionCi.useQuery({ id: lastResult?.missionId ?? 0 }, {
    enabled: isAuthenticated && isAdmin && canRefreshCi,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: query => {
      const state = query.state.data?.state;
      return query.state.error || query.state.dataUpdateCount >= 20 || state === "passed" || state === "failed" ? false : 15_000;
    },
  });
  const verification = (canRefreshCi ? missionCi.data : undefined) ?? lastResult?.verification;
  const pendingRun = runsQuery.data?.find(run => run.idempotencyKey === pendingMissionKey.current?.key);
  const running = status?.state === "RUNNING";
  const modelReady = status?.freeRouteHunter
    ? status.freeRouteHunter.status === "ready" || status.providers.ollama
    : Boolean(status?.providers.ollama || status?.providers.openrouter || status?.providers.groq || status?.providers.gemini);
  const ready = running && modelReady && Boolean(status?.github?.configured);

  async function submitMission(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const objective = prompt.trim();
    if (!objective || missionMutation.isPending || restartMutation.isPending) return;
    const signature = JSON.stringify({ objective, villaId, forge });
    if (pendingMissionKey.current?.signature !== signature)
      pendingMissionKey.current = { signature, key: crypto.randomUUID() };
    setHistoryId(null);
    setLastResult(null);
    try {
      // Sprint 047 — Freigabepunkt: der Start löst echte GitHub-Aktionen
      // aus und wird deshalb vor dem Absenden ausdrücklich quittiert.
      if (!window.confirm("Diese Elite-Mission löst echte GitHub-Aktionen aus (Branches, Dateiänderungen, Draft-PR) und verbraucht Modellkontingente. Wirklich starten?"))
        return;
      const result = await missionMutation.mutateAsync({
        idempotencyKey: pendingMissionKey.current.key,
        prompt: objective,
        history: [],
        specialty: "Autonomous Product Engineering",
        forge,
        ...(villaId ? { villaId } : {}),
        acknowledgeImpact: true,
      });
      if (result.stopped) {
        // Sprint 072 — kooperativer Stopp: sauberer Abschlussbericht.
        setLastResult({
          answer: result.answer,
          completed: false,
          branch: null,
          githubActions: 0,
          model: result.model,
          verification: undefined,
          pullRequest: null,
        });
        pendingMissionKey.current = null;
        void runsQuery.refetch();
        toast.info("Mission über den Stopp-Knopf sauber abgeschlossen.");
        return;
      }
      setLastResult({
        answer: result.answer,
        completed: Boolean(result.completed),
        branch: result.branch ?? null,
        githubActions: result.githubActions ?? 0,
        model: result.model,
        missionId: result.missionId,
        verification: result.verification,
        pullRequest: result.pullRequest ?? null,
      });
      pendingMissionKey.current = null;
      void runsQuery.refetch();
      if (result.completed) {
        toast.success("Elite-Mission als Draft-PR vorbereitet.");
      } else {
        toast.info(
          "Mission beendet, aber noch ohne vollständige Draft-PR-Übergabe."
        );
      }
    } catch {
      // Error toast is handled by the mutation.
      void runsQuery.refetch();
    }
  }

  async function restartRun(id: number) {
    if (missionMutation.isPending || restartMutation.isPending) return;
    if (!window.confirm(`Mission #${id} erneut von vorn starten? Der vorherige Versuch kann bereits GitHub-Branches, Dateien oder einen Draft-PR verändert haben. Prüfe diese Änderungen zuerst. Dieser neue Versuch kann weitere Modellaufrufe und GitHub-Aktionen auslösen.`)) return;
    try {
      setHistoryId(null);
      const result = await restartMutation.mutateAsync({ id, acknowledgeExternalChanges: true });
      if (result.stopped) {
        setLastResult({ answer: result.answer, completed: false, branch: null,
          githubActions: 0, model: result.model, verification: undefined, pullRequest: null });
        pendingMissionKey.current = null;
        await runsQuery.refetch();
        toast.info("Neuer Versuch über den Stopp-Knopf sauber abgeschlossen.");
        return;
      }
      setLastResult({ answer: result.answer, completed: Boolean(result.completed), branch: result.branch ?? null,
        githubActions: result.githubActions ?? 0, model: result.model, missionId: result.missionId, verification: result.verification, pullRequest: result.pullRequest ?? null });
      pendingMissionKey.current = null;
      await runsQuery.refetch();
      toast.info(result.completed ? "Neuer Versuch als Draft-PR vorbereitet." : "Neuer Versuch beendet; Ergebnis prüfen.");
    } catch {
      void runsQuery.refetch();
    }
  }

  function beginNewMission() {
    if (!window.confirm("Neuen Auftrag mit eigenem Schlüssel beginnen? Prüfe vorher vorhandene GitHub-Änderungen des fehlgeschlagenen oder unterbrochenen Laufs.")) return;
    pendingMissionKey.current = null;
    missionMutation.reset();
    toast.info("Der nächste Klick beginnt einen neuen Auftrag.");
  }

  if (loading) {
    return (
      <main className="orbit-secondary min-h-screen bg-slate-950 text-slate-100 grid place-items-center">
        <Loader2 className="animate-spin" aria-label="Lade Elite Mission Control" />
      </main>
    );
  }

  if (!isAuthenticated) {
    return (
      <main className="orbit-secondary min-h-screen bg-slate-950 text-slate-100 grid place-items-center p-6">
        <section className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-8 text-center shadow-2xl">
          <ShieldCheck className="mx-auto mb-4 text-amber-400" size={42} />
          <h1 className="text-2xl font-semibold">Elite Mission Control</h1>
          <p className="mt-3 text-sm text-slate-400">
            Melde dich als Administrator an, um autonome Projektmissionen zu
            starten.
          </p>
          <button
            className="orbit-secondary-action mt-6 rounded-xl px-5 py-3 font-medium"
            onClick={() => startLogin()}
          >
            Anmelden
          </button>
        </section>
      </main>
    );
  }

  if (status && !isAdmin) {
    return (
      <main className="orbit-secondary min-h-screen bg-slate-950 text-slate-100 grid place-items-center p-6">
        <section className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-8 text-center shadow-2xl">
          <XCircle className="mx-auto mb-4 text-rose-400" size={42} />
          <h1 className="text-2xl font-semibold">
            Administratorzugriff erforderlich
          </h1>
          <p className="mt-3 text-sm text-slate-400">
            Elite-Missionen können nur vom konfigurierten Administrator
            gestartet werden.
          </p>
          <a
            className="mt-6 inline-flex items-center gap-2 rounded-xl border border-slate-700 px-5 py-3 font-medium hover:bg-slate-800"
            href="/"
          >
            <ArrowLeft size={17} /> Zur Agenten-Villa
          </a>
        </section>
      </main>
    );
  }

  return (
    <main className="orbit-secondary min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-8">
      <div className="mx-auto max-w-6xl">
        <header className="orbit-secondary-heading flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <a
              className="mb-4 inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"
              href="/core/controller"
            >
              <ArrowLeft size={16} /> Mastervillage Controller
            </a>
            {isAdmin && <a className="mb-4 ml-4 inline-flex items-center text-sm text-cyan-300 hover:text-white" href="/core/demo-requests">Demoanfragen</a>}
            <div className="flex items-center gap-3">
              <img className="orbit-app-mark" src="/icons/orbit-skyline.png" width={52} height={52} alt="" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-violet-400">
                  Administrator Elite
                </p>
                <h1 className="text-3xl font-bold tracking-tight">
                  Elite Mission Control
                </h1>
              </div>
            </div>
            <p className="mt-3 max-w-3xl text-slate-400">
              Eine Idee eingeben, die Villa untersucht das Repository,
              plant die Architektur, implementiert auf einem geschützten
              agent/*-Branch, ergänzt Tests und Dokumentation und bereitet
              einen Draft-PR zur Prüfung vor.
            </p>
            {villaId && (
              <div className="mt-4 rounded-2xl border border-cyan-500/30 bg-cyan-500/10 p-4 text-sm">
                <p className="font-semibold text-cyan-200">{selectedVilla ? `Villa ${selectedVilla.name} · Superagent` : villasQuery.isError ? "Villa nicht verfügbar" : "Projekt-Villa wird geladen …"}</p>
                {selectedVilla?.projectBrief && <p className="mt-1 text-slate-300">{selectedVilla.projectBrief}</p>}
                {villasQuery.isError ? (
                  <p className="mt-1 text-rose-300">
                    {flowErrorMessage(villasQuery.error)}{" "}
                    <button type="button" className="message-retry" onClick={() => villasQuery.refetch()}>Erneut laden</button>
                  </p>
                ) : (
                  villasQuery.isSuccess && !selectedVilla && <p className="mt-1 text-rose-300">Diese Villa gehört nicht zu deinem Konto oder wurde entfernt.</p>
                )}
              </div>
            )}
          </div>
          <button
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
            onClick={() => { void statusQuery.refetch(); void runsQuery.refetch(); }}
            disabled={statusQuery.isFetching}
          >
            <RefreshCw
              className={statusQuery.isFetching ? "animate-spin" : ""}
              size={16}
            />
            Status aktualisieren
          </button>
        </header>

        <section className="orbit-mission-grid mt-7 grid gap-5 lg:grid-cols-[1.35fr_0.65fr]">
          <div className="rounded-3xl border border-violet-500/25 bg-slate-900 p-6 shadow-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-violet-500/15 px-3 py-1 text-xs font-semibold text-violet-300">
                ELITE AKTIV
              </span>
              <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                Kein lokales Chat-Gesamtkontingent
              </span>
              <span className="rounded-full bg-blue-500/15 px-3 py-1 text-xs font-semibold text-blue-300">
                Free-Tier-First
              </span>
            </div>

            {!running && (
              <div className="mt-5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
                <p className="text-sm text-amber-100">
                  Der Superagent ist gestoppt. Starte das Mastervillage, bevor
                  du eine Mission ausführst.
                </p>
                <button
                  className="mt-3 inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                  onClick={() => controlMutation.mutate({ state: "RUNNING" })}
                  disabled={controlMutation.isPending}
                >
                  {controlMutation.isPending ? (
                    <Loader2 className="animate-spin" size={18} />
                  ) : (
                    <PlayCircle size={18} />
                  )}
                  Superagent starten
                </button>
              </div>
            )}

            <form className="mt-6" onSubmit={submitMission}>
              <label className="text-sm font-semibold" htmlFor="elite-objective">
                Projektidee / Missionsziel
              </label>
              <textarea
                id="elite-objective"
                className="mt-2 min-h-48 w-full rounded-2xl border border-slate-700 bg-slate-950 p-4 text-sm leading-6 text-slate-100 outline-none transition focus:border-violet-500"
                value={prompt}
                onChange={event => setPrompt(event.target.value)}
                maxLength={12_000}
                placeholder="Beispiel: Entwickle aus der Agenten-Villa eine autonome Software-Projektfabrik. Analysiere zuerst den vorhandenen Code, implementiere die fehlenden Teile, ergänze Tests und Dokumentation und bereite einen Draft-PR vor."
                disabled={missionMutation.isPending || restartMutation.isPending}
              />
              <ForgeMissionPanel value={forge} onChange={setForge} disabled={missionMutation.isPending || restartMutation.isPending} />
              <div className="mt-3 flex items-center justify-between gap-4 text-xs text-slate-500">
                <span>{prompt.length.toLocaleString("de-DE")} / 12.000 Zeichen</span>
                <span>
                  max. {status?.github?.actionsPerEliteMission ?? 24} geschützte
                  GitHub-Aktionen je Mission
                </span>
              </div>
              <button
                className="orbit-secondary-action mt-5 inline-flex w-full items-center justify-center gap-3 rounded-2xl px-5 py-4 text-lg font-semibold transition disabled:cursor-not-allowed disabled:opacity-50"
                type="submit"
                disabled={!prompt.trim() || !ready || missionMutation.isPending || restartMutation.isPending || Boolean(villaId && !selectedVilla)}
              >
                {missionMutation.isPending ? (
                  <>
                    <Loader2 className="animate-spin" size={22} />
                    Elite-Mission läuft …
                  </>
                ) : (
                  <>
                    <Sparkles size={22} />
                    Idee autonom umsetzen
                  </>
                )}
              </button>
            </form>
            {pendingRun && (pendingRun.status === "failed" || pendingRun.status === "interrupted") && (
              <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
                Auftrag #{pendingRun.id} ist {pendingRun.status === "failed" ? "fehlgeschlagen" : "unterbrochen"}. Prüfe vor einem neuen Auftrag mögliche GitHub-Änderungen.
                <button type="button" onClick={beginNewMission} className="mt-3 block rounded-lg border border-amber-400/50 px-3 py-2 font-semibold">Nach Prüfung neuen Auftrag beginnen</button>
              </div>
            )}

            {!Object.values(status?.providers ?? {}).some(Boolean) && (
              <p className="mt-4 text-sm text-rose-300">
                Keine Modellroute konfiguriert.
              </p>
            )}
            {status?.freeRouteHunter && (
              <p className="mt-4 text-sm text-slate-300" role="status">
                Free Route Hunter: {status.freeRouteHunter.status === "ready"
                  ? "Kostenlose Modellantwort geprüft"
                  : status.freeRouteHunter.status === "unverified"
                    ? "Modellantwort noch nicht geprüft"
                    : "Kostenlose Modellroute momentan nicht bestätigt"}
              </p>
            )}
            {!status?.github?.configured && (
              <p className="mt-2 text-sm text-rose-300">
                GITHUB_TOKEN fehlt.
              </p>
            )}
          </div>

          <aside className="space-y-5">
            <section className="rounded-3xl border border-slate-800 bg-slate-900 p-6">
              <div className="flex items-center gap-2">
                <PlugZap className="text-blue-400" size={20} />
                <h2 className="font-semibold">Connectoren</h2>
              </div>
              <div className="mt-4 space-y-3">
                {(status?.connectors ?? []).map(connector => (
                  <div
                    key={connector.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-slate-950/60 p-3"
                  >
                    <div>
                      <p className="text-sm font-medium">{connector.name}</p>
                      <p className="text-xs text-slate-500">{connector.mode}</p>
                    </div>
                    {connector.configured ? (
                      <CheckCircle2 className="text-emerald-400" size={18} />
                    ) : (
                      <XCircle className="text-slate-600" size={18} />
                    )}
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-3xl border border-slate-800 bg-slate-900 p-6">
              <div className="flex items-center gap-2">
                <Boxes className="text-violet-400" size={20} />
                <h2 className="font-semibold">Mission-Pipeline</h2>
              </div>
              <ol className="mt-4 space-y-2 text-sm text-slate-400">
                <li>1. VillaForge-Scope & Gedächtnis</li>
                <li>2. Repository wirklich analysieren</li>
                <li>3. OPTIMIZE/REBUILD-Architektur</li>
                <li>4. BUSINESS/GROWTH optional</li>
                <li>5. agent/*-Branch implementieren</li>
                <li>6. Tests & Dokumentation ergänzen</li>
                <li>7. Commitgebundene CI-Checks lesen</li>
                <li>8. Draft-PR übergeben</li>
              </ol>
            </section>
          </aside>
        </section>

        {verification && <section className="mt-6 rounded-2xl border border-slate-700 bg-slate-900 p-5" aria-label="VillaForge CI-Befund">
          <h2 className="font-semibold">CI-Befund: {verification.state}</h2>
          <p className="mt-2 text-sm text-slate-300">{verification.detail}</p>
          {verification.sha && <p className="mt-1 break-all text-xs text-slate-500">Übergebener Commit {verification.sha}, {verification.checks} Checks</p>}
          {canRefreshCi && <button type="button" className="mt-2 min-h-11 text-sm text-cyan-300" disabled={missionCi.isFetching} onClick={() => void missionCi.refetch()}>CI erneut prüfen</button>}
          {canRefreshCi && missionCi.isError && <p role="status" className="text-sm text-amber-300">Aktuelle CI-Daten nicht verfügbar. Oben steht der letzte bekannte Befund.</p>}
          <p className="mt-2 text-xs text-slate-500">Draft-PR vorbereitet bedeutet nicht: Anwendung vollständig live geprüft.</p>
        </section>}

        <section className="mt-6 rounded-3xl border border-slate-800 bg-slate-900 p-6" aria-labelledby="recent-missions-title">
          <div className="flex items-center justify-between gap-3">
            <h2 id="recent-missions-title" className="text-lg font-semibold">Letzte Missionen</h2>
            <button type="button" onClick={() => runsQuery.refetch()} disabled={runsQuery.isFetching} className="text-sm text-cyan-300 disabled:opacity-50">Aktualisieren</button>
          </div>
          <QueryState
            label="Missionsstatus"
            isPending={runsQuery.isPending}
            isFetching={runsQuery.isFetching}
            isError={runsQuery.isError}
            error={runsQuery.error}
            enabled={isAuthenticated && isAdmin}
            onRetry={() => runsQuery.refetch()}
          >
          {runsQuery.data?.length === 0 && <p className="mt-4 text-sm text-slate-400">Noch keine gespeicherte Mission.</p>}
          <ul className="mt-4 space-y-2">
            {runsQuery.data?.map(run => <li key={run.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/70 bg-slate-950/50 px-4 py-3 text-sm">
              <span>Mission #{run.id} · {run.status} · Versuch {run.attempt}</span>
              {run.status === "completed" && <button type="button" disabled={missionMutation.isPending || restartMutation.isPending || (historyId === run.id && historyQuery.isFetching)} onClick={() => {
                if (historyId === run.id) void historyQuery.refetch();
                else setHistoryId(run.id);
              }} className="min-h-11 rounded-lg border border-cyan-400/40 px-3 text-cyan-200 disabled:opacity-50">Bericht öffnen</button>}
              {run.status === "interrupted" && <button type="button" disabled={!ready || missionMutation.isPending || restartMutation.isPending} onClick={() => restartRun(run.id)} className="rounded-lg border border-amber-400/50 px-3 py-2 text-amber-200 disabled:opacity-50">Nach Prüfung erneut starten</button>}
            </li>)}
          </ul>
          </QueryState>
          {historyId !== null && historyQuery.isPending && <p role="status" className="mt-3 text-sm text-slate-400">Missionsbericht wird geladen.</p>}
          {historyId !== null && historyQuery.isError && <p role="status" className="mt-3 text-sm text-amber-300">Missionsbericht nicht verfügbar.</p>}
          <p className="mt-4 text-xs leading-5 text-amber-200/90">Ein Neustart beginnt den Auftrag von vorn. Vorherige GitHub-Aktionen können schon ausgeführt worden sein; kontrolliere Branches und Draft-PRs vor der Bestätigung.</p>
        </section>

        {lastResult && (
          <section
            className={`mt-5 rounded-3xl border p-6 ${
              lastResult.completed
                ? "border-emerald-500/30 bg-emerald-950/20"
                : "border-amber-500/30 bg-amber-950/20"
            }`}
          >
            <div className="flex items-start gap-3">
              {lastResult.completed ? (
                <CheckCircle2 className="mt-1 text-emerald-400" size={24} />
              ) : (
                <XCircle className="mt-1 text-amber-400" size={24} />
              )}
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-semibold">
                  {lastResult.completed
                    ? "Mission zur Prüfung bereit"
                    : "Mission mit offener Arbeit beendet"}
                </h2>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-300">
                  {lastResult.answer}
                </p>
                <div className="mt-4 flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-slate-800 px-3 py-1">
                    {lastResult.githubActions} GitHub-Aktionen
                  </span>
                  <span className="rounded-full bg-slate-800 px-3 py-1">
                    {lastResult.model}
                  </span>
                  {lastResult.branch && (
                    <span className="rounded-full bg-slate-800 px-3 py-1">
                      {lastResult.branch}
                    </span>
                  )}
                </div>
                {lastResult.pullRequest?.url && (
                  <a
                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-100 px-4 py-2 font-semibold text-slate-950 hover:bg-white"
                    href={lastResult.pullRequest.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Github size={18} />
                    Draft-PR #{lastResult.pullRequest.number ?? ""}
                  </a>
                )}
              </div>
            </div>
          </section>
        )}

        <p className="mt-6 text-xs leading-5 text-slate-500">
          „Unlimited“ bedeutet hier: kein von der Agenten-Villa gesetztes
          Gesamtlimit für Administrator-Chats oder ein lokales Token-Konto.
          Kontextfenster, Ausgabelimits, kostenlose Provider-Kontingente,
          GitHub-API-Limits und Sicherheitsregeln externer Dienste bleiben
          technisch verbindlich und werden nicht umgangen.
        </p>
      </div>
    </main>
  );
}
