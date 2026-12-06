// 3Draft's WebGPU shader: the meshes, instances, the sky and screen quads, lines and marks (entry points vs, vss, vsi,
// vsq, vsl, vsm / fs, fsq, fsh, fsl, fsm). The source of truth: scripts/build.mjs puts it into src/shaders.ts
// (MAIN_WGSL) for gpu.ts; the Rust ports include this file as it is. GLSL twin for WebGL: src/gl.ts.
struct U {
  vp : mat4x4<f32>,
  light : vec4<f32>,   // xyz: direction towards the light
  sky : vec4<f32>,
  ground : vec4<f32>,
  eye : vec4<f32>,
  mat : vec4<f32>,     // ambient, diffuse, specular, shininess
  fx : vec4<f32>,      // filmic (0 or 1), exposure, emission gain, studio (0 or 1)
  fill : vec4<f32>,    // studio: xyz direction towards the fill light, w intensity
  rim : vec4<f32>,     // studio: xyz direction towards the rim light, w intensity
  res : vec4<f32>,     // marks: canvas pixels (x, y), device pixels per CSS pixel (z); w: number of glow lights
  lpos : array<vec4<f32>, 16>, // glow lights: xyz position, w reach
  lcol : array<vec4<f32>, 16>, // rgb colour times intensity
  vpe : mat4x4<f32>,   // the marks: the view-projection with the eye at the origin (their points come relative to the eye)
  mk : vec4<f32>,      // the marks: x = device pixels per unit of (length / depth) (the focal length in pixels)
  fog : vec4<f32>,     // distance fog: rgb its colour, w the distance where it is (nearly) all fog; 0: none
};
@group(0) @binding(0) var<uniform> u : U;
// logarithmic depth (u.eye.w = 1 / the smallest distance that needs depth; 0: the usual depth from the projection)
fn ld(p0 : vec4<f32>) -> vec4<f32> {
  var p = p0;
  // the depth is reversed (gpu.ts DEPTH_FORMAT): near 1, far 0
  if (u.eye.w > 0.0) { p.z = (1.0 - log2(max(1e-6, u.eye.w * p.w + 1.0)) / log2(u.eye.w * 1e12 + 1.0)) * p.w; }
  return p;
}
struct Bones { r : array<vec4<f32>, 192>, emission : array<vec4<f32>, 16> }; // three rows per joint (MAX_BONES = 64 in gpu.ts), then emission gains
@group(0) @binding(1) var<uniform> bones : Bones;

struct VIn { @location(0) pos : vec3<f32>, @location(1) nrm : vec3<f32>, @location(2) col : vec3<f32>, @location(8) mat : vec4<f32>, @location(9) soft : f32, @location(12) pr : vec4<f32>, @location(13) ed : vec3<f32>, @location(14) es : vec3<f32> };
struct VOut {
  @builtin(position) p : vec4<f32>,
  @location(0) n : vec3<f32>,
  @location(1) c : vec3<f32>,
  @location(2) w : vec3<f32>,
  @location(3) m : vec4<f32>,   // metal, rough, alpha, emit
  @location(4) s : f32,         // soft
  @location(5) pr : vec4<f32>,  // procedural: kind, seed, scale, amount (material.ts procOf)
  @location(6) ed : vec3<f32>,  // the distances to the triangle's edges, in edge radii (edges.ts)
  @location(7) es : vec3<f32>,  // those edges' sharpness: + convex, - concave, 0 none
};

@vertex fn vs(i : VIn) -> VOut {
  var o : VOut;
  o.p = ld(u.vp * vec4<f32>(i.pos, 1.0));
  o.n = i.nrm;
  o.c = i.col;
  o.w = i.pos;
  o.m = i.mat;
  o.s = i.soft;
  o.pr = i.pr;
  o.ed = i.ed;
  o.es = i.es;
  return o;
}

struct SIn {
  @location(0) pos : vec3<f32>, @location(1) nrm : vec3<f32>, @location(2) col : vec3<f32>, @location(8) mat : vec4<f32>, @location(9) soft : f32, @location(12) pr : vec4<f32>, @location(13) ed : vec3<f32>, @location(14) es : vec3<f32>,
  @location(10) j : vec4<f32>, @location(11) wt : vec4<f32>,
};
fn bone(k : u32, p : vec4<f32>) -> vec3<f32> {
  return vec3<f32>(dot(bones.r[k * 3u], p), dot(bones.r[k * 3u + 1u], p), dot(bones.r[k * 3u + 2u], p));
}
// a skinned figure: every vertex is moved by up to four joints, mixed by its weights (the normal by their turns)
@vertex fn vss(i : SIn) -> VOut {
  var o : VOut;
  var p = vec3<f32>(0.0);
  var n = vec3<f32>(0.0);
  var emission = 0.0;
  for (var c = 0u; c < 4u; c = c + 1u) {
    let w = i.wt[c];
    if (w > 0.0) {
      let k = u32(i.j[c] + 0.5);
      p = p + bone(k, vec4<f32>(i.pos, 1.0)) * w;
      n = n + bone(k, vec4<f32>(i.nrm, 0.0)) * w;
      emission = emission + bones.emission[k / 4u][k % 4u] * w;
    }
  }
  o.p = ld(u.vp * vec4<f32>(p, 1.0));
  o.n = n;
  o.c = i.col;
  o.w = p;
  o.m = i.mat;
  o.m.w = o.m.w * emission;
  o.s = i.soft;
  o.pr = i.pr;
  o.ed = i.ed;
  o.es = i.es;
  return o;
}

