# AUDI – A4 Avant B8 Finder

PWA, die auf den österreichischen Gebrauchtwagenbörsen nach einem **Audi A4 Avant B8** (EZ 2008–2015/16)
im Umkreis (Standard **150 km**) sucht und jedes Inserat automatisch bewertet.

| Börse | Abdeckung |
|---|---|
| **willhaben.at** | live abgefragt (car4you.at leitet inzwischen auf willhaben um) |
| **autoscout24.at** | live abgefragt, echte Umkreissuche (gebrauchtwagen.at gehört zur selben Plattform → gleicher Bestand) |
| gebrauchtwagen.at | Direktlink in der App |

Händler inserieren oft auf beiden Börsen. Gleiche km, Preis und EZ werden als Duplikat erkannt und ausgeblendet.

## Was bewertet wird

Aus Titel, Beschreibungstext, Ausstattungsliste und (bei AutoScout24) den strukturierten Wartungsfeldern:

| Kriterium | Gewicht | Hinweise |
|---|---|---|
| **Serviceheft lückenlos** | ★★★ | „lückenlos“, „scheckheftgepflegt“, AutoScout-Feld *Scheckheftgepflegt* |
| **Pickerl §57a** | ★★ | Ablaufdatum wird ausgewertet (abgelaufen / läuft in <4 Monaten ab / gültig) |
| **Zahnriemen** | ★★ | nur 2.0 TDI. V6-TDI und TFSI haben Steuerkette → „nicht relevant“ |
| Zweimassenschwungrad, Rost | ★ | „rostfrei“ = gut, „Rost“ = Warnung |
| DPF, AGR, Turbo, Querlenker, 8-fach bereift | ★ | „DPF ausgeräumt“, „AGR stillgelegt“ = rote Flagge |

Zusätzlich gibt es Warnsignale (Motorschaden, Bastler/Export, Unfall, Ölverbrauch, Multitronic, TFSI-Ölverbrauch) und Pluspunkte (unfallfrei, 1. Besitz, Garage …).

Jedes Kriterium ist **✔ belegt**, **~ erwähnt/unklar**, **✘ Problem**, **? nicht erwähnt** oder **– nicht relevant**.
Für alles mit ? und ~ erzeugt die App fertige **Fragen an den Verkäufer** (Knopf „Nachricht kopieren“).
Dazu gibt es pro Auto eine **Besichtigungs-Checkliste** zum Abhaken und ein Notizfeld.

> ⚠ Die Bewertung liest nur, was im Inserat steht. Serviceheft, Rost & Co. immer vor Ort prüfen, ideal mit Ankaufstest (ÖAMTC/ARBÖ).

## Swipen 🔥

- **Swipen**: ein Auto nach dem anderen, bestes zuerst. **Nach links wischen = weg**, **nach rechts = merken ★**.
  Knöpfe ✕ / ↺ (Rückgängig) / ★, am Desktop auch die Tasten ← / → / Backspace.
- **Liste**: alle Autos, auch hier per Wisch aussortieren.
- **Merkliste** und **Weggewischt** (mit „Wiederherstellen“).
- Bei einer neuen Suche bleiben Weggewischte versteckt, neue Inserate sind mit **NEU** markiert.

Alles (Merkliste, Weggewischt, Notizen, Checklisten) wird lokal am Gerät gespeichert.

## Starten

Benötigt Node.js ≥ 20, keine weiteren Abhängigkeiten.

```bash
npm start            # http://localhost:8787
npm test             # Tests der Bewertungslogik
npm run search -- 4020            # Suche im Terminal (PLZ)
npm run search -- 4020 --radius 100 --top 10
```

Die erste Suche dauert 1–3 Minuten, weil jede Inseratsseite einzeln gelesen wird (bewusst langsam, um die
Börsen nicht zu überlasten). Danach kommen Detailseiten 24 h aus dem Cache (`.cache/`), Suchen sind dann schnell.

### Am Handy als App (GitHub Pages – empfohlen)

Die App wird von GitHub Actions automatisch gebaut und auf **GitHub Pages** veröffentlicht:
**https://urtyp50.github.io/AUDI/** → am Handy öffnen → „Zum Home-Bildschirm“.

- Der Workflow [`build-pwa.yml`](.github/workflows/build-pwa.yml) durchsucht **alle 6 Stunden ganz Österreich**,
  bewertet die Inserate und legt sie als `data/results.json` neben die App. Es braucht keinen eigenen Server.
- Die App filtert am Handy selbst nach deinem Standort, Umkreis und km-Stand.
- Neu bauen: Bei jedem **Release** (das ZIP der App hängt dann am Release), bei Push auf `main` oder manuell unter
  *Actions → PWA bauen & veröffentlichen → Run workflow*.
- Veröffentlicht werden nur Eckdaten und kurze Belegstellen, nicht die vollständigen Inseratstexte.
- Einmalig nötig: *Settings → Pages → Source: „GitHub Actions“*.

### Lokal mit Live-Suche

Mit `npm start` sucht die App live (Umkreis direkt bei der Börse). Zum Installieren braucht es HTTPS:

1. **Tailscale** (am einfachsten, privat): Am Mac `tailscale serve 8787` ausführen und die
   `https://<mac>.<tailnet>.ts.net`-Adresse am Handy öffnen → „Zum Home-Bildschirm“.
2. Auf einen kleinen Server/Hoster mit HTTPS deployen (z. B. Render, Fly.io, eigener VPS): `npm start`, Port über `PORT`.
3. Nur zum Ansehen im WLAN: `http://<IP-des-Macs>:8787` (funktioniert, ist aber nicht installierbar).

## Aufbau

```
server.js          HTTP-Server: PWA ausliefern + /api/search (NDJSON-Stream mit Fortschritt) + /api/geocode
lib/willhaben.js   Suche + Detailseiten (__NEXT_DATA__-JSON)
lib/autoscout.js   Suche (lat/lon + Radius) + Detailseiten inkl. Wartungsfelder
lib/analyze.js     Textanalyse & Punkte
lib/search.js      Ablauf, Umkreisfilter, B8-Erkennung, Duplikate
public/data/plz-at.json  PLZ → Koordinaten (GeoNames, CC BY 4.0)
public/            PWA (index.html, app.js, styles.css, sw.js, manifest)
```

Die Börsen ändern gelegentlich ihren Seitenaufbau. Wenn eine Börse Fehler meldet, zuerst
`willhaben.js` / `autoscout.js` prüfen. Die Abfrage ist für den privaten Gebrauch gedacht.

Postleitzahlen-Daten: © GeoNames, https://www.geonames.org, CC BY 4.0.
