# Sculpting and export

How an `AudioFrame` becomes surface, and how that surface becomes a file you can print.

## The ring tube

The sculpture is a stack of rings around the vertical axis. Ring _r_ has 112 vertices; vertex _v_ of ring _r_ is stored at index `r · 112 + v` in every attribute buffer. Around each ring the angle increases from +X towards +Z, and each quad between two rings is split into two triangles:

```
  c ──── d      ring r + 1
  │ ╲    │
  │   ╲  │      triangles (a, c, b) and (b, c, d) face outwards
  a ──── b      ring r
```

Rings are laid down at **30 per second of sound**, 0.0065 units apart, up to **1,200 rings** (40 seconds). Growth only happens while the loudness is above a gate of 0.06, so silence pauses the sculpture.

## From sound to a ring

`SculptMapper` (in `sculpture/mapping.ts`) turns each frame into a `RingSpec`. Its state advances by **sound time**, so the shape depends only on what was played.

| Field        | Driven by                                                         | Formula, roughly                                                |
| ------------ | ----------------------------------------------------------------- | --------------------------------------------------------------- |
| `radius`     | loudness, through its own envelope (70 ms attack, 350 ms release) | 0.12 + (1.05 − 0.12) · (1 − (1 − level)²)                       |
| `petals`     | brightness                                                        | 3 + 7 · brightness, fractional counts blend two cosines         |
| `petalDepth` | clarity and loudness                                              | 0.32 · (0.25 + 0.75 · clarity) · (0.4 + 0.6 · level)            |
| `bands`      | the 24-band spectrum, smoothed again at 150 ms                    | wrapped around the ring and mirrored                            |
| `grain`      | noisiness                                                         | 0.06 · noisiness                                                |
| `kick`       | onset                                                             | 0.08 · onset                                                    |
| `centerX/Z`  | pitch and loudness                                                | sways up to 0.55 units along a direction spinning at 0.08 rev/s |
| `twist`      | pitch                                                             | high notes wind the pattern one way, low notes the other        |
| `hue`        | pitch (circle of fifths), gliding over 120 ms                     |                                                                 |
| `saturation` | clarity and noisiness                                             | 0.1 + 0.85 · clarity · (1 − 0.7 · noisiness)                    |
| `lightness`  | loudness                                                          | 0.3 + 0.16 · level, plus a little on petal crests               |

Each vertex's distance from the ring centre is

```
r(θ) = radius · (1 + profile(θ − twist) · 0.32 + petal(θ − twist) · petalDepth / 2 + grain(θ, ring) · grain + kick)
```

clamped to at least 0.02, so the surface can never pass through its own axis and turn inside out.

### Smoothness at any frame rate

At 60 fps the app lays about one ring every other frame. On a slow machine one frame may need several. Instead of repeating the same ring (which prints terraces into the surface), `Sculpture.feed` interpolates every field from the last ring laid to this frame's target, taking hues the short way round the colour wheel. A test checks that 20 fps and 120 fps grow the same number of rings and that rings laid in one slow frame all differ.

### Normals

Recomputing normals for the whole mesh each frame would mean ~130,000 cross products. Instead, `computeRingNormals` computes the normal of each vertex of one ring from the direction around the ring and the direction up the tube (to the next ring). When a ring is added, only it and the ring below it change.

## Rendering

- `MeshPhysicalMaterial` with vertex colours, clearcoat and a little iridescence, lit by a procedural studio environment (`RoomEnvironment` through a PMREM), a warm key light, a cool rim light and a **point light that rides the growing edge** in the colour of the current note.
- The newest ten rings are drawn again with an additive, over-bright material; `UnrealBloomPass` turns that into a soft glow at the growing edge.
- `Sparks` keeps a pool of 1,500 points simulated on the CPU, emitted from the edge on attacks, with drag and a little gravity.
- The camera eases to keep the sculpture framed as it grows, in the part of the screen not covered by panels, until you zoom yourself.

## Export

### Closing the mesh

The live tube is open at both ends. `buildClosedMesh` copies the drawn rings and adds a centre vertex to each end with a triangle fan, so every edge is shared by exactly two triangles in opposite directions. That is what "watertight" or "manifold" means to a slicer, and it is tested directly, along with a positive signed volume (faces point outwards) that matches πr²h for a cylinder.

### STL (3D printing)

`toPrintSpace` converts to slicer conventions: **Z up, millimetres, centred on the plate, resting on it**. The axis change (x, y, z) → (x, −z, y) is a rotation of +90° about X, not a mirror, so triangle winding, and therefore "outside", is preserved. The model is scaled to **120 mm tall**. STL has no colour, so only the shape is written (binary STL, 50 bytes per triangle; a full sculpture is about 13 MB).

### GLB (colour)

Binary glTF 2.0 with vertex colours and a standard PBR material, written by Three.js's `GLTFExporter`. Opens in Blender, online glTF viewers and most 3D tools.

### PNG

The current view, captured by rendering a frame and calling `canvas.toBlob` in the same task (WebGL clears the drawing buffer once a frame is shown, so this avoids the cost of `preserveDrawingBuffer`).

### Where the file goes

See "Saving files" in [ARCHITECTURE.md](ARCHITECTURE.md): a normal page downloads it; a sandboxed host page hands it to the host's own download capability.
