// Coplanar faces: two faces that face the same way, lie in the same plane and overlap. The depth buffer cannot tell
// which one is in front, so the picture shows a sawtooth of both (z-fighting). Models built from boxes and slabs that
// touch or cross each other (a strip laid on a floor, two panels sharing an edge, a pane doubled) are full of them.
//
// findCoplanar() lists them; fixCoplanar() repairs a scene:
//   - different look (another colour or material): the smaller face is lifted off the plane along its own normal by
//     `lift`, so it sits just in front of the bigger one (a decal on a surface). Its points move, so the faces round
//     it stretch with it and a closed solid stays closed.
//   - the same look, opaque: nothing to see (same colour, same light), left as it is.
//   - the same look, transparent: a pane covered by another one is blended twice (a darker patch), so it is removed.
// Faces back to back (the two sides of a thin wall) do not fight and are not reported.
//
// Faces are expected planar and convex, as everywhere in the engine (check.ts / validate).

import { add, cross, dot, len, norm, scale, sub } from './vec.js';
import { faceNormal } from './mesh.js';
import { surfaceOf } from './material.js';
import type { Palette } from './material.js';
import type { Face, Mesh, Vec3 } from './types.js';

export interface CoplanarOptions {
  /** Largest distance between the planes that still counts as the same plane. Default: 1e-6 of the scene size + 1e-5. */
  tolerance?: number;
  /** Smallest overlap area that counts. Default: 1e-8 of the scene size squared. */
  minArea?: number;
  /** fixCoplanar: how far a face is lifted off the plane. Default: 1e-4 of the scene size (8 mm on a 80 m ship), at least 1e-3. */
  lift?: number;
  /** fixCoplanar: how many times to look again after lifting (a lifted face can land on a third one). Default 4. */
  passes?: number;
}

/** A face of a scene: the index of its object and of the face in that object's mesh. */
export interface FaceRef {
  object: number;
  face: number;
}

export interface CoplanarOverlap {
  a: FaceRef;
  b: FaceRef;
  /** Area shared by the two faces. */
  area: number;
  /** Distance between the two planes. */
  gap: number;
  /** Same colour and material: an opaque pair shows nothing. */
  sameLook: boolean;
  /** One of the two is see-through (alpha < 1). */
  glass: boolean;
}

interface Rec {
  ref: FaceRef;
  pts: Vec3[];
  n: Vec3;
  d: number;
  area: number;
  min: Vec3;
  max: Vec3;
  look: string;
  alpha: number;
}

type Obj = { mesh: Mesh };

const sceneSize = (objects: Obj[]): number => {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const o of objects)
    for (const p of o.mesh.positions)
      for (let a = 0; a < 3; a++) {
        if (p[a] < min[a]) min[a] = p[a];
        if (p[a] > max[a]) max[a] = p[a];
      }
  return Number.isFinite(min[0]) ? len(sub(max, min)) || 1 : 1;
};

const records = (objects: Obj[], palette?: Palette): Rec[] => {
  const out: Rec[] = [];
  objects.forEach((o, oi) =>
    o.mesh.faces.forEach((f, fi) => {
      const pts = f.v.map((k) => o.mesh.positions[k]!);
      if (pts.length < 3) return;
      const raw = faceNormal(pts);
      const area = len(raw) / 2;
      if (!(area > 0)) return;
      const n = norm(raw);
      const min: Vec3 = [Infinity, Infinity, Infinity];
      const max: Vec3 = [-Infinity, -Infinity, -Infinity];
      for (const p of pts)
        for (let a = 0; a < 3; a++) {
          if (p[a] < min[a]) min[a] = p[a];
          if (p[a] > max[a]) max[a] = p[a];
        }
      const s = surfaceOf(f, palette);
      out.push({ ref: { object: oi, face: fi }, pts, n, d: dot(n, pts[0]!), area, min, max, look: `${f.mat ?? ''}|${s.color}|${s.alpha}`, alpha: s.alpha });
    }),
  );
  return out;
};

// ---- 2D overlap of two convex polygons (both CCW in the same plane basis)

type P2 = [number, number];

const area2 = (poly: P2[]): number => {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    s += a[0] * b[1] - a[1] * b[0];
  }
  return s / 2;
};

/** Sutherland–Hodgman: `subject` clipped by the convex CCW `clip`. */
const clipPoly = (subject: P2[], clip: P2[]): P2[] => {
  let out = subject;
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i]!;
    const b = clip[(i + 1) % clip.length]!;
    const side = (p: P2) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j]!;
      const q = input[(j + 1) % input.length]!;
      const sp = side(p);
      const sq = side(q);
      if (sp >= 0) out.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
  }
  return out;
};

const overlapArea = (a: Rec, b: Rec): number => {
  const n = a.n;
  const u = norm(Math.abs(n[0]) < 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0]));
  const v = cross(n, u);
  const flat = (pts: Vec3[]): P2[] => pts.map((p) => [dot(p, u), dot(p, v)]);
  let pa = flat(a.pts);
  let pb = flat(b.pts);
  if (area2(pa) < 0) pa = pa.reverse();
  if (area2(pb) < 0) pb = pb.reverse();
  const c = clipPoly(pa, pb);
  return c.length >= 3 ? Math.abs(area2(c)) : 0;
};

