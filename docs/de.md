# Divia Dijon

## Überblick

Diese Integration bringt **Divia** (DiviaMobilités), die Trams und Busse von Dijon Métropole, in Gladys. Sie liefert die **nächsten Abfahrten, in Echtzeit korrigiert, mit ihrer Verspätung**, an den Haltestellen deiner Wahl (drei im Formular, bis zu 10 weitere per Schaltfläche), gefiltert nach Linie und Richtung. Jede Haltestelle wird ein Gerät, das du auf einem Dashboard anzeigen und in Szenen nutzen kannst, und **ausgefallene Fahrten** werden gemeldet.

Die Daten stammen aus den **offiziellen Open Data von DiviaMobilités**, veröffentlicht auf `transport.data.gouv.fr` unter der Licence Ouverte 2.0 (Etalab): kein Konto, kein Schlüssel. Der **Fahrplan** (GTFS) wird einmal am Tag heruntergeladen, wenn er sich geändert hat, und von der Integration gespeichert. Die **Echtzeit** (GTFS-RT) des ganzen Netzes wird in **einer einzigen Anfrage für alle verfolgten Haltestellen** gelesen, standardmäßig jede Minute (alle 10 Minuten, solange keine Haltestelle in der nächsten halben Stunde etwas ankündigt, also nachts).

Eine Abfahrt wird **in Echtzeit verfolgt**, kurz bevor sie ihre Endhaltestelle verlässt: Ihre geschätzte Zeit und ihre Verspätung werden angegeben. Davor gilt der **Fahrplan**, markiert mit „(Fahrplan)“. Eine früher angekündigte Abfahrt gibt keine Verspätung.

Divia veröffentlicht **keine Verkehrsmeldungen** als Open Data (keine Meldung im GTFS-RT-Feed): Die Integration zeigt keine Verkehrslage der Linien.

Dies ist eine **Cloud**-Integration: Sie kontaktiert `www.data.gouv.fr` / `static.data.gouv.fr` (Fahrplan) und `proxy.transport.data.gouv.fr` (Echtzeit), die nationale Open-Data-Plattform für Verkehr. Sonst verlässt nichts dein Netzwerk.

## Voraussetzungen

- Gladys Assistant 5.3.0 oder neuer.
- Sonst nichts: Die Open Data von Divia brauchen weder Konto noch Schlüssel.

## Konfiguration

| Feld                | Was einzugeben ist                                                                                                |
| ------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Haltestelle 1, 2, 3 | Der Name der Haltestelle, wie er dort steht („Darcy“, „Foch Gare“), oder der Code eines Bahnsteigs („1462“).      |
| Linie               | Nur diese Linie: „T1“, „tram 2“, „L5“, „Corol“, „12“. Leer: alle Linien der Haltestelle.                          |
| Richtung            | Nur die Ziele, die diese Wörter enthalten: „Quetigny“, „Chenôve \| Valmy“. Leer: beide Richtungen.                |
| Lesen der Echtzeit  | Alle 30 Sekunden, jede Minute, alle 2 Minuten oder alle 5 Minuten.                                                |
| Sprache der Texte   | Namen der Geräte, Zusammenfassungen und Ausgaben der Szenen. Haltestellennamen und Ziele bleiben auf Französisch. |

Eine Haltestelle fasst die Bahnsteige eines Namens an einem Ort zusammen, Trams und Busse: „Darcy“ liefert beide Richtungen der Trams T1 und T2 und die Busse, die dort halten. Gibt es denselben Namen an zwei Orten, ergibt das zwei Haltestellen: Gib dann den Code eines ihrer Bahnsteige ein. Die Schaltfläche **Haltestelle suchen** liefert die Haltestellen mit einigen Wörtern, mit den Codes ihrer Bahnsteige und ihren Linien („Darcy [1084, 1441, 1462, 1494] → T1, T2, 18, 30, CITY“). Einige Wörter genügen, wenn nur eine Haltestelle sie enthält. **Verbindung testen** fragt den Fahrplan erneut ab und liest jede Haltestelle sofort.

Eine Linie wird geschrieben wie auf dem Fahrzeug: „T1“ und „T2“ für die Trams („tram 1“ oder „1“ gehen auch), „L3“ bis „L9“ für die Lianes („Liane 5“ geht auch), „CO“ für die Corol, „CITY“, „PL“, „LM“, „12“, „40“… Die Personalshuttles werden ausgelassen.

Mehr Haltestellen als die drei des Formulars (Zuhause, Arbeit, Schule…): **Haltestelle hinzufügen** nimmt dieselben drei Felder — Haltestelle, Linie, Richtung — und verfolgt bis zu 10 weitere Haltestellen. **Haltestellen auflisten** zeigt alle verfolgten Haltestellen, nummeriert; **Haltestelle entfernen** nimmt diese Nummer (oder den Namen). Die hinzugefügten Haltestellen werden in der Konfiguration von Gladys gespeichert und sind so in seinen Sicherungen enthalten.