// a screen: a picture on a quad, as it is (a display does not take the scene's light)
@group(1) @binding(0) var scrSampler : sampler;
@group(1) @binding(1) var scrTex : texture_2d<f32>;
struct QOut { @builtin(position) p : vec4<f32>, @location(0) uv : vec2<f32> };
@vertex fn vsq(@location(0) pos : vec3<f32>, @location(1) uv : vec2<f32>) -> QOut {
  var o : QOut;
  o.p = ld(u.vp * vec4<f32>(pos, 1.0));
  o.uv = uv;
  return o;
}
@fragment fn fsq(i : QOut) -> @location(0) vec4<f32> {
  return vec4<f32>(textureSample(scrTex, scrSampler, i.uv).rgb, 1.0);
}
// a hole: transparent, so what lies behind the canvas shows through
@fragment fn fsh(i : QOut) -> @location(0) vec4<f32> {
  return vec4<f32>(0.0);
}

struct IIn {
  @location(0) pos : vec3<f32>, @location(1) nrm : vec3<f32>,
  @location(3) at : vec3<f32>, @location(4) ex : vec3<f32>, @location(5) ey : vec3<f32>, @location(6) ez : vec3<f32>,
  @location(7) col : vec3<f32>,
};

// the same prototype drawn many times: its frame (ex, ey, ez, scaled axes scale it) and position come per instance
@vertex fn vsi(i : IIn) -> VOut {
  var o : VOut;
  let w = i.at + i.ex * i.pos.x + i.ey * i.pos.y + i.ez * i.pos.z;
  o.p = ld(u.vp * vec4<f32>(w, 1.0));
  // the axes may be scaled (a thin long bar from the same prototype): normals follow the unit axes
  o.n = normalize(i.ex) * i.nrm.x + normalize(i.ey) * i.nrm.y + normalize(i.ez) * i.nrm.z;
  o.c = i.col;
  o.w = w;
  o.m = vec4<f32>(0.0, 0.7, 1.0, 0.0);
  o.s = 0.0;
  o.pr = vec4<f32>(0.0);
  o.ed = vec3<f32>(9.0);
  o.es = vec3<f32>(0.0);
  return o;
}

// the edge lines: 1 pixel, nudged a hair towards the eye so they win against the faces they lie on (the depth is reversed and
// about 1 / distance, so a relative nudge is the same small step at every distance)
@vertex fn vsl(@location(0) pos : vec3<f32>) -> @builtin(position) vec4<f32> {
  var p = ld(u.vp * vec4<f32>(pos, 1.0));
  p.z = min(p.z * 1.0003, p.w);
  return p;
}
@fragment fn fsl() -> @location(0) vec4<f32> {
  // dark lines on the lit picture; with no light the picture is dark, so the lines turn light
  let g = select(0.0, 0.85, u.light.w > 0.5);
  return vec4<f32>(g, g, g, select(0.4, 0.55, u.light.w > 0.5));
}

