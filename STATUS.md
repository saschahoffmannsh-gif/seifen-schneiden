# SS-27 – Herausforderung: Genauigkeit, Geduld, Bewertung

Sterne sollen zählen, ohne dass Gelegenheitsspieler gestresst oder ungerecht behandelt werden. Der erste Auftrag (Vanille 60 % · Erdbeere 40 %) bleibt mit normaler Sorgfalt bei 4–5 Sternen. Stash „abgebrochen: langsameres Schneiden“ nicht angewendet. SS-26 (Ton, Haptik, Effekte) bleibt; bei „Perfekt!“ gibt es ein Glöckchen und Funkeln.

Die Formeln stehen in `src/challenge.js`.

## Genauigkeit der Mischung

Anteile sind Prozent der Form (eine Scheibe = 10 %). Zu viel einer Sorte zählt genauso wie zu wenig; fremde Sorten zählen ohne Toleranz voll.

Toleranz je Spielerstufe *L* (1…17), linear:

- weiches Band: `soft = 12 − 8 × (L−1)/16`  (12 auf Stufe 1, 4 auf Stufe 17)
- enges Band: `tight = 6 − 4 × (L−1)/16`  (6 auf Stufe 1, 2 auf Stufe 17)

Je Rezept-Sorte: `Strafe += max(0, |Ist − Soll| − soft)`.

`Genauigkeit = clamp(0, 100 − Summe der Strafen − fremde Sorten, 100)`.

Die Füllung steckt schon in den Sortenanteilen (Summe = Füllungsgrad) und wird nicht extra abgezogen. Für die Live-Anzeige und das Abzeichen **Perfekt!** müssen jede Rezept-Sorte und die Füllung (Ziel 100 %) im engen Band liegen und die Schale darf nicht leer sein.

Live am Küchenzettel: Balken werden im weichen Band grün, im engen Band stärker; steht alles im engen Band, erscheint „Perfekt!“ (einmalig mit Glöckchen und Funkeln). Beim Ausformen eine kurze Note:

- **Perfekt** – alles im engen Band
- **Sehr gut** – Genauigkeit ≥ 90 (auf Stufe 1 typisch: eine Scheibe daneben)
- **Gut** – Genauigkeit ≥ 75
- **Ok** – darunter ( nicht wertend, nie „durchgefallen“)

Sterne der Seife: `Sterne = Genauigkeit / 20` (100 % = 5), danach −1 bei fehlendem Wunsch-Zusatz und −1 bei falscher Form, begrenzt auf 0…5.

Lohn der Seife: `Preis = Belohnung × (0,50 + 0,15 × Sterne)` plus Zusatz-Boni. 1 Stern ≈ 0,65×, 5 Sterne = 1,25× (wie früher die Spitze der 3-Sterne-Skala).

Beispiel erster Auftrag, Stufe 1: 60/40 exakt → 100 %, Perfekt, 5 Sterne. 70/40 (eine Scheibe Vanille zu viel, Füllung 110 %) liegt im weichen Band (10 ≤ 12), nicht im engen (10 > 6) → 100 %, Sehr gut, 5 Sterne.

## Kundengeduld

Nach dem Annehmen läuft die Zeit nur während der Arbeit in der **Küche** und an der **Geschenktheke**. Im Menü, im Seifenregal beim Stöbern und nach fertiger Küche (Warten aufs Verpacken) steht sie still. Ein Auftrag scheitert nie an der Geduld; sie ändert nur den Stern-Bonus und das Trinkgeld.

Fenster (Arbeitssekunden):

- volle Laune: `tVoll = 210 + 90 × (Seifen−1) + (Zusatz ? 30 : 0)`  (3,5 Min. für die erste Seife)
- leere Laune: `tLeer = tVoll + 240`  (weitere 4 Min.)

Davor: `Laune = 1`. Dazwischen linear auf 0, danach 0.

Stern-Modifikator (einmal für den Auftrag):

- Laune ≥ 0,8 → **+½ Stern** (flink)
- ≥ 0,5 → **+¼ Stern** (zügig)
- ≥ 0,25 → 0 (in Ordnung)
- darunter → **−½ Stern** (etwas langsam)

Anzeige: kleines Herz mit Füllbalken auf dem Küchenzettel, der Theken-Leiste und der laufenden Bestellkarte.

