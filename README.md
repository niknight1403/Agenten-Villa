# Agenten-Villa

Agenten-Villa ist eine sichere Agenten-Werkstatt für die Entwicklung am verbundenen Projekt. Jede Villa stellt **5.000 logisch provisionierbare Agentenplätze** bereit. Die Plätze werden lazy erzeugt, damit im Leerlauf keine 5.000 Modellanfragen, Kosten oder externen Prozesse entstehen.

## Architektur

Die Orchestrierung bündelt Feature-, Tool-, Entwickler- und System-Packs. Standardmäßig aktiviert sind Agenten-Orchestrierung, sicherer Provider-Router, Projekt-Werkstatt, GitHub-Lesen, geschützte Draft-Änderungen, Code-Analyse, Test-Erstellung und Audit-Protokollierung.

Der Provider-Router wählt ausschließlich konfigurierte und erlaubte Anbieter. `openrouter/free` ist die primäre kostenlose Route. Ein Hugging-Face-Fallback ist nur nach ausdrücklicher Aktivierung und bei einem vorübergehenden Ausfall vorgesehen. HTTP-Status 402 und 429 werden als erschöpftes Kontingent behandelt und nicht umgangen.

**Stack:** React 19 + Vite (Client, tRPC über `@tanstack/react-query`), Express + tRPC (Server), Drizzle ORM mit PostgreSQL (`postgres-js`, Neon), pnpm als Paketmanager.

## VillaForge-Missionsplanung

Elite Mission Control integriert native Fähigkeiten aus `niknight1403/AgentForge` (VillaForge): Offline-Rollenplan mit OPTIMIZE/REBUILD, optionales BUSINESS/GROWTH-Review, strukturiertes missionslokales Gedächtnis und einen commitgebundenen CI-Befund. Die vorhandenen Sicherheits- und Provider-Grenzen bleiben erhalten. Ein Draft-PR ist keine grüne Live-Freigabe. Details und bewusst nicht übernommene Funktionen: [docs/VILLAFORGE.md](docs/VILLAFORGE.md).

## Umgebungsvariablen

| Variable | Zweck |
| --- | --- |
| `DATABASE_URL` | PostgreSQL-Verbindung, Neon (Pflicht, auch für `pnpm db:push`) |
| `OPENROUTER_API_KEY` | Primäre kostenlose Modellroute |
| `HF_TOKEN` | Optionaler, explizit aktivierbarer Fallback |
| `GITHUB_TOKEN` | Server-Secret für geschützte GitHub-Werkzeuge |
| `AGENT_ADMIN_EMAIL` | Allowlist-Administrator (alternativ: Rolle `admin`) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google-Anmeldung (OAuth, Redirect: `<Server-URL>/api/auth/google/callback`) |
| `JWT_SECRET` | Session-Signatur (Render generiert ihn automatisch) |
| `OPENROUTER_MODELS` | Freie Modellkette (Default: `openrouter/free`) |
| `FREE_TIER_CACHE` / `FREE_TIER_CACHE_TTL_SECONDS` | Antwort-Cache (Produktion default an, 10 Min) |
| `PROVIDER_GUARDIAN_INTERVAL_MS` | Prüfintervall des Provider-Wächters (Default 300000, min. 30000) |

## Produktion & Betrieb

- **Live:** https://agenten-villa.onrender.com (Render Free Tier, Auto-Deploy von `main`)
- **Health-Check:** `GET /api/health` (Version, Modus, Uptime — ohne Datenbankzugriff)
- **Betriebshärte:** gzip-Kompression, Cache-Header (`/assets/*` 1 Jahr immutable, `index.html` no-cache), Rate-Limiting auf `/api/auth/*` (20/Min/IP), HTTP-Zugriffslogging, JSON-Fallback für unbehandelte Fehler
- **PWA:** Manifest + Icons — die Web-App lässt sich auf Android direkt „zum Startbildschirm hinzufügen"
- **Android-APK:** signierte Release-APK aus der CI (siehe `docs/APK.md`)
- **Deployment:** `docs/DEPLOY.md` (Render + Neon-PostgreSQL, Schritt für Schritt)

## Administratorzugriff

Administratoren (Rolle `admin` oder `AGENT_ADMIN_EMAIL`) sind von **allen lokalen Anwendungslimits** ausgenommen: Stundenlimit für Chats, GitHub-Auftragslimit und die Begrenzung der OpenRouter-Schlüsselprüfungen greifen für sie nicht. `agent.usage` meldet für Administratoren `unlimited: true` mit `remainingTurns`/`resetsAt: null`. Für normale Benutzer bleiben die Limits unverändert aktiv.