// the marks: thick round-capped segments, expanded to screen-space quads, drawn over everything (no depth test)
struct MOut { @builtin(position) p : vec4<f32>, @location(0) q : vec2<f32>, @location(1) c : vec4<f32>, @location(2) h : vec3<f32>, @location(3) dsh : vec2<f32> };
@vertex fn vsm(@builtin(vertex_index) vi : u32, @location(0) a : vec3<f32>, @location(1) b : vec3<f32>, @location(2) col : vec4<f32>, @location(3) wd : f32, @location(4) dl : vec3<f32>) -> MOut {
  var o : MOut;
  // the points are relative to the eye (buildMarks, in doubles): the eye-centred matrix keeps them exact near the camera
  var ca = u.vpe * vec4<f32>(a, 1.0);
  var cb = u.vpe * vec4<f32>(b, 1.0);
  var sa = dl.y;
  var sb = dl.z;
  // the near cut: with log depth anything just in front of the eye is drawn, but never nearer than 1e-5 of the segment's far end
  // (a point cut at w ~ 0 lands ~1e15 px away, where float32 loses the line's direction: stray lines across the screen)
  let e = max(select(0.001, 1e-13, u.eye.w > 0.0), 1e-5 * max(ca.w, cb.w));
  o.p = vec4<f32>(2.0, 2.0, 2.0, 1.0);
  if (ca.w < e && cb.w < e) { return o; }
  if (ca.w < e) { let k = (e - ca.w) / (cb.w - ca.w); ca = mix(ca, cb, k); sa = mix(sa, sb, k); }
  if (cb.w < e) { let k = (e - cb.w) / (ca.w - cb.w); cb = mix(cb, ca, k); sb = mix(sb, sa, k); }
  let half = vec2<f32>(u.res.x, u.res.y) * 0.5;
  var pa = ca.xy / ca.w * half;
  var pb = cb.xy / cb.w * half;
  // the screen guard band: the segment is cut to 4x the picture before the quad is built, so no corner lies far off screen (a real
  // GPU's rasteriser may mangle a triangle with a corner ~1e12 px away: a stray line across the picture)
  {
    let G = max(half.x, half.y) * 4.0;
    let dd = pb - pa;
    var t0 = 0.0;
    var t1 = 1.0;
    let ps = array<f32, 4>(-dd.x, dd.x, -dd.y, dd.y);
    let qs = array<f32, 4>(pa.x + G, G - pa.x, pa.y + G, G - pa.y);
    for (var k = 0; k < 4; k++) {
      let pp = ps[k];
      let qq = qs[k];
      if (abs(pp) < 1e-20) { if (qq < 0.0) { return o; } }
      else { let r = qq / pp; if (pp < 0.0) { t0 = max(t0, r); } else { t1 = min(t1, r); } }
    }
    if (t0 > t1) { return o; }
    let na = pa + dd * t0;
    let nb = pa + dd * t1;
    // the dash distance and the depth follow the cut (s / w is linear on screen)
    let qa = sa / ca.w;
    let qb = sb / cb.w;
    let ia = 1.0 / ca.w;
    let ib = 1.0 / cb.w;
    let ja = mix(ia, ib, t0);
    let jb = mix(ia, ib, t1);
    sa = mix(qa, qb, t0) / ja;
    sb = mix(qa, qb, t1) / jb;
    ca.w = 1.0 / ja;
    cb.w = 1.0 / jb;
    pa = na;
    pb = nb;
  }
  let len = length(pb - pa);
  var d = vec2<f32>(1.0, 0.0);
  if (len > 0.0001) { d = (pb - pa) / len; }
  let hw = wd * u.res.z * 0.5;
  let n = vec2<f32>(-d.y, d.x);
  let cx = array<f32, 6>(0.0, 1.0, 0.0, 1.0, 1.0, 0.0);
  let cy = array<f32, 6>(-1.0, -1.0, 1.0, -1.0, 1.0, 1.0);
  let t = cx[vi];
  let s = cy[vi];
  let ext = hw + 1.0;
  let along = mix(-ext, len + ext, t);
  let across = s * ext;
  let pos = pa + d * along + n * across;
  o.p = vec4<f32>(pos / half, 0.0, 1.0);
  o.q = vec2<f32>(along, across);
  o.c = col;
  o.h = vec3<f32>(len, hw, 0.0);
  // the dash phase in pixels: length along the line over depth, times the focal length; s / w interpolates linearly on screen,
  // so the pattern runs on across the joints between the segments
  let f = select(along / len, t, len <= 0.0001);
  o.dsh = vec2<f32>(mix(sa / ca.w, sb / cb.w, f) * u.mk.x, dl.x * u.res.z);
  return o;
}
@fragment fn fsm(i : MOut) -> @location(0) vec4<f32> {
  let dx = max(max(-i.q.x, i.q.x - i.h.x), 0.0);
  let dist = length(vec2<f32>(dx, i.q.y));
  var cov = clamp(i.h.y + 0.5 - dist, 0.0, 1.0);
  if (i.dsh.y > 0.0) {
    // a dash, then a gap of the same length; half a pixel of soft edge
    let m = i.dsh.x / (2.0 * i.dsh.y) - floor(i.dsh.x / (2.0 * i.dsh.y));
    let px = m * 2.0 * i.dsh.y;
    cov = cov * clamp(min(px, i.dsh.y - px) + 0.5, 0.0, 1.0);
  }
  return vec4<f32>(i.c.rgb, i.c.a * cov);
}

