import type { Face } from './types.js';
export interface Material {
    /** #rrggbb. */
    color: string;
    /** 0 = paint, 1 = metal (reflects the sky and the ground, tinted by the color). */
    metal?: number;
    /** 0 = mirror-like, 1 = matte; widens the highlight. */
    rough?: number;
    /** 1 = solid, 0 = invisible. Blended over what is behind it (WebGPU: a second pass, far to near). */
    alpha?: number;
    /** 0..5: how much the color glows on its own, unlit. Up to 1 it fades from lit to flat colour; above 1 (WebGPU `tonemap`) it is a light source: that many times brighter. */
    emit?: number;
    /** 0..1: soft, skin-like light. The light wraps round the form and a warm, scattered band shows where light turns to shade. */
    soft?: number;
    /** A screen: a page shown on every four-cornered face of this material (the viewer puts an iframe over the picture, warped to the face). The renderers ignore it. */
    url?: string;
    /**
     * A scene screen: the address of a 3Draft scene file (.json, relative to the page or absolute) played on every four-cornered face
     * of this material. The viewer shows it like a `url` screen: its own player (`?show=<scene>`) in an iframe, the camera turning
     * round the middle of the model. The renderers ignore it.
     */
    scene?: string;
    /**
     * A procedural surface, computed per pixel from the point in space (no UV, no texture): one of PROCEDURALS by name, its
     * `seed` (another pattern of the same kind), `scale` (the size of its features in model units, default 0.25) and `amount`
     * (0..1: how much of it, default 0.5). The colour, metal and rough above are its base (rust: the iron under it). The GPU
     * renderers draw it; the SVG export and the software renderers show the base. `worn` and `rust` follow the model's shape:
     * its outer edges and its creases (edges.ts), in a band `edge` model units wide (default 0.05). `cloud` and `foliage` fill
     * the volume: the ellipsoid in the object's bounding box, marched per pixel (VOLUME_PROCEDURALS).
     */
    procedural?: Procedural;
}
export interface Procedural {
    kind: string;
    seed?: number;
    scale?: number;
    amount?: number;
    /** worn, rust: how wide the band along the edges and creases is, in model units (Blender's bevel radius). */
    edge?: number;
}
/** The procedurals the shaders know (their number in the shaders is the index + 1; 0: none). */
export declare const PROCEDURALS: readonly ["rust", "marble", "wood", "granite", "patina", "worn", "cloud", "foliage"];
export declare const PROCEDURAL_DEFAULTS: {
    readonly seed: 1;
    readonly scale: 0.25;
    readonly amount: 0.5;
    readonly edge: 0.05;
};
/** The procedurals that read the model's shape (the edge attributes of buildVertices). */
export declare const EDGE_PROCEDURALS: readonly string[];
/**
 * The procedurals that fill the volume instead of painting the surface: the shaders march the ray through the ellipsoid in
 * the object's bounding box (buildVertices hands it over in place of the edge data); the faces only mark where it is.
 * cloud: a lit, see-through puff (drawn with the see-through faces); foliage: a crown of leaf clumps, solid where it is.
 */
export declare const VOLUME_PROCEDURALS: readonly string[];
export type Palette = Record<string, Material>;
/** What a face is made of, all numbers filled in. */
export interface Surface {
    color: string;
    metal: number;
    rough: number;
    alpha: number;
    emit: number;
    soft: number;
    /** The procedural as the shaders take it: [kind (1.. as PROCEDURALS + 1; 0 none), seed, scale, amount]. */
    proc: [number, number, number, number];
    /** The edge band's width (model units) when the procedural reads the shape, else 0. */
    edge: number;
    /** The procedural fills the object's volume (VOLUME_PROCEDURALS). */
    volume: boolean;
}
/** A procedural as four numbers for the shaders (an unknown kind: none). */
export declare const procOf: (p?: Procedural) => [number, number, number, number];
export declare const EMIT_MAX = 5;
export declare const FALLBACK_COLOR = "#c8c8c8";
export declare const DEFAULTS: {
    readonly metal: 0;
    readonly rough: 0.7;
    readonly alpha: 1;
    readonly emit: 0;
    readonly soft: 0;
};
/** The surface of a face: its palette entry when it names one, else just its color with default properties. */
export declare const surfaceOf: (face: Pick<Face, "color" | "mat">, palette?: Palette) => Surface;
