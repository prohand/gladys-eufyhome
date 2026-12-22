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

- First version of the EufyHome integration, created from the Gladys JavaScript template.
- Local control of the EufyHome Lumos bulbs (T1011, T1012, T1013: on/off, brightness, color temperature, color) and smart plugs and switches (T1201, T1202, T1203, T1211: on/off), with the local protocol of Home Assistant's `eufy` integration.
- Devices read from the EufyHome account (optional, cached under `/data`) or typed in a manual list.
- Periodic reads (30 seconds by default) and an "unreachable" badge for a device that stops answering.
- Scene triggers: device offline, device back online, switched outside Gladys.
- Scene actions: flash a bulb, turn off all devices, refresh the devices.
- Dashboard widget "EufyHome overview" with refresh and all-off buttons.
- Configuration actions: check the devices, identify a bulb.
- Documentation in English, French, German and Spanish, and the integration cover.

### Changed

- SDK `@gladysassistant/integration-sdk` checked at its latest version (0.16.1).

### Removed

- The template's demo devices, weather provider, scene and widget examples.

[Unreleased]: https://github.com/prohand/gladys-eufyhome/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/prohand/gladys-eufyhome/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-eufyhome/releases/tag/v1.1.0