fn toLinear(c : vec3<f32>) -> vec3<f32> {
  return select(pow((c + 0.055) / 1.055, vec3<f32>(2.4)), c / 12.92, c <= vec3<f32>(0.04045));
}
fn toSrgb(c : vec3<f32>) -> vec3<f32> {
  return select(1.055 * pow(c, vec3<f32>(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3<f32>(0.0031308));
}
// ACES filmic curve (Narkowicz fit): highlights roll off softly instead of clipping
fn aces(x : vec3<f32>) -> vec3<f32> {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
}

// Direct light, shared by both looks: x diffuse, y highlight, z scattered light (soft materials).
// Studio: the key light is u.light (placed by the camera), plus a softer fill and a rim light that only edges the shape.
fn lights(n : vec3<f32>, v : vec3<f32>, shin : f32, soft : f32) -> vec3<f32> {
  let key = normalize(u.light.xyz);
  let ndl = dot(n, key);
  // soft: the light wraps round the form, and a warm band of scattered light sits where light turns to shade
  var diff = max((ndl + soft) / (1.0 + soft), 0.0);
  let h = normalize(key + v);
  var spec = pow(max(dot(n, h), 0.0), shin) * step(0.0, ndl);
  let scat = soft * exp(-ndl * ndl * 5.0);
  if (u.fx.w > 0.5) {
    diff = diff * 0.85; // three lights add up: the key takes a little less
    let fl = normalize(u.fill.xyz);
    diff = diff + max((dot(n, fl) + soft) / (1.0 + soft), 0.0) * u.fill.w;
    let rl = normalize(u.rim.xyz);
    let edge = pow(1.0 - max(dot(n, v), 0.0), 2.5);
    diff = diff + max(dot(n, rl), 0.0) * edge * u.rim.w * 2.0;
    let rh = normalize(rl + v);
    spec = spec + pow(max(dot(n, rh), 0.0), shin) * step(0.0, dot(n, rl)) * u.rim.w * 0.6 * edge;
  }
  return vec3<f32>(diff, spec, scat);
}

// Glow: every emitting cluster is a local light with a smooth falloff to zero at its reach, a little wrap so shade edges soften
fn glowAt(p : vec3<f32>, n : vec3<f32>) -> vec3<f32> {
  var sum = vec3<f32>(0.0);
  let cnt = u32(u.res.w);
  for (var k = 0u; k < cnt; k = k + 1u) {
    let d = u.lpos[k].xyz - p;
    let dist = max(length(d), 0.001);
    let reach = u.lpos[k].w;
    let x = dist / reach;
    var win = clamp(1.0 - x * x * x * x, 0.0, 1.0);
    win = win * win;
    let s = dist / (reach * 0.25);
    let wrap = max((dot(n, d / dist) + 0.3) / 1.3, 0.0);
    sum = sum + u.lcol[k].rgb * (win / (1.0 + s * s)) * wrap * 1.6;
  }
  return sum;
}

// The filmic path: the same light model, but in linear colour with HDR light and emission, then tone mapped.
fn filmic(i : VOut, n : vec3<f32>, l : vec3<f32>, v : vec3<f32>) -> vec4<f32> {
  let metal = i.m.x;
  let rough = i.m.y;
  let albedo = toLinear(i.c);
  let hemi = mix(toLinear(u.ground.rgb), toLinear(u.sky.rgb), n.y * 0.5 + 0.5) * u.mat.x * select(1.0, 0.7, u.fx.w > 0.5);
  let shin = mix(u.mat.w * 7.0, u.mat.w * 0.15, rough);
  let lt = lights(n, v, shin, i.s);
  let diff = lt.x * u.mat.y * 1.6;
  let spec = lt.y * mix(u.mat.z, 1.0, metal) * mix(1.0, 0.35, rough) * 2.5;
  let r = reflect(-v, n);
  // Schlick: edges mirror more, metal keeps its tint
  let f0 = mix(vec3<f32>(0.04), albedo, metal);
  let fres = f0 + (vec3<f32>(1.0) - f0) * pow(1.0 - max(dot(n, v), 0.0), 5.0) * (1.0 - rough);
  let env = mix(toLinear(u.ground.rgb) * 1.2, toLinear(u.sky.rgb) * 1.5, smoothstep(-0.25 - rough * 0.5, 0.25 + rough * 0.5, r.y));
  var lit = albedo * (hemi + vec3<f32>(diff)) * (1.0 - metal)
          + albedo * env * metal * (1.0 - 0.6 * rough)
          + env * fres * (1.0 - rough) * 0.5
          + vec3<f32>(spec) * mix(vec3<f32>(1.0), albedo, metal);
  // emission adds light, so a lamp can go above 1.0 and still keep its colour after tone mapping
  lit = lit + albedo * vec3<f32>(1.0, 0.38, 0.26) * lt.z * 0.5 * (1.0 - metal); // soft: the warm scattered band
  lit = lit + albedo * toLinear(vec3<f32>(1.0)) * glowAt(i.w, n) * (1.0 - metal);
  lit = lit + albedo * i.m.w * u.fx.z;
  return vec4<f32>(toSrgb(aces(lit * u.fx.y)), i.m.z);
}

// distance fog: the farther a point, the more of the fog's colour (squared exponential: clear near, thick towards u.fog.w)
fn fogged(c : vec4<f32>, w : vec3<f32>) -> vec4<f32> {
  if (u.fog.w <= 0.0) { return c; }
  let d = distance(u.eye.xyz, w) * 2.0 / u.fog.w;
  return vec4<f32>(mix(c.rgb, u.fog.rgb, 1.0 - exp(-d * d)), c.a);
}

@fragment fn fs(i : VOut, @builtin(front_facing) front : bool) -> @location(0) vec4<f32> {
  if (i.pr.x > 6.5 && min(i.es.x, min(i.es.y, i.es.z)) > 0.0) { return volume(i, front); }
  return fogged(shade(i, front), i.w);
}

fn shade(i0 : VOut, front : bool) -> vec4<f32> {
  var n = normalize(i0.n);
  if (!front) { n = -n; }
  var i = i0;
  if (i.pr.x > 0.5) {
    let s = procedural(i.pr, i.w, n, edgeMask(i.ed, i.es), Surf(i.c, i.m.x, i.m.y));
    i.c = s.c;
    i.m.x = s.metal;
    i.m.y = s.rough;
  }
  let l = normalize(u.light.xyz);
  let v = normalize(u.eye.xyz - i.w);
  if (u.light.w > 0.5) {
    // unlit: no light in the scene, only what glows
    let g = glowAt(i.w, n) * (1.0 - i.m.x);
    if (u.fx.x > 0.5) { return vec4<f32>(toSrgb(aces((toLinear(i.c) * (i.m.w * u.fx.z + g)) * u.fx.y)), i.m.z); }
    return vec4<f32>(clamp(i.c * (min(i.m.w, 1.0) + g), vec3<f32>(0.0), vec3<f32>(1.0)), i.m.z);
  }
  if (u.fx.x > 0.5) { return filmic(i, n, l, v); }
  let metal = i.m.x;
  let rough = i.m.y;
  let hemi = mix(u.ground.rgb, u.sky.rgb, n.y * 0.5 + 0.5) * u.mat.x * select(1.0, 0.7, u.fx.w > 0.5);
  // roughness widens the highlight; metal makes it strong and tinted by the color
  let shin = mix(u.mat.w * 7.0, u.mat.w * 0.15, rough);
  let lt = lights(n, v, shin, i.s);
  let diff = lt.x * u.mat.y;
  let spec = lt.y * mix(u.mat.z, 1.0, metal) * mix(1.0, 0.35, rough);
  // metal mirrors the sky above and the ground below, blurred by roughness
  let r = reflect(-v, n);
  let env = mix(u.ground.rgb * 1.2, u.sky.rgb * 1.5, smoothstep(-0.25 - rough * 0.5, 0.25 + rough * 0.5, r.y));
  var lit = i.c * (hemi + vec3<f32>(diff)) * (1.0 - metal)
          + i.c * env * metal * (1.0 - 0.6 * rough)
          + vec3<f32>(spec) * mix(vec3<f32>(1.0), i.c, metal)
          + i.c * vec3<f32>(1.0, 0.38, 0.26) * lt.z * 0.25 * (1.0 - metal);
  lit = lit + i.c * glowAt(i.w, n) * (1.0 - metal);
  lit = mix(lit, i.c * 1.15, min(i.m.w, 1.0)); // the plain look: emit 0..1 fades to flat colour, more does not add
  return vec4<f32>(clamp(lit, vec3<f32>(0.0), vec3<f32>(1.0)), i.m.z);
}

// ---- procedural surfaces (material.procedural): per pixel, from the point in space, no UV and no texture. The noise is
// built on an integer hash (PCG), so every renderer that ports it gives the same pattern for the same seed.
fn pcg(v : u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn hash3(c : vec3<i32>, seed : u32) -> f32 {
  return f32(pcg(bitcast<u32>(c.x) ^ pcg(bitcast<u32>(c.y) ^ pcg(bitcast<u32>(c.z) ^ pcg(seed))))) / 4294967295.0;
}
// value noise 0..1, smooth between the lattice points
fn vnoise(p : vec3<f32>, seed : u32) -> f32 {
  let i = vec3<i32>(floor(p));
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(hash3(i, seed), hash3(i + vec3<i32>(1, 0, 0), seed), u.x);
  let b = mix(hash3(i + vec3<i32>(0, 1, 0), seed), hash3(i + vec3<i32>(1, 1, 0), seed), u.x);
  let c = mix(hash3(i + vec3<i32>(0, 0, 1), seed), hash3(i + vec3<i32>(1, 0, 1), seed), u.x);
  let d = mix(hash3(i + vec3<i32>(0, 1, 1), seed), hash3(i + vec3<i32>(1, 1, 1), seed), u.x);
  return mix(mix(a, b, u.y), mix(c, d, u.y), u.z);
}
// five octaves, 0..1
fn fbm(p : vec3<f32>, seed : u32) -> f32 {
  var s = 0.0;
  var a = 0.5;
  var q = p;
  for (var k = 0u; k < 5u; k = k + 1u) {
    s = s + a * vnoise(q, seed + k * 101u);
    q = q * 2.03;
    a = a * 0.5;
  }
  return s / 0.96875;
}
// the distance to the nearest of the scattered points (Worley F1), about 0..1
fn cells(p : vec3<f32>, seed : u32) -> f32 {
  let i = vec3<i32>(floor(p));
  var best = 9.0;
  for (var z = -1; z <= 1; z = z + 1) {
    for (var y = -1; y <= 1; y = y + 1) {
      for (var x = -1; x <= 1; x = x + 1) {
        let c = i + vec3<i32>(x, y, z);
        let o = vec3<f32>(hash3(c, seed), hash3(c, seed + 7u), hash3(c, seed + 13u));
        best = min(best, length(vec3<f32>(c) + o - p));
      }
    }
  }
  return best;
}
fn hexc(r : f32, g : f32, b : f32) -> vec3<f32> { return vec3<f32>(r, g, b) / 255.0; }

struct Surf { c : vec3<f32>, metal : f32, rough : f32 };

// the model's shape here: x how near an outer (convex) edge, y how near a crease (concave), 0..1, by its sharpness
fn edgeMask(ed : vec3<f32>, es : vec3<f32>) -> vec2<f32> {
  var e = vec2<f32>(0.0);
  for (var k = 0u; k < 3u; k = k + 1u) {
    let near = 1.0 - smoothstep(0.0, 1.0, ed[k]);
    e = max(e, vec2<f32>(max(es[k], 0.0), max(-es[k], 0.0)) * near);
  }
  return e;
}

// pr: kind (1 rust, 2 marble, 3 wood, 4 granite, 5 patina, 6 worn; 7 cloud, 8 foliage: volume()), seed, scale, amount; w the point, n the normal, e the
// shape (edgeMask)
fn procedural(pr : vec4<f32>, w : vec3<f32>, n : vec3<f32>, e : vec2<f32>, base : Surf) -> Surf {
  let kind = u32(pr.x + 0.5);
  let seed = u32(pr.y + 0.5) * 1013u + 17u;
  let q = w / max(pr.z, 1e-4);
  let amount = pr.w;
  var s = base;
  if (kind == 1u) {
    // rust: blotches (two scales of noise), more on what faces up, streaks running down, pitted spots; where it is, no metal
    let streak = fbm(vec3<f32>(q.x * 3.0, q.y * 0.35, q.z * 3.0), seed + 5u);
    let r = fbm(q, seed) * 0.7 + fbm(q * 4.0, seed + 1u) * 0.3 + max(n.y, 0.0) * 0.12 + (streak - 0.5) * 0.35 + e.x * 0.35 + e.y * 0.45;
    let spots = 1.0 - smoothstep(0.08, 0.32, cells(q * 2.5, seed + 2u));
    let m = clamp(smoothstep(1.0 - amount - 0.1, 1.0 - amount + 0.1, r) + spots * amount * 0.8, 0.0, 1.0);
    let t = fbm(q * 2.0, seed + 3u);
    var rc = mix(hexc(61.0, 36.0, 22.0), hexc(139.0, 58.0, 26.0), smoothstep(0.3, 0.6, t));
    rc = mix(rc, hexc(181.0, 86.0, 42.0), smoothstep(0.55, 0.8, t) * 0.8);
    s.c = mix(base.c, rc, m);
    s.metal = base.metal * (1.0 - m);
    s.rough = mix(base.rough, 0.92, m);
  } else if (kind == 2u) {
    // marble: dark veins along a turbulent wave, polished
    let t = q.x * 0.8 + q.y * 0.45 + q.z * 0.3 + fbm(q * 0.9, seed) * (2.0 + 6.0 * amount);
    let v = pow(1.0 - abs(sin(t * 3.14159)), 4.0) * 0.75;
    let fine = pow(1.0 - abs(sin((t * 2.7 + fbm(q * 3.0, seed + 1u) * 3.0) * 3.14159)), 40.0) * 0.25;
    let cloud = fbm(q * 1.7, seed + 2u);
    s.c = mix(base.c * (0.92 + 0.12 * cloud), base.c * 0.28 + hexc(18.0, 20.0, 24.0), clamp(v + fine, 0.0, 1.0));
    s.metal = 0.0;
    s.rough = min(base.rough, 0.22);
  } else if (kind == 3u) {
    // wood: rings round the up axis (wobbled), late wood darker, fine grain along the length
    let r = length(q.xz) + fbm(vec3<f32>(q.x, q.y * 0.15, q.z), seed) * (0.6 + 1.4 * amount);
    let ring = fract(r * 2.2);
    let late = smoothstep(0.55, 0.95, ring) * (1.0 - smoothstep(0.95, 1.0, ring));
    let grain = fbm(vec3<f32>(q.x * 14.0, q.y * 0.7, q.z * 14.0), seed + 1u);
    s.c = base.c * (1.0 - 0.42 * late) * (0.88 + 0.22 * grain);
    s.metal = 0.0;
    s.rough = max(base.rough, 0.6);
  } else if (kind == 4u) {
    // granite: a speckle of dark and light grains over a mottled ground
    let g = fbm(q * 0.8, seed);
    let dark = smoothstep(0.74 - amount * 0.16, 0.8 - amount * 0.16, vnoise(q * 24.0, seed + 1u));
    let light = smoothstep(0.78, 0.84, vnoise(q * 19.0 + vec3<f32>(17.0), seed + 2u));
    var c = base.c * (0.85 + 0.3 * g);
    c = mix(c, hexc(34.0, 32.0, 34.0), dark * 0.9);
    c = mix(c, hexc(236.0, 228.0, 222.0), light * 0.8);
    s.c = c;
    s.metal = 0.0;
    s.rough = mix(base.rough, 0.45, 0.5);
  } else if (kind == 5u) {
    // patina: green-blue verdigris over copper, thick where it faces up and in blotches, the copper stays bright between
    let r = fbm(q, seed) * 0.75 + fbm(q * 5.0, seed + 1u) * 0.25 + max(n.y, 0.0) * 0.18;
    let m = smoothstep(1.0 - amount - 0.12, 1.0 - amount + 0.12, r);
    let t = fbm(q * 3.0, seed + 2u);
    let pc = mix(hexc(63.0, 140.0, 118.0), hexc(140.0, 205.0, 180.0), t);
    s.c = mix(base.c, pc, m);
    s.metal = base.metal * (1.0 - m);
    s.rough = mix(base.rough, 0.85, m);
  } else if (kind == 6u) {
    // worn paint: the outer edges chipped to bare metal (broken up by noise), dirt in the creases, the paint a little uneven
    let nz = fbm(q * 3.0, seed);
    let chip = e.x * (0.2 + 1.6 * nz) + (vnoise(q * 12.0, seed + 1u) - 0.5) * 0.35;
    let wear = smoothstep(0.62 - amount * 0.4, 0.7 - amount * 0.4, chip);
    let grime = smoothstep(0.2, 0.9, e.y * (0.6 + 0.8 * fbm(q * 2.0, seed + 2u))) * (0.5 + 0.5 * amount);
    let paint = base.c * (0.9 + 0.15 * fbm(q * 1.5, seed + 3u));
    s.c = mix(paint, hexc(184.0, 181.0, 173.0), wear) * (1.0 - 0.55 * grime);
    s.metal = mix(base.metal, 1.0, wear);
    s.rough = mix(mix(base.rough, 0.3, wear), 0.95, grime * 0.7);
  }
  return s;
}

// ---- volume procedurals (7 cloud, 8 foliage): the faces only mark where the object is; the ray from the eye is marched
// through the ellipsoid in the object's box (ed: its centre, es: its half size, from buildVertices). A front face starts the
// march; from inside the box the back faces do.
fn fbm3(p : vec3<f32>, seed : u32) -> f32 {
  return (vnoise(p, seed) * 0.5 + vnoise(p * 2.03, seed + 101u) * 0.25 + vnoise(p * 4.1, seed + 202u) * 0.125) / 0.875;
}
// the cloud's density at x: a puff with a flatter bottom, its outline eaten by noise
fn cloudDensity(x : vec3<f32>, c : vec3<f32>, r : vec3<f32>, q : vec3<f32>, seed : u32, amount : f32) -> f32 {
  var p = (x - c) / r;
  p.y = select(p.y * 0.85, p.y * 1.7, p.y < 0.0);
  let lump = fbm3(q * 0.7, seed + 11u);                  // big bulges: the outline (always inside the ellipsoid)
  let shape = 1.0 - length(p) * (0.85 + lump * 1.3);
  let n = fbm3(q, seed) * 0.7 + vnoise(q * 3.7, seed + 9u) * 0.3;
  return clamp((shape * 1.6 + (n - 0.5) * 0.9 + (amount - 0.5) * 0.4) * 3.0, 0.0, 1.0);
}
// the nearest scattered point of the cells round p: xyz where it is, w its own random number
fn nearCell(p : vec3<f32>, seed : u32) -> vec4<f32> {
  let i = vec3<i32>(floor(p));
  var best = 9.0;
  var at = vec4<f32>(0.0);
  for (var z = -1; z <= 1; z = z + 1) {
    for (var y = -1; y <= 1; y = y + 1) {
      for (var x = -1; x <= 1; x = x + 1) {
        let c = i + vec3<i32>(x, y, z);
        let o = vec3<f32>(c) + vec3<f32>(hash3(c, seed), hash3(c, seed + 7u), hash3(c, seed + 13u));
        let d = length(o - p);
        if (d < best) { best = d; at = vec4<f32>(o, hash3(c, seed + 29u)); }
      }
    }
  }
  return at;
}
// foliage: how far x is inside a leaf clump (> 0: in a leaf); the clumps thin out towards the middle of the crown
fn leafIn(x : vec3<f32>, c : vec3<f32>, r : vec3<f32>, scale : f32, seed : u32, amount : f32) -> f32 {
  let p = (x - c) / r;
  let rr = length(p);
  if (rr > 1.0) { return -1.0; }
  let q = x / scale;
  let k = nearCell(q, seed);
  let size = (0.3 + 0.25 * amount) * smoothstep(0.15, 0.75, rr) + 0.12 * amount;
  return size - length(q - k.xyz) - (vnoise(q * 5.0, seed + 3u) - 0.5) * 0.18 - (rr - 0.85) * select(0.0, 2.0, rr > 0.85);
}
fn volume(i0 : VOut, front : bool) -> vec4<f32> {
  let c = i0.ed;
  let r = i0.es;
  let kind = u32(i0.pr.x + 0.5);
  let seed = u32(i0.pr.y + 0.5) * 1013u + 17u;
  let scale = max(i0.pr.z, 1e-4);
  let amount = i0.pr.w;
  let eye = u.eye.xyz;
  let inside = all(abs(eye - c) < r);
  if (front == inside) { discard; }
  let d = normalize(i0.w - eye);
  // the ray in the ellipsoid's unit space
  let o = (eye - c) / r;
  let dd = d / r;
  let a = dot(dd, dd);
  let b = dot(o, dd);
  let h = b * b - a * (dot(o, o) - 1.0);
  if (h <= 0.0) { discard; }
  let t0 = max((-b - sqrt(h)) / a, 0.0);
  let t1 = (-b + sqrt(h)) / a;
  if (t1 <= t0) { discard; }
  let jit = hash3(vec3<i32>(vec2<i32>(i0.p.xy), 0), 5u);
  let l = normalize(u.light.xyz);
  let rmin = min(r.x, min(r.y, r.z));
  if (kind == 7u) {
    let steps = 40;
    let dt = (t1 - t0) / f32(steps);
    var tr = 1.0;
    var col = vec3<f32>(0.0);
    for (var k = 0; k < steps; k = k + 1) {
      let x = eye + d * (t0 + (f32(k) + jit) * dt);
      let den = cloudDensity(x, c, r, x / scale, seed, amount);
      if (den > 0.002) {
        let x1 = x + l * rmin * 0.22;
        let x2 = x + l * rmin * 0.5;
        let sh = exp(-(cloudDensity(x1, c, r, x1 / scale, seed, amount) + cloudDensity(x2, c, r, x2 / scale, seed, amount)) * 1.6);
        let up = clamp(((x - c) / r).y * 0.5 + 0.5, 0.0, 1.0);
        let amb = mix(mix(u.ground.rgb, u.sky.rgb, 0.5) * 0.55, u.sky.rgb * 0.9 + vec3<f32>(0.1), up);
        let lit = i0.c * (amb * 0.6 + vec3<f32>(1.0, 0.97, 0.92) * sh * 0.75);
        let al = 1.0 - exp(-den * dt / rmin * 6.0);
        col = col + tr * al * lit;
        tr = tr * (1.0 - al);
        if (tr < 0.02) { break; }
      }
    }
    if (tr > 0.995) { discard; }
    let al = 1.0 - tr;
    return fogged(vec4<f32>(clamp(col / al, vec3<f32>(0.0), vec3<f32>(1.0)), al * i0.m.z / 0.99), eye + d * t0);
  }
  // foliage: the first leaf along the ray, refined, then lit like a surface
  let steps = 72;
  let dt = (t1 - t0) / f32(steps);
  var tp = t0;
  var hit = -1.0;
  for (var k = 0; k <= steps; k = k + 1) {
    let t = t0 + (f32(k) + jit * 0.5) * dt;
    if (leafIn(eye + d * t, c, r, scale, seed, amount) > 0.0) { hit = t; break; }
    tp = t;
  }
  if (hit < 0.0) { discard; }
  var lo = tp;
  var hi = hit;
  for (var k = 0; k < 5; k = k + 1) {
    let m = (lo + hi) * 0.5;
    if (leafIn(eye + d * m, c, r, scale, seed, amount) > 0.0) { hi = m; } else { lo = m; }
  }
  let x = eye + d * hi;
  let q = x / scale;
  let cell = nearCell(q, seed);
  let p = (x - c) / r;
  let rr = length(p);
  let jag = vec3<f32>(vnoise(q * 9.0, seed + 4u), vnoise(q * 9.0, seed + 5u), vnoise(q * 9.0, seed + 6u)) - 0.5;
  let n = normalize(normalize(q - cell.xyz) + normalize(p / r) * 0.8 + jag * 0.9);
  var i = i0;
  i.w = x;
  i.n = n;
  i.pr = vec4<f32>(0.0);
  let tint = mix(i0.c, i0.c * vec3<f32>(1.35, 1.2, 0.55), cell.w * 0.45) * (0.8 + 0.4 * fract(cell.w * 7.31));
  i.c = tint * (0.35 + 0.65 * smoothstep(0.35, 0.95, rr)); // deeper in the crown, darker
  i.s = max(i0.s, 0.35);                                   // a little light comes through the leaves
  return fogged(shade(i, true), x);
}
