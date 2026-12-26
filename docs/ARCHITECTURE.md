# Architecture

This document explains how the code is organised and why. For the signal processing see [AUDIO-ANALYSIS.md](AUDIO-ANALYSIS.md); for the geometry and export see [SCULPTING.md](SCULPTING.md).

## Principles

1. **Pure core, thin shell.** Everything that can be a pure function or a plain class over typed arrays is one: pitch detection, features, smoothing, the FFT, the sound-to-form mapping, geometry, the state machine, keyboard mapping, formatting, framing maths. The browser-specific shell (Web Audio graph, WebGL, DOM) is kept small and only wires the core together.
2. **Dependencies point downwards.** `app` knows about everything; `audio`, `sculpture`, `render` and `export` don't know about `app` or each other's internals; the pure modules import nothing from the browser.
3. **One source of truth for tunables.** `src/config.ts` holds every constant that shapes the result, each with a comment saying what it does and why it has that value.
4. **No allocation in the hot path.** Buffers and scratch objects are created once and reused.

## Layers

```mermaid
flowchart LR
  subgraph shell [Browser shell]
    main[main.ts]
    App[app/App.ts]
    Engine[audio/AudioEngine.ts]
    Demo[audio/DemoPerformer.ts]
    Offline[audio/OfflinePreview.ts]
    Stage[render/Stage.ts]
    Sculpture[sculpture/Sculpture.ts]
    Sparks[sculpture/Sparks.ts]
    Hud[ui/Hud.ts]
    Savers[export/savers.ts]
    Exporters[export/exporters.ts]
  end
  subgraph core [Pure core]
    state[app/state.ts]
    caps[app/capabilities.ts]
    errors[app/errors.ts]
    keys[app/keyboard.ts]
    fx[audio/FeatureExtractor.ts]
    pitch[audio/pitch.ts]
    features[audio/features.ts]
    smoothing[audio/smoothing.ts]
    fft[audio/fft.ts]
    music[audio/music.ts]
    score[audio/demoScore.ts]
    mapping[sculpture/mapping.ts]
    tube[sculpture/tube.ts]
    color[sculpture/color.ts]
    framing[render/framing.ts]
    print[export/printSpace.ts]
  end
  App --> state & caps & errors & keys
  App --> Engine & Stage & Sculpture & Sparks & Hud & Savers & Exporters & Offline
  Engine --> fx & Demo
  Offline --> fx & fft & Demo
  Demo --> score & music
  fx --> pitch & features & smoothing & music
  Sculpture --> mapping & tube & color
  Stage --> framing
  Exporters --> print & tube
```

## The frame loop

There is exactly one `requestAnimationFrame` loop, in `App.tick`:

```
tick(now)
  dt = clamp(now − last, 0, 0.1 s)          // a background tab can't cause a giant step
  if a session is running:
      frame = engine.read()                  // analyser → FeatureExtractor → AudioFrame
      handleFrame(frame, growing = phase is live)
  else if the intro is still growing:
      analyse the next few offline frames    // OfflinePreview
      handleFrame(...) for each
  sparks.update(dt)
  stage.follow(sculpture.height, sculpture.maxExtent, dt)   // keep it framed
  stage.render()

handleFrame(frame, growing)
  sculpture.feed(frame, growing)             // lays 0..n rings, uploads only new rows
  on a rising onset edge: sparks.burst(...)
  move the tip light to the growing edge and tint it
  update the HUD (bars every frame, text ≤ 12×/s)
  if the sculpture is full: dispatch "complete"
```

Doing analysis inside the render loop means features are always exactly as fresh as the frame that shows them, and pausing a background tab pauses everything consistently.

## Session state

`app/state.ts` is a pure reducer:

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> starting: start(source)
  starting --> live: started
  starting --> idle: start-failed
  live --> frozen: toggle-freeze
  frozen --> live: toggle-freeze
  live --> frozen: complete (finished)
  frozen --> live: new-sculpture
  live --> idle: stop
  frozen --> idle: stop
```

`muted` and `interfaceHidden` are independent flags on the same state object. The DOM is updated by one idempotent `App.render()` that reflects the state, so there is no scattered "show this, hide that" logic.

## Audio graph

```
                      ┌──────────────┐
 MediaStreamSource ──▶│              │──▶ AnalyserNode (fftSize 2048, smoothing 0)
 DemoPerformer     ──▶│  input gain  │
 AudioBufferSource ──▶│              │──▶ monitor gain ──▶ speakers
                      └──────────────┘        (0 for the microphone, to avoid feedback)
```

One `AudioContext` is created inside the first click (browsers require a user gesture) and reused for every later session. Switching source stops the old one and releases the microphone tracks, which turns off the browser's recording indicator.

## Saving files: ports and adapters

```ts
interface FileSaver {
  readonly formats: ReadonlySet<'png' | 'stl' | 'glb'>;
  save(filename: string, data: Blob): Promise<'saved' | 'declined'>;
}
```

- `createBrowserSaver()` clicks a temporary `<a download>` link. Offers all three formats.
- `createHostSaver()` delegates to a host-provided `downloads.save()` when the app runs inside a sandboxed host page that blocks page-initiated downloads. Offers the formats that host accepts (PNG and STL).
- `resolveSaver()` picks one at start-up; the export menu shows only the formats the chosen saver supports, and hides itself if saving is impossible.

The export code never branches on where it is running.

## GPU memory layout

`Sculpture` preallocates position, normal and colour buffers for `maxRings × segments` vertices (1,200 × 112) and a full index buffer once. Two meshes share those buffers:

- the **body**, drawn with a physically based material up to the current ring, and
- the **glow**, an additive, over-bright copy of just the newest ten rings, which the bloom pass turns into light at the growing edge.

`addUpdateRange` tells Three.js to upload only the rows that changed. Ranges accumulate until the next render, so several feeds between frames are all kept (clearing them early was a real bug found during testing: it left zeroed normals on the GPU, and the bloom pass spread the resulting NaN pixels across the whole frame).

## Error handling

- Capability problems are detected up front (`capabilities.ts`) and explained before anyone clicks.
- Every failure the user can act on is mapped to a title and a next step in `errors.ts`, keyed by the browser's `DOMException` name or our own `AudioStartError` code.
- The offline intro is decoration: if it fails, it fails quietly and the app works normally.
- A lost WebGL context shows a message instead of a frozen canvas.

## Testing strategy

- **Unit tests** for every pure module, using synthetic signals with known answers (`tests/signals.ts`).
- **Integration tests** for the analysis pipeline (signal → FFT → features) and for the `Sculpture` class (Three.js runs fine in Node without WebGL).
- **Geometry invariants** checked the way a slicer would.
- **jsdom tests** for the DOM-dependent bits: savers, capability reading, DOM helpers, exporters.
- **A manual and headless-browser pass** over the shell, which is excluded from coverage because it is glue around tested code.
