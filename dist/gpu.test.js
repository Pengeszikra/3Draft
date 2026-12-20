import test from 'node:test';
import assert from 'node:assert/strict';
import { box, merge, makeCamera, orbit, project, bounds } from './index.js';
import { viewProjection, reverseZ, reversedViewProjection, DEPTH_FORMAT, buildVertices, buildInstances, cornerNormals } from './gpu.js';
const apply = (m, p) => {
    const c = [0, 1, 2, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
    return { x: c[0] / c[3], y: c[1] / c[3], z: c[2] / c[3], w: c[3] };
};
test('the GPU matrix lands every point on the same pixel as project()', () => {
    const scene = merge(box({ at: [0.3, 0.2, -0.4] }), box({ size: [0.2, 0.6, 0.2], at: [-1, 0.5, 0.7] }));
    const fit = bounds(scene);
    const views = ['front', 'side', 'top', 'persp', orbit({ yaw: 0.9, pitch: 0.5 }), orbit({ yaw: -2, pitch: -0.3 })];
    for (const view of views) {
        for (const size of [400, 733]) {
            const cam = makeCamera(view, scene, size, fit);
            const m = viewProjection(cam);
            for (const p of scene.positions) {
                const want = project(cam, p);
                const got = apply(m, p);
                const px = ((got.x + 1) / 2) * size;
                const py = ((1 - got.y) / 2) * size;
                assert.ok(Math.abs(px - want.x) < 0.05, `${cam.name} x ${px} vs ${want.x}`);
                assert.ok(Math.abs(py - want.y) < 0.05, `${cam.name} y ${py} vs ${want.y}`);
                assert.ok(got.z > 0 && got.z < 1, `${cam.name} depth ${got.z} is inside the clip range`);
            }
        }
    }
});
test('nearer points get a smaller GPU depth', () => {
    for (const view of ['front', 'persp']) {
        const cam = makeCamera(view, box(), 400);
        const a = project(cam, [0, 0, 0.5]);
        const b = project(cam, [0, 0, -0.5]);
        const m = viewProjection(cam);
        const za = apply(m, [0, 0, 0.5]).z;
        const zb = apply(m, [0, 0, -0.5]).z;
        assert.equal(a.depth < b.depth, za < zb);
    }
});
test('reverseZ: the same pixels, the depth turned round (near 1, far 0, nearer = greater)', () => {
    const cam = makeCamera('persp', box(), 400);
    const m = viewProjection(cam);
    const r = reverseZ(m);
    for (const p of [[0, 0, 0.5], [0.3, -0.2, -0.5], [1, 1, 1]]) {
        const a = apply(m, p);
        const b = apply(r, p);
        assert.ok(Math.abs(a.x - b.x) < 1e-5 && Math.abs(a.y - b.y) < 1e-5 && Math.abs(a.w - b.w) < 1e-5);
        assert.ok(Math.abs(b.z - (1 - a.z)) < 1e-5);
    }
    assert.ok(apply(r, [0, 0, 0.5]).z > apply(r, [0, 0, -0.5]).z === (project(cam, [0, 0, 0.5]).depth < project(cam, [0, 0, -0.5]).depth));
});
test('reversedViewProjection stays exact with the camera far from the origin (the rows are subtracted in doubles)', () => {
    const cam = { ...makeCamera('persp', box(), 400) };
    const f = cam.f;
    const eye = [-1e6 * f[0], -1e6 * f[1], -1e6 * f[2]];
    const far = { ...cam, eye };
    const m = reversedViewProjection(far, 0.03);
    for (const d of [1, 100, 1e4]) {
        const p = [eye[0] + f[0] * d, eye[1] + f[1] * d, eye[2] + f[2] * d];
        // relative to the eye: depth ~ near / distance; float32 of the matrix entries, but the near plane is not swamped
        const z = apply(m, p).z;
        assert.ok(Math.abs(z * d / 0.03 - 1) < 0.05, `distance ${d}: ${z}`);
    }
});
test('reversed float depth keeps faces 1 cm apart apart at 1 km, depth24plus loses them at 100 m', () => {
    assert.equal(DEPTH_FORMAT, 'depth32float');
    const near = 0.03;
    const far = 1e9;
    const usual = (d) => (far / (far - near)) * (1 - near / d); // z/w of the usual projection
    const unorm24 = (z) => Math.round(z * 0xffffff); // depth24plus: (at best) 24-bit fixed point
    const f32 = (z) => Math.fround(z);
    assert.equal(unorm24(usual(100)), unorm24(usual(100.01)));
    assert.notEqual(f32(1 - usual(1000)), f32(1 - usual(1000.01)));
    assert.notEqual(f32(1 - usual(10000)), f32(1 - usual(10000.1)));
});
test('buildVertices: triangles with flat outward normals and face colors', () => {
    const m = box({ color: '#ff8000' });
    const v = buildVertices(m);
    assert.equal(v.length, 6 * 2 * 3 * 24, '6 quads = 12 triangles = 36 vertices');
    // first face is +z: normal (0,0,1), color (1, 0.502, 0)
    assert.deepEqual([...v.slice(3, 6)], [0, 0, 1]);
    assert.ok(Math.abs(v[7] - 128 / 255) < 1e-6 && v[6] === 1 && v[8] === 0);
    // every normal points away from the box center
    for (let i = 0; i < v.length; i += 24) {
        const out = v[i] * v[i + 3] + v[i + 1] * v[i + 4] + v[i + 2] * v[i + 5];
        assert.ok(out > 0, 'normal points outwards');
    }
});
test('buildVertices: an empty mesh gives no vertices', () => {
    assert.equal(buildVertices({ positions: [], faces: [] }).length, 0);
});
test('buildInstances: 15 floats per copy, position, frame, color', () => {
    const d = buildInstances([{ at: [1, 2, 3], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], color: '#ff0000' }, { at: [0, 0, 0], axes: [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], color: '#00ff00' }]);
    assert.equal(d.length, 30);
    assert.deepEqual([...d.slice(0, 12)], [1, 2, 3, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
    assert.deepEqual([...d.slice(12, 15)], [1, 0, 0]);
    assert.deepEqual([...d.slice(24, 27)], [-1, 0, 0]);
});
test('an eye distance override moves the perspective eye (first person)', () => {
    const m = box();
    const near = makeCamera(orbit({ yaw: 0.3, pitch: 0.2 }), m, 400, { center: [0, 0, 0], radius: 1, dist: 0.05 });
    const far = makeCamera(orbit({ yaw: 0.3, pitch: 0.2 }), m, 400, { center: [0, 0, 0], radius: 1 });
    assert.ok(Math.hypot(...near.eye) - 0.05 < 1e-9);
    assert.ok(Math.hypot(...far.eye) > 1);
});
test('smooth shading: shallow folds share normals, sharp corners stay sharp', () => {
    // a box: every edge is 90 degrees, nothing is smoothed at 40 degrees
    const cube = box({ size: [1, 1, 1] });
    const flat = cornerNormals(cube, 40);
    cube.faces.forEach((f, i) => {
        const n = buildVertices({ ...cube, faces: [f] }).slice(3, 6);
        flat[i].forEach((c) => c.forEach((v, k) => assert.ok(Math.abs(v - n[k]) < 1e-6)));
    });
    // two quads folded by 30 degrees (a flat gable): the ridge vertices get the average, the outer ones keep their face normal
    const a = Math.PI / 12; // each side tilts 15 degrees: 30 between them
    const mesh = {
        positions: [[-1, 0, -1], [0, Math.tan(a), -1], [0, Math.tan(a), 1], [-1, 0, 1], [1, 0, -1], [1, 0, 1]],
        faces: [{ v: [0, 3, 2, 1] }, { v: [1, 2, 5, 4] }],
    };
    const smooth = cornerNormals(mesh, 40);
    assert.ok(Math.abs(smooth[0][2][0]) < 1e-6 && smooth[0][2][1] > 0.99, 'the ridge point: straight up');
    assert.ok(Math.abs(smooth[0][0][0] + Math.sin(a)) < 1e-6, 'the outer point keeps its own tilt');
    const sharp = cornerNormals(mesh, 20);
    assert.ok(Math.abs(sharp[0][2][0] + Math.sin(a)) < 1e-6, 'under the crease angle: flat again');
    // a material with soft 0 keeps its edges hard even when smoothing is on; soft 0.5 smooths them
    const hard = buildVertices({ ...mesh, faces: mesh.faces.map((f) => ({ ...f, mat: 'wood' })) }, { wood: { color: '#aa7744' } }, { smooth: 40 });
    const softer = buildVertices({ ...mesh, faces: mesh.faces.map((f) => ({ ...f, mat: 'skin' })) }, { skin: { color: '#e0a080', soft: 0.5 } }, { smooth: 40 });
    const ridgeY = (v) => v[2 * 24 + 4]; // the ridge point of the first triangle: its normal's y
    assert.ok(Math.abs(ridgeY(hard) - Math.cos(a)) < 1e-5, 'soft 0: the ridge stays a hard edge');
    assert.ok(ridgeY(softer) > 0.999, 'soft 0.5: the ridge is smoothed');
    // and buildVertices carries it: 24 floats per vertex, the normal at 3..5
    const v = buildVertices(mesh, undefined, { smooth: 40 });
    assert.equal(v.length % 24, 0);
});
test('buildSkinVertices: the 24 floats of buildVertices, then the four strongest joints with weights adding to 1', async () => {
    const { buildSkinVertices, buildVertices, SKIN_FLOATS, splitGlass } = await import('./gpu.js');
    const { box } = await import('./mesh.js');
    const m = box();
    const weights = m.positions.map((_, i) => [[1, 0.1], [2, 0.5], [3, 0.2], [4, 0.1], [5, 0.1 + i * 0.001]]);
    const s = buildSkinVertices([m], [weights]);
    const v = buildVertices(m);
    assert.equal(s.length / SKIN_FLOATS, v.length / 24);
    for (let k = 0; k < v.length / 24; k++) {
        for (let f = 0; f < 24; f++)
            assert.equal(s[k * SKIN_FLOATS + f], v[k * 24 + f]);
        const w = s.subarray(k * SKIN_FLOATS + 28, k * SKIN_FLOATS + 32);
        assert.ok(Math.abs(w[0] + w[1] + w[2] + w[3] - 1) < 1e-6);
        assert.equal(s[k * SKIN_FLOATS + 24], 2); // the strongest joint first
    }
    assert.throws(() => buildSkinVertices([m], [weights.slice(1)]), /weights know/);
    assert.equal(splitGlass(s, SKIN_FLOATS).solid.length, s.length);
});
test('nearPlane of an empty scene is the usual one, not infinity (a scene that is only a skin)', async () => {
    const { nearPlane } = await import('./gpu.js');
    const { makeCamera } = await import('./camera.js');
    const cam = makeCamera('persp', { positions: [[0, 0, 0]], faces: [] }, 100);
    assert.equal(nearPlane(cam, { positions: [] }), 0.03);
});
test('buildScreenQuads: two triangles per screen, corners TL TR BR BL with their part of the picture', async () => {
    const { buildScreenQuads, SCREEN_FLOATS } = await import('./gpu.js');
    const corners = [[-1, 1, 0], [1, 1, 0], [1, -1, 0], [-1, -1, 0]];
    const q = buildScreenQuads([{ corners: corners, source: null }, { corners: corners, source: null, uv: [0, 0.25, 1, 0.75] }]);
    assert.equal(q.length, 2 * 6 * SCREEN_FLOATS);
    const vert = (i) => Array.from(q.subarray(i * SCREEN_FLOATS, (i + 1) * SCREEN_FLOATS));
    assert.deepEqual(vert(0), [-1, 1, 0, 0, 0]); // top left, top of the picture
    assert.deepEqual(vert(2), [1, -1, 0, 1, 1]); // bottom right
    assert.deepEqual(vert(6), [-1, 1, 0, 0, 0.25]); // the second screen shows the middle band
    assert.deepEqual(vert(8), [1, -1, 0, 1, 0.75]);
});
test('smooth shading: points at the same place weld, a soft-0 face stays hard, a big mesh is quick', () => {
    // a grid of gently bent quads, every quad with its own copies of its corners (nothing shared by index)
    const N = 60;
    const positions = [];
    const faces = [];
    const at = (i, j) => [i / N, 0.15 * Math.sin((3 * i) / N) * Math.cos((2 * j) / N), j / N];
    for (let i = 0; i < N; i++)
        for (let j = 0; j < N; j++) {
            const b = positions.length;
            positions.push(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j));
            faces.push({ v: [b, b + 1, b + 2, b + 3], mat: i === 0 && j === 0 ? 'hard' : 'skin' });
        }
    const mesh = { positions, faces };
    const palette = { skin: { color: '#cc9977', soft: 0.6 }, hard: { color: '#cc9977', soft: 0 } };
    const t0 = performance.now();
    const v = buildVertices(mesh, palette, { smooth: 40 });
    const ms = performance.now() - t0;
    assert.equal(v.length, N * N * 6 * 24);
    // the inner point (i, j) = (30, 30) is a corner of four quads: they all get one normal there
    const normalAt = (face, corner) => {
        const k = [0, 1, 2, 0, 2, 3].indexOf(corner); // (the fan: corner -> its first vertex in the two triangles)
        const o = (face * 6 + k) * 24;
        return [v[o + 3], v[o + 4], v[o + 5]];
    };
    const f = (i, j) => i * N + j;
    const ns = [normalAt(f(30, 30), 0), normalAt(f(29, 30), 3), normalAt(f(29, 29), 2), normalAt(f(30, 29), 1)];
    for (const n of ns)
        for (let c = 0; c < 3; c++)
            assert.ok(Math.abs(n[c] - ns[0][c]) < 1e-6, 'welded by position');
    // the soft-0 face keeps its own flat normal at every corner
    const h = [0, 1, 2, 3].map((c) => normalAt(0, c));
    for (const n of h)
        for (let c = 0; c < 3; c++)
            assert.ok(Math.abs(n[c] - h[0][c]) < 1e-6, 'hard face: flat');
    assert.ok(ms < 2000, `3600 quads smoothed in ${ms.toFixed(0)} ms`);
});
