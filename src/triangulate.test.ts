import test from 'node:test';
import assert from 'node:assert/strict';
import { box, triangulate, buildVertices, pick, makeCamera, project, faceNormal } from './index.js';
import type { Vec3, Mesh } from './index.js';

const area = (p: Vec3[], t: number[]) => {
  const n = faceNormal([p[t[0]], p[t[1]], p[t[2]]]);
  return Math.hypot(...n) / 2;
};
const signed = (p: Vec3[], t: number[], axis = 1) => {
  const [a, b, c] = t.map((i) => p[i]);
  const n = faceNormal([a, b, c]);
  return n[axis] / 2;
};
// a V seen from above (x, z), counter-clockwise from +y: the notch is between the arms
const V: Vec3[] = [[0, 0, 0], [1, 0, 0], [2, 0, 3], [3, 0, 3], [2, 0, 0], [1, 0, 3]].map(([x, y, z]) => [x, y, z] as Vec3);
const L: Vec3[] = [[0, 0, 0], [3, 0, 0], [3, 0, 1], [1, 0, 1], [1, 0, 3], [0, 0, 3]];

test('a convex polygon is a plain fan', () => {
  const sq: Vec3[] = [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]];
  assert.deepEqual(triangulate(sq), [[0, 1, 2], [0, 2, 3]]);
});

test('an L is cut into triangles that cover exactly its area, none outside', () => {
  const tris = triangulate(L);
  assert.equal(tris.length, L.length - 2);
  const total = tris.reduce((t, tri) => t + signed(L, tri), 0);
  const whole = faceNormal(L)[1] / 2;
  assert.ok(Math.abs(total - whole) < 1e-9, 'the pieces add up to the polygon');
  assert.ok(tris.every((t) => signed(L, t) * whole > 0), 'every triangle has the polygon winding (a fan from corner 0 would flip some)');
  assert.ok(Math.abs(whole) - 5 < 1e-9, 'L is 3 + 2 square units');
});

test('a reflex corner: no triangle covers the notch of the V', () => {
  const ring: Vec3[] = [[0, 0, 0], [1, 0, 0], [1.5, 0, 2], [2, 0, 0], [3, 0, 0], [1.5, 0, 4]]; // a thin crown with a notch
  const tris = triangulate(ring);
  const whole = faceNormal(ring)[1] / 2;
  const total = tris.reduce((t, tri) => t + signed(ring, tri), 0);
  assert.ok(Math.abs(total - whole) < 1e-9);
  assert.ok(tris.every((t) => signed(ring, t) * whole > 0));
});

test('buildVertices and pick use the clipped triangles of a concave face', () => {
  const mesh = { positions: L, faces: [{ v: [5, 4, 3, 2, 1, 0], color: '#aaaaaa' }] } as Mesh; // facing up
  const verts = buildVertices(mesh);
  assert.equal(verts.length / 24, (L.length - 2) * 3);
  const cam = makeCamera('top', mesh, 400);
  const at = (p: Vec3) => {
    const s = project(cam, p);
    return pick(mesh, cam, s.x, s.y, { cull: false });
  };
  assert.equal(at([2.5, 0, 2.5]), null, 'the empty corner of the L bounding box is not part of the face');
  assert.ok(at([0.5, 0, 2.5]), 'a point inside the arm is');
  assert.ok(at([2.5, 0, 0.5]), 'a point inside the foot is');
});

test('outlineOf follows the lines round an L (angle order would knot it) and through a junction', async () => {
  const { outlineOf } = await import('./index.js');
  const ring = L; // 6 points, the lines are the outline
  const lines = ring.map((_, i) => [i, (i + 1) % ring.length] as [number, number]);
  // shuffled order of the selection: the walk does not depend on it
  const out = outlineOf(ring, lines, [3, 0, 5, 1, 4, 2])!;
  assert.equal(out.length, 6);
  const cyc = out.join();
  assert.ok(cyc === '0,1,2,3,4,5' || cyc === '0,5,4,3,2,1' || [...out, ...out].join().includes('0,1,2,3,4,5') || [...out, ...out].join().includes('5,4,3,2,1,0'), `a walk round the outline, got ${cyc}`);
  // a bridge line across the L's corner (a junction): the walk must stay on the outline, the straightest way on
  const withBridge = [...lines, [2, 5] as [number, number]];
  const out2 = outlineOf(ring, withBridge, [0, 1, 2, 3, 4, 5])!;
  assert.ok(out2 && out2.length >= 3);
  assert.equal(outlineOf(ring, [[0, 1], [1, 2]], [0, 1, 2]), null, 'an open chain is no outline');
});

