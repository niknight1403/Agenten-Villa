# DOT-Entwicklungsbereich

Der DOT-Entwicklungsbereich unter `/core/dot` führt Computer, Workspace,
Builds und vorhandene Packs der Agenten-Villa zusammen. Die Ansicht ist
nach der Anmeldung für Administratoren verfügbar; sie ersetzt keine
Freigaben in Elite Mission Control.

## Workspace und Computer

- Standardmäßig zeigt die Ansicht den aktuellen Commit des Default-Branches
  des serverseitig verbundenen GitHub-Repositories. Für die Abnahme eines
  Pull Requests kann ein vollständiger Commit-SHA ausgewählt werden. Die
  Build-Ergebnisse beziehen sich auf den angezeigten Commit; frühere Builds
  sind kein Nachweis für einen neuen Stand.
- Workspace-Dateien und Jobs werden in GitHub geöffnet. Es gibt keine
  versteckte Shell auf dem Anwendungsserver und keinen Zugriff auf die
  Dateien eines anderen Projekts durch Eingabe einer beliebigen URL.
- Optional kann der Betreiber serverseitig `DOT_CODESPACE_URL` für einen
  bestehenden privaten, vom Nutzer kontrollierten Codespace unter
  `https://<codespace-name>.github.dev/` setzen. Ohne diese Einstellung
  öffnet der Arbeitsbereich das GitHub-Codespaces-Dashboard. Ein
  vorhandener Codespace lässt sich dort im Browser mit Editor und Terminal
  öffnen. GitHub-Anmeldung, Zugriff und verfügbare Nutzungskontingente sind
  Voraussetzungen. Die App legt keinen Codespace an, startet ihn nicht
  im Hintergrund und aktiviert keine kostenpflichtige Infrastruktur.
- Die Anzeige aktualisiert die verfügbaren GitHub-Statusdaten; GitHub
  bleibt die Quelle für einen laufenden Job und den Download des Artefakts.
  Zugangsdaten bleiben serverseitig.

## Web und Android

| Bereich | GitHub-Workflow | Artefakt |
| --- | --- | --- |
| Web | `DOT Web Build` (Pull Request / manueller Start per Actions) | `dot-web-build` |
| Android | `Android mobile smoke` (Pull-Request-Pfade gemäß Workflow) | `agenten-villa-pr-debug-apk` nach bestandenem Emulator-Smoke |

Der Web-Workflow verwendet Node 22, den eingefrorenen pnpm-Lockfile und den
vorhandenen Vite-Build. Das Artefakt enthält `public/`, den ausgecheckten
`COMMIT_SHA` und `SHA256SUMS`; entpackt verifizierbar mit
`sha256sum --check SHA256SUMS`. Es ist ein **statisches Client-Paket**,
keine online bereitgestellte Anwendung und kein Server-Bundle. Anmeldung,
API und Live-Daten benötigen einen korrekt konfigurierten Backend-Zugang.
Die Android-PR-APK ist eine Debug-APK, kein signiertes Produktionsrelease.
Sie enthält ebenfalls eine Commit-Kennung und einen SHA-256-Nachweis.
Artefakte sind zeitlich begrenzt und benötigen gegebenenfalls GitHub-Zugriff.
Kein Workflow in diesem Bereich führt einen Merge oder ein Deployment aus.

## Packs und Werkzeuge

Der Bereich listet die im Projekt vorhandenen, geprüften Capability-Packs
mit Zweck, Berechtigungen und Grenzen. Es wird kein unbekanntes Plugin
heruntergeladen oder auf dem Anwendungsserver ausgeführt. Entwicklungsaufträge
laufen über die bestehenden Missionen und ihre Werkzeugfreigaben; das
bloße Öffnen des DOT-Bereichs startet keine Mission.

## Anschluss und lokale Entwicklung

Optional `DOT_GITHUB_READ_TOKEN` mit **Contents: read** und **Actions: read**
für das eine verbundene Repository konfigurieren. Ohne eigenen Lesetoken nutzt
die App den vorhandenen serverseitigen GitHub-Zugang oder die öffentliche
GitHub-API mit längerem Cache. Keine Werte ins Client-Bundle legen.

Die versionierte `.devcontainer/devcontainer.json` stellt Node 22 für ein
bestehendes Codespace oder einen lokalen VS-Code-Devcontainer bereit.
`corepack pnpm dev` startet den Entwicklungsserver auf Port 3000.
Die Vorschau privat belassen; für reguläre App-Anmeldung sind ein eigener
Test-Backend-Zugang und die passenden OAuth-Einstellungen notwendig.