const findIn = (objects: Obj[], palette: Palette | undefined, tol: number, minArea: number): CoplanarOverlap[] => {
  const recs = records(objects, palette);
  // buckets by direction; a face looks in its own bucket and the 26 round it (a normal on a bucket border)
  const Q = 200;
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const buckets = new Map<string, number[]>();
  const cell = recs.map((r) => r.n.map((c) => Math.round(c * Q)) as Vec3);
  recs.forEach((_, i) => {
    const k = key(...cell[i]!);
    (buckets.get(k) ?? buckets.set(k, []).get(k)!).push(i);
  });
  const out: CoplanarOverlap[] = [];
  for (let i = 0; i < recs.length; i++) {
    const a = recs[i]!;
    const [cx, cy, cz] = cell[i]!;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const list = buckets.get(key(cx + dx, cy + dy, cz + dz));
          if (!list) continue;
          for (const j of list) {
            if (j <= i) continue;
            const b = recs[j]!;
            if (dot(a.n, b.n) < 1 - 1e-5) continue;
            if (Math.abs(a.d - b.d) > tol * 4) continue;
            if (a.min[0] > b.max[0] + tol || b.min[0] > a.max[0] + tol) continue;
            if (a.min[1] > b.max[1] + tol || b.min[1] > a.max[1] + tol) continue;
            if (a.min[2] > b.max[2] + tol || b.min[2] > a.max[2] + tol) continue;
            let gap = 0;
            for (const p of b.pts) gap = Math.max(gap, Math.abs(dot(a.n, p) - a.d));
            for (const p of a.pts) gap = Math.max(gap, Math.abs(dot(b.n, p) - b.d));
            if (gap > tol) continue;
            const area = overlapArea(a, b);
            if (area < minArea) continue;
            out.push({ a: a.ref, b: b.ref, area, gap, sameLook: a.look === b.look, glass: a.alpha < 1 || b.alpha < 1 });
          }
        }
  }
  return out;
};

const defaults = (objects: Obj[], opts: CoplanarOptions) => {
  const size = sceneSize(objects);
  return {
    tol: opts.tolerance ?? size * 1e-6 + 1e-5,
    minArea: opts.minArea ?? size * size * 1e-8,
    lift: opts.lift ?? Math.max(1e-3, size * 1e-4),
    passes: opts.passes ?? 4,
  };
};

/** Every pair of overlapping faces that face the same way in the same plane (z-fighting), biggest overlap first. */
export const findCoplanar = (objects: Obj[], palette?: Palette, opts: CoplanarOptions = {}): CoplanarOverlap[] => {
  const { tol, minArea } = defaults(objects, opts);
  return findIn(objects, palette, tol, minArea).sort((x, y) => y.area - x.area);
};

export interface CoplanarFix<T extends Obj> {
  /** The repaired objects (new meshes; objects without a change are the same objects). */
  objects: T[];
  /** Faces lifted off their plane (indices of the original meshes). */
  lifted: FaceRef[];
  /** See-through faces removed because another pane of the same look covers them (indices of the original meshes). */
  removed: FaceRef[];
  /** Overlaps left as they are: the same opaque look (nothing to see), or panes that only partly overlap. */
  left: CoplanarOverlap[];
  /** How far faces were lifted. */
  lift: number;
  /** Plain-text findings. */
  notes: string[];
}

const faceArea = (mesh: Mesh, f: Face) => len(faceNormal(f.v.map((k) => mesh.positions[k]!))) / 2;

/**
 * Repairs z-fighting: lifts the smaller of two differently coloured coplanar faces off the plane, removes see-through
 * panes covered by an identical one. Returns new objects; the input is not changed.
 */