test('buildEdges lists every edge of the faces once', async () => {
  const { buildEdges } = await import('./index.js');
  const cube = box({ size: [1, 1, 1] });
  assert.equal(buildEdges(cube).length / 6, 12, 'a cube has 12 edges');
});

test('buildMarks: one instance per segment, a lone point is a zero-length segment, colour and opacity become rgba', async () => {
  const { buildMarks, MARK_FLOATS } = await import('./gpu.js');
  const out = buildMarks([
    { color: '#ff0000', width: 4, opacity: 0.5, lines: [[[0, 0, 0], [1, 0, 0], [1, 1, 0]], [[2, 2, 2], [2, 2, 2]]] },
    { lines: [[[3, 3, 3]]] },
  ]);
  assert.equal(out.length, 4 * MARK_FLOATS);
  assert.deepEqual([...out.subarray(0, 11)], [0, 0, 0, 1, 0, 0, 1, 0, 0, 0.5, 4]);
  assert.deepEqual([...out.subarray(MARK_FLOATS, MARK_FLOATS + 6)], [1, 0, 0, 1, 1, 0]);
  const last = out.subarray(3 * MARK_FLOATS);
  assert.deepEqual([...last.subarray(0, 6)], [3, 3, 3, 3, 3, 3]);
  assert.equal(last[10], 2);
});

test('buildMarks: relative to the eye in doubles (an orbit 30 AU out stays exact near the camera), dashes carry the distance along the line', async () => {
  const { buildMarks, MARK_FLOATS } = await import('./gpu.js');
  // a polyline ~4.7e-4 ly (30 AU) from the origin with points 1e-9 ly (~9500 km) apart, the eye right next to it
  const P = 4.7e-4;
  const line = [0, 1, 2, 3].map((i) => [P + i * 1e-9, 0, 0] as [number, number, number]);
  const eye: [number, number, number] = [P + 1.4e-9, 2e-10, 0];
  const out = buildMarks([{ dash: 6, lines: [line] }], eye);
  assert.equal(out.length, 3 * MARK_FLOATS);
  // the first point: -1.4e-9 from the eye in x, kept to float32's relative precision (a world float32 at 4.7e-4 would be ~2.9e-11 off)
  assert.ok(Math.abs(out[0]! - -1.4e-9) < 1e-16, `${out[0]}`);
  assert.ok(Math.abs(out[1]! - -2e-10) < 1e-17);
  assert.equal(out[11], 6); // the dash length
  // the distance along the line from its point nearest to the eye (point 1 or 2): continuous across segments
  assert.ok(Math.abs(out[13]! - out[MARK_FLOATS + 12]!) < 1e-20);
  assert.ok(Math.abs(Math.abs(out[12]!) - 1e-9) < 1e-15);
  // solid lines carry no dash
  assert.equal(buildMarks([{ lines: [line] }], eye)[11], 0);
});

test('buildEdges with a crease keeps the outline of a faceted cylinder, not every facet', async () => {
  const { buildEdges } = await import('./index.js');
  const seg = 12;
  const positions: [number, number, number][] = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    positions.push([3 * Math.cos(a), 0, 3 * Math.sin(a)], [3 * Math.cos(a), 2, 3 * Math.sin(a)]); // facets bigger than 1: the normals must be unit
  }
  const faces = [];
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg;
    faces.push({ v: [2 * i, 2 * i + 1, 2 * j + 1, 2 * j], color: '#888' });
  }
  faces.push({ v: [...Array(seg).keys()].map((i) => 2 * i + 1).reverse(), color: '#888' });
  faces.push({ v: [...Array(seg).keys()].map((i) => 2 * i), color: '#888' });
  const mesh = { positions, faces };
  assert.equal(buildEdges(mesh).length / 6, seg * 3, 'every edge');
  assert.equal(buildEdges(mesh, 35).length / 6, seg * 2, 'only the two rims');
  faces[0].color = '#f00';
  assert.equal(buildEdges(mesh, 35).length / 6, seg * 2 + 2, 'a colour change still draws its seam');
});

test('buildMarks: a depth-tested mark (Mark.depth) carries a negative width', async () => {
  const { buildMarks, MARK_FLOATS } = await import('./gpu.js');
  const out = buildMarks([{ lines: [[[0, 0, 0], [1, 0, 0]]], width: 3, depth: true }, { lines: [[[0, 0, 0], [1, 0, 0]]], width: 3 }]);
  assert.equal(out[10], -3);
  assert.equal(out[MARK_FLOATS + 10], 3);
});
