# Roadmap

The full roadmap for the next `.3draft` format and the motion features (streaming, several files and coordinate frames, unit systems, animation curves, splines, the AI cinematographer camera, particles) lives in Spider-Paint: **[ROADMAP.md](https://github.com/Pengeszikra/Spider-Paint/blob/master/ROADMAP.md)**.

## 3Draft's part

3Draft is the reference implementation of the format and the headless engine for everything in it. No UI belongs here.

- **Phase 0:** `FORMAT.md` (v2) and its JSON Schema live in this repo; they are the contract every port follows.
- **Phase 1:** the streaming JSON Lines reader (records with `t`: `head`, `mats`, `prot`, `mesh`, `inst`, `step`, `end`), the compact mesh (faces grouped by material), `unit` / `timeUnit`, v1 reading kept.
- **Phase 2:** `ref` records, unit conversion, anchors (cartesian → geographic → orbital), floating origin, depth layers generalising `far`, loading by screen size.
- **Phase 3:** the channel system (`target + property + curve`), easings, procedural curves, joints; splines (`polyline`, `catmull-rom`, `bezier`) with arc-length parametrisation, line display, sweep; SVG curve export.
- **Phase 4:** the camera solver: shots and moves compiled to curves, framing, occlusion, 180° rule, damping, scale-crossing moves; storyboard SVG frames.
- **Phase 5:** particle emitters, forces, over-life curves, seeded and fixed-step; freeze to instances.
- **Phase 7 (later):** physical material properties in `mats`, computed in SI.