## Verwendung

### Geräte

Lege im Tab **Entdecken** die gewünschten Geräte an. **Divia \<Haltestelle\>** liefert die nächste Abfahrt als Text („T1 → QUETIGNY Centre · 3 Min. (+2 Min. Verspätung)“), die Wartezeit der nächsten Abfahrt und der folgenden (Minuten) und die Verspätung der nächsten (Minuten, nur veröffentlicht, wenn sie in Echtzeit verfolgt wird; eine früher angekündigte Abfahrt zählt 0).

Nachts, ohne Abfahrt in den nächsten drei Stunden, zeigt das Gerät die erste Abfahrt am Morgen.

### Dashboard-Widget

![Das Widget der Divia-Abfahrten an Darcy und an mehreren Haltestellen (generierte Illustration, kein Screenshot)](https://raw.githubusercontent.com/William-De71/gladys-divia-dijon/main/docs/assets/widgets.de.png)

**Divia Abfahrten** zeigt die nächsten Abfahrten einer Haltestelle, kompakt. Eine Zeile pro Linie und Ziel, mit ihren nächsten Abfahrten hintereinander („2 · 17 Min.“). Eine ausgefallene Fahrt wird angezeigt („entfällt 19:16“) und färbt die Zeile orange, wie eine Verspätung ab 5 Minuten. Die Einstellung **Angezeigte Fahrten** legt die Zahl der Zeilen fest. Wähle eine verfolgte Haltestelle oder gib in den Widget-Einstellungen eine beliebige Haltestelle (und eine Linie) ein. Mit **Mehrere Haltestellen** zeigt ein Widget mehrere Haltestellengeräte: Die Geräte einer Haltestelle werden unter ihrem Namen zusammengefasst; bei verschiedenen Haltestellen beginnt jede mit einer eigenen Zeile.

### Szenen

Auslöser, einmal pro Änderung (das erste Lesen dient nur als Ausgangswert):

- **Divia: Abfahrt bald**: Eine Abfahrt an einer verfolgten Haltestelle fährt in 2, 3, 5, 10, 15 oder 20 Minuten, gezählt nach der Echtzeit-Schätzung.
- **Divia: Abfahrt entfällt**: Eine Fahrt der nächsten Stunde an einer verfolgten Haltestelle entfällt oder bedient die Haltestelle nicht.

Jeder liefert einen fertigen Satz, `{{triggerEvent.data.summary}}`, und seine Werte (Linie, Ziel, Uhrzeit, Verspätung…). Die Aktion **Divia: nächste Abfahrten** liefert dieselbe Art von Werten, für eine Nachricht oder eine Bedingung.

Beispiele:

- Wenn die Tram T1 Richtung Quetigny in 5 Minuten an Darcy abfährt → die Flurlampe grün schalten.
- Wenn eine Abfahrt deiner Haltestelle entfällt → die Zusammenfassung vor dem Losgehen an dein Telefon schicken.
- Jeden Werktag um 7:30 → die nächsten Abfahrten deiner Haltestelle lesen und vom Küchenlautsprecher ansagen lassen.

### Transport

Nur Cloud: Die Daten kommen aus dem Internet. Der Fahrplan einmal am Tag, die Echtzeit des ganzen Netzes in einer Anfrage.

## Fehlerbehebung

- **„Unbekannt oder mehrdeutig“**: Nutze **Haltestelle suchen** und kopiere den genauen Namen oder einen Bahnsteigcode (ein Name an zwei Orten braucht einen Bahnsteigcode); bei einer Linie ihren Namen wie auf dem Fahrzeug („T1“, „L5“, „12“).
- **„(Fahrplan)“ bei einer Abfahrt**: Die Fahrt wird noch nicht in Echtzeit verfolgt (sie hat ihre Endhaltestelle noch nicht verlassen), oder Divia verfolgt sie nicht; die Zeit ist die des Fahrplans.
- **Keine Abfahrt in der eingegebenen Richtung**: Die Ziele sind die auf den Fahrzeugen („QUETIGNY Centre“, „DIJON Gare“, „Monge Cité de la gastronomie“); leere die Richtung, um alle zu sehen.
- **Keine Verkehrslage der Linien**: Divia veröffentlicht keine Verkehrsmeldungen als Open Data; siehe divia.fr.
- **„Die Open Data von Divia antworten nicht“**: Die Integration versucht es bei jedem Lesen erneut; bis dahin kommen die Abfahrten aus dem gespeicherten Fahrplan.
- **Ein Problem melden**: Drücke **Diagnose**, kopiere dann die Zeilen, die mit „Divia diagnostic“ beginnen, aus dem Tab Protokolle in ein GitHub-Issue oder eine Antwort im Forum, mit den Versionen von Gladys und der Integration.
