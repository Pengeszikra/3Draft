// Big scenes come in parts (tiles of a map, objects of a scene). A part the camera cannot see, or one smaller than a pixel,
// is not drawn, and a pick only looks into the parts its ray goes through: a 7 km town of 300 tiles answers a pointer move
// from a handful of tiles instead of a quarter of a million faces.
import type { Camera, Hit, Mesh, Vec3 } from './types.js';
import { pick } from './pick.js';

export interface Bounds {
  /** centre and radius of a sphere round every point */
  c: Vec3;
  r: number;
}

const cache = new WeakMap<Mesh, Bounds>();

/** The bounding sphere of a mesh (the middle of its box, out to its farthest point); kept while the mesh stays the same. */
export const boundsOf = (mesh: Mesh): Bounds => {
  let b = cache.get(mesh);
  if (b) return b;
  const ps = mesh.positions;
  if (!ps.length) b = { c: [0, 0, 0], r: -1 };
  else {
    const lo: Vec3 = [Infinity, Infinity, Infinity];
    const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const p of ps)
      for (let k = 0; k < 3; k++) {
        if (p[k] < lo[k]) lo[k] = p[k];
        if (p[k] > hi[k]) hi[k] = p[k];
      }
    const c: Vec3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    let r2 = 0;
    for (const p of ps) {
      const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
      if (d > r2) r2 = d;
    }
    b = { c, r: Math.sqrt(r2) };
  }
  cache.set(mesh, b);
  return b;
};

/**
 * Can the camera see any of the sphere? Outside the view's four sides, behind the eye, or smaller on screen than `minPixels`
 * across: no. (A conservative test: a sphere near a corner may be drawn though it is just outside; never the other way.)
 */
export const sphereVisible = (cam: Camera, c: Vec3, r: number, minPixels = 0.5): boolean => {
  if (r < 0) return false;
  const d: Vec3 = [c[0] - cam.eye[0], c[1] - cam.eye[1], c[2] - cam.eye[2]];
  const x = d[0] * cam.r[0] + d[1] * cam.r[1] + d[2] * cam.r[2];
  const y = d[0] * cam.u[0] + d[1] * cam.u[1] + d[2] * cam.u[2];
  const z = d[0] * cam.f[0] + d[1] * cam.f[1] + d[2] * cam.f[2];
  const half = cam.size / 2;
  if (cam.ortho) {
    const w = half / cam.k;
    return Math.abs(x) - r <= w && Math.abs(y) - r <= w && 2 * r * cam.k >= minPixels;
  }
  if (z < -r) return false; // wholly behind the eye
  // the four side planes: a point is inside while |x| * k <= z * half; the plane's distance is (|x| k - z half) / |(k, half)|
  const n = Math.hypot(cam.k, half);
  if ((Math.abs(x) * cam.k - z * half) / n > r) return false;
  if ((Math.abs(y) * cam.k - z * half) / n > r) return false;
  // too small to matter: a sphere wholly in front, under minPixels across
  if (z > r && (2 * r * cam.k) / (z - r) < minPixels) return false;
  return true;
};

/** A run of vertices that belongs to one part: where it starts, how many, and the part's bounds. */
export interface PartRange {
  first: number;
  count: number;
  c: Vec3;
  r: number;
}

/** The runs to draw: the parts the camera sees (nearer than `maxDistance`: beyond the fog), neighbouring runs joined. */
export const visibleRanges = (cam: Camera, ranges: PartRange[], maxDistance = Infinity): [number, number][] => {
  const out: [number, number][] = [];
  for (const g of ranges) {
    if (!g.count || !sphereVisible(cam, g.c, g.r)) continue;
    if (maxDistance < Infinity && Math.hypot(g.c[0] - cam.eye[0], g.c[1] - cam.eye[1], g.c[2] - cam.eye[2]) - g.r > maxDistance) continue;
    const last = out[out.length - 1];
    if (last && last[0] + last[1] === g.first) last[1] += g.count;
    else out.push([g.first, g.count]);
  }
  return out;
};

/** A hit of pickParts: as pick()'s, `face` counted across all the parts in their order (as in merge(...parts)), and the part. */
export type PartHit = Hit & { part: number; partFace: number };

/**
 * pick() over many parts: only the parts whose bounding sphere the ray goes through are looked into, nearest first, and the
 * search stops once the next sphere starts farther away than the hit already found. The face index is the one the same face
 * has in merge(...parts), so it fits a scene made by merging the parts. `pickOne` may stand in for pick() (a faster kernel).
 */
export const pickParts = (
  parts: Mesh[],
  cam: Camera,
  px: number,
  py: number,
  { cull = true, pickOne = pick }: { cull?: boolean; pickOne?: (m: Mesh, cam: Camera, x: number, y: number, o: { cull?: boolean }) => Hit | null } = {},
): PartHit | null => {
  const nx = (px - cam.size / 2) / cam.k;
  const ny = -(py - cam.size / 2) / cam.k;
  const lateral: Vec3 = [cam.r[0] * nx + cam.u[0] * ny, cam.r[1] * nx + cam.u[1] * ny, cam.r[2] * nx + cam.u[2] * ny];
  let origin: Vec3;
  let dir: Vec3;
  if (cam.ortho) {
    origin = [cam.eye[0] + lateral[0], cam.eye[1] + lateral[1], cam.eye[2] + lateral[2]];
    dir = cam.f;
  } else {
    origin = cam.eye;
    const d: Vec3 = [cam.f[0] + lateral[0], cam.f[1] + lateral[1], cam.f[2] + lateral[2]];
    const l = Math.hypot(d[0], d[1], d[2]);
    dir = [d[0] / l, d[1] / l, d[2] / l];
  }
  const starts: number[] = [];
  let at = 0;
  for (const m of parts) {
    starts.push(at);
    at += m.faces.length;
  }
  // the spheres the ray meets, by where it enters them
  const met: { i: number; t: number }[] = [];
  parts.forEach((m, i) => {
    if (!m.faces.length) return;
    const { c, r } = boundsOf(m);
    const o: Vec3 = [c[0] - origin[0], c[1] - origin[1], c[2] - origin[2]];
    const along = o[0] * dir[0] + o[1] * dir[1] + o[2] * dir[2];
    const off2 = o[0] * o[0] + o[1] * o[1] + o[2] * o[2] - along * along;
    if (off2 > r * r) return;
    const half = Math.sqrt(r * r - off2);
    if (along + half < 0) return; // behind
    met.push({ i, t: Math.max(0, along - half) });
  });
  met.sort((a, b) => a.t - b.t);
  let best: PartHit | null = null;
  for (const { i, t } of met) {
    if (best && t > best.distance) break;
    const h = pickOne(parts[i], cam, px, py, { cull });
    if (h && (!best || h.distance < best.distance)) best = { ...h, part: i, partFace: h.face, face: starts[i] + h.face };
  }
  return best;
};

/** The fog uniform: [r, g, b, distance] (0 distance: no fog) from the fog option, its colour the background's by default. */
export const fogOf = (fog: number | { distance: number; color?: Vec3 } | undefined, background: Vec3): [number, number, number, number] => {
  const d = typeof fog === 'number' ? fog : fog?.distance;
  if (!d || !(d > 0)) return [0, 0, 0, 0];
  const c = (typeof fog === 'object' && fog.color) || background;
  return [c[0], c[1], c[2], d];
};
