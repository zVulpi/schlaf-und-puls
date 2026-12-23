# Somna

Persönliche Schlaf- und Fitness-App für Fitbit (über die Google Health API) und Xiaomi-Waage.
Statische Seite ohne Server: Alle Daten bleiben im Browser des Geräts.

## Veröffentlichen
Den Ordner auf einen HTTPS-Webspace legen, z. B. GitHub Pages (Settings, Pages, Branch `main`, Ordner `/`).
Danach in Chrome auf Android öffnen, „Zum Startbildschirm hinzufügen“ und über das Symbol oben rechts der Anleitung folgen.
Im Code stehen keine persönlichen Daten und keine Schlüssel.

## Dateien
- `core.js`: Sleep Score, innere Uhr, Schlafzyklen, Fragenkatalog, Muster, Befunde, Abendplan, Umwandlung der Google-Daten, Waagen-Protokoll
- `sources.js`: Google-Anmeldung und Abruf, Bluetooth
- `app.js`, `style.css`: Oberfläche
- `sources.js` enthält auch die Brücke zur Android-App (`window.SomnaApp`): Anmeldung, Bluetooth, Sicherung
- `core.test.js`: Tests, Start mit `node --test`

## Stand
Mit Beispieldaten und einem nachgebildeten Google-Server getestet. Der Abruf mit echtem Konto klappt. Training, Live-Puls, stille Anmeldung, Waage und die Android-App sind noch nicht mit echten Geräten geprüft.
