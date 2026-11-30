import test from 'node:test';
import assert from 'node:assert/strict';
import { box, findCoplanar, fixCoplanar, validate } from './index.js';
const obj = (name, mesh) => ({ name, mesh });
// a 4 x 0.2 x 4 floor and a 1 x 0.2 x 3 orange strip whose top lies in the floor's top plane
const floor = () => obj('floor', box({ size: [4, 0.2, 4], color: '#808080' }));
const strip = () => obj('strip', box({ size: [1, 0.2, 3], at: [0, 0, 0], color: '#cc6c2d' }));
test('findCoplanar: a strip sunk into a floor fights on its top and bottom face', () => {
    const found = findCoplanar([floor(), strip()]);
    assert.equal(found.length, 2);
    for (const o of found) {
        assert.ok(Math.abs(o.area - 3) < 1e-9);
        assert.equal(o.sameLook, false);
    }
});
test('faces back to back (two boxes side by side) are not z-fighting', () => {
    const a = obj('a', box({ size: [1, 1, 1], at: [0, 0, 0], color: '#ff0000' }));
    const b = obj('b', box({ size: [1, 1, 1], at: [1, 0, 0], color: '#0000ff' }));
    assert.deepEqual(findCoplanar([a, b]), []);
});
test('fixCoplanar lifts the smaller face off the plane and keeps the solid closed', () => {
    const scene = [floor(), strip()];
    const r = fixCoplanar(scene, undefined, { lift: 0.01 });
    assert.equal(r.lifted.length, 2);
    assert.ok(r.lifted.every((f) => f.object === 1));
    assert.deepEqual(findCoplanar(r.objects).filter((o) => !o.sameLook), []);
    const ys = r.objects[1].mesh.positions.map((p) => p[1]);
    assert.ok(Math.abs(Math.max(...ys) - 0.11) < 1e-12 && Math.abs(Math.min(...ys) + 0.11) < 1e-12);
    assert.equal(validate(r.objects[1].mesh).closed, true);
    assert.equal(r.objects[0], scene[0]); // untouched object: the same object
    assert.equal(scene[1].mesh.positions[6][1], 0.1); // the input is not changed
});
test('the same opaque look is left alone, a doubled pane of glass is removed', () => {
    const palette = { glass: { color: '#477082', alpha: 0.3 } };
    const pane = (name) => obj(name, { positions: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], faces: [{ v: [0, 1, 2, 3], mat: 'glass' }] });
    const twin = [obj('a', box({ color: '#808080' })), obj('b', box({ color: '#808080' }))];
    const same = fixCoplanar(twin);
    assert.equal(same.lifted.length + same.removed.length, 0);
    assert.equal(same.left.length, 6);
    const glass = fixCoplanar([pane('p1'), pane('p2')], palette);
    assert.equal(glass.removed.length, 1);
    assert.equal(glass.objects[1].mesh.faces.length, 0);
    assert.deepEqual(findCoplanar(glass.objects, palette), []);
});
test('a point shared with a face that stays in the plane is split, so that face does not tilt', () => {
    // two quads side by side in one mesh sharing an edge, a third object (red) covers only the second
    const mesh = { positions: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [2, 0, 0], [2, 1, 0]], faces: [{ v: [0, 1, 2, 3], color: '#fff' }, { v: [1, 4, 5, 2], color: '#fff' }] };
    const big = obj('big', { positions: [[1.2, -1, 0], [3, -1, 0], [3, 2, 0], [1.2, 2, 0]], faces: [{ v: [0, 1, 2, 3], color: '#f00' }] });
    const r = fixCoplanar([obj('two', mesh), big], undefined, { lift: 0.01 });
    const m = r.objects[0].mesh;
    assert.ok(m.faces[0].v.every((k) => m.positions[k][2] === 0)); // the first quad stays flat
    assert.ok(m.faces[1].v.every((k) => Math.abs(m.positions[k][2] - 0.01) < 1e-12));
});
