// llm-router.ts
// Fallback-Logik: forge.manus.im → openrouter → groq → gemini
// Wird von llm.ts importiert
//
// Sprint 095 — Erweiterungspunkte: Der Router ist eine REGISTRY. Neue
// Provider werden per registerLLMProvider() angemeldet — reine Daten,
// kein Kernumbau. Namens-Sonderfaelle (Query-Key, stilles Logging) sind
// als Provider-Hooks (buildUrl, quiet) modelliert, nicht als
// hartkodierte Namen im Fallback-Loop.

import { hunterConfig, hunterLocalFallback, hunterRequest, hunterSelected, verifyHunter } from "../free-route-hunter";
import { providerInCooldown, markProviderFailure } from "../provider-cooldown";
import { ENV } from "./env";

export interface LLMProvider {
  /** Eindeutiger Name (Kleinbuchstaben). Bestehende Namen werden ersetzt. */
  name: string;
  url: string;
  /** Optional: Route nur verfuegbar, wenn diese Bedingung gilt (z. B. OLLAMA_BASE_URL gesetzt). */
  isEnabled?: () => boolean;
  apiKey: () => string;
  /** Default-Modell, wenn der Payload keins mitbringt. */
  model: string;
  authHeader: (key: string) => Record<string, string>;
  /** Optional: eigene URL-Konstruktion (z. B. Key als Query-Parameter). */
  buildUrl?: (key: string) => string;
  /** Optional: Erfolgsmeldung im Log unterdruecken. */
  quiet?: boolean;
}

const ollamaProvider: LLMProvider = {
  name: "ollama",
  url: "",
  apiKey: () => process.env.OLLAMA_API_KEY?.trim() ?? "",
  model: "",
  authHeader: (key): Record<string, string> => (key ? { authorization: `Bearer ${key}` } : {}),
  buildUrl: () => buildOllamaChatUrl(),
  isEnabled: () => Boolean(process.env.OLLAMA_BASE_URL?.trim()),
  quiet: true,
};

const DEFAULT_PROVIDERS: LLMProvider[] = [
  ollamaProvider,
  {
    name: "forge",
    url: ENV.forgeApiUrl?.trim()
      ? `${ENV.forgeApiUrl.replace(/\/$/, "")}/v1/chat/completions`
      : "https://forge.manus.im/v1/chat/completions",
    apiKey: () => ENV.forgeApiKey,
    model: "",
    authHeader: (key) => ({ authorization: `Bearer ${key}` }),
    quiet: true,
  },
  {
    name: "openrouter",
    url: "https://openrouter.ai/api/v1/chat/completions",
    apiKey: () => ENV.openrouterApiKey,
    model: "mistralai/mistral-7b-instruct:free",
    authHeader: (key) => ({
      authorization: `Bearer ${key}`,
      "HTTP-Referer": "https://agenten-villa.app",
      "X-Title": "Agenten-Villa",
    }),
  },
  {
    name: "groq",
    url: "https://api.groq.com/openai/v1/chat/completions",
    apiKey: () => ENV.groqApiKey,
    model: "llama3-8b-8192",
    authHeader: (key) => ({ authorization: `Bearer ${key}` }),
  },
  {
    name: "gemini",
    url: `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`,
    apiKey: () => ENV.geminiApiKey,
    model: "gemini-1.5-flash",
    authHeader: (_key) => ({}), // Key als Query-Param
    buildUrl: (key) =>
      `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions?key=${key}`,
  },
];

/**
 * Sprint 082/Audit — Ollama-Route (Oracle Always Free, "unlimited"):
 * OpenAI-kompatibler Reverse-Proxy, Bearer-optional. Modell-Default ist
 * das erste Modell der Kette aus provider-endpoints (OLLAMA_MODELS-Env
 * oder Code-Default). Ohne OLLAMA_BASE_URL ist die Route deaktiviert.
 */
/** Chat-URL: OLLAMA_BASE_URL + /chat/completions (bereits /v1 im Base). */
function buildOllamaChatUrl(): string {
  const base = process.env.OLLAMA_BASE_URL?.trim();
  if (!base) return "";
  const trimmed = base.replace(/\/$/, "");
  // Base enthaelt bereits /v1 (z. B. https://ollama.example.com/v1)
  return trimmed.endsWith("/v1")
    ? `${trimmed}/chat/completions`
    : `${trimmed}/v1/chat/completions`;
}

/** Default-Modell: erstes Modell der Kette aus OLLAMA_MODELS oder Code-Default. */
function buildOllamaModel(): string {
  const chain = process.env.OLLAMA_MODELS?.trim();
  if (chain) {
    const first = chain
      .split(",")
      .map((m) => m.trim())
      .filter(Boolean)[0];
    if (first) return first;
  }
  return "gemma4:12b";
}

/** Die aktive Provider-Liste: Defaults + spaeter Angemeldete, in Reihenfolge. */
let registeredProviders: LLMProvider[] = [...DEFAULT_PROVIDERS];

/**
 * Sprint 095 — Erweiterungspunkt: meldet einen (oder aktualisiert einen
 * gleichnamigen) Provider an. Der Fallback-Loop braucht KEINE Anpassung.
 */