## Endbewertung (nach dem Wegwischen)

`Sterne = clamp(1, Mittel der Seifensterne + (Schleife ? ½ : 0) + Geduld, 5)`.

Die Schleife bleibt freiwillig (+½, wie bisher). Die Karte zeigt eine kurze Aufschlüsselung (Mischung / Note, Tempo, Schleife, ggf. Trinkgeld, Lohn).

**Trinkgeld** (Münzen) nur wenn alle Seifen die Note Perfekt haben (inkl. Wunsch-Zusatz und Form) und die Laune noch ≥ 0,7 ist:

`Trinkgeld = rund((6 + 0,15 × Seifenlohn) × Laune)`.

Münzen und Erfahrung skalieren weiter über die Sterne: Lohn wie oben plus Trinkgeld plus Karton/Deko; XP unverändert `10 + 8 × Sterne + 5 × (Seifen−1)` (SS-23).

Ein typischer erster Auftrag mit vernünftiger Sorgfalt (höchstens eine Scheibe daneben, unter etwa fünf Minuten Arbeitszeit, auch ohne Schleife) landet bei 4,5–5 Sternen. Wer exakt mischt und flink bleibt, bekommt zusätzlich Trinkgeld.

## SS-28 – Geführter erster Auftrag

Neue Spielstände und ein Neustart ohne erledigte Aufträge starten nach dem Einführungs-Schieben eine Führung durch die ganze Runde (Vanille 60 % / Erdbeere 40 %). Speicher mit mindestens einem abgeschlossenen Auftrag überspringen sie automatisch (`tutorialDone`: explizites Flag, sonst `done > 0`). Unter Einstellungen gibt es **Tutorial wiederholen** (setzt den Lern-Auftrag neu auf, das Erledigt-Flag bleibt bis zum Abschluss oder Überspringen).

Lina (Kunden-Avatar im gleichen Stil) führt mit kurzen Sprechblasen, einem pulsierenden Zeiger und einem abgedunkelten Spotlight. Nur die markierte Aktion gilt; **Tutorial überspringen** bleibt immer erreichbar. Driftet der Zustand, springt die Führung zum passenden Schritt zurück. Die Kundengeduld steht während der Führung still. Blasen-Plopp und Schritt-Abschluss nutzen die SS-26-Klänge.

Schritte: Willkommen → Bestellungen → Auftrag annehmen → Seifenregal → Vanille → Erdbeere → Seife im Wandregal → Balken/Perfekt erklären → Vanille schneiden → Erdbeere tippen → Erdbeere schneiden → Schmelzen → Warten → Aus der Form → Klassische Form → Note → Fertig → Zum Menü → Verpacken → Schachtel → Schachtel wählen → Seife ins Päckchen → Deckel → optionale Schleife (+½ Stern) → Wegwischen → Bewertungs-Aufschlüsselung und Münzen/XP.


## SS-29 – Release-Feinschliff

Gestapelte Schachtel (2 Seifen): vorn nur eine niedrige Lippe, solange der Deckel ab ist, damit die erste Seife sichtbar bleibt. Die volle Vorderwand sitzt erst wieder, wenn die Schachtel zu ist.

Auf 360 px Breite bleiben die Beschriftungen der Pack-Leiste sichtbar (nur kleiner), die Münzen rücken nach links und verdecken die rechte Küchenseife nicht mehr, und der Tutorial-Skip hat Abstand zum Titel „Seifenregal“.

Die Zeigerhand sitzt an der unteren rechten Ecke von Knöpfen, nicht auf dem Label. Die Willkommensblase weicht der Bewertungs- und XP-Leiste aus.

Mischungsbalken: Grün nur, wenn alle Rezept-Zeilen im weichen Band *und* die Füllung im engen Band liegen. Die Kundenlaune ist größer, mit klarem Gesicht (froh / okay / traurig) und einem leichten Puls bei niedriger Laune. Halbe Sterne in der Endbewertung (4,5 = vier volle und ein halber).

Münzen fliegen erst zur Theke und zählen dann hoch. Abflug-Wisch und Deckel-Feder sind etwas kräftiger.

