import type { Vec3 } from './types.js';
export type Tri = [number, number, number];
/** The fan of n corners, made once per n (read only: the same arrays every time). */
export declare const fanOf: (n: number) => readonly Tri[];
/** Indices into `pts`, three per triangle, `pts.length - 2` triangles. */
export declare const triangulate: (pts: Vec3[]) => Tri[];
