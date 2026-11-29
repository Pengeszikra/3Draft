import type { Vec3 } from './types.js';
/** One triangle on the screen: a b c are [x, y, depth] (x y in pixels, smaller depth is nearer). */
export interface ScreenTri {
    a: Vec3;
    b: Vec3;
    c: Vec3;
    /** r g b, 0..255 */
    color: [number, number, number];
    /** 0..1 (1, the default: opaque) */
    alpha?: number;
    /** what the ids buffer holds where this triangle is seen first (the face number) */
    id: number;
}
/** A drawn picture: rgb 3 bytes a pixel, set 1 where something was drawn, ids the face seen first (-1: none), depth the nearest opaque surface (Infinity: none). */
export interface RasterImage {
    width: number;
    height: number;
    rgb: Uint8Array;
    set: Uint8Array;
    ids: Int32Array;
    depth: Float64Array;
}
export interface RasterOptions {
    width: number;
    height: number;
    /** what a transparent face is blended over where nothing was drawn yet (default black) */
    background?: [number, number, number];
    /** the triangles are already in drawing order (default: rasterOrder() puts them in it) */
    ordered?: boolean;
}
export interface Raster {
    draw(tris: ScreenTri[], options: RasterOptions): RasterImage;
    /** 'wasm' (the HEXAW kernel) or 'js' (rasterJs, where WebAssembly is not available) */
    readonly kind: 'wasm' | 'js';
}
/**
 * The drawing order: the opaque triangles first (as they come), then the transparent ones from far to near (by their
 * mean depth; equal depths keep their order). Triangles with a non-finite corner and fully transparent ones are left out.
 */
export declare const rasterOrder: (tris: ScreenTri[]) => ScreenTri[];
/** The rasterizer in TypeScript, the kernel's arithmetic step for step. */
export declare const rasterJs: (tris: ScreenTri[], { width: W, height: H, background, ordered }: RasterOptions) => RasterImage;
/**
 * The rasterizer: the HEXAW kernel where WebAssembly runs (compiled synchronously: it is 906 bytes), rasterJs otherwise.
 * One instance keeps its memory between frames.
 */
export declare const createRaster: () => Raster;
