// 3Draft's planet shader (WebGPU): a sphere ray-traced per pixel on a screen quad (entry points vsp / fsp).
// Uniforms: the inverse of the rotation-only view-projection (pixel -> ray), the rotation-only view-projection
// (hit -> depth, reversed: near 1, far 0), x: pixels wide, y: high, z: log depth constant (0: the usual depth).
// The source of truth: scripts/build.mjs puts it into src/shaders.ts (PLANET_WGSL); GLSL twin: PLANET_GLSL_* in src/planet.ts.
struct PU { inv : mat4x4<f32>, vp : mat4x4<f32>, res : vec4<f32> };
@group(0) @binding(0) var<uniform> pu : PU;
struct PIn {
  @location(0) c : vec4<f32>, @location(1) rect : vec4<f32>, @location(2) pole : vec4<f32>, @location(3) e1 : vec4<f32>,
  @location(4) l : vec4<f32>, @location(5) c0 : vec4<f32>, @location(6) c1 : vec4<f32>, @location(7) c2 : vec4<f32>, @location(8) c3 : vec4<f32>,
};
struct POut {
  @builtin(position) p : vec4<f32>,
  @location(0) @interpolate(flat) c : vec4<f32>, @location(1) @interpolate(flat) pole : vec4<f32>, @location(2) @interpolate(flat) e1 : vec4<f32>,
  @location(3) @interpolate(flat) l : vec4<f32>, @location(4) @interpolate(flat) c0 : vec4<f32>, @location(5) @interpolate(flat) c1 : vec4<f32>,
  @location(6) @interpolate(flat) c2 : vec4<f32>, @location(7) @interpolate(flat) c3 : vec4<f32>,
};
@vertex fn vsp(@builtin(vertex_index) vi : u32, i : PIn) -> POut {
  var o : POut;
  let cx = array<f32, 6>(0.0, 1.0, 0.0, 1.0, 1.0, 0.0);
  let cy = array<f32, 6>(0.0, 0.0, 1.0, 0.0, 1.0, 1.0);
  o.p = vec4<f32>(mix(i.rect.x, i.rect.z, cx[vi]), mix(i.rect.y, i.rect.w, cy[vi]), 0.5, 1.0);
  o.c = i.c; o.pole = i.pole; o.e1 = i.e1; o.l = i.l; o.c0 = i.c0; o.c1 = i.c1; o.c2 = i.c2; o.c3 = i.c3;
  return o;
}
fn ph(p : vec3<f32>) -> f32 { return fract(sin(dot(p, vec3<f32>(127.1, 311.7, 74.7))) * 43758.5453); }
fn pn(x : vec3<f32>) -> f32 {
  let i = floor(x); let f = fract(x); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ph(i), ph(i + vec3<f32>(1.0, 0.0, 0.0)), u.x), mix(ph(i + vec3<f32>(0.0, 1.0, 0.0)), ph(i + vec3<f32>(1.0, 1.0, 0.0)), u.x), u.y),
             mix(mix(ph(i + vec3<f32>(0.0, 0.0, 1.0)), ph(i + vec3<f32>(1.0, 0.0, 1.0)), u.x), mix(ph(i + vec3<f32>(0.0, 1.0, 1.0)), ph(i + vec3<f32>(1.0, 1.0, 1.0)), u.x), u.y), u.z);
}
fn fbm(x0 : vec3<f32>) -> f32 { var x = x0; var a = 0.5; var s = 0.0; for (var k = 0; k < 5; k++) { s += a * pn(x); x = x * 2.03 + vec3<f32>(1.7, 9.2, 3.1); a *= 0.5; } return s; }
fn ringOp(r : f32, inner : f32, outer : f32, seed : f32) -> f32 {
  if (r < inner || r > outer) { return 0.0; }
  let t = (r - inner) / (outer - inner);
  var a = 0.35 + 0.45 * smoothstep(0.15, 0.45, t) - 0.25 * smoothstep(0.85, 1.0, t);
  a *= 0.75 + 0.25 * sin(r * 211.0 + seed) * sin(r * 57.0);
  a *= 1.0 - 0.92 * (1.0 - smoothstep(0.0, 0.02, abs(t - 0.62))); // the Cassini division
  return clamp(a, 0.0, 0.95);
}
fn surf(n : vec3<f32>, lp : vec3<f32>, view : vec3<f32>, i : POut) -> vec3<f32> {
  let kind = i.pole.w; let seed = i.e1.w; let detail = i.c2.w;
  let spot = fract(i.c3.w * 0.5) > 0.25; let time = floor(i.c3.w * 0.5);
  let L = i.l.xyz; let ndl = dot(n, L);
  let lit = smoothstep(-0.08, 0.25, ndl) * (0.25 + 0.75 * max(ndl, 0.0)) + 0.025;
  let s = vec3<f32>(seed * 0.37, seed * 0.11, seed * 0.73);
  var col = i.c0.rgb;
  var extra = vec3<f32>(0.0);
  if (kind > 4.5) { // lava: a dark crust, its cracks glowing (also on the night side)
    let v = fbm(lp * 4.0 + s);
    col = mix(i.c0.rgb, i.c1.rgb, smoothstep(0.3, 0.7, v));
    let cr = abs(fbm(lp * 7.0 + s * 1.3) - 0.5) + abs(fbm(lp * 19.0 + s) - 0.5) * 0.4;
    extra = i.c2.rgb * (1.0 - smoothstep(0.0, 0.07, cr)) * 1.3 + i.c2.rgb * smoothstep(0.62, 0.8, fbm(lp * 2.0 + s)) * 0.35;
  } else if (kind < 0.5) { // rock
    let v = fbm(lp * 3.0 + s); let w = fbm(lp * 11.0 + s * 1.7);
    col = mix(i.c0.rgb, i.c1.rgb, smoothstep(0.35, 0.7, v)) * (0.8 + 0.4 * w);
    col = mix(col, i.c2.rgb, smoothstep(0.58, 0.66, fbm(lp * 1.6 + s * 0.3)) * 0.85);
    if (detail > 0.0) { col = mix(col, vec3<f32>(0.95, 0.94, 0.92), smoothstep(1.0 - detail, 1.0 - detail * 0.6, abs(lp.y))); }
  } else if (kind < 1.5 || (kind > 2.5 && kind < 3.5)) { // gas giant, ice giant
    let ice = kind > 2.5;
    let bands = select(14.0, 5.0, ice);
    let nb = select(bands, detail, detail > 0.0);
    let warp = fbm(lp * vec3<f32>(2.0, 7.0, 2.0) + s + vec3<f32>(time * 0.01, 0.0, 0.0));
    let b = 0.5 + 0.5 * sin((lp.y + (warp - 0.5) * 0.12) * nb * 3.14159);
    col = mix(i.c0.rgb, i.c1.rgb, select(b, 0.5 + (b - 0.5) * 0.35, ice));
    col = mix(col, i.c2.rgb, smoothstep(0.62, 0.9, fbm(lp * vec3<f32>(5.0, 16.0, 5.0) + s)) * select(0.45, 0.15, ice));
    if (spot) {
      let q = vec2<f32>((atan2(lp.z, lp.x) - 0.8) * 1.6, (lp.y + 0.36) * 4.2);
      col = mix(col, i.c2.rgb * 1.05, (1.0 - smoothstep(0.55, 0.9, length(q))) * 0.9);
    }
  } else if (kind < 2.5) { // earth
    let sea = select(0.5, detail, detail > 0.0);
    let h = fbm(lp * 2.2 + s) * 0.75 + fbm(lp * 6.0 + s) * 0.25;
    let land = smoothstep(sea, sea + 0.012, h);
    let ocean = mix(i.c0.rgb * 0.55, i.c0.rgb, smoothstep(sea - 0.12, sea, h));
    let dry = smoothstep(0.35, 0.65, fbm(lp * 3.5 + s * 2.0)) * (1.0 - smoothstep(0.35, 0.7, abs(lp.y)));
    let ground = mix(i.c1.rgb, i.c2.rgb, dry) * (0.85 + 0.3 * fbm(lp * 14.0));
    col = mix(ocean, ground, land);
    col = mix(col, vec3<f32>(0.93, 0.95, 0.97), smoothstep(0.76, 0.84, abs(lp.y) + (h - 0.5) * 0.25));
    let cl = smoothstep(0.52, 0.72, fbm(lp * vec3<f32>(3.0, 5.0, 3.0) + s * 3.0 + vec3<f32>(time * 0.004, 0.0, 0.0)));
    let spec = pow(max(dot(reflect(-L, n), view), 0.0), 60.0) * 0.6 * (1.0 - land) * (1.0 - cl) * max(ndl, 0.0);
    if (spot) { extra = vec3<f32>(1.0, 0.75, 0.4) * step(0.62, fbm(lp * 38.0 + s)) * land * (1.0 - cl) * smoothstep(0.02, -0.2, ndl) * 0.9; }
    col = mix(col, vec3<f32>(0.97), cl * 0.92);
    extra = extra + vec3<f32>(spec);
  } else { // cloud-wrapped
    let w = fbm(lp * vec3<f32>(3.0, 8.0, 3.0) + fbm(lp * 2.0 + s) * 1.5 + s);
    col = mix(i.c0.rgb, i.c1.rgb, w);
    col = mix(col, i.c2.rgb, smoothstep(0.6, 0.85, fbm(lp * 6.0 + s)) * 0.3);
  }
  // the atmosphere's rim, on the lit side
  var rim = vec3<f32>(0.0);
  if (i.c1.w > 0.0) { rim = i.c3.rgb * pow(1.0 - max(dot(n, view), 0.0), 3.0) * smoothstep(-0.2, 0.3, ndl) * 0.9; }
  return col * lit + rim + extra;
}
struct PFrag { @location(0) c : vec4<f32>, @builtin(frag_depth) d : f32 };
fn pdepth(p : vec3<f32>) -> f32 {
  let k = pu.vp * vec4<f32>(p, 1.0);
  // reversed depth like the scene's (gpu.ts DEPTH_FORMAT): near 1, far 0; pu.vp is already reversed
  if (pu.res.z > 0.0) { return clamp(1.0 - log2(max(1e-6, pu.res.z * k.w + 1.0)) / log2(pu.res.z * 1e12 + 1.0), 0.0, 1.0); }
  return clamp(k.z / k.w, 0.0, 1.0);
}
@fragment fn fsp(i : POut) -> PFrag {
  var o : PFrag;
  let ndc = vec2<f32>(i.p.x / pu.res.x * 2.0 - 1.0, 1.0 - i.p.y / pu.res.y * 2.0);
  let h = pu.inv * vec4<f32>(ndc, 0.0, 1.0); // (the near plane: the projection has no far plane)
  let dir = normalize(h.xyz / h.w);
  let c = i.c.xyz; let R = i.c.w;
  let pole = i.pole.xyz; let e1 = i.e1.xyz; let e2 = cross(pole, e1);
  let b = dot(c, dir);
  let hv = c - dir * b; let dd = dot(hv, hv);
  var tS = -1.0;
  if (dd <= 1.0) { tS = b - sqrt(1.0 - dd); }
  // the ring plane
  var tR = -1.0; var rr = 0.0;
  let inner = i.l.w; let outer = i.c0.w;
  if (outer > 0.0) {
    let den = dot(dir, pole);
    if (abs(den) > 1e-6) { tR = dot(c, pole) / den; rr = length(dir * tR - c); }
  }
  var col = vec3<f32>(0.0); var a = 0.0; var t = -1.0;
  if (tS > 0.0) {
    let hit = dir * tS; let n = hit - c;
    let lp = vec3<f32>(dot(n, e1), dot(n, pole), dot(n, e2));
    col = surf(n, lp, -dir, i);
    // the rings' shadow on the planet
    if (outer > 0.0) {
      let den = dot(i.l.xyz, pole);
      if (abs(den) > 1e-4) { let sR = -dot(n, pole) / den; if (sR > 0.0) { col *= 1.0 - 0.75 * ringOp(length(n + i.l.xyz * sR), inner, outer, i.e1.w); } }
    }
    a = 1.0; t = tS;
  }
  if (tR > 0.0 && (tS < 0.0 || tR < tS)) {
    let op = ringOp(rr, inner, outer, i.e1.w);
    if (op > 0.0) {
      let q = dir * tR - c;
      let lb = dot(q, i.l.xyz); let lh = q - i.l.xyz * lb;
      let shade = select(1.0, 0.08, lb < 0.0 && dot(lh, lh) < 1.0); // the planet's shadow on the ring
      let lit = (0.35 + 0.65 * abs(dot(pole, i.l.xyz))) * shade;
      let rc = i.c3.rgb * (0.75 + 0.25 * sin(rr * 90.0)) * lit;
      col = mix(col, rc, op); a = max(a, op);
      if (t < 0.0) { t = tR; }
    }
  }
  // the atmosphere's halo round the disc
  if (a < 1.0 && i.c1.w > 0.0) {
    let atm = i.c1.w; let r = sqrt(dd);
    if (r > 1.0 && r < 1.0 + atm * 1.5 && b > 0.0) {
      let k = 1.0 - (r - 1.0) / (atm * 1.5);
      let nh = normalize(hv * -1.0);
      let ha = k * k * smoothstep(-0.3, 0.4, dot(nh, i.l.xyz)) * 0.85;
      col = col * a + i.c3.rgb * ha * (1.0 - a); a = max(a, ha);
      if (t < 0.0) { t = b; }
    }
  }
  if (a <= 0.001) { discard; }
  o.c = vec4<f32>(col, a);
  o.d = pdepth(dir * t * R * 0.9995); // (a hair nearer: the plain sphere's corners lie on the surface)
  return o;
}
