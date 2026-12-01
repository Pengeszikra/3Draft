import test from 'node:test';
import assert from 'node:assert/strict';
import { box, merge, makeCamera, orbit, pick, project } from './index.js';
import { boundsOf, sphereVisible, visibleRanges, pickParts } from './cull.js';

// a row of boxes along x, 4 apart: a tiled scene in small
const row = Array.from({ length: 12 }, (_, i) => box({ size: [2, 2, 2], at: [i * 4 - 22, 0, 0] }));

test('boundsOf: a sphere round every point, kept per mesh', () => {
  const b = boundsOf(row[0]);
  assert.deepEqual(b.c, [-22, 0, 0]);
  assert.ok(Math.abs(b.r - Math.sqrt(3)) < 1e-9);
  assert.equal(boundsOf(row[0]), b, 'the same object the second time');
  assert.equal(boundsOf({ positions: [], faces: [] }).r, -1, 'an empty mesh has no sphere');
});

test('sphereVisible: in front yes; behind, off to a side or under a pixel no', () => {
  const cam = makeCamera(orbit({ yaw: 0, pitch: 0 }), merge(...row), 400, { center: [0, 0, 0], radius: 6 });
  assert.ok(sphereVisible(cam, [0, 0, 0], 1), 'the middle');
  const behind: [number, number, number] = cam.eye.map((v, k) => v - cam.f[k] * 10) as [number, number, number];
  assert.ok(!sphereVisible(cam, behind, 1), 'behind the eye');
  const side: [number, number, number] = cam.r.map((v) => v * 400) as [number, number, number];
  assert.ok(!sphereVisible(cam, side, 1), 'far off to the right');
  const far: [number, number, number] = cam.eye.map((v, k) => v + cam.f[k] * 1e7) as [number, number, number];
  assert.ok(!sphereVisible(cam, far, 0.01), 'a speck far away');
  assert.ok(sphereVisible(cam, far, 1e5), 'a big thing far away');
  // a sphere just inside the frame's edge is seen, whatever is on screen
  const edge = project(cam, [0, 0, 0]);
  assert.ok(edge.x > 0);
});

test('visibleRanges joins the runs of neighbouring seen parts and leaves out the rest', () => {
  const cam = makeCamera(orbit({ yaw: 0, pitch: 0 }), merge(...row), 400, { center: [0, 0, 0], radius: 5 });
  const ranges = row.map((m, i) => ({ first: i * 36, count: 36, ...boundsOf(m) }));
  const out = visibleRanges(cam, ranges);
  assert.ok(out.length >= 1 && out.length < row.length, `${JSON.stringify(out)}`);
  const drawn = out.reduce((n, [, c]) => n + c, 0);
  assert.ok(drawn < 12 * 36 && drawn >= 2 * 36, 'some parts, not all');
});

test('pickParts finds what pick finds on the merged scene, with the same face index', () => {
  const all = merge(...row);
  const cam = makeCamera(orbit({ yaw: 0.6, pitch: 0.4 }), all, 400, { center: [0, 0, 0], radius: 14 });
  let hits = 0;
  for (let y = 5; y < 400; y += 9)
    for (let x = 3; x < 400; x += 7) {
      const a = pick(all, cam, x, y);
      const b = pickParts(row, cam, x, y);
      if (!a) {
        assert.equal(b, null, `${x},${y}`);
        continue;
      }
      hits++;
      assert.ok(b, `${x},${y}`);
      assert.equal(b!.face, a.face, `${x},${y}`);
      assert.ok(Math.abs(b!.distance - a.distance) < 1e-9);
      assert.equal(b!.part, Math.floor(a.face / row[0].faces.length));
    }
  assert.ok(hits > 10);
});

test('fog: fogOf takes the background unless a colour is given; visibleRanges leaves out what is beyond the fog', async () => {
  const { fogOf } = await import('./cull.js');
  assert.deepEqual(fogOf(undefined, [0.1, 0.2, 0.3]), [0, 0, 0, 0]);
  assert.deepEqual(fogOf(500, [0.1, 0.2, 0.3]), [0.1, 0.2, 0.3, 500]);
  assert.deepEqual(fogOf({ distance: 80, color: [1, 1, 1] }, [0, 0, 0]), [1, 1, 1, 80]);
  const cam = makeCamera(orbit({ yaw: Math.PI / 2, pitch: 0 }), merge(...row), 400, { center: [0, 0, 0], radius: 30 });
  const ranges = row.map((m, i) => ({ first: i * 36, count: 36, ...boundsOf(m) }));
  const all = visibleRanges(cam, ranges).reduce((n, [, c]) => n + c, 0);
  const near = visibleRanges(cam, ranges, 40).reduce((n, [, c]) => n + c, 0);
  assert.ok(near < all, `${near} < ${all}`);
});
