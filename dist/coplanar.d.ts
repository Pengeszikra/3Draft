import type { Palette } from './material.js';
import type { Mesh } from './types.js';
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
type Obj = {
    mesh: Mesh;
};
/** Every pair of overlapping faces that face the same way in the same plane (z-fighting), biggest overlap first. */
export declare const findCoplanar: (objects: Obj[], palette?: Palette, opts?: CoplanarOptions) => CoplanarOverlap[];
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
/**
 * Repairs z-fighting: lifts the smaller of two differently coloured coplanar faces off the plane, removes see-through
 * panes covered by an identical one. Returns new objects; the input is not changed.
 */
export declare const fixCoplanar: <T extends Obj>(objects: T[], palette?: Palette, opts?: CoplanarOptions) => CoplanarFix<T>;
export {};
