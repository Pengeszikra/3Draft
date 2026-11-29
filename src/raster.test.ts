import test from 'node:test';
import assert from 'node:assert/strict';
import { createRaster, rasterJs, rasterOrder } from './index.js';
import type { ScreenTri, RasterImage } from './index.js';
// @ts-ignore: a plain .mjs script outside src/
import { assembleKernel, findCore, render, KERNELS } from '../scripts/build-kernel.mjs';
import { RASTER_BYTES } from './raster-bytes.js';

const rng = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

const same = (a: RasterImage, b: RasterImage, what: string) => {
  assert.deepEqual(a.rgb, b.rgb, `${what}: rgb`);
  assert.deepEqual(a.set, b.set, `${what}: set`);
  assert.deepEqual(a.ids, b.ids, `${what}: ids`);
  assert.deepEqual(new Uint32Array(a.depth.buffer), new Uint32Array(b.depth.buffer), `${what}: depth bits`);
};

test('the kernel draws exactly what rasterJs draws', () => {
  const raster = createRaster();
  assert.equal(raster.kind, 'wasm');
  const r = rng(11);
  for (let round = 0; round < 40; round++) {
    const width = 20 + Math.floor(r() * 140), height = 10 + Math.floor(r() * 90);
    const tris: ScreenTri[] = [];
    const n = 1 + Math.floor(r() * 120);
    for (let i = 0; i < n; i++) {
      const cx = r() * width * 1.4 - width * 0.2, cy = r() * height * 1.4 - height * 0.2, s = 2 + r() * 40;
      const corner = (): [number, number, number] => [cx + (r() - 0.5) * s, cy + (r() - 0.5) * s, 1 + r() * 9];
      tris.push({
        a: corner(), b: corner(), c: corner(),
        color: [Math.floor(r() * 256), Math.floor(r() * 256), Math.floor(r() * 256)],
        alpha: r() < 0.3 ? r() : 1,
        id: i,
      });
    }
    if (round % 5 === 0) tris.push({ a: [1, 1, 1], b: [1, 1, 1], c: [5, 5, 1], color: [9, 9, 9], id: 999 }); // degenerate
    const background: [number, number, number] = round % 2 ? [0, 0, 0] : [30, 40, 50];
    same(raster.draw(tris, { width, height, background }), rasterJs(tris, { width, height, background }), `round ${round}`);
  }
});

test('glass: a transparent face blends over the opaque one behind it, whatever order they come in', () => {
  const raster = createRaster();
  const red: ScreenTri = { a: [0, 0, 5], b: [10, 0, 5], c: [0, 10, 5], color: [255, 0, 0], id: 1 };
  const glass: ScreenTri = { a: [0, 0, 2], b: [10, 0, 2], c: [0, 10, 2], color: [0, 0, 255], alpha: 0.5, id: 2 };
  for (const tris of [[red, glass], [glass, red]]) {
    const img = raster.draw(tris, { width: 10, height: 10 });
    const k = 2 * 10 + 2;
    assert.deepEqual([...img.rgb.slice(k * 3, k * 3 + 3)], [127, 0, 128]); // (255 * 127 + 127) / 255, (255 * 128 + 127) / 255
    assert.equal(img.ids[k], 2, 'the glass is seen first');
    assert.equal(img.depth[k], 5, 'the glass does not write the depth');
  }
  // glass behind an opaque face is hidden
  const behind = { ...glass, a: [0, 0, 9], b: [10, 0, 9], c: [0, 10, 9] } as ScreenTri;
  const img = raster.draw([behind, red], { width: 10, height: 10 });
  assert.deepEqual([...img.rgb.slice(66, 69)], [255, 0, 0]);
  assert.equal(img.ids[22], 1);
  // over nothing: blended over the background
  const alone = raster.draw([glass], { width: 10, height: 10, background: [255, 255, 255] });
  assert.deepEqual([...alone.rgb.slice(66, 69)], [127, 127, 255]); // (255 * 127 + 127) / 255 = 127
});

test('two glasses: the far one first', () => {
  const near: ScreenTri = { a: [0, 0, 1], b: [8, 0, 1], c: [0, 8, 1], color: [0, 255, 0], alpha: 0.5, id: 1 };
  const far: ScreenTri = { a: [0, 0, 3], b: [8, 0, 3], c: [0, 8, 3], color: [255, 0, 0], alpha: 0.5, id: 2 };
  assert.deepEqual(rasterOrder([near, far]).map((t) => t.id), [2, 1]);
  const img = createRaster().draw([near, far], { width: 8, height: 8 });
  // red over black: 128 0 0; green over that: (0 + 128 * 127 + 127) / 255 = 64, (255 * 128 + 127) / 255 = 128
  assert.deepEqual([...img.rgb.slice(0, 3)], [64, 128, 0]);
});

test('the raster kernel bytes are what the HEXAW source assembles to', { skip: findCore() ? false : 'hexaw-core.js not found' }, async () => {
  const k = KERNELS.find((x) => x.source === 'raster.hexaw');
  assert.equal(render(await assembleKernel('raster.hexaw'), k).includes(RASTER_BYTES), true, 'run `node scripts/build-kernel.mjs`');
});
