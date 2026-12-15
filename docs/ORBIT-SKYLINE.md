# Orbit Skyline

Das visuelle System verbindet eine gerenderte Nachtstadt mit separatem Glasorbit.
Die Bilder sind lokale, für die App erzeugte WebP-Dateien. Die Szene verwendet
schlanke Ebenenanimation statt einer permanenten WebGL-Schleife oder einem
externen Renderdienst.

- **Stadt** zeigt die nicht archivierten Villen des angemeldeten Kontos.
  Die Auswahl setzt den sichtbaren Orbit und führt mit der tatsächlichen
  Villa-ID in den vorhandenen Missionschat. Ein Lichtimpuls bedeutet einen
  laufenden Testlauf der ausgewählten Villa, nicht bloß eine offene App.
- **Missionen** behält den vorhandenen Chat, Villenübersicht und Projektwerkstatt.
  **DOT** und echte Build-Nachweise sind weiterhin Admin-beschränkt.
  **Tools** liest den vorhandenen Katalog einschließlich seiner Berechtigungen.
- Bei `prefers-reduced-motion` bleiben grafische Übergänge und der
  Aktivitätsimpuls aus. Die Auswahl, Zustandsbeschriftung und Navigation
  funktionieren auch ohne Animation.
- App-Icon, Android-Ressourcen, Browser-Favicon und PWA folgen demselben
  Orbit-Motiv. Bestehende Application-ID, Version und Signierung bleiben gleich.

Die Illustration ist eine gemeinsame gestalterische Bühne, keine Behauptung,
die realen Projekte als individuelle 3D-Modelle zu kennen. Der DOT-Codespace
wird weder eingerichtet noch durch das Öffnen des Hubs automatisch gestartet.
