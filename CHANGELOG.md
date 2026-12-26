# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-19

### Added

- Real-time sound sculpture from the microphone, a built-in demo song or an audio file.
- YIN pitch detection, loudness, spectral centroid, flatness, 24-band spectrum and onset detection, smoothed with frame-rate-independent time constants.
- Sound-to-form mapping: loudness to width, pitch to colour (circle of fifths), sway and twist, brightness to petals, spectrum to profile, noisiness to grain, attacks to ridges and sparks.
- An intro sculpture grown from the demo song, rendered offline through the same pipeline.
- Live readout of note, cents, loudness, brightness, noisiness and spectrum.
- Freeze, resume, new sculpture, mute, hide interface, keyboard shortcuts, help dialog.
- Export as PNG, watertight 3D-printable STL (120 mm, Z up) and coloured GLB.
- Capability detection and plain-language errors for every failure the user can act on.
- Responsive layout, reduced-motion support and screen-reader labels.
- 183 unit and integration tests with enforced coverage, strict type-aware linting, formatting and a CI workflow.
