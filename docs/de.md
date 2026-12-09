# EufyHome

Steuern Sie Ihre EufyHome (Anker) Lumos-Lampen und smarten Steckdosen aus Gladys, **in Ihrem lokalen Netz**: an/aus, Helligkeit, Farbtemperatur und Farbe. Dieselben Geräte wie die `eufy`-Integration von Home Assistant, mit demselben lokalen Protokoll.

## Unterstützte Geräte

| Modell | Gerät                           | Funktionen in Gladys                      |
| ------ | ------------------------------- | ----------------------------------------- |
| T1011  | Lumos weiße Lampe               | An/aus, Helligkeit                        |
| T1012  | Lumos Lampe, einstellbares Weiß | An/aus, Helligkeit, Farbtemperatur        |
| T1013  | Lumos Farblampe                 | An/aus, Helligkeit, Farbtemperatur, Farbe |
| T1201  | Smarte Steckdose                | An/aus                                    |
| T1202  | Smarte Steckdose mini           | An/aus                                    |
| T1203  | Smarte Steckdose                | An/aus                                    |
| T1211  | Smarter Lichtschalter           | An/aus                                    |

Neuere Eufy-Geräte, die nur über die Cloud funktionieren (und Eufy-Security-Kameras), werden nicht unterstützt.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store der externen Integrationen.
2. Suchen Sie **EufyHome** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

Jedes Gerät wird direkt in Ihrem Netz (TCP-Port 55556) mit seinem **lokalen Code** gesteuert, einem gerätespezifischen Zugangstoken, das die EufyHome-App nicht anzeigt. Zwei Wege, ihn der Integration zu geben, auch kombiniert:

- **EufyHome-Konto** (am einfachsten): Geben Sie E-Mail und Passwort Ihrer EufyHome-App ein. Die Integration liest einmal die Liste Ihrer Geräte (Name, Modell, IP-Adresse, lokaler Code) und speichert sie unter `/data`, damit sie auch bei ausgefallener Eufy-Cloud weiter funktioniert. Lampen und Steckdosen werden nie über die Cloud gesteuert.
- **Manuelle Geräteliste**: ein Eintrag pro Gerät, Einträge getrennt durch `;`, in der Form `Modell,IP-Adresse,lokaler Code,Name`. Beispiel: `T1013,192.168.1.20,0123456789abcdef,Wohnzimmer;T1201,192.168.1.30,fedcba9876543210,Kaffeemaschine`. Ein manueller Eintrag hat Vorrang vor dem Konto-Eintrag desselben Geräts (praktisch, um eine Adresse zu erzwingen).

Danach:

1. Vergeben Sie Ihren Geräten im Router eine **feste IP-Adresse** (DHCP-Reservierung): Die Integration erreicht sie über ihre Adresse.
2. Speichern Sie die Konfiguration und nutzen Sie **Geräte prüfen**: Die Meldung zeigt, wie viele Geräte geantwortet haben.
3. Öffnen Sie den Reiter **Entdecken** und fügen Sie Ihre Geräte hinzu.

Das **Aktualisierungsintervall** (standardmäßig 30 Sekunden) legt fest, wie oft jedes Gerät gelesen wird, um Änderungen aus der EufyHome-App oder per Wandschalter zu verfolgen.

## Verwendung

Die Lampen erscheinen als Lichter (an/aus, Helligkeitsregler, Farbtemperatur und Farbwähler je nach Modell), die Steckdosen als Schalter. Ein Gerät, das nicht mehr antwortet, wird auf seiner Karte als **nicht erreichbar** angezeigt.

**Lampe identifizieren** (Reiter Konfiguration) lässt die gewählte Lampe dreimal blinken und stellt sie danach wieder her.

## Szenen und Dashboards

### Szenen-Auslöser

- **EufyHome-Gerät offline**: Eine Lampe oder Steckdose antwortet nicht mehr im lokalen Netz (ausgesteckt, WLAN weg, Stromausfall). Filter: das Gerät. Variablen: `device_name`, `address`.
- **EufyHome-Gerät wieder online**: Das Gerät antwortet wieder. Gleicher Filter und gleiche Variablen.
- **Außerhalb von Gladys geschaltet**: Eine Lampe oder Steckdose wurde über die EufyHome-App, einen Sprachassistenten oder einen Wandschalter ein- oder ausgeschaltet, nicht über Gladys. Filter: das Gerät, der neue Zustand (an/aus). Variablen: `device_name`, `power` (`on` oder `off`).

Diese Ereignisse werden beim regelmäßigen Lesen erkannt: Sie kommen innerhalb des Aktualisierungsintervalls an.

### Szenen-Aktionen

- **EufyHome-Lampe blinken lassen**: optischer Alarm. Lässt eine Lampe 1- bis 5-mal blinken, bei der T1013 farbig (rot, orange, grün, blau, lila, weiß oder ihre aktuelle Farbe), und stellt sie danach wieder her. Ausgabe: `flashed` (falsch bei einer Steckdose).
- **Alle EufyHome-Geräte ausschalten**: alle Geräte, nur die Lampen oder nur die Steckdosen. Ausgaben: `turned_off`, `failed` (Geräte ohne Antwort).
- **EufyHome-Geräte aktualisieren**: liest sofort alle Geräte. Ausgaben: `reachable`, `unreachable`.

Eine einzelne Lampe einschalten, ihre Helligkeit oder Farbe ändern geht mit der Standard-Aktion „Gerät steuern“ von Gladys.

### Dashboard-Widget

**EufyHome-Übersicht**: Anzahl eingeschalteter Lampen, Anzahl erreichbarer Geräte, Zustand jedes Geräts (an mit Helligkeit, aus, nicht erreichbar) und zwei Schaltflächen: **Aktualisieren** und **Alle Lampen aus** (mit Bestätigung).

## Fehlerbehebung

- **Kein Gerät**: Konto oder manuelle Liste ausfüllen, dann auf **Geräte prüfen** klicken.
- **EufyHome-Konto nicht lesbar**: E-Mail und Passwort der App prüfen. Bereits gelesene Geräte bleiben nutzbar.
- **Gerät nicht erreichbar**: Prüfen Sie, ob es Strom hat und im selben Netz wie Gladys ist und ob sich seine IP-Adresse geändert hat (im Router festlegen, dann erneut suchen).
- **Ungültige manuelle Einträge**: Die Meldung nennt ihre Position in der Liste; Modell, Adresse und Code prüfen.

## Datenschutz

Das Kontopasswort und die lokalen Codes werden nie protokolliert. Die lokalen Codes bleiben in der Integration: Gladys speichert nur einen Fingerabdruck davon als Gerätekennung.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Forum der Gladys-Community](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-eufyhome/issues).
