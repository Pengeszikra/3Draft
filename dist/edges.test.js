import test from 'node:test';
import assert from 'node:assert/strict';
import { edgeSharpness, partBounds, triangleEdges } from './edges.js';
import { buildVertices } from './gpu.js';
import { box } from './index.js';
test('a box: every edge is convex and right-angled (1); an L-shaped step has one concave crease (-1)', () => {
    const b = box();
    const s = edgeSharpness(b);
    for (let fi = 0; fi < 6; fi++)
        for (let k = 0; k < 4; k++)
            assert.ok(Math.abs(s(fi, k) - 1) < 1e-9, `${fi}:${k} ${s(fi, k)}`);
    // a floor in two halves and a wall standing on their joint: the wall's foot is a crease of both halves
    const P = [[0, 0, 0], [1, 0, 0], [1, 0, -2], [0, 0, -2], [2, 0, 0], [2, 0, -2], [1, 1, 0], [1, 1, -2]];
    const step = { positions: P, faces: [{ v: [1, 4, 5, 2] }, { v: [0, 1, 2, 3] }, { v: [1, 2, 7, 6] }] };
    const t = edgeSharpness(step);
    assert.ok(Math.abs(t(0, 3) + 1) < 1e-9, `the right half's edge (2 1): ${t(0, 3)}`);
    assert.ok(Math.abs(t(1, 1) + 1) < 1e-9, `the left half's edge (1 2): ${t(1, 1)}`);
    assert.equal(t(0, 0), 1, 'an open edge counts as convex');
});
test('the distances to the edges, in edge radii: exact at the corners, a diagonal is no edge', () => {
    const pts = [[0, 0, 0], [1, 0, 0], [1, 0, -1], [0, 0, -1]];
    const e = triangleEdges(pts, [0, 1, 2], () => 1, 0.5);
    // corner 0 is 1 / sqrt(2) from the edge (1 2)? no: the edge opposite corner 0 is (1, 2), the line x = 1: distance 1
    assert.ok(Math.abs(e[0][0] - 1 / 0.5) < 1e-9);
    assert.equal(e[0][1], 0);
    // the edge (2, 0) is the diagonal of the square: 0; (1 2) and (0 1) are real
    assert.deepEqual(e[0].slice(3), [1, 0, 1]);
});
test('buildVertices carries the shape only for a procedural that reads it', () => {
    const m = box({ color: '#ff0000' });
    for (const f of m.faces)
        f.mat = 'paint';
    const plain = buildVertices(m, { paint: { color: '#336699' } });
    assert.deepEqual([...plain.slice(18, 24)], [0, 0, 0, 0, 0, 0]);
    const worn = buildVertices(m, { paint: { color: '#336699', procedural: { kind: 'worn', edge: 0.1 } } });
    const sharp = worn.slice(21, 24);
    assert.ok([...sharp].filter((x) => Math.abs(x - 1) < 1e-6).length === 2, `two real edges, one diagonal: ${[...sharp]}`);
    assert.ok(worn[18] > 1, 'a corner far from its opposite edge (in radii)');
});
test('partBounds: each joined part gets its own box; a volume procedural carries it instead of the edges', () => {
    const a = box();
    const b = box();
    const m = { positions: [...a.positions, ...b.positions.map((p) => [p[0] + 5, p[1] * 2, p[2]])], faces: [...a.faces, ...b.faces.map((f) => ({ ...f, v: f.v.map((k) => k + a.positions.length) }))] };
    const pb = partBounds(m);
    const [ca, cb] = [pb(0), pb(6)];
    assert.deepEqual(pb(5), ca);
    assert.deepEqual(pb(11), cb);
    assert.ok(Math.abs(cb[0] - ca[0] - 5) < 1e-9 && Math.abs(cb[4] - 2 * ca[4]) < 1e-9, `${ca} / ${cb}`);
    for (const f of m.faces)
        f.mat = 'puff';
    const v = buildVertices(m, { puff: { color: '#ffffff', procedural: { kind: 'cloud' } } });
    assert.equal(v[14], 7, 'cloud is kind 7');
    assert.deepEqual([...v.slice(18, 24)].map((x) => +x.toFixed(5)), ca.map((x) => +x.toFixed(5)));
    assert.ok(v[11] < 1, 'a cloud is drawn with the see-through faces');
});
