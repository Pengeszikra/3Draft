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
/** One part's block: kind 7 cloud, 8 foliage; c, r the part's centre and half size; seed as the material gives it. */
export declare const bakeBlock: (kind: number, seed: number, scale: number, amount: number, c: number[], r: number[]) => VolumeBlock;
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
