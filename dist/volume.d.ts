/** The shaders' hash3: the same integer hash, so the same cells for the same seed. */
export declare const hash3: (x: number, y: number, z: number, seed: number) => number;
/** The shaders' value noise. */
export declare const vnoise: (px: number, py: number, pz: number, seed: number) => number;
export interface VolumeBlock {
    origin: [number, number, number];
    dims: [number, number, number];
    /** RGBA8, x fastest, then y, then z */
    data: Uint8Array;
}
/**
 * Which cells lie wholly inside the closed triangle soup `tris` (9 numbers a triangle): a cell counts when its eight corners,
 * pulled a hair towards its middle (so a face lying on the grid still keeps its cells), are all inside (rays along x, the
 * crossings counted). 1 inside, 0 not; x fastest.
 */
export declare const solidCells: (tris: Float32Array, origin: number[], dims: number[], scale: number) => Uint8Array;
/**
 * One part's block: kind 7 cloud, 8 foliage; c, r the part's centre and half size; seed as the material gives it; `tris` the
 * part's triangles (9 numbers each): only cells wholly inside them are used (without: the ellipsoid in the box).
 */
export declare const bakeBlock: (kind: number, seed: number, scale: number, amount: number, c: number[], r: number[], tris?: Float32Array) => VolumeBlock;
export interface VolumeAtlas {
    /** Bakes or finds the blocks of the volume vertices in all[from, from + count), and rewrites their ed, es, pr.y (see above). */
    place(all: Float32Array, from: number, count: number, floats: number): void;
    /** The texture after the last place since `begin`: null when nothing has volume (bind an empty one). */
    texture(): {
        data: Uint8Array;
        w: number;
        h: number;
        d: number;
        key: string;
    } | null;
    /** Starts a new upload: the blocks placed from now on make the texture. */
    begin(): void;
}
/** An atlas kept by a renderer: blocks are baked once per (material, part) and kept while they are in use. */
export declare const createVolumeAtlas: (maxDepth?: number) => VolumeAtlas;
