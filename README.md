# 3Draft

**A minimalist, AI first 3D engine.** A model is plain JSON (points, faces, a palette), so a person, a program and an LLM read and write the same thing. 3Draft draws it as deterministic SVG, with WebGPU or with WebGL2, picks and edits it, cuts it with booleans and moves humanoids, with **no dependencies**. The hot loops are in [HEXAW](https://github.com/Pengeszikra/hexaw) and run as tiny embedded WebAssembly.

Where it runs: [Spider Paint](https://spider-paint.vercel.app/) (the viewer and workshop), [spi3der](https://github.com/Pengeszikra/spi3der) (3D for AI chats over MCP) and **[Fifth Percent](https://github.com/Pengeszikra/five-percent)**, my entry in the [Meta VR Start Developer Competition 2026](https://start-developer-competition-26.devpost.com/) on Devpost: fly the LARK-4 lander among real catalogue stars on a Meta Quest 3 with bare hands. The models live in [3draft-models](https://github.com/Pengeszikra/3draft-models). [hexawer](https://github.com/Pengeszikra/hexawer) turns the same HEXAW kernels into Rust for the native ports.

```sh
npm install 3draft
```

```js
import { box, merge, renderView, orbit, createGpu } from '3draft';

const table = merge(
  box({ size: [2, 0.15, 1.2], at: [0, 0.925, 0], color: '#c8a27a' }),
  box({ size: [0.15, 0.85, 0.15], at: [-0.85, 0.425, -0.45], color: '#8a6a4a' }),
);
const svg = renderView(table, 'persp', { occlude: true }); // text: an LLM can read the picture
const gpu = await createGpu(canvas);                         // WebGPU: the same camera, the same pixels
gpu.render(table, orbit({ yaw: -0.6, pitch: 0.45 }), { size: 600 });
```

![table sheet](examples/out/table.sheet.svg)

## What is inside

- **The model:** `{ positions: [[x, y, z]], faces: [{ v: [i, j, k, l], color, mat }] }`. Y is up, faces are counter-clockwise from outside, planar and convex. A scene is a list of `{ id, name, mesh }`.
- **Rendering:** SVG (deterministic, every polygon tagged with its face), WebGPU (materials, real transparency, tone mapping, instancing, skinning, ray-traced planets, logarithmic depth for planet-to-galaxy scenes, reversed float depth against z-fighting) and a WebGL2 fallback. The shaders are plain `.wgsl` files in `shaders/`.
- **Materials:** a palette of `{ color, metal, rough, alpha, emit, soft }`; a face names its entry.
- **Editing:** ray picking, booleans on BSP trees, extrude, bevel, lathe, saw, solid text, drawing on a mesh, joints (hinge, rail, spring).
- **Checks in words:** `validate` (open shell, inside-out, non-planar), `health`, `findCoplanar` / `fixCoplanar` (z-fighting faces, found and repaired).
- **Humanoids:** a skeleton and weights read off the shape, ready poses, walking and running, bent on the GPU.
- **HEXAW kernels:** picking (569 bytes of wasm, 12× faster than the TypeScript) and a rasterizer with transparency (906 bytes) for terminal views.
- **For an LLM:** an MCP server (`mcp/server.js`, stdio) with scene tools (add, transform, place on a surface, sense, boolean, render, inspect) that also drives the open viewer.

The full API with examples: **[ENGINE.md](ENGINE.md)**. The viewer app (`npm run app`) and its keys: **[APP.md](APP.md)**.

## Develop

The source is TypeScript with the F# style pipeline operator `value |> fn` ([why](https://dev.to/pengeszikra/pipeline-operator-great-again-1cbn)). The build rewrites the pipes and commits `dist/`, so a clone runs without a build.

```sh
npm test             # build, then every test
npm run app          # the viewer: http://localhost:5173/app/
npm run kernel       # assemble the HEXAW kernels again
npm run bump         # the next date based version: YY.MM.DD.NNN, published as YY.M.DNNN
```

Edit `src/*.ts` and `shaders/*.wgsl`, never `dist/`. Publish with `npm run release`, never a bare `npm publish`.

## Tüskék és Gyökerek

3Draft is made in [Tüskék és Gyökerek](https://tuskek-es-gyokerek.vercel.app/?lang=en), an independent software workshop: 3Draft, HEXAW, Spider Paint, Five Percent and spi3der. Fewer dependencies, more room to create.

<p align="center">
  <a href="https://tuskek-gyokerek.petervivo.chatgpt.site/">
    <img src="https://raw.githubusercontent.com/Pengeszikra/spi3derr/main/assets/tgy-logo.webp" alt="Tüskék és Gyökerek" width="220">
  </a>
</p>

## License

[MIT](LICENSE) © 2026 Vívó Péter

## Content responsibility

**We provide the tools. You create the worlds. You are responsible for what you create.**
(*Mi biztosítjuk az eszközöket. Te teremted a világokat. Te felelsz azért, amit létrehozol.*)

This is a general-purpose 3D creation tool for people and AI agents; the content made with it is its makers' responsibility, not endorsed by the developers. Full text: [DISCLAIMER.md](DISCLAIMER.md) · [magyarul: DISCLAIMER.hu.md](DISCLAIMER.hu.md). It does not change the [LICENSE](LICENSE).


### Content disclaimer — keep it consistent

`DISCLAIMER.md` (English) and `DISCLAIMER.hu.md` (Hungarian) hold the user- and AI-generated content disclaimer, word for word the same in every repository of the 3Draft / Spider family (Spider-Paint, spi3der, spi3derr, spi3desker, 3Draft, 3Drraft, spider-diorama, the Tüskék és Gyökerek site). Change the wording in all of them at once, never in one alone; do not touch the LICENSE for it. Keep both files in the published package (npm `files`, Cargo `include`), the README's "Content responsibility" section and, where the program has commands, `/legal [en|hu]` (it shows the files through the existing help). No startup popups or recurring confirmations.
