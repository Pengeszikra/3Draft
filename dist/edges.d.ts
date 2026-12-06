import type { Mesh, Vec3 } from './types.js';
/**
 * Every face edge's signed sharpness, -1..1: face fi, edge k (from corner k to k + 1). Faces meet where their corners lie at
 * the same point (by position, so split vertices still meet). 0: flat; towards 1 the next face turns away (convex, 90 degrees
 * and more: 1), towards -1 it folds back up (concave). An open edge (no other face) counts as convex.
 */
export declare const edgeSharpness: (mesh: Mesh) => ((fi: number, k: number) => number);
/**
 * The edge attributes of one triangle (corner indices a, b, c of the face's polygon pts, n corners): per vertex the distance
 * to the edge opposite each corner in units of `radius` (only its own: the others are 0 there), and the three edges' signed
 * sharpness (a diagonal of the triangulation is not an edge: 0). → [[d0 d1 d2, s0 s1 s2] for a, for b, for c]
 */
export declare const triangleEdges: (pts: Vec3[], tri: number[], sharp: (k: number) => number, radius: number) => number[][];
/**
 * The bounding boxes of a mesh's parts (faces joined by a shared corner, matched by position) for the volume procedurals:
 * `(fi) => [centre x, y, z, half size x, y, z]` of the part face `fi` belongs to. Only the faces `use` picks are joined and
 * measured (the others get their own box, never asked for).
 */
export declare const partBounds: (mesh: Mesh, use?: (fi: number) => boolean) => ((fi: number) => number[]);