Test-Hooks (`debugFill`, `__makeOrder`, `tapKey` u. a.) nur noch im Dev-Server oder mit `?debug=1`. Unbenutztes `src/homeShelf.js` und der tote Vollbild-Schrank (Markup/CSS/UI) sind entfernt. Three.js liegt in einem eigenen Build-Chunk.

## SS-29b – Restliche Schwächen

Auf 360 px bleibt der Lohn in der Pack-Leiste vollständig lesbar (z. B. „41“, nicht mehr „4“): die Laune in der Leiste ist kompakter, der Lohn-Chip schrumpft nicht.

Nach dem Abschicken bleibt die leere Schale unsichtbar, solange die Bewertungskarte oben liegt; sie kommt erst wieder, wenn die Küche öffnet (`toShelf`).

Der Abflug-Wisch bleibt etwa eine Sekunde sichtbar (vorher 0,55 s), mit etwas längerem Nachglühen, damit die Streifen klar zu lesen sind.

## SS-30 – Metalldosen und Premium-Verpackung (Schritt 1)

Neue Behälter und Schachteln, sichtbar in der Pack-Leiste (auch gesperrt, mit Schloss und Stufen-Abzeichen). Sie werden ab der angegebenen Stufe kaufbar; der Münzpreis bleibt. Die Stufenfeier nennt neu kaufbare Verpackungen zusätzlich zu neuen Seifensorten.

Metalldosen (PBR, Umgebungsreflexion, Schraub- oder Pressdeckel mit metallischem Clink):

| Id | Name | Form | Deckel | Stufe | Preis | Aufpreis | Sterne |
| --- | --- | --- | --- | --- | --- | --- | --- |
| dose | Blechdose | rund | Schraub | 4 | 450 | +25 | +¼ |
| dose-kupfer | Kupferdose | rund | Schraub | 5 | 580 | +30 | +¼ |
| dose-gold | Golddose | rund | Schraub | 6 | 720 | +36 | +½ |
| dose-gold-eckig | Golddose eckig | eckig | Press | 7 | 780 | +38 | +½ |
| dose-emaille | Emaille-Dose | rund | Press | 8 | 840 | +42 | +½ |
| dose-emaille-eckig | Emaille-Dose eckig | eckig | Press | 9 | 900 | +44 | +½ |
| dose-apotheke | Apotheke | rund | Schraub | 10 | 980 | +48 | +½ |

Premium-Schachteln (Preisstufen wie die bestehenden Kartons inkl. Schwarz & Gold):

| Id | Name | Stufe | Preis | Aufpreis | Sterne |
| --- | --- | --- | --- | --- | --- |
| wachs | Kraft mit Siegel | 4 | 240 | +14 | – |
| stroh | Kiste mit Stroh | 4 | 320 | +18 | – |
| samt | Samt-Schachtel | 6 | 660 | +34 | +½ |
| vitrine | Schaufenster | 7 | 740 | +37 | +¼ |

2 Seifen liegen gestapelt (vordere Lippe, erste Seife sichtbar), 3–4 hochkant in einer Reihe – auch in Dosen und im Schaufenster. Runde Sammeldosen für 3–4 sind als Stadium geformt.

Bewertung (SS-27 unverändert in Mischung, Schleife und Tempo): Premium-Verpackung kann zusätzlich +¼ oder +½ Stern geben, gedeckelt bei 5. Der Lohn bleibt `Seifenpreise + bonus × Seifen + Deko`.


## SS-31 – Kundschaft, Sonderaufträge, Tagesziele (Schritt 2)

Tutorial und erster Auftrag (Vanille 60 % · Erdbeere 40 %) bleiben unverändert. SS-27-Formeln für Mischung, Schleife und Tempo bleiben; Freundschaft und Sonderaufträge geben nur zusätzliche Münzen, keine anderen Stern-Regeln. Die Schleife ist weiterhin freiwillig (+½) und nie eine Pflicht – „freut sich über Schleife“ ist nur ein Hinweis.

### Stammkunden

16 feste Kundinnen und Kunden (vorhandene Porträts, dazu Nico und Otto auf den zwei freien Kacheln). Jede Person hat eine Lieblings-Zutatenfamilie (Frucht, Blüte, Kraut, Würze, Creme), einen Verpackungsstil (klassisch / festlich / Dose / Kraftpapier), ein Temperament (gemütlich / ausgeglichen / eilig) und optional die Freude an einer Schleife.

