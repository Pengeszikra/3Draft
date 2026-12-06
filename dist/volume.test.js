import test from 'node:test';
import assert from 'node:assert/strict';
import { bakeBlock, createVolumeAtlas, hash3 } from './volume.js';
import { buildVertices } from './gpu.js';
const FLOATS = 24;
import { box } from './index.js';
test('hash3 is the shaders\' PCG hash: deterministic, 0..1, negative cells too', () => {
    const a = hash3(-3, 4, 7, 99);
    assert.equal(a, hash3(-3, 4, 7, 99));
    assert.ok(a >= 0 && a <= 1);
    assert.notEqual(a, hash3(-3, 4, 7, 100));
});
test('bakeBlock: a foliage crown fills cells only inside its ellipsoid, a cloud has density', () => {
    const b = bakeBlock(8, 6, 0.1, 0.5, [0, 0, 0], [1, 1, 1]);
    assert.deepEqual(b.dims, [23, 23, 23]);
    let full = 0;
    for (let z = 0; z < 23; z++)
        for (let y = 0; y < 23; y++)
            for (let x = 0; x < 23; x++) {
                if (!b.data[((z * 23 + y) * 23 + x) * 4])
                    continue;
                full++;
                const p = [x, y, z].map((k, a) => (b.origin[a] + k + 0.5) * 0.1);
                assert.ok(Math.hypot(...p) <= 1 + 1e-9, `${p}`);
            }
    assert.ok(full > 500, `${full} leaf cells`);
    const c = bakeBlock(7, 3, 0.2, 0.5, [5, 3, 0], [1.7, 0.85, 1.1]);
    assert.ok([...c.data].some((v, i) => i % 4 === 0 && v > 200), 'a dense middle');
});
test('the atlas: blocks stacked along z, the vertices rewritten to the block; the same part once', () => {
    const m = box({ size: [2, 2, 2] });
    for (const f of m.faces)
        f.mat = 'leaves';
    const v = buildVertices(m, { leaves: { color: '#4c7a32', procedural: { kind: 'foliage', scale: 0.25 } } });
    const atlas = createVolumeAtlas();
    atlas.begin();
    const all = new Float32Array([...v, ...v]);
    atlas.place(all, 0, all.length, FLOATS);
    const t = atlas.texture();
    assert.equal(t.d, all[21 + 2]);
    assert.deepEqual([...all.slice(18, 24)], [...all.slice(v.length + 18, v.length + 24)]);
    assert.equal(all[15], 0);
    assert.deepEqual([...all.slice(18, 21)], [-5, -5, -5]);
    assert.equal(t.data.length, t.w * t.h * t.d * 4);
});
test('solidCells: only the cells wholly inside the mesh (a box on the grid keeps all its cells, a wedge none outside it)', async () => {
    const { solidCells } = await import('./volume.js');
    const { triangulate } = await import('./triangulate.js');
    const soup = (m) => {
        const out = [];
        for (const f of m.faces) {
            const pts = f.v.map((k) => m.positions[k]);
            for (const t of triangulate(pts))
                for (const k of t)
                    out.push(...pts[k]);
        }
        return new Float32Array(out);
    };
    const b = box({ size: [2, 2, 2] });
    const solid = solidCells(soup(b), [-5, -5, -5], [10, 10, 10], 0.25);
    assert.equal(solid.reduce((n, x) => n + x, 0), 512);
    // a wedge: the box with its top-front edge cut away (y + z <= 1)
    const w = { positions: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], [-1, 1, -1], [1, 1, -1]], faces: [{ v: [0, 1, 2, 3] }, { v: [0, 4, 5, 1] }, { v: [3, 2, 5, 4] }, { v: [0, 3, 4] }, { v: [1, 5, 2] }] };
    const ws = solidCells(soup(w), [-5, -5, -5], [10, 10, 10], 0.25);
    let n = 0;
    for (let k = 0; k < 10; k++)
        for (let j = 0; j < 10; j++)
            for (let i = 0; i < 10; i++) {
                if (!ws[(k * 10 + j) * 10 + i])
                    continue;
                n++;
                const top = (-5 + j + 1) * 0.25, front = (-5 + k + 1) * 0.25; // the corner farthest out
                assert.ok(top + front <= 1e-9, `cell ${i},${j},${k} sticks out`);
                assert.ok(i >= 1 && i <= 8);
            }
    assert.ok(n > 200, `${n}`);
});
