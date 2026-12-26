import type { Mesh, Vec3 } from './types.js';
import type { PartRange } from './cull.js';
import type { VolumeAtlas } from './volume.js';
/** One see-through triangle: its centre, and where its three vertices are. */
export interface GlassTriangle {
    c: Vec3;
    src: Float32Array;
    at: number;
}
export interface SoupChange {
    /** The solid floats before this one are the same as after the last update. */
    from: number;
    /** The solid floats from there on. */
    data: Float32Array;
    /** All the solid floats now. */
    length: number;
    /** The glass triangles are not the ones of the last time (sort them again). */
    glass: boolean;
    /** The atlas's texture for them (null: nothing has volume). */
    volume: ReturnType<VolumeAtlas['texture']>;
}
export interface Soup {
    /** The vertices of every part (buildVertices; the same array for a part that did not change: they are never written to). */
    update(built: Float32Array[], meshes?: Mesh[]): SoupChange;
    /** Per part its run of solid vertices and its bounds (empty without `meshes`). */
    ranges: PartRange[];
    glass: GlassTriangle[];
}
/** Room for a buffer that has to hold `need` bytes and keeps growing: half as much again as before, in whole vertices. */
export declare const roomFor: (need: number, had: number, stride: number) => number;
export declare const createSoup: (floats: number, atlas: VolumeAtlas) => Soup;
