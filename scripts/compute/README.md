# DOT Compute
Die Seite /compute/index.html verarbeitet Dateien im Browser. Die Notebooks sind für interaktive Sitzungen mit eigenem Gratis-Kontingent gedacht. Sie starten keine bezahlten Ressourcen.

## Quellen
- niknight1403/free-route-hunter, af5d03c85422e6d32672c616846b0de8cd361155. CLI-Profil ohne Servermodus und ohne MCP-Prozesse im Katalog. Das Web-Gateway bleibt separat konfiguriert.
- niknight1403/villaforge-werkzeug-schmiede, 82872f4abff2334dd23c1e0d86740264b882ca35. Toolsmith 1.1.0 mit festem Versionsfeld. Beim Build laufen Inventar und JSON-Prüfung sowie Git-Prüfungen im Checkout.

## Lokale Nutzung
Im Projektverzeichnis mit Python 3.11 oder neuer ausführen. Für lokale Inferenz Ollama mit qwen2.5:7b bereitstellen. Falls OPENROUTER_API_KEY gesetzt ist, geht der Prompt zuerst an externe Gratis-Modelle. Nur öffentliche Inhalte verwenden. Der Cache liegt im ignorierten Verzeichnis hunter/data.

```sh
node scripts/compute/toolsmith.cjs all .
cd scripts/compute/hunter
python3 route_hunter_runner.py --list-routes
python3 route_hunter_runner.py "Erkläre Binärsuche."
```

## GPU
Nur bei vorhandenem Gratis-Kontingent im jeweiligen Anbieter eine GPU auswählen. Notebook importieren und ausführen. Die Datei frh-results.json lokal auf der DOT-Seite oder mit python3 scripts/compute/verify_gpu_evidence.py frh-results.json prüfen. Die Prüfung bestätigt keine Herkunft. Für Kaggle unterstützt prepare_kaggle_gpu.py auch eine private CLI-Einreichung mit expliziter Kontingentbestätigung.

Zum Aktualisieren des Katalogs und der Notebooks python3 scripts/compute/sync.py mit geprüftem Hunter-Checkout im Nachbarordner ausführen.