Aufträge bevorzugen die Lieblingsfamilie, soweit die freigeschalteten Sorten das hergeben. Auf der Bestellkarte und im Kundenbuch stehen die Vorlieben und die Freundschaft (0–5 Herzen). Das Kundenbuch erreicht man oben rechts in der Bestellliste.

Freundschaft nach jedem abgeschlossenen Auftrag:

- +2 Erfahrung, +1 wenn die Lieblingsfamilie stimmt, +1 bei bevorzugter Verpackung, +1 wenn eine gewünschte Schleife wirklich dabei ist, +1 bei mindestens 4,5 Sternen.
- Herzen ab 0 / 3 / 8 / 16 / 26 / 40 Erfahrung (höchstens 5).

Höhere Freundschaft erhöht nur ein vorhandenes SS-27-Trinkgeld um 10 % je Herz (kein Trinkgeld ohne Perfekt und gute Laune). Beim 3. Herz gibt es einmal 40 Münzen Dankeschön, beim 5. Herz eine freie Verpackung (bevorzugter Stil, sonst Münzen).

### Sonderaufträge

Höchstens einer der drei Zettel am Brett ist besonders. Freischaltung nach Stufe, nie beim Lernauftrag:

| Art | Ab Stufe | Kennzeichen | Regeln |
| --- | --- | --- | --- |
| Eilbestellung | 3 | Blitz, Timer | Kürzeres Zeitfenster (Temperament zählt mit). Bonus, wenn die volle-Laune-Zeit gehalten wird (`t ≤ tVoll`): `rund(12 + 0,15 × Lohn)`. Der Auftrag scheitert nie. |
| Geschenkbox | 4 | Schleifen-Ecke | Höherer Lohn. Zum Abschicken braucht es eine Premium-Verpackung (Dosen, SS-30-Premium, festliche/teure Schachteln) **oder** einen Sticker. Ohne das federt der Wisch zurück. |
| Großauftrag | 10 | Kisten-Symbol | 3 Seifen, ab Stufe 14 zur Hälfte 4 Seifen. Höherer Lohn. Damit erscheinen auch 4-Seifen-Aufträge. |

Geduld-Skalierung: gemütlich ×1,15, eilig ×0,88, Eilbestellung zusätzlich ×0,48. Das leere Fenster bleibt lang genug, dass nichts scheitert.

### Tagesziele

Jeden lokalen Kalendertag drei Ziele (bestimmt aus dem Datum, passend zu Stufe und erledigten Aufträgen), z. B. „Verschicke 3 Bestellungen“, „1× Perfekt“, „Benutze eine Metalldose“. Anzeige im Hauptmenü mit Fortschritt. Bei Abschluss: Münzen und Erfahrung, kurze Feier. Reset um Mitternacht der Gerätezeit, gespeichert in `seifen-save-v1`.

## SS-32 – PWA (Home-Bildschirm)

Die Web-App lässt sich auf dem Home-Bildschirm installieren (iPhone: Safari → Teilen → Zum Home-Bildschirm). Name „Soap Shop“, Darstellung `standalone`, Theme-Farbe `#ffd9ea` (wie der Seitenhintergrund). Icons stammen aus der Küchen-Grafik (Messer und Seifenwürfel) auf dem rosa Spielhintergrund: `apple-touch-icon` 180×180, dazu 192/512 (any) und maskable 192/512 (Motiv in der sicheren 80-%-Zone).

Service Worker (`sw.js`, erzeugt beim Build): precacht alle Dist-Dateien inklusive Three-Chunk, Texturen, Fonts und WebP. Die Cache-ID ist ein Hash über den gesamten Build – ein neues Deploy aktiviert einen neuen Worker, löscht alte Caches und bleibt nicht auf einem veralteten Stand hängen. `sw.js` selbst wird nicht gecacht. Speicherstand bleibt in `localStorage` (`seifen-save-v1`) und wird vom Worker nicht angefasst. Basis-Pfad `/seifen-schneiden/` (relative URLs, Vite `base: './'`).

