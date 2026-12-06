// Materials are data. A palette is a plain object { name: Material }; a face points at an entry by name
// (`face.mat`) and keeps its own `color` as a fallback, so a mesh still looks right without the palette.
// One shader draws all of them; the numbers below are the only knobs.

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
export const PROCEDURALS = ['rust', 'marble', 'wood', 'granite', 'patina', 'worn', 'cloud', 'foliage'] as const;
export const PROCEDURAL_DEFAULTS = { seed: 1, scale: 0.25, amount: 0.5, edge: 0.05 } as const;
/** The procedurals that read the model's shape (the edge attributes of buildVertices). */
export const EDGE_PROCEDURALS: readonly string[] = ['rust', 'worn'];
/**
 * The procedurals that fill the volume instead of painting the surface: the shaders march the ray through the ellipsoid in
 * the object's bounding box (buildVertices hands it over in place of the edge data); the faces only mark where it is.
 * cloud: a lit, see-through puff (drawn with the see-through faces); foliage: a crown of leaf clumps, solid where it is.
 */
export const VOLUME_PROCEDURALS: readonly string[] = ['cloud', 'foliage'];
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
export const procOf = (p?: Procedural): [number, number, number, number] => {
  const kind = p ? (PROCEDURALS as readonly string[]).indexOf(p.kind) + 1 : 0;
  if (!p || kind <= 0) return [0, 0, 0, 0];
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  return [kind, Math.abs(Math.round(num(p.seed, PROCEDURAL_DEFAULTS.seed))) % 16777216, Math.max(1e-4, num(p.scale, PROCEDURAL_DEFAULTS.scale)), clamp(p.amount, PROCEDURAL_DEFAULTS.amount)];
};

const clamp = (n: unknown, fallback: number, max = 1): number => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : fallback);
export const EMIT_MAX = 5;

export const FALLBACK_COLOR = '#c8c8c8';
export const DEFAULTS = { metal: 0, rough: 0.7, alpha: 1, emit: 0, soft: 0 } as const;

/** The surface of a face: its palette entry when it names one, else just its color with default properties. */
export const surfaceOf = (face: Pick<Face, 'color' | 'mat'>, palette?: Palette): Surface => {
  const m = face.mat !== undefined ? palette?.[face.mat] : undefined;
  const kind = m?.procedural?.kind;
  const volume = kind !== undefined && VOLUME_PROCEDURALS.includes(kind);
  return {
    color: m?.color ?? face.color ?? FALLBACK_COLOR,
    metal: clamp(m?.metal, DEFAULTS.metal),
    rough: clamp(m?.rough, DEFAULTS.rough),
    alpha: kind === 'cloud' ? Math.min(0.99, clamp(m?.alpha, DEFAULTS.alpha)) : clamp(m?.alpha, DEFAULTS.alpha), // (a cloud is blended: with the see-through faces)
    emit: clamp(m?.emit, DEFAULTS.emit, EMIT_MAX),
    soft: clamp(m?.soft, DEFAULTS.soft),
    proc: procOf(m?.procedural),
    edge: m?.procedural && EDGE_PROCEDURALS.includes(m.procedural.kind) ? Math.max(1e-6, typeof m.procedural.edge === 'number' && m.procedural.edge > 0 ? m.procedural.edge : PROCEDURAL_DEFAULTS.edge) : 0,
    volume,
  };
};