export const fixCoplanar = <T extends Obj>(objects: T[], palette?: Palette, opts: CoplanarOptions = {}): CoplanarFix<T> => {
  const { tol, minArea, lift, passes } = defaults(objects, opts);
  // working copies; `orig[o][f]` keeps the original face index, as faces get removed
  let work: T[] = objects.map((o) => ({ ...o, mesh: { positions: o.mesh.positions.map((p) => [...p] as Vec3), faces: o.mesh.faces.map((f) => ({ ...f, v: [...f.v] })) } }));
  const orig: number[][] = objects.map((o) => o.mesh.faces.map((_, i) => i));
  const changed = new Set<number>();
  const lifted = new Map<string, FaceRef>();
  const removed: FaceRef[] = [];
  const objArea = objects.map((o) => o.mesh.faces.reduce((s, f) => s + faceArea(o.mesh, f), 0));
  let left: CoplanarOverlap[] = [];

  for (let pass = 0; pass < passes; pass++) {
    const found = findIn(work, palette, tol, minArea);
    const drop = new Map<number, Set<number>>(); // object -> faces (current indices)
    const raise = new Map<number, Set<number>>();
    left = [];
    const fArea = (r: FaceRef) => faceArea(work[r.object]!.mesh, work[r.object]!.mesh.faces[r.face]!);
    const has = (m: Map<number, Set<number>>, r: FaceRef) => m.get(r.object)?.has(r.face) ?? false;
    const put = (m: Map<number, Set<number>>, r: FaceRef) => (m.get(r.object) ?? m.set(r.object, new Set()).get(r.object)!).add(r.face);
    for (const o of found) {
      if (has(drop, o.a) || has(drop, o.b)) continue;
      if (o.sameLook && !o.glass) {
        left.push(o);
        continue;
      }
      const aa = fArea(o.a);
      const ab = fArea(o.b);
      if (o.sameLook) {
        // two panes of the same glass: the covered one goes
        const covered = o.area >= ab * 0.999 ? o.b : o.area >= aa * 0.999 ? o.a : null;
        if (covered) put(drop, covered);
        else left.push(o);
        continue;
      }
      if (has(raise, o.a) || has(raise, o.b)) continue; // one of them moves already; the next pass looks again
      // the decal is the smaller face; on a tie, the face of the smaller object
      const pick = Math.abs(aa - ab) > 1e-9 * Math.max(aa, ab) ? (aa < ab ? o.a : o.b) : objArea[o.a.object]! <= objArea[o.b.object]! ? o.a : o.b;
      put(raise, pick);
    }
    if (!drop.size && !raise.size) break;

    for (const [oi, faces] of raise) {
      const mesh = work[oi]!.mesh;
      const normals = new Map<number, Vec3[]>(); // point -> normals of the lifted faces using it
      for (const fi of faces) {
        const f = mesh.faces[fi]!;
        const n = norm(faceNormal(f.v.map((k) => mesh.positions[k]!)));
        for (const k of f.v) {
          const list = normals.get(k) ?? normals.set(k, []).get(k)!;
          if (!list.some((m) => dot(m, n) > 0.999)) list.push(n);
        }
        const r = { object: oi, face: orig[oi]![fi]! };
        lifted.set(`${r.object}:${r.face}`, r);
      }
      // a point shared with a face that stays in the same plane gets its own copy, or that face would tilt
      const staysFlat = new Set<number>();
      mesh.faces.forEach((f, fi) => {
        if (faces.has(fi)) return;
        const n = norm(faceNormal(f.v.map((k) => mesh.positions[k]!)));
        for (const k of f.v) if (normals.get(k)?.some((m) => dot(m, n) > 0.999)) staysFlat.add(k);
      });
      const copy = new Map<number, number>();
      for (const fi of faces) {
        const f = mesh.faces[fi]!;
        f.v = f.v.map((k) => {
          if (!staysFlat.has(k)) return k;
          if (!copy.has(k)) copy.set(k, mesh.positions.push([...mesh.positions[k]!] as Vec3) - 1);
          return copy.get(k)!;
        });
      }
      const moved = new Set<number>();
      for (const fi of faces)
        for (const k of mesh.faces[fi]!.v) {
          if (moved.has(k)) continue;
          moved.add(k);
          const src = copy.size ? [...copy].find(([, c]) => c === k)?.[0] ?? k : k;
          const off = (normals.get(src) ?? []).reduce((s, n) => add(s, scale(n, lift)), [0, 0, 0] as Vec3);
          mesh.positions[k] = add(mesh.positions[k]!, off);
        }
      changed.add(oi);
    }
    for (const [oi, faces] of drop) {
      const mesh = work[oi]!.mesh;
      for (const fi of faces) removed.push({ object: oi, face: orig[oi]![fi]! });
      mesh.faces = mesh.faces.filter((_, fi) => !faces.has(fi));
      orig[oi] = orig[oi]!.filter((_, fi) => !faces.has(fi));
      changed.add(oi);
    }
  }

  const remaining = findIn(work, palette, tol, minArea).filter((o) => !(o.sameLook && !o.glass));
  work = work.map((o, i) => (changed.has(i) ? o : objects[i]!));
  const notes: string[] = [];
  if (lifted.size) notes.push(`${lifted.size} face(s) lifted ${+lift.toPrecision(3)} off a coplanar face of another colour`);
  if (removed.length) notes.push(`${removed.length} see-through face(s) removed: covered by a pane of the same material`);
  const harmless = left.filter((o) => o.sameLook && !o.glass);
  if (harmless.length) notes.push(`${harmless.length} coplanar pair(s) of the same opaque look left as they are (nothing to see)`);
  const seams = remaining.filter((o) => o.sameLook);
  const fighting = remaining.filter((o) => !o.sameLook);
  if (seams.length) notes.push(`${seams.length} pane(s) of the same glass partly overlap: a darker seam where they are blended twice, but no flicker (same colour either way)`);
  if (fighting.length) notes.push(`${fighting.length} coplanar pair(s) of different colours still fight (raise passes)`);
  return { objects: work, lifted: [...lifted.values()], removed, left: [...harmless, ...remaining], lift, notes };
};