Administratoren können über `agent.setSystemPrompt` eine eigene Systemanweisung setzen, die die Standard-Persona ersetzt (UI-Feld im Composer, max. 4000 Zeichen). Der GitHub-Werkzeug-Sicherheitsblock bleibt davon unberührt; Anbieter-Moderation und Nutzungsbedingungen der Provider gelten weiterhin und werden nicht umgangen.

Wichtig zur Einordnung: „unbegrenzt" bezieht sich ausschließlich auf das lokale Villa-Kontingent. Es werden keine Token erzeugt, keine Schlüssel rotiert und keine Anbieterkontingente umgangen. Gratisverfügbarkeit, Kontext-/Ausgabelimits und Kontingente externer Anbieter legt weiterhin der jeweilige Dienst fest.

Der konfigurierte Administrator (`AGENT_ADMIN_EMAIL`) oder ein Benutzer mit der Rolle `admin` besitzt vollständigen **Anwendungszugriff** auf Agentensteuerung, Werkstatt und geschützte GitHub-Funktionen. Anwendungslimits für normale Benutzer blockieren den Administrator nicht. Pro-Anfrage-Sicherheitsgrenzen, Provider-Kontingente, Zugangsschutz, Audit-Regeln und die GitHub-Branch-/Draft-PR-Regeln bleiben für alle Benutzer aktiv.

### Provider-Wächter (Free-Route Health)

Der Provider-Wächter ist ein autonomer Administrator-Agent (`server/provider-guardian.ts`). Beim Serverstart und danach in festem Intervall prüft er jede konfigurierte kostenlose Modellroute mit einer minimalen echten Anfrage, setzt tote oder limitierte Routen in einen Cooldown und hält automatisch die funktionsfähige kostenlose Route als aktive Route. Zusätzlich fließt jeder echte Chat-Aufruf in die Bewertung ein (`reportProviderOutcome`), sodass die Reihenfolge auf echtem Verkehr basiert. Die Kette ist nie leer — ein harter Fehler bleibt ein sichtbarer Fehler und wird nicht stillschweigend verschluckt.