Runde Dosenwände nutzen 160 Segmente und behalten die geglätteten Zylinder-Normalen (kein Facetten-Schatten durch `computeVertexNormals` auf nicht-indexierter Geometrie). Die Wandzettel im Laden zeigen bei Sonderaufträgen dasselbe Abzeichen wie die Bestellkarten (Eilig / Geschenk / Groß, Geschenk zusätzlich mit Eckschleife). Leere Freundschafts-Herzen sind als klarer Umriss zu sehen, nicht nur als blasse Fläche. Die Seifenreihe auf dem mittleren Küchenbrett wird in der Bildmitte ausgerichtet (nur sichtbare Stücke, ohne leere Reserviert-Plätze), sodass alle Seifen (bis zu 4) in der Küche, beim Schneiden und an der Geschenktheke im Bild sind. Im Seifenregal steht eine kompakte „Gesucht“-Leiste (Name + Farbpunkt); gefundene Sorten werden abgehakt. Die Leiste verdeckt den Schrank nicht und passt auf 360 px (überstehende Namen sind wischbar).

### Auftragskurve (Seifen pro Bestellung)

Normale Aufträge (ohne Großauftrag), nach Spielerstufe. Der Lernauftrag bleibt 1 Seife. XP-Formel unverändert: `10 + 8 × Sterne + 5 × (Seifen−1)`.

| Stufe | 1 Seife | 2 Seifen | 3 Seifen | 4 Seifen |
| --- | --- | --- | --- | --- |
| 1 | 100 % | – | – | – |
| 2 | 85 % | 15 % | – | – |
| 3–4 | 70 % | 30 % | – | – |
| 5–6 | 55 % | 45 % | – | – |
| 7–8 | 42 % | 46 % | 12 % | – |
| 9–11 | 30 % | 50 % | 20 % | – |
| 12–13 | 25 % | 45 % | 30 % | – |
| 14–17 | 22 % | 40 % | 38 % | – |

4 Seifen gibt es nur als Großauftrag (ab Stufe 10, erst ab Stufe 14 mit 55 % Wahrscheinlichkeit 4 statt 3). Ab Stufe 5 hängt, falls nötig, mindestens ein Zwei-Seifen-Zettel am Brett; eine 3 wird nie erzwungen.

## SS-33 – Luxusproben als Paketbeilage

Sieben besondere Seifen (Aloe Vera, Gold, Perle, Seide, Rosengold, Platin, Diamantstaub) mit eigenem hochaufgelöstem Look (schimmernde Partikel, Metallglanz, kein Pixelatlas). Sie gehören nicht in den 12×5-Schrank der 60 normalen Sorten, sondern in eine kompakte **Luxus-Leiste** im Seifenregal und – optional – in die Geschenktheke.

Freischalten: ab der angegebenen Stufe im Laden mit Münzen kaufbar (einmalig). Danach stehen sie für Aufträge mit diesem Anteil bereit, und man kann sie als Probe beilegen. Die Stufenfeier nennt neu kaufbare Luxusseifen.

### Probe beim Packen

Wenn die Seifen im Karton liegen und der Deckel noch offen ist, erscheint eine schmale Proben-Leiste (nur wenn Stufe ≥ 5 oder schon etwas freigeschaltet ist). Eine Probe ist freiwillig wie die Schleife, nie Pflicht, und es passt nur eine je Paket. Antippen kostet Münzen; neben der offenen Schachtel erscheint ein Mini-Stück, das man per Wisch (gleiche Geste wie in der Küche) in ein paar Würfel schneidet. Die Würfel fallen als sichtbares Häufchen in die Schachtel. Zwei Scheiben ergeben eine großzügigere Probe. Nochmal auf die Sorte tippen nimmt die Probe zurück (Münzen zurück), solange der Deckel offen ist. Das Dock bleibt auf 360 px nutzbar (während des Schneidens sind die drei Pack-Kacheln ausgeblendet).

### Wirkung

Die Probe merkt sich genau dieser Stammkunde. Spätere Aufträge dieses Kunden können dann einen sichtbaren Luxus-Anteil enthalten („mit Goldanteil“ auf Karte, Zettel und Küchenzettel) und zahlen deutlich mehr. Ohne Probe an diesen Kunden kommt der Anteil nicht. Höchstens ein Luxus-Anteil je Auftrag, typisch 10 % (eine Scheibe), selten 20 % ab 3 Herzen.

