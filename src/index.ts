// 3Draft: minimalist AI first 3D engine.
// Current stage: points, edges and flat faces rendered to deterministic SVG
// from four fixed cameras, plus surface picking (point, normal, distance) and
// a target cross that lies on the surface under the cursor. No textures, no
// shading yet.

export const name = '3draft' as const;
export const version = '26.12.1001';

export type { Vec3, Face, Mesh, Axes, ViewName, ViewSpec, Fit, Camera, Hit, Mark } from './types.js';
export { box, extrude, merge, rotate, bounds, faceNormal, faceCenter } from './mesh.js';
export type { BoxOptions } from './mesh.js';
export { validate } from './check.js';
export { findCoplanar, fixCoplanar } from './coplanar.js';
export type { CoplanarOptions, CoplanarOverlap, CoplanarFix, FaceRef } from './coplanar.js';
export { boolean, union, subtract, intersect, health, splitParts } from './csg.js';
export { bevel } from './bevel.js';
export type { BevelResult } from './bevel.js';
export { lathe } from './lathe.js';
export type { LatheFrame } from './lathe.js';
export { textMesh, faceFrame, GLYPHS, STROKE as TEXT_STROKE, mergeFlat } from './text.js';
export type { TextFrame, TextOptions } from './text.js';
export { saw, planeThroughLine, planeThroughTriangle, sectionSegments } from './saw.js';
export type { CutPlane, Sawn } from './saw.js';
export type { BooleanOp, Health, Part } from './csg.js';
export type { Validation } from './check.js';
export { extrudeFace, moveVertices } from './edit.js';
export { VIEW_ORDER, makeCamera, orbit, project, ray } from './camera.js';
export { pick, crosshair } from './pick.js';
export { boundsOf, sphereVisible, visibleRanges, pickParts } from './cull.js';
export type { Bounds, PartRange, PartHit } from './cull.js';
export { instantiate, lodLevel } from './instances.js';
export type { Prototype, Placement } from './instances.js';
export { standOn } from './place.js';
export { createTsh, readHands, handGestures, TSH_JOINTS, TSH_BONES } from './vrtsh.js';
export type { TshFunction, TshHand, TshGestures, TshIcon, TshEvent, TshFrame, TshHandState, TshOptions } from './vrtsh.js';
export { makeJoint, jointNow, hingeTo, pivotTo, pivotTurn, railTo, railNear, springStep, springMesh, carried, holderOf, moveMesh, applyRigid, frameOf, toWorld, toLocal, closestOnPath, pathLength, pointAlong, axisAngle, pickFrame, ID3 } from './joints.js';
export type { Joint as MechJoint, JointSpec, JointType, JointNow, Rigid, M3 } from './joints.js';
export type { StandOptions, Frame } from './place.js';
export { paintOrder } from './order.js';
export type { PaintItem } from './order.js';
export { createGpu, viewProjection, reversedViewProjection, reverseZ, DEPTH_FORMAT, buildVertices, cornerNormals, buildInstances, buildSkinVertices, MAX_BONES, SKIN_FLOATS, buildScreenQuads, SCREEN_FLOATS, defaultLight, defaultMaterial, mul4 } from './gpu.js';
export { createGl } from './gl.js';
export type { Gpu, GpuLight, GpuMaterial, GpuRenderOptions, GpuSkin, GpuScreen, GpuXrEye, Instance, Pixels } from './gpu.js';
export { renderView, renderViews, renderSheet } from './svg.js';
export type { RenderOptions } from './svg.js';
export { surfaceOf, DEFAULTS as MATERIAL_DEFAULTS } from './material.js';
export type { Material, Palette, Surface } from './material.js';
export { displayVersion } from './version.js';

export interface Info {
  name: string;
  version: string;
  stage: 'pre-alpha';
  goals: string[];
}

/** Short, machine-readable description of the current state of the package. */
export const info = (): Info => ({
  name,
  version,
  stage: 'pre-alpha',
  goals: [
    'single palette texture, UVs point at one texel per face',
    'WASM core (HEXAW / Rust) behind a thin ABI',
    'WebGPU renderer with WebGL2 fallback',
    'deterministic SVG preview for AI feedback loops',
  ],
});
export { initKernel } from './kernel.js';
export type { Kernel } from './kernel.js';
export { createRaster, rasterJs, rasterOrder } from './raster.js';
export type { Raster, RasterImage, RasterOptions, ScreenTri } from './raster.js';
export { insertVertex, cutFace, moveVertex, fillLoop, addLine, findLoop, nearestSurface, wireFromSegments, moveVertexSet, reshape, outlineOf } from './wire.js';
export { triangulate } from './triangulate.js';
export { galaxyPoints } from './galaxy.js';
export { planetInstances, inv4, PLANET_FLOATS } from './planet.js';
export type { Planet, PlanetKind } from './planet.js';
export { skyScene, skyPrototypes, skyAt, starClass, starTint, exoClass, exoRecipe, EXO_RECIPES, SKY_PALETTE, SKY_TYPES, STAR_CLASSES, LY_PER_PC, LY_PER_AU, LY_PER_KM, SUN_RADIUS_LY, EARTH_RADIUS_LY } from './sky.js';
export type { SkyResult } from './sky.js';
export type { GalaxyRecipe, GalaxyKind, GalaxyPoints } from './galaxy.js';
export { buildEdges, buildMarks, MARK_FLOATS, sceneEdges, edgeCrease } from './gpu.js';
export type { Tri } from './triangulate.js';
export type { Wire } from './wire.js';
export { humanoidRig, posed, posedJoints, boneMatrices, poseLift, walkPose, HUMANOID_POSES, HUMANOID_JOINTS } from './rig.js';
export type { Joint, Weights, Rig, Pose, PoseOptions } from './rig.js';
export { buildCharacter, normalizeCharacter, variateCharacter, CHARACTER_VERSION, CHARACTER_PRESETS, CHARACTER_RANGES, CHARACTER_PARTS, FACE_SHAPES, HAIR_STYLES, BEARD_STYLES, OUTFITS, PROPS, CHARACTER_MATERIALS, CHARACTER_SKINS, CHARACTER_HAIRS, CHARACTER_CLOTHS, characterPalette } from './character.js';
export type { CharacterSpec, Character, CharacterPart, CharacterPartId, CharacterBase, FaceShape, HairStyle, BeardStyle, OutfitKind, PropKind } from './character.js';
