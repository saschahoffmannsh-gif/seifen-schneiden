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
