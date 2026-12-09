# Zimi

Control your [Zimi](https://zimi.life/) devices from Gladys, **locally**: the integration talks to the Zimi Cloud Connect over your home network, without going through the cloud. State changes (wall switch, Zimi app, Gladys) show up instantly.

## Requirements

- A **Zimi Cloud Connect**, already set up with your devices in the Zimi app.
- Gladys on the same local network as the Cloud Connect.
- Gladys 5.3 or later.

The Zimi Matter Connect is not supported.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **Zimi** and click **Install**. The install screen asks to let Gladys broadcast the Zimi discovery request on your network (UDP ports 5001 and 5002): accept it to find the Cloud Connect automatically.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

Open the **Configuration** tab of the integration:

- **Cloud Connect IP address**: leave it empty to find the Cloud Connect automatically on your network. If it is not found (several networks, VLAN…), enter its IP address: your router lists it among the connected devices. Give it a fixed IP address in your router so it does not change.
- **Port**: keep **5003**, the port of the Cloud Connect local API.

Save: the integration connects and shows its status. Two buttons help:

- **Search the network for Cloud Connect** lists the controllers that answered, with their address.
- **Test the connection** connects now and tells how many devices were found.

Then open the **Discovery** tab and add the devices you want.

## Supported devices

| Zimi product             | Devices in Gladys                                                                                                       |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Light Dimmer Switch      | 1 light: on/off and brightness                                                                                          |
| Multi Dimmer Switch      | 1 light (2 buttons) or 2 lights (4 buttons): on/off and brightness                                                      |
| Multi-Purpose Switch     | 1 to 4 switches: on/off                                                                                                 |
| Power Point              | 2 outlets: on/off                                                                                                       |
| Fan and Light Controller | 1 fan (on/off, speed 1 to 7) and 1 switch                                                                               |
| Blind Controller         | 1 shutter: open, close, stop, position                                                                                  |
| Garage Door Controller   | 1 shutter (open, close, position) and its sensors: garage temperature and humidity, outside temperature, sensor battery |

A generic switch shows up as a switch, not a light: choose its room and use it like any other switch.

## Usage

The devices work like any other Gladys device: dashboards, scenes, voice assistant. The device name is the Zimi name followed by its Zimi room. A device that leaves the Zimi network (power cut, fault) shows an "unreachable" badge.

## Scenes and dashboards

**Triggers**

- **Zimi device offline or back online**: a device left the Zimi mesh network, or came back. Filter by device and by status; the scene gets the device name, its Zimi room and the status (`offline` / `online`).
- **Cloud Connect connection lost or restored**: Gladys lost the link to the Cloud Connect, or got it back. The scene gets the status (`disconnected` / `connected`) and the address.

**Actions**

- **Switch a group of Zimi devices**: turn every light, switch or fan on or off (blinds and garage doors: open or close), in one Zimi room or everywhere. Returns the number of devices commanded.
- **Fade a Zimi dimmer**: the dimmer slides by itself to the brightness over the chosen duration (a wake-up light). Returns the target brightness.
- **Refresh the Zimi states**: re-reads every state and returns the number of devices and of offline devices.

**Dashboard widget**

- **Zimi overview**: the Cloud Connect link, the number of devices, of devices on, offline and of open covers, with two buttons: **All lights off** (asks for confirmation) and **Refresh**.

## Troubleshooting

- **"The Cloud Connect refused the connection"**: the Cloud Connect limits the number of connections in a few minutes. Wait 5 minutes, then save the configuration again.
- **Cloud Connect not found**: enter its IP address by hand.
- **Renamed a device in the Zimi app?** Gladys keeps the name you gave it: rename it in Gladys too. A device added in the Zimi app shows up in the Discovery tab once the integration reconnects to the Cloud Connect: restart the integration if it does not.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-zimi/issues).