### Balance

| Sorte | Kaufbar ab | Kaufpreis | Probe | Aufpreis 10 % | Aufpreis 20 % |
| --- | --- | --- | --- | --- | --- |
| Aloe Vera | 5 | 80 | 12 | +28 | +45 |
| Gold | 6 | 120 | 18 | +40 | +64 |
| Perle | 7 | 140 | 20 | +44 | +70 |
| Seide | 8 | 160 | 22 | +48 | +77 |
| Rosengold | 9 | 200 | 26 | +56 | +90 |
| Platin | 11 | 260 | 30 | +64 | +102 |
| Diamantstaub | 13 | 340 | 36 | +80 | +128 |

Chance, dass genau dieser Kunde den Anteil bestellt (plus 3 % je Herz, plus 4 % wenn mindestens eine Probe an ihn zwei Scheiben hatte, höchstens 72 %; halbiert, wenn der letzte Auftrag schon denselben Anteil hatte):

- 1 Probe: 28 %
- 2 Proben: 42 %
- 3 oder mehr: 52 %

Beispiel Gold: 18 Münzen für die Probe, erwarteter Aufpreis beim nächsten Auftrag dieses Kunden etwa 11 (ohne Herzen) bis 17 (zwei Proben). Es zahlt sich über wiederkehrende Stammkunden aus, nicht beim ersten Mal – eine echte Entscheidung. Der Anteil muss in der Mischung sitzen (wie jede andere Sorte); fehlt er, sinkt die Genauigkeit wie sonst auch. XP-Formel unverändert.

### SS-33b – Handschnitt und Präsentation

Die Probe wird nicht mehr automatisch eingelegt, sondern per Hand in die offene Schachtel geschnitten (zwei Scheiben à vier Würfel, sichtbares Häufchen). Zwei Scheiben geben +4 % Chance (weiterhin gedeckelt bei 72 %). Die fertige Seife nach dem Ausformen sitzt höher und bleibt über der Wunschkarte sichtbar (alle drei Testbreiten), weiterhin mit dem Finger drehbar.

### SS-34 – Feinschliff Probe, Zettel, Gesucht

Das Probenmesser liegt quer über dem Mini-Stück rechts der Schachtel (nicht daneben, ohne die Kundenseife zu überdecken). Die Würfel landen als kompaktes 2×2×2-Häufchen in der Schachtelmitte auf der gepackten Seife, klar innerhalb der Wände. Wandzettel mit 3–4 Seifen bleiben über der Münzzeile lesbar. Die Gesucht-Leiste im Seifenregal bricht auf schmalen Breiten um, alle Namen bleiben ohne Scrollen lesbar.

### SS-35 – Feste Regalplätze, Probenschnitt wie in der Küche

Jede Auftragsseife bekommt einmal einen festen, zentrierten Platz im Küchenregal (und an der Geschenktheke). Antippen nimmt sie nur von diesem Fach; das Fach bleibt leer, die anderen verrücken sich nicht. Zurückgelegt wird sie genau dorthin. Der Probenschnitt ist eine Küchen-Nahaufnahme: große Luxusseife über der offenen Schachtel, gleiches Gestell, Messer und Würfelphysik; abgeschnittene Würfel fallen in den Karton und bleiben als kleines Häufchen liegen. Kosten, Zurücknehmen und die +4-%-Chance (zwei Scheiben) sind unverändert.

### SS-36 – Labor: Proben selbst herstellen

Eigene Menükachel „Labor“ (ab Stufe 5, danach Menü in 3+2 Kacheln). Das Labor ist ein 3D-Raum im Stil von Küche und Theke (Holzwand, Lichterkette, lila Wandschrank, gleiche Kamera) mit Kupferkessel auf Messingständer, Holzform, Messingwaage und einem Brett mit sieben Zusatz-Gläsern. Untere Leiste: Sorte wählen (gesperrte Sorten grau mit Stufe, nicht freigeschaltete mit Freischalt-Preis), Herstellpreis, Vorrat, Knopf „Herstellen“.

