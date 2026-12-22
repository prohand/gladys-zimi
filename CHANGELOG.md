# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-12-09

### Added

- First version of the Zimi integration, created from the Gladys JavaScript template.
- Local connection to the Zimi Cloud Connect (TCP API on port 5003, the protocol of
  the open-source `zcc-helper` library used by Home Assistant), with automatic
  reconnection and live state updates.
- Automatic discovery of the Cloud Connect on the local network (UDP broadcast
  relayed by Gladys), or a fixed IP address and port in the configuration.
- Devices: lights and dimmers (on/off, brightness), switches and power point outlets,
  fans (on/off, 7 speeds), blinds and garage doors (open, close, stop, position) with
  the garage door sensors (garage temperature and humidity, outside temperature,
  battery).
- Configuration buttons: search the network for Cloud Connect, test the connection.
- Scene triggers: Zimi device offline or back online, Cloud Connect connection lost or
  restored.
- Scene actions: switch a group of Zimi devices (by type and room), fade a Zimi dimmer
  over a duration, refresh the Zimi states.
- Dashboard widget "Zimi overview": Cloud Connect link, devices on and offline, open
  covers, "All lights off" and "Refresh" shortcuts.
- Manifest, messages and documentation in English, French, German and Spanish.

### Changed

- `@gladysassistant/integration-sdk` checked at its latest version (0.16.1).

### Removed

- The template examples: demo devices, Open-Meteo weather station, their actions, scene
  entries, widget, tests and documentation.

[Unreleased]: https://github.com/prohand/gladys-zimi/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/prohand/gladys-zimi/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-zimi/releases/tag/v1.1.0