Status im Administratorbereich (Drawer → „Free-Routen jetzt prüfen") sowie über `agent.guardian`, `agent.runProviderGuardian` und `agent.setProviderGuardian` (jeweils nur für Administratoren). Die Projektion `agent.status.eliteUnlimited` weist für Administratoren `localChatQuota`/`localTokenQuota: "unlimited"` aus — ausdrücklich nur für das lokale Villa-Kontingent. Technische Modell- und Anbieterkontingente gelten weiter (`externalProviderQuotasApply`, `technicalModelLimitsApply`); der Wächter erzeugt keine Token und umgeht keine Quoten.

Es gibt bewusst keinen Limit-Umgehungsagenten, keine Schlüsselrotation, keine Identitätsvortäuschung und keine kostenpflichtige oder nicht autorisierte Ausweichroute. Diese Grenzen schützen Konten, Anbieter und das Repository.

## Administrator Elite & autonome Projektfabrik

Für den konfigurierten Administrator ist das **Elite-Paket** aktiv. Es setzt in der Anwendung kein lokales Chat-Gesamtkontingent und kein lokales Token-Gesamtkonto. Technische Kontext-/Ausgabelimits sowie kostenlose Kontingente externer Anbieter bleiben davon unberührt und werden nicht umgangen.

- **Elite Mission Control:** `/core/elite` nimmt eine Projektidee entgegen und führt einen kontrollierten Idee-zu-Projekt-Lauf aus.
- **Pipeline:** Repository analysieren → Akzeptanzkriterien/Architektur → neuer `agent/*`-Branch → Implementierung/Refactoring → Tests & Dokumentation → Selbstprüfung → CI-/PR-Status lesen → Draft-PR übergeben.
- **Missionsbudget:** bis zu 24 GitHub-Werkzeugaktionen und 12 Werkzeugrunden je Elite-Mission. Das ist kein Benutzer-/Token-Kontingent, sondern eine technische Sicherheitsgrenze gegen Endlosschleifen.
- **Werkzeug-Packs:** Repository-Baum, Dateien, Commits, Issues, Pull Requests und vorhandene Check-Runs lesen; Dateien nur auf einem in derselben Mission erstellten `agent/*`-Branch schreiben; Draft-PR öffnen.
- **Connectoren:** OpenRouter Free (primär), optional Hugging Face, GitHub, PostgreSQL/Neon und Google OAuth. Der Status ist im Elite Mission Control sichtbar.
- **Free-Tier-First:** freie Modellkette, Cache und In-Flight-Deduplizierung reduzieren unnötige Provider-Aufrufe.
- **Geschützte Grenzen:** kein autonomes Merge, kein Schreiben auf `main`, keine Secrets-/Berechtigungs-/Repository-Verwaltung und keine Änderungen an `.github/workflows`.

`ELITE_MAX_OUTPUT_TOKENS` steuert die maximale Ausgabe eines einzelnen Elite-Provider-Aufrufs (Default 4096, maximal 8192). Dies ist eine technische Einzelanfrage-Grenze und keine lokale Gesamtquote.
## Villen & Verlauf (persistiert)

Jede Villa ist ein pro Nutzer gespeicherter Agent-Arbeitsbereich:

- Tabellen (PostgreSQL/Neon): `villas` (Name, Spezialisierung, Icon, pro `createdBy`) und `villa_messages` (Rollen `user`/`assistant`, Provider/Modell, `-1/1`-Bewertung) — Migration `drizzle/0000_sticky_vindicator.sql`, angelegt über `pnpm db:push`.

### Projekt-Villa und Android-Dateimanager

Eine neue Villa kann optional eine Projektidee speichern. Auf der Startseite ist der Superagent zusammen mit seiner Villa sichtbar; Administratoren können von dort eine Elite-Mission mit dem gespeicherten Projektziel starten. Die Migration `drizzle/0001_aspiring_sunfire.sql` ergänzt dafür `villas.projectBrief`. Vor dem Deployment mit `DATABASE_URL` einmal `pnpm db:push` ausführen.

`/android/files` verwendet in der nativen Android-App den Storage Access Framework Ordnerwähler. Die Freigabe gilt nur für den ausdrücklich ausgewählten Ordner. Der Manager analysiert dessen direkte Dateien, schlägt große Dateien zur Prüfung vor und kann Dateien nach Typ in Unterordner verschieben. Unterstützte lokale Prompts sind beispielsweise „Sortiere Bilder“ und „Lösche Dateien größer als 500 MB“. Eine Vorschau mit Dateiauswahl und zusätzliche Bestätigung stehen vor jeder Änderung; Löschungen sind endgültig. Wenn der Dokumentanbieter `moveDocument` nicht unterstützt, wird das Verschieben mit Fehlermeldung beendet. Im Browser sind native Dateiaktionen nicht verfügbar.
- tRPC-Router `villa`: `list`, `create`, `update`, `remove`, `messages`, `appendMessages`, `rateMessage` — alles Eigentümer-geprüft (`protectedProcedure`) und mit Eingabegrenzen.
- Chat-Verläufe werden pro Villa geladen und nach jedem Turn optimistisch gespeichert; ist die Datenbank kurzfristig nicht erreichbar, bleibt die Antwort sichtbar und der Nutzer bekommt eine Meldung.
- Antworten lassen sich im Chat mit Daumen hoch/runter bewerten; die Bewertung wird an der Nachricht gespeichert.
- Spracheingabe nutzt die Web Speech API des Browsers (Deutsch, `de-DE`); nicht unterstützte Browser erhalten einen Hinweis.
- Der Composer zeigt live an, wie viele Chats in der laufenden Stunde übrig bleiben (`agent.usage`).

## Status-API

`agent.status` liefert unter anderem:

- logische Kapazität und Lazy-Provisionierung der Villa,
- aktive Capability-Packs,
- Provider-Routing und Konfigurationsstatus,
- Administratorberechtigungen,
- Sicherheits- und Kontingent-Hinweise.

`agent.capabilityPacks` listet die verfügbaren Packs. `agent.villaSnapshot` liefert den Status einer Villa-ID.

## Entwicklung

```bash
pnpm install
pnpm check   # TypeScript ohne Emit prüfen
pnpm test    # Vitest (Unit- und Regressionstests)
pnpm build   # Vite-Build + esbuild-Server-Bundle
pnpm dev     # lokaler Entwicklungsserver mit Vite
```

Datenbankmigrationen laufen über `pnpm db:push` (Drizzle Kit).

### Lokaler Produktivstart (Server-Bundle)

```bash
pnpm install
pnpm build
pnpm start   # NODE_ENV=production node dist/index.js — lädt .env automatisch (dotenv)
```

Der Server liest `.env` beim Start via `dotenv/config` aus dem Projektverzeichnis. Bereits in der Umgebung gesetzte Variablen werden **nicht überschrieben** — wer in einer Umgebung mit vorbefüllter `DATABASE_URL` arbeitet (z. B. Container/CI), startet mit `env -u DATABASE_URL pnpm start`, damit die Neon-URL aus `.env` greift. Ohne erreichbare Datenbank startet die App trotzdem sauber; `/api/health` meldet den DB-Status (`status: "fehler"` oder `"verbunden"`).

### Sprint 071/072 — Villa-Repository & Autonome Mission im Chat

Jede Villa kann optional ein verbundenes GitHub-Repository im Format „owner/repo“ speichern (`villas.repository`, Migration `drizzle/0015_rich_mister_fear.sql`; vor dem Deployment einmal `pnpm db:push` ausführen). Chat-Aufträge mit GitHub-Werkzeugen, die Repository-Analyse und autonome Missionen der Villa arbeiten dann auf genau diesem Projekt; ohne Eintrag gilt das Server-Standard-Repository.

Im Chat-Entwicklungsfenster einer Villa können Administratoren eine **autonome Mission** starten: Der Superagent analysiert zuerst das verbundene Repository, verbessert und stabilisiert danach alles Umsatz- und Autonomie-orientiert und schließt mit klaren Empfehlungen (weiterentwickeln oder neues Projekt) sowie einem saubereren Bericht ab, der im Villa-Chat gespeichert wird. Änderungen laufen ausschließlich über `agent/*`-Branches und einen Draft-PR. Der Lauf ist technisch begrenzt (maximal 24 GitHub-Aktionen, 12 Werkzeugrunden). Ein **Stopp-Knopf** beendet die Mission kooperativ vor der nächsten GitHub-Aktion — die Mission schließt sich sauber mit einem ehrlichen Zwischenbericht ab; bereits erstellte Branches/Draft-PRs bleiben dauerhaft und müssen geprüft werden. Build-Skripte für `esbuild` und `@tailwindcss/oxide` sind über `pnpm.onlyBuiltDependencies` freigegeben.

## VillaForge Werkzeug-Schmiede
In der Projekt-Werkstatt zeigt der Projekt-Check die Build- und Testskripte einer lokal ausgewählten `package.json`. Die Datei bleibt im Browser. Für automatisierte Läufe: `node scripts/projekt-check.mjs [Projektordner]`. Das CLI gibt JSON aus, speichert den letzten Lauf in `scripts/.projekt-check.json` und liefert bei einem Lesefehler Exitcode 1.

## Tests

Die Testsuite deckt Provider-Routing (inklusive Fail-Closed bei 429/402), die GitHub-Tool-Schleife mit Branch-/Draft-PR-Regeln, Eingabevalidierung, sichere Fehlermeldungen, Stundenlimits samt Fenster-Reset und Fenster-Restbeträgen, die Villa-Orchestrierung sowie den Villa-Router (CRUD-Validierung, Ownership, Persistenz-Fehler-Mapping) ab. Live-Tests für Provider-Credentials sind markiert und laufen nur mit echten Schlüsseln.

## Zentrales Routing mit Free Route Hunter

Der bestehende [Free Route Hunter](https://github.com/niknight1403/Free-Route-hunter/blob/main/docs/unified-routing.md)
kann die direkten Modellanbieter ersetzen. Auf dem Server
`FREE_ROUTE_HUNTER_BASE_URL` (HTTPS, optional mit abschließendem `/v1`) und
`FREE_ROUTE_HUNTER_API_KEY` (der separat vergebene Router-Schlüssel) im Secret-Store
setzen. Niemals einen dieser Werte in Client-Code oder Android-Ressourcen schreiben.

Sobald eine der beiden Einstellungen gesetzt ist, bleiben direkte Cloud-Routen
gesperrt, auch bei ungültiger Konfiguration. Das Gateway erhält bei Liste und
Chat zusätzlich den Free-only-Header. Nur `free` (Standard) oder `local` sind
zulässig. Die Villa prüft Health, Modellliste und eine minimale Antwort mit
Free-Route-Nachweis; ein HTTP-200 allein reicht nicht. Der Status zeigt den
letzten Nachweis getrennt vom allgemeinen Server-Health. Tool-Aufrufe bleiben
anbieterabhängig und unterliegen den vorhandenen Freigaben.

Nur für lokale Entwicklung erlaubt `FREE_ROUTE_HUNTER_ALLOW_LOOPBACK_HTTP=1`
HTTP auf Loopback. Der unabhängige direkte Ollama-Fallback ist standardmäßig
aus; er ist nur mit `FREE_ROUTE_HUNTER_ALLOW_LOCAL_FALLBACK=1` und einer
Loopback-Ollama-Adresse zulässig. Keine Prepaid-Reserve. Ohne Hunter-Konfiguration
bleibt das ursprüngliche Routing unverändert.
