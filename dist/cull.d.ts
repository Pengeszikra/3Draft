import type { Camera, Hit, Mesh, Vec3 } from './types.js';
export interface Bounds {
    /** centre and radius of a sphere round every point */
    c: Vec3;
    r: number;
}
/** The bounding sphere of a mesh (the middle of its box, out to its farthest point); kept while the mesh stays the same. */
export declare const boundsOf: (mesh: Mesh) => Bounds;
/**
 * Can the camera see any of the sphere? Outside the view's four sides, behind the eye, or smaller on screen than `minPixels`
 * across: no. (A conservative test: a sphere near a corner may be drawn though it is just outside; never the other way.)
 */
export declare const sphereVisible: (cam: Camera, c: Vec3, r: number, minPixels?: number) => boolean;
/** A run of vertices that belongs to one part: where it starts, how many, and the part's bounds. */
export interface PartRange {
    first: number;
    count: number;
    c: Vec3;
    r: number;
}
/** The runs to draw: the parts the camera sees (nearer than `maxDistance`: beyond the fog), neighbouring runs joined. */
export declare const visibleRanges: (cam: Camera, ranges: PartRange[], maxDistance?: number) => [number, number][];
/** A hit of pickParts: as pick()'s, `face` counted across all the parts in their order (as in merge(...parts)), and the part. */
export type PartHit = Hit & {
    part: number;
    partFace: number;
};
/**
 * pick() over many parts: only the parts whose bounding sphere the ray goes through are looked into, nearest first, and the
 * search stops once the next sphere starts farther away than the hit already found. The face index is the one the same face
 * has in merge(...parts), so it fits a scene made by merging the parts. `pickOne` may stand in for pick() (a faster kernel).
 */
export declare const pickParts: (parts: Mesh[], cam: Camera, px: number, py: number, { cull, pickOne }?: {
    cull?: boolean;
    pickOne?: (m: Mesh, cam: Camera, x: number, y: number, o: {
        cull?: boolean;
    }) => Hit | null;
}) => PartHit | null;
/** The fog uniform: [r, g, b, distance] (0 distance: no fog) from the fog option, its colour the background's by default. */
export declare const fogOf: (fog: number | {
    distance: number;
    color?: Vec3;
} | undefined, background: Vec3) => [number, number, number, number];