Ablauf Herstellen: Münzen weg, Vorrat +4 sofort gespeichert; Animation ca. 5,6 s (Glas rieselt in den Kessel, Masse färbt sich, Kessel gießt in die Form – Oberfläche bleibt beim Kippen waagerecht –, fertige Luxusseife springt heraus). Das Labor führt nie selbst in einen anderen Raum, zurück geht es ins Menü. Die einmalige Freischaltung der Sorten (Stufe 5–13, bisherige Preise) bleibt.

| Sorte | alter Probenpreis | Herstellen (4 Proben) |
| --- | --- | --- |
| Aloe Vera | 12 | 30 |
| Gold | 18 | 50 |
| Perle | 20 | 55 |
| Seide | 22 | 60 |
| Rosengold | 26 | 70 |
| Platin | 30 | 80 |
| Diamantstaub | 36 | 100 |

Verpacken: Probenkacheln zeigen „Vorrat N“ statt Münzpreis, ohne Vorrat „Im Labor herstellen“ (Antippen gibt einen Hinweis). Die Probe wird weiter per Hand in 2 Scheiben geschnitten; abgezogen wird sie erst beim Verschicken, Zurücknehmen kostet nichts. Seifenregal-Leiste: Vorrats-Abzeichen je Sorte, Hinweis auf das Labor. Spielstand: neues Feld `labStock` { sorte: anzahl }, fehlt es in alten Ständen, ist der Vorrat leer (max. 12 je Sorte). Chancen-Logik (`sampleChance`, `rollLuxuryAnteil`) unverändert.

## SS-37 – Neubau „Schaumkrone – Omas Seifenladen“
**Idee:** Aus dem Seifen-Schneidespiel wird ein Laden-Spiel. Kundinnen kommen durch die Tür, sagen ihren Wunsch, man holt Seifen aus dem Regal, schneidet/schmilzt/formt in der Küche, verpackt an der Theke – und die Kundin reagiert im Laden (Gesicht, Sterne, Lohn). Sterne richten Omas verstaubten Laden in 4 Kapiteln wieder her.
- Konzept, Konkurrenz, Optik, Fortschritt: `/workspace/seifen-shots/ss37/` (konzept.md, konkurrenz.md, optik.md, fortschritt.md).
- Sicherung des alten Spiels: Tag `v1-vor-neubau`, Branch `v1`.

**Bausteine (src):** `shop.js` (Ladentage 3→5 Kunden, Sternenkasse, 12 Projekte in 3 Kapiteln = 140 Sterne, +3 % Lohn je Projekt, Migration alter Saves mit max. 12 Startsternen), `laden.js/.css` (Laden-Hub, Kundin mit zwei Gesichtern, Bon, Raumleiste, Feierabend, Herrichten, Kapitel-Feier), `wishes.js` (Kundenstimme), Glatte Schnitte + Schnittwunsch in `game.js`, Tutorial mit Oma Lina.

**Phasen online:** A (Laden als Hub), B (Gesichter, eine Bewertung im Laden, Schnittwunsch), C/D siehe fortschritt.md.

**Bekannte Grenzen:** echtes Wischen nur teilweise automatisiert getestet (Headless-WebGL ist langsam); Kapitel 4 hat noch keinen eigenen Abschluss; Ideen „dünne Scheiben“, Feierabend-Schnitzblock, Rhythmus-Schnitt nur im Konzept.
- **Nachtrag 13.12. nachts:** Test-Hook `debugCutStroke` (nur ?debug / window.__test) – ganzes Tutorial automatisch bei 390/360 grün; Kapitel-4-Finale mit Oma Lina; eigene Stimme je Stammkunde; Herzen/Popups sichtbar. Offen: Feierabend-Schnitzblock, „dünne Scheiben“, Gerätetests, Spielertests.

### SS-37 Nachtrag 2 (14.12., früh)
- Online: Feierabend-Schnitzblock (b2366d2), Meisterladen nach Kapitel 4 (e52a432), Kleinkram (f6bd858): „und noch mehr“ erst ab 5 Sorten, gesperrte Formen im Tutorial ausgeblendet, Popups gestapelt, deutlichere Enttäuschung.
- Bewusst weggelassen: Kundenwunsch „dünne Scheiben“ (erst nach Gerätetests).
- Pflicht vor Release: Gerätetests auf drei Handys, Spielertests mit 5 Personen.
