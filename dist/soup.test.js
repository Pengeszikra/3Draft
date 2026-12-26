import test from 'node:test';
import assert from 'node:assert/strict';
import { box } from './index.js';
import { buildVertices, sceneLights } from './gpu.js';
import { createVolumeAtlas } from './volume.js';
import { createSoup, roomFor } from './soup.js';
const FLOATS = 24;
const palette = { glass: { color: '#88ccff', alpha: 0.4 }, wall: { color: '#aa8866' }, lamp: { color: '#ffcc88', emit: 1 }, leaves: { color: '#338833', procedural: { kind: 'foliage', scale: 0.25 } } };
const part = (x, mats) => {
    const m = box({ at: [x, 0, 0] });
    return { ...m, faces: m.faces.map((f, i) => ({ ...f, mat: mats[i % mats.length] })) };
};
const vertices = new WeakMap();
const verts = (m) => vertices.get(m) ?? (vertices.set(m, buildVertices(m, palette)), vertices.get(m));
/** A buffer that takes the changes as a renderer's does. */
const rig = () => {
    const soup = createSoup(FLOATS, createVolumeAtlas());
    let gpu = new Float32Array(0);
    return {
        soup,
        put(parts) {
            const c = soup.update(parts.map(verts), parts);
            assert.equal(c.from + c.data.length, c.length);
            const next = new Float32Array(c.length);
            next.set(gpu.subarray(0, c.from));
            next.set(c.data, c.from);
            gpu = next;
            return c;
        },
        state: () => ({ solid: [...gpu], ranges: soup.ranges, glass: soup.glass.map((t) => [t.c, [...t.src.subarray(t.at, t.at + 3 * FLOATS)]]) }),
    };
};
const fresh = (parts) => {
    const r = rig();
    r.put(parts);
    return r.state();
};
test('any row of changes leaves the same vertices, runs and glass as a fresh upload', () => {
    const kinds = [['wall'], ['glass'], ['wall', 'glass'], ['glass', 'wall', 'wall'], ['lamp'], ['leaves', 'wall']];
    let seed = 7;
    const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
    for (const withVolume of [false, true]) {
        const r = rig();
        let parts = [];
        for (let i = 0; i < 60; i++) {
            const next = part(i, kinds[rnd(withVolume ? 6 : 5)]);
            const op = rnd(5);
            if (op < 2 || !parts.length)
                parts = [...parts, next];
            else if (op === 2)
                parts = parts.map((m, k) => (k === (i * 7) % parts.length ? next : m));
            else if (op === 3)
                parts = parts.slice(0, -1);
            else
                parts = [...parts, next, part(-i - 1, kinds[rnd(5)])];
            r.put(parts);
            assert.deepEqual(r.state(), fresh(parts), `step ${i}`);
        }
    }
});
test('added parts upload only themselves', () => {
    const r = rig();
    const a = part(0, ['wall', 'glass']);
    const b = part(2, ['wall']);
    r.put([a]);
    const c = r.put([a, b]);
    assert.equal(c.from, verts(a).length / 2);
    assert.deepEqual([...c.data], [...verts(b)]);
    assert.equal(c.glass, false);
    assert.equal(r.put([a, b]).data.length, 0);
    assert.equal(r.put([b]).glass, true, 'the glass is gone');
});
test('the vertices of a part are never written to', () => {
    const a = part(0, ['leaves', 'glass']);
    const before = [...verts(a)];
    const atlas = createVolumeAtlas();
    assert.ok(createSoup(FLOATS, atlas).update([verts(a)], [a]).volume, 'the leaves have a volume');
    const r = rig();
    r.put([a]);
    r.put([a, part(1, ['leaves'])]);
    assert.deepEqual([...verts(a)], before);
});
test('a mesh without parts has no runs, and going over to parts starts anew', () => {
    const s = createSoup(FLOATS, createVolumeAtlas());
    const a = part(0, ['wall']);
    s.update([verts(a)]);
    assert.equal(s.ranges.length, 0);
    assert.equal(s.update([verts(a)], [a]).from, 0);
    assert.equal(s.ranges.length, 1);
});
test('a growing buffer grows by half, in whole vertices', () => {
    assert.equal(roomFor(100, 960, 96), 1440);
    assert.equal(roomFor(5000, 960, 96), 5000);
    assert.equal(roomFor(0, 96, 96) % 96, 0);
});
test('the glow lights of an unchanged scene are the same array, of a changed one new', () => {
    const parts = [part(0, ['lamp']), part(3, ['wall'])];
    const scene = { positions: [], faces: [] };
    const first = sceneLights(scene, parts, palette);
    assert.ok(first.length > 0);
    assert.equal(sceneLights(scene, parts, palette), first);
    assert.notEqual(sceneLights(scene, [...parts, part(9, ['lamp'])], palette).length, 0);
    assert.notDeepEqual([...sceneLights({ ...scene }, [...parts, part(9, ['lamp'])], palette)], [...first]);
});
