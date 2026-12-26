// The vertices of a scene as the renderers keep them on the GPU: the solid triangles of its parts one after another, the glass
// ones (alpha < 1) apart, to be sorted. When the first parts are the ones of the last time (a scene that is loading, an object
// added or changed at the end), they stay where they are and only the rest is packed and uploaded.
import type { Mesh, Vec3 } from './types.js';
import type { PartRange } from './cull.js';
import type { VolumeAtlas } from './volume.js';
import { boundsOf } from './cull.js';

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
export const roomFor = (need: number, had: number, stride: number): number => Math.max(need, Math.ceil((had * 1.5) / stride) * stride);

export const createSoup = (floats: number, atlas: VolumeAtlas): Soup => {
  const tri = 3 * floats;
  let last: { v: Float32Array; solidEnd: number; glassEnd: number }[] = [];
  let ranged = false;
  let volumes = false; // a block of the atlas is in use: its place changes with the others, so nothing is kept
  const soup: Soup = {
    ranges: [],
    glass: [],
    update(built, meshes) {
      let keep = 0;
      if (!volumes && ranged === Boolean(meshes)) while (keep < built.length && keep < last.length && built[keep] === last[keep]!.v) keep++;
      const had = last.length ? last[last.length - 1]!.glassEnd : 0;
      const from = keep ? last[keep - 1]!.solidEnd : 0;
      const glassFrom = keep ? last[keep - 1]!.glassEnd : 0;
      if (!keep) atlas.begin();
      last.length = keep;
      soup.ranges.length = meshes ? keep : 0;
      soup.glass.length = glassFrom;
      ranged = Boolean(meshes);

      let size = 0;
      for (let i = keep; i < built.length; i++) size += built[i]!.length;
      const all = new Float32Array(size);
      let at = 0; // the next part's place in `all`
      let end = 0; // the solid triangles, moved together, end here (never after `at`)
      for (let i = keep; i < built.length; i++) {
        const v = built[i]!;
        const stop = at + v.length;
        all.set(v, at);
        atlas.place(all, at, v.length, floats);
        const start = end;
        const glassAt: number[] = [];
        for (let o = at; o < stop; o += tri) if (all[o + 11]! < 1) glassAt.push(o);
        if (glassAt.length) {
          const src = new Float32Array(glassAt.length * tri);
          glassAt.forEach((o, k) => {
            src.set(all.subarray(o, o + tri), k * tri);
            const c = [0, 1, 2].map((a) => (all[o + a]! + all[o + floats + a]! + all[o + 2 * floats + a]!) / 3) as Vec3;
            soup.glass.push({ c, src, at: k * tri });
          });
        }
        // the runs between the glass triangles
        let run = at;
        for (const o of [...glassAt, stop]) {
          if (o > run) {
            if (run !== end) all.copyWithin(end, run, o);
            end += o - run;
          }
          run = o + tri;
        }
        at = stop;
        last.push({ v, solidEnd: from + end, glassEnd: soup.glass.length });
        if (meshes) {
          const b = boundsOf(meshes[i]!);
          soup.ranges.push({ first: (from + start) / floats, count: (end - start) / floats, c: b.c, r: b.r });
        }
      }
      const volume = atlas.texture();
      volumes = volume !== null;
      return { from, data: all.subarray(0, end), length: from + end, glass: soup.glass.length !== glassFrom || had !== glassFrom, volume };
    },
  };
  return soup;
};
