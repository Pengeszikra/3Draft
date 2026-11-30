// Finds and repairs z-fighting (coplanar overlapping faces) in 3Draft scene files.
//
//   node scripts/fix-coplanar.mjs model.3draft [more.3draft ...]          report only
//   node scripts/fix-coplanar.mjs --write model.3draft                    repair in place
//   node scripts/fix-coplanar.mjs --write --lift 0.01 model.3draft        lift by 1 cm instead of 1e-4 of the scene size
//
// Only objects with a `mesh` are looked at (instances of a `proto`, planets, galaxies are left as they are). The rules
// are fixCoplanar's (src/coplanar.ts): the smaller of two differently coloured faces in one plane is lifted off it, a
// pane of glass covered by an identical pane is removed, the same opaque look is left (nothing to see).

import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { findCoplanar, fixCoplanar } from '../dist/index.js';

const round = (n) => Math.round(n * 1e6) / 1e6;

/** Palette of a scene file: an array of { name, ... } or already a { name: material } object. */
export const paletteOf = (scene) => (Array.isArray(scene.palette) ? Object.fromEntries(scene.palette.map((m) => [m.name, m])) : (scene.palette ?? {}));

/** Repairs one parsed scene. Returns { scene, report } (the scene is a new object, the input is not changed). */
export const fixScene = (scene, opts = {}) => {
  const palette = paletteOf(scene);
  const objects = scene.objects ?? [];
  const idx = objects.map((o, i) => (o?.mesh ? i : -1)).filter((i) => i >= 0);
  const meshes = idx.map((i) => objects[i]);
  const visible = (list) => list.filter((o) => !o.sameLook); // different colours: these flicker
  const before = visible(findCoplanar(meshes, palette, opts));
  const fix = fixCoplanar(meshes, palette, opts);
  const out = objects.slice();
  fix.objects.forEach((o, k) => {
    if (o === meshes[k]) return;
    out[idx[k]] = { ...o, mesh: { ...o.mesh, positions: o.mesh.positions.map((p) => p.map(round)) } };
  });
  const after = visible(findCoplanar(out.filter((o) => o?.mesh), palette, opts));
  const name = (r) => meshes[r.object].name ?? `#${idx[r.object]}`;
  const count = (refs) => refs.reduce((m, r) => ((m[name(r)] = (m[name(r)] ?? 0) + 1), m), {});
  return {
    scene: { ...scene, objects: out },
    report: { before: before.length, after: after.length, lift: fix.lift, lifted: count(fix.lifted), removed: count(fix.removed), notes: fix.notes, changed: fix.lifted.length + fix.removed.length > 0 },
  };
};

const main = (argv) => {
  const write = argv.includes('--write');
  const li = argv.indexOf('--lift');
  const opts = li >= 0 ? { lift: Number(argv[li + 1]) } : {};
  const files = argv.filter((a, i) => !a.startsWith('--') && !(li >= 0 && i === li + 1));
  if (!files.length) {
    console.error('usage: node scripts/fix-coplanar.mjs [--write] [--lift metres] file.3draft ...');
    process.exit(2);
  }
  for (const file of files) {
    const scene = JSON.parse(readFileSync(file, 'utf8'));
    if (!Array.isArray(scene.objects)) {
      console.log(`${file}: no objects`);
      continue;
    }
    const { scene: fixed, report } = fixScene(scene, opts);
    console.log(`${file}: ${report.before} flickering coplanar pair(s) -> ${report.after}`);
    for (const n of report.notes) console.log(`  ${n}`);
    for (const [k, v] of Object.entries(report.lifted)) console.log(`  lifted  ${v} × ${k}`);
    for (const [k, v] of Object.entries(report.removed)) console.log(`  removed ${v} × ${k}`);
    if (write && report.changed) {
      writeFileSync(file, JSON.stringify(fixed));
      console.log('  written');
    }
  }
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2));
