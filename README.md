# Sound you can see

**[Open the live site](https://ahmed-elghazaly.github.io/sound-sculpture/)**

**Hum, sing or play, and watch your sound grow into a living 3D sculpture you can orbit, freeze, save and 3D-print.**

![The start screen, with a sculpture grown by the demo song](docs/images/hero.jpg)

Every moment of sound adds a ring to a growing form, the way a potter's wheel builds a vase. Loudness sets how wide it is, pitch sets its colour and how far it sways, timbre carves petals and grain into the surface, and every pluck or consonant throws off sparks. Silence pauses the growth, so the finished piece is a record of _what you played_, not of how long you waited.

It runs entirely in the browser. Nothing you play is uploaded or recorded.

|                                               |                                                      |
| --------------------------------------------- | ---------------------------------------------------- |
| ![Phone, start screen](docs/images/phone.jpg) | ![Phone, sculpting live](docs/images/phone-live.jpg) |

---

## Contents

- [Features](#features)
- [Quick start](#quick-start)
- [How it works, in one minute](#how-it-works-in-one-minute)
- [How sound becomes form](#how-sound-becomes-form)
- [Architecture](#architecture)
- [Tech stack and why](#tech-stack-and-why)
- [Project layout](#project-layout)
- [Scripts](#scripts)
- [Testing](#testing)
- [Browser support and graceful failure](#browser-support-and-graceful-failure)
- [Accessibility](#accessibility)
- [Performance](#performance)
- [Privacy](#privacy)
- [Design decisions](#design-decisions)
- [Limitations and ideas](#limitations-and-ideas)
- [Licence](#licence)

Deep dives live in [`docs/`](docs):
[Architecture](docs/ARCHITECTURE.md) ·
[Audio analysis](docs/AUDIO-ANALYSIS.md) ·
[Sculpting and export](docs/SCULPTING.md)

---

## Features

- **Three ways in:** your microphone, a built-in 30-second demo song, or any audio file (pick one or drag it onto the page).
- **Real analysis, not a canned animation:** pitch with the YIN algorithm, loudness, spectral centroid, flatness, 24-band spectrum and onset detection, all smoothed with frame-rate-independent time constants.
- **A sculpture that is already there:** the start screen grows a real sculpture by rendering the demo song silently offline and pushing it through the very same analysis pipeline.
- **A live readout:** note name, octave, cents-off-pitch needle, loudness, brightness, noisiness and a spectrum.
- **Freeze, resume, start again** at any time; orbit, zoom and auto-rotate.
- **Export** as a PNG picture, a **watertight STL sized for 3D printing** (120 mm tall, Z up, standing on the plate), or a **coloured GLB** for Blender and 3D viewers.
- **Keyboard shortcuts**, reduced-motion support, screen-reader labels, and a layout that works from phones to wide monitors.
- **Clear explanations when something can't work**: no microphone, permission declined, insecure page, embedded frame, no WebGL, unreadable file.

## Quick start

Requirements: Node.js 20.19 or newer (22 recommended, see `.nvmrc`).

```bash
npm install
npm run dev
```

Open the address Vite prints (usually <http://localhost:5173>). Browsers only allow the microphone on `https://` pages or `localhost`, so the dev server works out of the box.

To build and preview the production site:

```bash
npm run build
npm run preview
```

## How it works, in one minute

```
microphone / demo synth / file
        │
        ▼
 Web Audio AnalyserNode ──▶ FeatureExtractor ──▶ AudioFrame ──▶ SculptMapper ──▶ RingSpec
 (time + frequency data)    YIN pitch, RMS,       (all 0..1,      sound → form     radius, petals,
                            centroid, flatness,    smoothed)       art direction    colour, sway…
                            bands, flux                                                 │
                                                                                        ▼
                                                       Stage (Three.js) ◀── Sculpture ring buffer
                                                       bloom, orbit, lights      one new ring = one
                                                                                 slice uploaded to GPU
```

Once per animation frame the app reads the analyser, turns the raw buffers into a small set of normalised features, and, if the sound is above a silence gate, lays down new rings at a fixed rate of **30 rings per second of sound**. Each ring is 112 vertices around the vertical axis; consecutive rings are stitched into a tube. A full sculpture holds 1,200 rings, which is 40 seconds of sound.

## How sound becomes form

| Sound          | Measured as                                        | Becomes                                                                                                                              |
| -------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **Loudness**   | RMS level in dBFS, mapped from −62 to −8 dB        | Ring radius: swell a note and the form bulges, whisper and it narrows to a stem                                                      |
| **Pitch**      | YIN fundamental frequency, median-filtered         | Hue, arranged around the **circle of fifths**; higher notes also sway the form away from its axis and twist its flutes the other way |
| **Brightness** | Spectral centroid on a log scale (200 Hz to 6 kHz) | Petal count: a dark "oo" makes 3 soft lobes, a bright "ee" up to 10 fine flutes                                                      |
| **Spectrum**   | Energy in 24 log-spaced bands, 80 Hz to 8 kHz      | The fine profile of each ring, wrapped around it and mirrored for symmetry                                                           |
| **Noisiness**  | Spectral flatness                                  | Surface grain and a silvery, desaturated tone (breaths, whispers, "sss")                                                             |
| **Clarity**    | YIN periodicity                                    | Colour saturation: clear tones are vivid, noise is grey                                                                              |
| **Attacks**    | Positive spectral flux                             | A ridge in the surface and a burst of sparks                                                                                         |

Why the circle of fifths? Notes a fifth apart sound closely related, so giving them neighbouring hues means a melody in one key paints a harmonious band of colour, and a key change visibly shifts the palette. A plain chromatic colour wheel would put C and C♯, which clash, side by side.

The full reasoning, formulas and constants are in [docs/AUDIO-ANALYSIS.md](docs/AUDIO-ANALYSIS.md) and [docs/SCULPTING.md](docs/SCULPTING.md).

## Architecture

The code is split into layers that only depend downwards. The pure layers have no browser dependencies, which is what makes them fully unit-testable with synthetic signals.

```mermaid
flowchart TD
  main[main.ts: detect capabilities, boot] --> App
  App[app/App: composition root, events, frame loop] --> Engine[audio/AudioEngine: Web Audio graph]
  App --> Stage[render/Stage: Three.js scene, bloom, orbit]
  App --> Sculpture[sculpture/Sculpture: GPU ring buffer]
  App --> UI[ui/Hud, Toasts]
  App --> Export[export: STL, GLB, PNG, savers]
  App --> State[app/state: pure reducer]
  Engine --> Extractor[audio/FeatureExtractor]
  Extractor --> Pure1[pitch, features, smoothing, music, fft]
  Sculpture --> Mapper[sculpture/mapping: sound to form]
  Sculpture --> Tube[sculpture/tube: indices, normals, closed mesh]
  Export --> Tube
```

Key ideas:

- **One frame loop** pulls audio features, grows the sculpture and renders, so analysis and drawing never drift apart.
- **A pure state machine** (`app/state.ts`) owns the session lifecycle (idle, starting, live, frozen). Every control dispatches an intent; impossible states can't be reached.
- **Ports and adapters for saving files**: a `FileSaver` interface hides whether the app runs on a normal page (an `<a download>` click) or inside a sandboxed host that offers its own download capability.
- **Preallocated GPU buffers**: geometry for the whole 40-second sculpture is allocated once. Adding a ring writes one row and uploads only that slice, so the cost per frame is flat however big the sculpture gets.

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Tech stack and why

| Choice                                                         | Why                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TypeScript (strict)** with `noUncheckedIndexedAccess`        | Signal-processing code indexes typed arrays constantly; the compiler makes every out-of-range read explicit.                                                                                                                                         |
| **Web Audio API** (`AnalyserNode`)                             | Native, low-latency, runs on every modern browser. Analysis at the display rate (~60 Hz) is exactly what a visual needs, so an `AudioWorklet` would add threads and message passing for no visible gain (see [Design decisions](#design-decisions)). |
| **Three.js**                                                   | Mature, well-documented WebGL engine with the physically based materials, post-processing (bloom) and exporters (STL, glTF) this project needs, without writing a renderer from scratch.                                                             |
| **No UI framework**                                            | The interface is a dozen controls around a canvas. Plain TypeScript and semantic HTML keep the bundle small, start-up instant and the hot path free of virtual-DOM work.                                                                             |
| **Vite**                                                       | Fast dev server with hot reload, simple production builds, first-class TypeScript.                                                                                                                                                                   |
| **Vitest**                                                     | Same config and transforms as Vite, fast, with jsdom where DOM APIs are needed and V8 coverage.                                                                                                                                                      |
| **ESLint (typescript-eslint strict, type-checked) + Prettier** | Catches real bugs (floating promises, unnecessary conditions, unsafe `any`), and removes formatting from code review.                                                                                                                                |
| **Self-hosted font** (Sora via Fontsource)                     | No third-party font requests, works offline.                                                                                                                                                                                                         |

## Project layout

```
src/
  main.ts                 Entry: capability detection and boot
  config.ts               Every tunable constant, documented, in one place
  styles.css              Interface styles
  app/
    App.ts                Composition root, DOM wiring, frame loop
    state.ts              Pure session state machine
    capabilities.ts       WebGL / Web Audio / microphone detection
    errors.ts             Turns failures into plain-language messages
    keyboard.ts           Shortcut mapping
  audio/
    AudioEngine.ts        Web Audio graph for mic, demo and files
    FeatureExtractor.ts   Raw buffers → smoothed AudioFrame
    pitch.ts              YIN pitch detection
    features.ts           RMS, dB, centroid, flatness, flux, bands
    fft.ts                Radix-2 FFT, AnalyserNode-compatible spectrum
    smoothing.ts          Envelope follower, pitch stabiliser
    music.ts              Hz ↔ MIDI, note names, circle-of-fifths colour
    demoScore.ts          The demo song (original), as data
    DemoPerformer.ts      Web Audio synth that plays the score
    OfflinePreview.ts     Renders the demo offline for the intro sculpture
    types.ts              AudioFrame and SourceKind
  sculpture/
    mapping.ts            The art direction: AudioFrame → RingSpec
    tube.ts               Pure geometry: indices, normals, watertight mesh
    Sculpture.ts          Three.js ring buffer and growing-edge glow
    Sparks.ts             Particle bursts on attacks
    color.ts              HSL → RGB, sRGB → linear
  render/
    Stage.ts              Renderer, camera, lights, bloom, orbit, framing
    framing.ts            Camera distance maths
  export/
    exporters.ts          STL and GLB writers
    printSpace.ts         Y-up units → Z-up millimetres for slicers
    savers.ts             Where files go (browser download or host)
    filenames.ts          Timestamped names
  ui/
    Hud.ts, Toasts.ts, dom.ts, format.ts, content.ts
tests/                    Unit and integration tests, mirroring src/
docs/                     Deep-dive documentation and screenshots
```

## Scripts

| Command                           | What it does                                                                       |
| --------------------------------- | ---------------------------------------------------------------------------------- |
| `npm run dev`                     | Dev server with hot reload                                                         |
| `npm run build`                   | Type-check, then build the production site into `dist/`                            |
| `npm run build:artifact`          | Relative-path, unminified build into `dist-artifact/` for hosting under a sub-path |
| `npm run preview`                 | Serve the production build locally                                                 |
| `npm test`                        | Run the test suite once                                                            |
| `npm run test:watch`              | Tests in watch mode                                                                |
| `npm run coverage`                | Tests with a V8 coverage report and enforced thresholds                            |
| `npm run lint`                    | ESLint with type-aware rules                                                       |
| `npm run format` / `format:check` | Prettier                                                                           |
| `npm run check`                   | Everything CI runs: types, lint, formatting, tests with coverage                   |

## Testing

```bash
npm run check
```

The suite has **183 tests** and covers **over 99 % of lines** (and 100 % of functions) of the logic it targets (coverage thresholds are enforced in `vitest.config.ts`). Highlights:

- **Pitch detection** is checked against synthetic sines and harmonic-rich sawtooths from 82 Hz to 1.3 kHz at 44.1 and 48 kHz, to within 5 cents, and must not make octave errors.
- **The FFT** is checked against known transforms (impulse, bin-centred cosine) and Parseval's theorem, and the spectrum against `AnalyserNode`'s documented levels.
- **The whole analysis pipeline** is driven end to end with synthetic audio: a sung A3 must read as A3, noise must read as noisy and unpitched, an attack must spike the onset detector.
- **Geometry** is checked like a slicer would: the exported mesh must be watertight, every edge shared by exactly two triangles in opposite directions, and its signed volume positive and close to πr²h for a cylinder.
- **Behaviour** such as frame-rate independence (20 fps and 120 fps grow the same sculpture), the state machine's every transition, keyboard handling, error messages and file savers.

The thin browser glue (WebGL, Web Audio graph, DOM wiring) is excluded from coverage and was exercised by running the built app in headless Chromium: intro, help dialog, demo, the microphone path with Chromium's fake audio device, all three exports, and the phone layout, with no console errors.

## Browser support and graceful failure

Current Chrome, Edge, Firefox and Safari on desktop and mobile. The app needs WebGL and Web Audio, and the microphone additionally needs a secure page.

It checks what the browser can do before anything is clicked and explains problems in plain words instead of failing silently:

| Situation                                           | What you see                                               |
| --------------------------------------------------- | ---------------------------------------------------------- |
| No WebGL                                            | A full-screen explanation; nothing else starts             |
| No Web Audio                                        | A full-screen explanation                                  |
| Page on plain `http://`                             | The microphone button explains why, and points to the demo |
| Embedded in a frame that forbids the microphone     | Same, detected through the Permissions Policy API          |
| Permission declined, no microphone, microphone busy | A specific message for each, with what to do next          |
| A file that is too large or can't be decoded        | A specific message                                         |
| Graphics context lost                               | A message asking to reload                                 |

## Accessibility

- Every control is a real `<button>` or `<label>` with a visible focus ring and a 44 px minimum touch target.
- Keyboard shortcuts (listed in the help dialog and announced with `aria-keyshortcuts`): **Space** freeze or resume, **N** new sculpture, **M** mute, **S** save a picture, **H** hide the interface, **?** help, **Esc** close menus. They never fire while typing or with modifier keys, and Space still presses a focused button.
- Status messages use a polite live region; live readouts update text at most 12 times a second so screen readers are not flooded.
- `prefers-reduced-motion` turns off auto-rotation, the intro growth animation and interface transitions.
- The canvas has a role and label describing what it shows and how to move around it.

## Performance

- Analysis runs once per frame on preallocated typed arrays: no garbage is created in the hot path.
- Only new rings are uploaded to the GPU, and only the two newest rings' normals are recomputed, instead of ~130,000 normals every frame.
- When a slow frame has to lay down several rings at once, they are **interpolated** between the last ring and the new target, so a 20 fps laptop grows the same smooth surface as a 120 fps monitor.
- Device pixel ratio is capped at 2; bloom runs at reduced resolution inside Three.js's `UnrealBloomPass`.
- The offline intro analysis is spread across frames and finishes in about four seconds whatever the frame rate.

## Privacy

Audio is analysed in memory, frame by frame, and thrown away. Nothing is recorded, stored or sent anywhere. Saving a file is the only thing that writes data, and it only happens when you ask.

## Design decisions

**Rings in sound time, not wall-clock time.** The sculpture advances only while there is sound above the gate, and its internal sway and twist advance by sound time too. Two performances of the same melody, one with long pauses, produce the same sculpture. It makes the piece a portrait of the music rather than of the clock.

**YIN for pitch.** The loudest partial of a voice is often a harmonic, so picking the biggest FFT peak jumps octaves. YIN tracks perceived pitch and gives a confidence value for free, which also drives colour saturation.

**`AnalyserNode` instead of an `AudioWorklet`.** A worklet gives sample-accurate analysis on the audio thread, but the visual only changes once per display frame, so the extra thread, message passing and memory copying would buy nothing a viewer could see. The analyser's `smoothingTimeConstant` is set to 0 and every feature is smoothed explicitly with real time constants instead, which keeps behaviour identical at any frame rate.

**An AnalyserNode-compatible FFT in TypeScript.** It lets the intro sculpture and the test suite go through exactly the same feature code as the microphone, with the same numbers.

**Demo mode goes through the real pipeline.** The demo song is synthesised live with Web Audio and analysed like any other sound, so it is an honest demonstration, not a pre-baked animation.

**Interpolating rings in slow frames.** Without it, a frame that lays three rings at once would repeat the same ring three times and print visible terraces into the surface.

**Watertight export.** The live tube is open at both ends. Export adds a fan cap to each end so slicers see a closed, manifold solid, and converts to Z-up millimetres with a proper rotation (not a mirror) so the surface still faces outwards.

**One file per concern, constants in one place.** All tunables live in `src/config.ts` with comments, so the look can be adjusted without hunting for magic numbers.

## Limitations and ideas

- Pitch detection is monophonic: chords colour by their strongest periodicity.
- A sculpture holds 40 seconds of sound; after that it freezes and invites you to save or start again.
- STL carries shape only (the format has no colour); use GLB for colour.
- Ideas: share a sculpture as a link by encoding the analysed feature stream; replay a sculpture's growth as a video; record a voice memo alongside; AR viewing via USDZ.

## Licence

[MIT](LICENSE).