export function registerLLMProvider(provider: LLMProvider): void {
  const index = registeredProviders.findIndex(
    (existing) => existing.name === provider.name
  );
  if (index >= 0) {
    registeredProviders[index] = provider;
  } else {
    registeredProviders.push(provider);
  }
}

/**
 * Sprint 102 — Reihenfolge-Hook fuer den API-Routen-Rotator:
 * sortiert die registrierten Provider nach der uebergebenen Namensliste
 * (gesundeste Route zuerst). Unbekannte Namen bleiben hinten, in ihrer
 * bisherigen Reihenfolge.
 */
export function setRegisteredProviderOrder(order: string[]): void {
  const rankOf = (name: string) => {
    const index = order.indexOf(name);
    return index < 0 ? order.length : index;
  };
  registeredProviders = [...registeredProviders].sort(
    (a, b) => rankOf(a.name) - rankOf(b.name),
  );
}

/** Verwendete Provider (read-only, z. B. fuer Diagnose/Audit). */
export function getRegisteredProviders(): readonly LLMProvider[] {
  return registeredProviders;
}

/** Nur fuer Tests: Registry auf die Default-Provider zuruecksetzen. */
export function resetLLMProvidersForTests(): void {
  registeredProviders = [...DEFAULT_PROVIDERS];
  COOLDOWNS.clear();
}

const COOLDOWNS = new Map<string, number>();
const COOLDOWN_MS = 5 * 60 * 1000;
const FAILOVER_STATUS = [401, 402, 403, 408, 429, 500, 502, 503, 504];

function isAvailable(p: LLMProvider): boolean {
  const key = p.apiKey();
  if (p.isEnabled && !p.isEnabled()) return false;
  if (!key && p.name !== "ollama") return false;
  const until = COOLDOWNS.get(p.name) ?? 0;
  return Date.now() > until;
}

function setCooldown(name: string) {
  COOLDOWNS.set(name, Date.now() + COOLDOWN_MS);
  console.warn(`[LLM-Router] ${name} → Cooldown für 5 min`);
}

export async function fetchWithFallback(
  payload: Record<string, unknown>,
  init: { method: string; headers: Record<string, string>; body: string }
): Promise<Response> {
  const strict = hunterSelected();
  if (strict && hunterConfig() && !providerInCooldown("free-route-hunter")) {
    const config = hunterConfig()!;
    try {
      if ((await verifyHunter()).status === "ready") {
        const response = await hunterRequest(config, "/v1/chat/completions", fetch, payload, 25_000);
        if (response.ok || ![401, 402, 403, 408, 429, 500, 502, 503, 504].includes(response.status))
          return response;
        markProviderFailure("free-route-hunter",
          [402, 429].includes(response.status) ? "limit" : [401, 403].includes(response.status) ? "auth" : "timeout");
        await response.body?.cancel();
      }
    } catch {
      markProviderFailure("free-route-hunter", "timeout");
    }
  }
  const available = strict ? (hunterLocalFallback() && isAvailable(ollamaProvider) ? [ollamaProvider] : [])
    : registeredProviders.filter(isAvailable);

  if (available.length === 0) {
    throw new Error("[LLM-Router] Alle Provider erschöpft oder nicht konfiguriert");
  }

  for (const provider of available) {
    const key = provider.apiKey();

    // Modell-Fallback: wenn kein Modell im Payload, Provider-Default nutzen
    const body = { ...payload };
    if (!body.model || strict) {
      body.model =
        provider.name === "ollama" ? buildOllamaModel() : provider.model;
    }

    const url = provider.buildUrl ? provider.buildUrl(key) : provider.url;

    const headers = {
      "content-type": "application/json",
      ...provider.authHeader(key),
    };

    try {
      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        ...(strict ? { redirect: "error" as const } : {}),
        signal: AbortSignal.timeout(strict ? 25_000 : provider.name === "ollama" ? 120_000 : 30_000),
      });

      if (response.ok) {
        if (!provider.quiet) {
          console.log(`[LLM-Router] Aktiv: ${provider.name}`);
        }
        return response;
      }

      if (FAILOVER_STATUS.includes(response.status)) {
        setCooldown(provider.name);
        await response.body?.cancel().catch(() => {});
        console.warn(`[LLM-Router] ${provider.name} HTTP ${response.status} → weiter`);
        continue;
      }

      // Anderer Fehler (4xx/5xx) → trotzdem zurückgeben, Caller behandelt ihn
      return response;

    } catch {
      console.warn(`[LLM-Router] ${provider.name} Netzwerkfehler → weiter`);
      continue;
    }
  }

  throw new Error("[LLM-Router] Alle Provider fehlgeschlagen");
}

export function assertAnyApiKey() {
  if (hunterSelected()) {
    if (hunterConfig() || hunterLocalFallback()) return;
    throw new Error("Free Route Hunter ist nicht vollständig konfiguriert.");
  }
  const hasKey = registeredProviders.some(isAvailable);
  if (!hasKey) {
    throw new Error("Kein LLM-API-Key oder lokaler Ollama-Endpunkt konfiguriert (Cloud-API-Key oder OLLAMA_BASE_URL)");
  }
}
