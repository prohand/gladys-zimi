# Zimi

Steuern Sie Ihre [Zimi](https://zimi.life/)-Geräte aus Gladys, **lokal**: Die Integration spricht über Ihr Heimnetz mit dem Zimi Cloud Connect, ohne Umweg über die Cloud. Zustandsänderungen (Wandschalter, Zimi-App, Gladys) erscheinen sofort.

## Voraussetzungen

- Ein **Zimi Cloud Connect**, bereits mit Ihren Geräten in der Zimi-App eingerichtet.
- Gladys im selben lokalen Netzwerk wie der Cloud Connect.
- Gladys 5.3 oder neuer.

Der Zimi Matter Connect wird nicht unterstützt.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store der externen Integrationen.
2. Suchen Sie **Zimi** und klicken Sie auf **Installieren**. Der Installationsbildschirm bittet darum, Gladys die Zimi-Suchanfrage in Ihrem Netzwerk senden zu lassen (UDP-Ports 5001 und 5002): Stimmen Sie zu, um den Cloud Connect automatisch zu finden.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

Öffnen Sie den Reiter **Konfiguration** der Integration:

- **IP-Adresse des Cloud Connect**: Leer lassen, um den Cloud Connect automatisch im Netzwerk zu finden. Wird er nicht gefunden (mehrere Netzwerke, VLAN…), geben Sie seine IP-Adresse ein: Ihr Router listet ihn unter den verbundenen Geräten. Reservieren Sie im Router eine feste IP-Adresse, damit sie sich nicht ändert.
- **Port**: Behalten Sie **5003**, den Port der lokalen API des Cloud Connect.

Speichern Sie: Die Integration verbindet sich und zeigt ihren Status. Zwei Schaltflächen helfen:

- **Netzwerk nach Cloud Connect durchsuchen** listet die Controller auf, die geantwortet haben, mit ihrer Adresse.
- **Verbindung testen** verbindet sofort und zeigt, wie viele Geräte gefunden wurden.

Öffnen Sie dann den Reiter **Erkennung** und fügen Sie die gewünschten Geräte hinzu.

## Unterstützte Geräte

| Zimi-Produkt             | Geräte in Gladys                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Light Dimmer Switch      | 1 Licht: Ein/Aus und Helligkeit                                                                                           |
| Multi Dimmer Switch      | 1 Licht (2 Tasten) oder 2 Lichter (4 Tasten): Ein/Aus und Helligkeit                                                      |
| Multi-Purpose Switch     | 1 bis 4 Schalter: Ein/Aus                                                                                                 |
| Power Point              | 2 Steckdosen: Ein/Aus                                                                                                     |
| Fan and Light Controller | 1 Ventilator (Ein/Aus, Stufe 1 bis 7) und 1 Schalter                                                                      |
| Blind Controller         | 1 Rollo: öffnen, schließen, stoppen, Position                                                                             |
| Garage Door Controller   | 1 Rollo (öffnen, schließen, Position) und seine Sensoren: Garagentemperatur und -feuchte, Außentemperatur, Sensorbatterie |

Ein generischer Schalter erscheint als Schalter, nicht als Licht: Wählen Sie seinen Raum und nutzen Sie ihn wie jeden anderen Schalter.

## Verwendung

Die Geräte funktionieren wie alle Gladys-Geräte: Dashboards, Szenen, Sprachassistent. Der Gerätename ist der Zimi-Name, gefolgt vom Zimi-Raum. Ein Gerät, das das Zimi-Netz verlässt (Stromausfall, Defekt), zeigt das Abzeichen „nicht erreichbar“.

## Szenen und Dashboards

**Auslöser**

- **Zimi-Gerät offline oder wieder online**: Ein Gerät hat das Zimi-Mesh-Netz verlassen oder ist zurückgekehrt. Filter nach Gerät und Status; die Szene erhält den Gerätenamen, seinen Zimi-Raum und den Status (`offline` / `online`).
- **Verbindung zum Cloud Connect verloren oder wiederhergestellt**: Gladys hat die Verbindung zum Cloud Connect verloren oder wiedererlangt. Die Szene erhält den Status (`disconnected` / `connected`) und die Adresse.

**Aktionen**

- **Eine Gruppe von Zimi-Geräten schalten**: Schaltet alle Lichter, Schalter oder Ventilatoren ein oder aus (Rollos und Garagentore: öffnen oder schließen), in einem Zimi-Raum oder überall. Gibt die Anzahl der geschalteten Geräte zurück.
- **Zimi-Dimmer langsam überblenden**: Der Dimmer gleitet selbst über die gewählte Dauer zur Helligkeit (Lichtwecker). Gibt die Zielhelligkeit zurück.
- **Zimi-Zustände aktualisieren**: Liest alle Zustände neu und gibt die Anzahl der Geräte und der Offline-Geräte zurück.

**Dashboard-Widget**

- **Zimi-Übersicht**: die Verbindung zum Cloud Connect, die Anzahl der Geräte, der eingeschalteten, der Offline-Geräte und der offenen Rollos, mit zwei Schaltflächen: **Alle Lichter aus** (mit Bestätigung) und **Aktualisieren**.

## Fehlerbehebung

- **„Der Cloud Connect hat die Verbindung abgelehnt“**: Der Cloud Connect begrenzt die Anzahl der Verbindungen innerhalb weniger Minuten. Warten Sie 5 Minuten und speichern Sie die Konfiguration erneut.
- **Cloud Connect nicht gefunden**: Geben Sie seine IP-Adresse von Hand ein.
- **Gerät in der Zimi-App umbenannt?** Gladys behält den Namen, den Sie vergeben haben: Benennen Sie es auch in Gladys um. Ein in der Zimi-App hinzugefügtes Gerät erscheint im Reiter Erkennung sobald sich die Integration neu mit dem Cloud Connect verbindet: andernfalls die Integration neu starten.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Gladys-Community-Forum](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-zimi/issues).
