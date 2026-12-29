// Eight procedural vinyl toys. makeToy(kind) -> Group, centred, inside a sphere of radius 0.5, facing +Z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const KINDS = ['cloud', 'drink', 'board', 'phone', 'car', 'mug', 'database', 'plane'];

const C = {
  grape: '#7632E0', deep: '#4F1EA8', ink: '#24103F', orchid: '#D977F5', lilac: '#BFA3FF', pale: '#DCCBFF',
  mist: '#F1EAFF', cream: '#FFF6EA', white: '#FFFDFF', butter: '#FFD93B', coffee: '#7A4426', metal: '#CFC6E2',
};
const PI = Math.PI, TAU = PI * 2;
const { sin, cos, min, max, abs, sqrt, tan, round } = Math;
const clamp = (v, a, b) => min(b, max(a, v));

/* ---------- caches ---------- */
const geos = new Map(), mats = new Map(), texs = new Map();
const memo = (map, key, make) => { if (!map.has(key)) map.set(key, make()); return map.get(key); };

const vinyl = (color, o = {}) => memo(mats, 'v' + color + JSON.stringify(o), () =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.38, clearcoat: 0.55, clearcoatRoughness: 0.28, ...o }));
const matte = (color) => memo(mats, 'm' + color, () => new THREE.MeshStandardMaterial({ color, roughness: 0.62 }));
const metal = (color = C.metal) => vinyl(color, { roughness: 0.3, metalness: 0.35, clearcoat: 0.3 });
const printed = (key, w, h, draw, o = {}) => memo(mats, 'p' + key, () =>
  new THREE.MeshPhysicalMaterial({ map: canvasTex(key, w, h, draw), roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.25, ...o }));
const led = (color) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.7, roughness: 0.3 });

function canvasTex(key, w, h, draw) {
  return memo(texs, key, () => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  });
}

/* ---------- geometry helpers ---------- */
// Rounded box with analytic smooth normals and optional interior subdivisions (mx,my,mz) so it can be bent.
function rbox(w, h, d, r, s = 3, mx = 1, my = 1, mz = 1) {
  return memo(geos, ['rb', w, h, d, r, s, mx, my, mz].join(), () => {
    r = min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
    const N = [mx + 2 * s, my + 2 * s, mz + 2 * s], I = [w / 2 - r, h / 2 - r, d / 2 - r], M = [mx, my, mz];
    const g = new THREE.BoxGeometry(1, 1, 1, ...N), p = g.attributes.position, n = g.attributes.normal;
    const v = new THREE.Vector3(), base = [0, 0, 0], off = [0, 0, 0];
    for (let i = 0; i < p.count; i++) {
      for (let a = 0; a < 3; a++) {
        const k = round((p.getComponent(i, a) + 0.5) * N[a]);
        if (k <= s) { base[a] = -I[a]; off[a] = -tan((1 - k / s) * PI / 4); }
        else if (k >= N[a] - s) { base[a] = I[a]; off[a] = tan((1 - (N[a] - k) / s) * PI / 4); }
        else { base[a] = -I[a] + 2 * I[a] * (k - s) / M[a]; off[a] = 0; }
      }
      v.set(...off).normalize();
      n.setXYZ(i, v.x, v.y, v.z);
      p.setXYZ(i, base[0] + v.x * r, base[1] + v.y * r, base[2] + v.z * r);
    }
    return g;
  });
}
const lathe = (pts, seg = 56, start = PI, len = TAU) =>
  new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg, start, len);
const uvY = (g, y0, h) => { const u = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < u.count; i++) u.setY(i, (p.getY(i) - y0) / h); return g; };
// Bevelled disc, axis Y
const puck = (r, h, b = 0.04, seg = 48, bs = 4) => memo(geos, ['pk', r, h, b, seg, bs].join(), () => {
  const p = [[0, -h / 2], [r - b * 1.4, -h / 2]];
  for (let i = 0; i <= bs; i++) { const a = i / bs * PI / 2; p.push([r - b + sin(a) * b, -h / 2 + b - cos(a) * b]); }
  for (let i = 0; i <= bs; i++) { const a = i / bs * PI / 2; p.push([r - b + cos(a) * b, h / 2 - b + sin(a) * b]); }
  p.push([r - b * 1.4, h / 2], [0, h / 2]);
  return lathe(p, seg);
});
const ball = (r, s = 20) => memo(geos, ['bl', r, s].join(), () => new THREE.SphereGeometry(r, s, round(s * 0.7)));
const torus = (R, r, a = 12, b = 48) => memo(geos, ['to', R, r, a, b].join(), () => new THREE.TorusGeometry(R, r, a, b));

function roundedPoly(pts, rad) {
  const s = new THREE.Shape(), n = pts.length;
  pts.forEach((c, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], r = c[2] ?? rad;
    const la = Math.hypot(a[0] - c[0], a[1] - c[1]), lb = Math.hypot(b[0] - c[0], b[1] - c[1]);
    const ra = min(r, la * 0.48) / la, rb = min(r, lb * 0.48) / lb;
    const p = [c[0] + (a[0] - c[0]) * ra, c[1] + (a[1] - c[1]) * ra], q = [c[0] + (b[0] - c[0]) * rb, c[1] + (b[1] - c[1]) * rb];
    i ? s.lineTo(...p) : s.moveTo(...p);
    s.quadraticCurveTo(c[0], c[1], ...q);
  });
  s.closePath();
  return s;
}
const rrect = (w, h, r) => {
  const s = new THREE.Shape(), x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -PI / 2, 0);
  s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, PI / 2);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, PI / 2, PI);
  s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, PI, PI * 1.5);
  return s;
};
// Bevelled extrusion, silhouette kept at the drawn size, centred in Z
function ext(shape, depth, bevel, bs = 4, cs = 8) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: bs, curveSegments: cs });
  g.translate(0, 0, -depth / 2 + bevel);
  return weld(g);
}
// Fully welded, area-weighted normals: flat faces stay flat, and an inverted hull never cracks
function weld(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, sum = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), keys = [];
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c);
    for (let j = 0; j < 3; j++) { const k = [0, 1, 2].map((q) => round(p.getComponent(i + j, q) * 1e4)).join(); keys.push(k); const v = sum.get(k); v ? v.add(b) : sum.set(k, b.clone()); }
  }
  sum.forEach((v) => v.normalize());
  const n = new Float32Array(p.count * 3); keys.forEach((k, i) => sum.get(k).toArray(n, i * 3));
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}
const starShape = (R, k = 0.56, rad = 0.2) => roundedPoly(Array.from({ length: 10 }, (_, i) => {
  const a = PI / 2 + i * PI / 5, r = i % 2 ? R * k : R; return [cos(a) * r, sin(a) * r, i % 2 ? R * rad * 0.5 : R * rad * 1.4];
}), 0);
// Pillow-soft solid from any outline that is star-shaped about its origin. edge = how much of the radius rounds over
function puff(shape, d, edge = 0.5, cs = 5, crown = 0.25) {
  const o = shape.getPoints(cs); if (o[0].distanceTo(o[o.length - 1]) < 1e-5) o.pop();
  if (THREE.ShapeUtils.area(o) < 0) o.reverse();
  const n = o.length, half = [[0, d / 2]], K = 5, flat = d / 2 * (1 - crown);
  for (let i = 0; i <= K; i++) { const a = i / K * PI / 2; half.push([1 - edge + sin(a) * edge, cos(a) * flat + (i ? 0 : d * crown * 0.2)]); }
  const rings = [...half, ...half.slice(0, -1).reverse().map(([r, z]) => [r, -z])], pos = [], idx = [], at = [];
  rings.forEach(([r, z], k) => { at.push(pos.length / 3); if (r === 0) pos.push(0, 0, z); else o.forEach((p) => pos.push(p.x * r, p.y * r, z)); });
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, A = at[k], B = at[k + 1];
    if (k === 0) idx.push(A, B + i, B + j); else if (k === rings.length - 2) idx.push(A + i, B, A + j); else idx.push(A + i, B + i, A + j, A + j, B + i, B + j);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const starGeo = (R, d) => memo(geos, 'st' + R + d, () => puff(starShape(R, 0.58, 0.24), d, 0.55, 5));

// Tube with round ends and variable radius
function noodle(points, R, n = 60, m = 10, cap = 0.06, closed = false, shape = () => 1) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, n, 1, m, closed), p = g.attributes.position, N = g.attributes.normal, c = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    curve.getPointAt(i / n, c);
    const e = min(i / n, 1 - i / n), q = clamp(1 - e / cap, 0, 1), r = R * sqrt(1 - q * q) * shape(i / n);
    for (let j = 0; j <= m; j++) {
      const k = i * (m + 1) + j;
      p.setXYZ(k, c.x + N.getX(k) * r, c.y + N.getY(k) * r, c.z + N.getZ(k) * r);
    }
  }
  return g;
}
// (u,v)->[x,y,z] closed-ish parametric surface, u wraps
function param(fn, nu, nv) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pos.push(...fn(i / nu, j / nv)); uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal; // weld the seam
  for (let j = 0; j <= nv; j++) {
    const a = j * (nu + 1), b = a + nu, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}
// Star-shaped implicit surface sampled on a sphere: gives truly merged puffs
function blob(sdf, seg = 88, R = 3) {
  const g = new THREE.SphereGeometry(1, seg, round(seg * 0.6)), p = g.attributes.position, n = g.attributes.normal, d = new THREE.Vector3(), v = new THREE.Vector3();
  const e = 0.004;
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    let t = R;
    for (let k = 0; k < 90; k++) { const s = sdf(d.x * t, d.y * t, d.z * t); if (s < 0.0006) break; t -= s * 0.8; }
    v.copy(d).multiplyScalar(t); p.setXYZ(i, v.x, v.y, v.z);
    v.set(sdf(v.x + e, v.y, v.z) - sdf(v.x - e, v.y, v.z), sdf(v.x, v.y + e, v.z) - sdf(v.x, v.y - e, v.z), sdf(v.x, v.y, v.z + e) - sdf(v.x, v.y, v.z - e)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k / 4; };
// Deform positions then rebuild smooth normals
function warp(geo, fn) {
  const g = geo.clone(), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z); }
  return weld(g);
}
// Disc or rounded rect laid onto a surface of revolution (radiusAt(y)), facing +Z
function wrapDecal(shape, radiusAt, y0, lift = 0.006, turn = 0) {
  const g = new THREE.ShapeGeometry(shape, 40);
  // tessellate as fan grid so it follows curvature
  const pts = shape.getPoints(24), rings = 8, pos = [], uv = [], idx = [], n = pts.length;
  let w = 0, h = 0; pts.forEach((q) => { w = max(w, abs(q.x)); h = max(h, abs(q.y)); }); g.dispose();
  for (let k = 0; k <= rings; k++) pts.forEach((q) => {
    const x = q.x * k / rings, y = q.y * k / rings, R = radiusAt(y0 + y) + lift, a = x / R + turn;
    pos.push(sin(a) * R, y0 + y, cos(a) * R); uv.push(x / w / 2 + 0.5, y / h / 2 + 0.5);
  });
  for (let k = 0; k < rings; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = k * n + i, b = k * n + j, c = a + n, d = b + n; idx.push(a, c, d, a, d, b); }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  o.setIndex(idx); o.computeVertexNormals();
  return o;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
// merge([[geo, pos, rot, scale], ...]) -> one geometry (one draw call)
const merge = (list) => mergeGeometries(list.map(([g, p = [0, 0, 0], r = [0, 0, 0], s = 1]) => {
  const o = g.index ? g.toNonIndexed() : g.clone();
  return o.applyMatrix4(_m.compose(_p.set(...p), _q.setFromEuler(_e.set(...r)), Array.isArray(s) ? _s.set(...s) : _s.setScalar(s)));
}));

function add(parent, geo, mat, p, r, o = {}) {
  const m = new THREE.Mesh(geo, mat);
  if (p) m.position.set(...p);
  if (r) m.rotation.set(...r);
  if (o.s) Array.isArray(o.s) ? m.scale.set(...o.s) : m.scale.setScalar(o.s);
  if (o.no) m.userData.noOutline = true;
  parent.add(m);
  return m;
}
const NO = { no: true };
const group = (parent, p = [0, 0, 0], r = [0, 0, 0]) => { const g = new THREE.Group(); g.position.set(...p); g.rotation.set(...r); parent.add(g); return g; };

// Centre and scale the inner group into the unit toy sphere
function fit(inner, radius = 0.485) {
  inner.updateMatrixWorld(true);
  const box = new THREE.Box3(), v = new THREE.Vector3(), c = new THREE.Vector3();
  const each = (f) => inner.traverse((m) => { if (m.isMesh) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) f(v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld)); } });
  each((q) => box.expandByPoint(q)); box.getCenter(c);
  let r = 0; each((q) => { r = max(r, q.distanceTo(c)); });
  const s = radius / r;
  inner.scale.setScalar(s); inner.position.copy(c).multiplyScalar(-s);
}

/* ---------- canvas helpers ---------- */
const FONT = 'Onest, "Segoe UI", Arial, sans-serif';
const rr = (x, a, b, w, h, r, f) => { x.fillStyle = f; x.beginPath(); x.roundRect(a, b, w, h, r); x.fill(); };
const star2 = (x, cx, cy, R, f) => {
  x.beginPath();
  for (let i = 0; i < 10; i++) { const a = -PI / 2 + i * PI / 5, r = i % 2 ? R * 0.52 : R; x.lineTo(cx + cos(a) * r, cy + sin(a) * r); }
  x.closePath(); x.fillStyle = f; x.strokeStyle = f; x.lineJoin = 'round'; x.lineWidth = R * 0.28; x.stroke(); x.fill();
};
const circ = (x, a, b, r, f) => { x.fillStyle = f; x.beginPath(); x.arc(a, b, r, 0, TAU); x.fill(); };
const text = (x, s, a, b, size, f, w = 700, al = 'left') => { x.font = `${w} ${size}px ${FONT}`; x.fillStyle = f; x.textAlign = al; x.textBaseline = 'middle'; x.fillText(s, a, b); };

/* ================= CLOUD ================= */
function cloud(g) {
  const S = [[0, 0.1, -0.05, 0.62], [-0.84, -0.18, 0, 0.42], [0.88, -0.16, 0, 0.45], [0.5, 0.36, -0.04, 0.47], [-0.46, 0.4, -0.04, 0.45], [0.02, 0.68, -0.08, 0.42],
    [0.6, 0.12, 0.3, 0.36], [-0.56, 0.16, 0.28, 0.34], [0.16, 0.42, 0.34, 0.36], [0.62, -0.32, 0.26, 0.32], [-0.6, -0.32, 0.24, 0.32], [0, -0.25, 0.1, 0.55]];
  const sdf = (x, y, z) => {
    let d = 9;
    for (const s of S) d = smin(d, Math.hypot(x - s[0], y - s[1], (z - s[2]) * 1.08) - s[3], 0.06);
    return -smin(-d, y + 0.6, 0.22);
  };
  add(g, memo(geos, 'cloud', () => {
    const b = blob(sdf, 92), p = b.attributes.position, col = new Float32Array(p.count * 3), hi = new THREE.Color('#FBF7FF'), lo = new THREE.Color('#BFA2FF'), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const k = clamp((p.getY(i) + 0.62) / 1.25, 0, 1); c.copy(lo).lerp(hi, k * (2 - k)).toArray(col, i * 3); }
    b.setAttribute('color', new THREE.BufferAttribute(col, 3)); return b;
  }), vinyl(C.white, { roughness: 0.45, clearcoat: 0.35, vertexColors: true }));
  // server front plate
  const P = group(g, [0, -0.1, 0.62], [0, 0, 0]);
  add(P, rbox(1.16, 0.72, 0.3, 0.13, 4), vinyl(C.grape));
  add(P, rbox(1.0, 0.56, 0.06, 0.08, 4), vinyl(C.ink), [0, 0, 0.135], null, NO);
  const unit = rbox(0.93, 0.225, 0.07, 0.05, 3);
  add(P, unit, vinyl(C.lilac), [0, 0.128, 0.16], null, NO); add(P, unit, vinyl(C.orchid), [0, -0.128, 0.16], null, NO);
  const slot = rbox(0.035, 0.13, 0.02, 0.01, 2), slots = [];
  for (const y of [0.128, -0.128]) for (let i = 0; i < 6; i++) slots.push([slot, [-0.39 + i * 0.066, y, 0.193]]);
  add(P, memo(geos, 'cl-slots', () => merge(slots)), vinyl(C.ink), null, null, NO);
  const L = [[0.16, 0.128, C.butter], [0.27, 0.128, C.white], [0.38, 0.128, C.white], [0.16, -0.128, C.white], [0.27, -0.128, C.butter], [0.38, -0.128, C.white]].map(([x, y, c]) => {
    add(P, puck(0.043, 0.02, 0.008, 20, 2), vinyl(C.deep), [x, y, 0.196], [PI / 2, 0, 0], NO);
    const m = led(c); add(P, ball(0.03, 14), m, [x, y, 0.203], null, { no: true, s: [1, 1, 0.7] }); return m;
  });
  // ethernet cable
  const pts = [[0.1, -0.5, 0.05], [0.1, -0.8, 0.08], [-0.05, -1.0, 0.16], [-0.38, -1.03, 0.2], [-0.52, -0.86, 0.12], [-0.33, -0.74, 0.02], [-0.02, -0.86, 0], [0.3, -1.04, 0.1], [0.56, -1.0, 0.2]];
  add(g, memo(geos, 'cl-cable', () => noodle(pts, 0.058, 84, 10, 0.012)), vinyl(C.grape));
  add(g, puck(0.13, 0.12, 0.04, 28, 3), vinyl(C.deep), [0.1, -0.6, 0.05]);
  const J = group(g, [0.7, -0.955, 0.25], [0, -0.32, 0.3]);
  add(J, rbox(0.12, 0.13, 0.13, 0.04), vinyl(C.deep), [-0.1, 0, 0]);
  add(J, rbox(0.26, 0.2, 0.2, 0.04), vinyl(C.white), [0.05, 0, 0]);
  add(J, rbox(0.17, 0.03, 0.07, 0.012, 2), vinyl(C.lilac), [0.02, 0.115, 0], [0, 0, 0.16], NO);
  const pin = rbox(0.09, 0.012, 0.014, 0.004, 1);
  add(J, memo(geos, 'cl-pins', () => merge([0, 1, 2, 3, 4].map((i) => [pin, [0.12, -0.06 + i * 0.03, 0.101]]))), vinyl(C.butter), null, null, NO);
  g.rotation.set(0.14, -0.32, 0);
  return (t) => { for (let i = 0; i < 6; i++) L[i].emissiveIntensity = sin(t * (2.1 + i * 0.7) + i * 1.9) > -0.2 ? 0.85 : 0.08; };
}

/* ================= DRINK ================= */
function drink(g) {
  const Y0 = -0.72, H = 1.24, rad = (y) => 0.4 + 0.2 * clamp((y - Y0) / H, 0, 1);
  const cup = memo(geos, 'cup', () => {
    const p = [[0, Y0], [0.33, Y0]]; for (let i = 0; i <= 5; i++) { const a = i / 5 * PI / 2; p.push([0.34 + sin(a) * 0.065, Y0 + 0.06 - cos(a) * 0.06]); }
    for (let i = 1; i <= 8; i++) { const y = Y0 + 0.06 + (H - 0.06) * i / 8; p.push([rad(y), y]); } p.push([0, Y0 + H]);
    return uvY(lathe(p, 64), Y0, H);
  });
  add(g, cup, printed('taro', 1536, 768, (x, w, h) => {
    const gr = x.createLinearGradient(0, 0, 0, h);
    [[0, '#EDE3FF'], [0.07, '#EDE3FF'], [0.075, '#FFF8F2'], [0.27, '#FBEFFB'], [0.42, '#DDBBFA'], [0.6, '#B27BEE'], [0.8, '#8340D6'], [0.95, '#6526BE'], [0.955, '#D9C8FA'], [1, '#D9C8FA']].forEach((s) => gr.addColorStop(...s));
    x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.lineCap = 'round'; // milk swirling down into the taro
    for (let i = 0; i < 22; i++) {
      const a = i * w / 22 + (i * 37 % 30), y = h * (0.24 + (i * 53 % 17) / 100), l = h * (0.12 + (i * 29 % 23) / 100);
      const f = x.createLinearGradient(0, y, 0, y + l); f.addColorStop(0, 'rgba(255,246,250,.95)'); f.addColorStop(1, 'rgba(255,240,255,0)');
      x.strokeStyle = f; x.lineWidth = 16 + i * 7 % 22; x.beginPath(); x.moveTo(a, y); x.bezierCurveTo(a + 45, y + l * 0.35, a - 45, y + l * 0.65, a + 18, y + l); x.stroke();
    }
    for (let i = 0; i < 11; i++) { // ice
      x.save(); x.translate(i * w / 11 + 40, h * (0.15 + (i * 31 % 13) / 100)); x.rotate(i * 1.3); rr(x, -44, -44, 88, 88, 20, 'rgba(255,255,255,.6)'); rr(x, -31, -31, 62, 62, 14, 'rgba(214,190,255,.55)'); rr(x, -26, -26, 24, 12, 6, 'rgba(255,255,255,.95)'); x.restore();
    }
    for (let r = 0; r < 3; r++) for (let i = 0; i < 26; i++) { // pearls
      const a = (i + (r % 2) / 2) * w / 26, y = h * (0.915 - r * 0.052) + (i * 17 % 9); if (r === 2 && i % 3 === 0) continue;
      circ(x, a, y, 22, '#2A1050'); circ(x, a - 7, y - 8, 6, 'rgba(226,190,255,.85)');
    }
  }, { roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.12 }));
  add(g, torus(0.605, 0.036, 12, 64), vinyl(C.white), [0, Y0 + H, 0], [PI / 2, 0, 0]);
  add(g, torus(0.6, 0.022, 10, 64), vinyl(C.lilac), [0, Y0 + H + 0.05, 0], [PI / 2, 0, 0], NO);
  // cream swirl
  const top = Y0 + H;
  add(g, memo(geos, 'cream', () => param((u, v) => {
    const a = -u * TAU, h = v * 0.5, env = 0.52 * Math.pow(1 - v, 0.62) + 0.004, ph = v * 3.4 + u;
    const r = env * (0.8 + 0.22 * sqrt(abs(sin(ph * PI)))) * (1 + 0.035 * cos(a * 9 + v * 14));
    return [sin(-a) * r, top + 0.02 + h, cos(-a) * r];
  }, 72, 48)), vinyl(C.cream, { roughness: 0.5, clearcoat: 0.25 }), null, null, NO);
  const sp = noodle([[-0.035, 0, 0], [0, 0, 0], [0.035, 0, 0]], 0.014, 4, 5, 0.3), A = [], B = [];
  for (let i = 0; i < 26; i++) { const a = i * 2.4, v = 0.12 + (i % 9) * 0.075, r = 0.5 * Math.pow(1 - v, 0.62) * 0.99; (i % 4 ? A : B).push([sp, [sin(a) * r, top + 0.035 + v * 0.5, cos(a) * r], [i, i * 1.7, i * 0.9]]); }
  add(g, memo(geos, 'spA', () => merge(A)), vinyl(C.grape), null, null, NO); add(g, memo(geos, 'spB', () => merge(B)), vinyl(C.butter), null, null, NO);
  // dome: pale back shell (carries the die-cut edge) + thin clear front
  const dome = memo(geos, 'dome', () => { const p = [[0, top], [0.585, top], [0.59, top + 0.06]]; for (let i = 1; i <= 14; i++) { const a = i / 14 * 1.32; p.push([cos(a) * 0.59, top + 0.06 + sin(a) * 0.55]); } p.push([0, top + 0.6]); return lathe(p, 56); });
  add(g, dome, vinyl('#D3BEFF', { side: THREE.BackSide, clearcoat: 0, roughness: 0.7, emissive: '#B99AF5', emissiveIntensity: 0.35 }));
  const glass = add(g, dome, vinyl(C.white, { transparent: true, opacity: 0.16, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false }), null, null, NO); glass.renderOrder = 2;
  add(g, torus(0.155, 0.026, 10, 32), vinyl(C.white), [0, top + 0.592, 0], [PI / 2, 0, 0]);
  const shine = vinyl(C.white, { transparent: true, opacity: 0.8, depthWrite: false });
  const domeR = (y) => sqrt(max(0, 1 - ((y - top - 0.06) / 0.55) ** 2)) * 0.59;
  add(g, memo(geos, 'shine1', () => wrapDecal(rrect(0.07, 0.3, 0.034), domeR, top + 0.27, 0.01, -0.75)), shine, null, null, NO).renderOrder = 3;
  add(g, memo(geos, 'shine2', () => wrapDecal(rrect(0.06, 0.62, 0.029), rad, Y0 + 0.76, 0.008, -0.72)), shine, null, null, NO).renderOrder = 3;
  // straw
  const straw = memo(geos, 'straw', () => { const h = 1.5, r = 0.078; return uvY(lathe([[r * 0.6, -h / 2], [r, -h / 2], [r, h / 2 - 0.012], [r * 0.92, h / 2], [r * 0.72, h / 2 - 0.01], [r * 0.68, h / 2 - 0.12], [0, h / 2 - 0.12]], 28), -h / 2, h); });
  add(g, straw, printed('straw', 64, 512, (x, w, h) => {
    x.fillStyle = C.white; x.fillRect(0, 0, w, h); x.fillStyle = C.grape;
    for (let i = -2; i < 14; i++) { x.beginPath(); x.moveTo(0, i * 64); x.lineTo(w, i * 64 + 64); x.lineTo(w, i * 64 + 96); x.lineTo(0, i * 64 + 32); x.fill(); }
  }), [0.05, top + 0.42, -0.02], [0.05, 0, -0.13]);
  // label
  add(g, memo(geos, 'label', () => wrapDecal(new THREE.Shape().absarc(0, 0, 0.29, 0, TAU), rad, -0.18, 0.012, 0.1)), printed('label', 512, 512, (x) => {
    x.fillStyle = C.white; x.fillRect(0, 0, 512, 512); circ(x, 256, 256, 226, C.grape); circ(x, 256, 256, 206, C.mist);
    star2(x, 256, 236, 92, C.butter);
    circ(x, 230, 232, 9, C.ink); circ(x, 282, 232, 9, C.ink); x.strokeStyle = C.ink; x.lineWidth = 8; x.lineCap = 'round'; x.beginPath(); x.arc(256, 242, 17, 0.3, PI - 0.3); x.stroke();
    text(x, 'TARO', 256, 395, 58, C.grape, 900, 'center');
  }), null, null, NO);
  g.rotation.set(0.2, -0.12, -0.09);
}

/* ================= BOARD ================= */
function board(g) {
  const W = 2, H = 1.36, z0 = 0.055, ink = vinyl('#2B1648'), S = metal('#D9D0EA');
  add(g, memo(geos, 'pcb', () => {
    const s = rrect(W, H, 0.13); for (const [x, y] of [[-0.88, 0.56], [-0.88, -0.56], [0.3, 0.56], [0.3, -0.56]]) s.holes.push(new THREE.Path().absarc(x, y, 0.045, 0, TAU, true));
    return ext(s, 0.11, 0.025, 3, 8);
  }), vinyl(C.grape));
  add(g, memo(geos, 'pcbTop', () => new THREE.PlaneGeometry(W - 0.08, H - 0.08)), printed('pcb', 1536, 1024, (x, w, h) => {
    const X = (v) => (v / (W - 0.08) + 0.5) * w, Y = (v) => (0.5 - v / (H - 0.08)) * h;
    x.clearRect(0, 0, w, h); x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#A06BF5'; x.lineWidth = 7;
    const tr = (...p) => { x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(X(a), Y(b)) : x.moveTo(X(a), Y(b)))); x.stroke(); const e = p[p.length - 1]; circ(x, X(e[0]), Y(e[1]), 10, '#FFE9A8'); circ(x, X(e[0]), Y(e[1]), 4, C.deep); };
    for (let i = 0; i < 7; i++) { const o = i * 0.034; tr([-0.35 + o, 0.05], [-0.35 + o, 0.26 + o * 0.4], [-0.55 + o * 1.6, 0.4]); tr([-0.1, -0.1 - o], [0.16 + o, -0.1 - o], [0.3 + o, -0.24 - o]); tr([-0.4, 0.08 - o], [-0.58 - o * 0.6, 0.08 - o], [-0.7 - o * 0.6, 0.2 - o]); }
    for (let i = 0; i < 6; i++) { const o = i * 0.034; tr([-0.3 + o, -0.2], [-0.3 + o, -0.32 - o * 0.5], [-0.42 + o * 1.5, -0.44]); tr([0.24, 0.1 + o], [0.42, 0.1 + o], [0.52, 0.2 + o]); }
    x.strokeStyle = 'rgba(255,253,255,.92)'; x.lineWidth = 5;
    const box = (a, b, c, d) => x.strokeRect(X(a - c / 2), Y(b + d / 2), c / (W - 0.08) * w, d / (H - 0.08) * h);
    box(-0.22, 0.02, 0.52, 0.52); box(-0.29, 0.52, 1.0, 0.24); box(0.26, 0.05, 0.24, 0.4);
    for (const [a, b] of [[-0.88, 0.56], [-0.88, -0.56], [0.3, 0.56], [0.3, -0.56]]) { circ(x, X(a), Y(b), 62, '#FFE9A8'); circ(x, X(a), Y(b), 38, C.ink); }
    text(x, 'IoT NODE', X(0.02), Y(-0.36), 40, C.white, 800); text(x, 'CAM', X(-0.86), Y(-0.36), 30, C.white, 800); text(x, 'PWR', X(-0.9), Y(0.36), 26, C.white, 800);
  }, { transparent: true }), [0, 0, z0 + 0.002], null, NO);
  // SoC with heat spreader, memory
  add(g, rbox(0.44, 0.44, 0.07, 0.025, 3), ink, [-0.22, 0.02, z0 + 0.03]);
  add(g, rbox(0.35, 0.35, 0.06, 0.03, 3), S, [-0.22, 0.02, z0 + 0.075], null, NO);
  add(g, starGeo(0.1, 0.03), vinyl(C.orchid), [-0.22, 0.02, z0 + 0.108], null, NO);
  add(g, rbox(0.19, 0.34, 0.08, 0.02, 2), ink, [0.26, 0.05, z0 + 0.035]);
  add(g, rbox(0.2, 0.2, 0.07, 0.02, 2), ink, [-0.68, 0.16, z0 + 0.03]);
  // GPIO
  add(g, rbox(0.98, 0.2, 0.12, 0.025, 2), ink, [-0.29, 0.53, z0 + 0.055]);
  const pin = rbox(0.032, 0.032, 0.2, 0.01, 1), pins = []; for (let i = 0; i < 13; i++) for (const y of [0.485, 0.575]) pins.push([pin, [-0.74 + i * 0.075, y, z0 + 0.17]]);
  add(g, memo(geos, 'pins', () => merge(pins)), metal('#FFDf7a'), null, null, NO);
  // ports, right edge
  const port = (y, w, h, eth) => {
    const P = group(g, [0.8, y, z0 + h / 2]);
    add(P, rbox(0.52, w, h, 0.035), S);
    if (eth) {
      add(P, rbox(0.04, w * 0.72, h * 0.62, 0.02, 2), ink, [0.25, 0, -0.01], null, NO); add(P, rbox(0.04, w * 0.34, h * 0.2, 0.02, 2), ink, [0.25, 0, h * 0.33], null, NO);
      add(P, rbox(0.03, 0.05, 0.04, 0.01, 2), vinyl(C.butter), [0.255, w * 0.36, h * 0.38], null, NO); add(P, rbox(0.03, 0.05, 0.04, 0.01, 2), vinyl(C.orchid), [0.255, -w * 0.36, h * 0.38], null, NO);
    } else for (const s of [-1, 1]) { add(P, rbox(0.04, w * 0.8, h * 0.36, 0.02, 2), ink, [0.25, 0, s * h * 0.23], null, NO); add(P, rbox(0.04, w * 0.66, h * 0.1, 0.01, 2), vinyl(C.orchid), [0.262, 0, s * h * 0.23 + h * 0.06], null, NO); }
  };
  port(0.44, 0.36, 0.36); port(0.03, 0.36, 0.36); port(-0.4, 0.4, 0.32, true);
  // front edge ports
  for (const [x, w] of [[-0.62, 0.22], [-0.24, 0.17], [0, 0.17]]) { add(g, rbox(w, 0.2, 0.11, 0.045), S, [x, -0.62, z0 + 0.05]); add(g, rbox(w * 0.76, 0.03, 0.055, 0.025, 2), ink, [x, -0.712, z0 + 0.05], null, NO); }
  add(g, puck(0.075, 0.14, 0.02, 24, 2), ink, [0.22, -0.68, z0 + 0.06]); add(g, rbox(0.18, 0.2, 0.14, 0.02, 2), ink, [0.22, -0.55, z0 + 0.06]); add(g, puck(0.035, 0.01, 0.004, 16, 1), S, [0.22, -0.752, z0 + 0.06], null, NO);
  // passives
  const chip = rbox(0.05, 0.028, 0.03, 0.008, 1), can = puck(0.05, 0.12, 0.015, 20, 2), c1 = [], c2 = [];
  [[0.42, -0.1], [0.42, -0.02], [0.42, 0.3], [-0.55, -0.12], [-0.55, -0.2], [0.08, 0.34], [-0.05, 0.34], [-0.45, 0.34], [0.12, -0.27], [0.45, -0.3]].forEach(([x, y], i) => (i % 2 ? c1 : c2).push([chip, [x, y, z0 + 0.015], [0, 0, i % 3 ? 0 : PI / 2]]));
  add(g, memo(geos, 'c1', () => merge(c1)), vinyl(C.cream), null, null, NO); add(g, memo(geos, 'c2', () => merge(c2)), vinyl(C.orchid), null, null, NO);
  add(g, memo(geos, 'cans', () => merge([[can, [-0.86, 0.12, z0 + 0.06], [PI / 2, 0, 0]], [can, [-0.86, -0.02, z0 + 0.06], [PI / 2, 0, 0]]])), S, null, null, NO);
  const L1 = led(C.butter), L2 = led(C.white); add(g, ball(0.03, 12), L1, [-0.8, 0.36, z0 + 0.015], null, NO); add(g, ball(0.03, 12), L2, [-0.72, 0.36, z0 + 0.015], null, NO);
  // camera on ribbon
  add(g, rbox(0.36, 0.09, 0.12, 0.025, 2), vinyl(C.white), [-0.66, -0.24, z0 + 0.06]);
  const curve = new THREE.CatmullRomCurve3([[0, -0.24, 0.12], [0, -0.23, 0.32], [0, -0.14, 0.54], [0, 0.03, 0.66], [0, 0.12, 0.82], [0, 0.12, 0.95]].map((p) => new THREE.Vector3(...p)));
  add(g, memo(geos, 'ribbon', () => { const c = new THREE.Vector3(), t = new THREE.Vector3(); return warp(rbox(0.26, 1, 0.026, 0.012, 1, 1, 22, 1), (v) => { const u = clamp(v.y + 0.5, 0, 1), z = v.z; curve.getPointAt(u, c); curve.getTangentAt(u, t); v.set(v.x, c.y + t.z * z, c.z - t.y * z); }); }), vinyl(C.white, { roughness: 0.5 }), [-0.66, 0, z0]);
  const K = group(g, [-0.66, 0.1, z0 + 1.08], [PI / 2 - 0.12, 0, 0]);
  add(K, rbox(0.5, 0.5, 0.075, 0.035, 4), vinyl(C.deep));
  add(K, rbox(0.32, 0.32, 0.12, 0.04), ink, [0, 0.02, 0.08]);
  add(K, puck(0.13, 0.12, 0.025, 28, 3), S, [0, 0.02, 0.18], [PI / 2, 0, 0]);
  add(K, puck(0.1, 0.02, 0.008, 28, 1), ink, [0, 0.02, 0.24], [PI / 2, 0, 0], NO);
  add(K, ball(0.075, 16), vinyl(C.grape, { roughness: 0.08, clearcoat: 1 }), [0, 0.02, 0.235], null, { no: true, s: [1, 1, 0.5] });
  add(K, ball(0.017, 10), vinyl(C.white), [-0.03, 0.055, 0.268], null, NO);
  add(K, memo(geos, 'kd', () => merge([[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, y]) => [puck(0.026, 0.012, 0.004, 14, 1), [x * 0.2, y * 0.2, 0.04], [PI / 2, 0, 0]]))), vinyl(C.butter), null, null, NO);
  g.rotation.set(-0.88, -0.1, -0.66);
  return (t) => { L1.emissiveIntensity = sin(t * 5.3) > 0 ? 1 : 0.1; L2.emissiveIntensity = 0.5 + 0.4 * sin(t * 1.7); };
}

/* ================= PHONE ================= */
function phone(g) {
  const W = 1, H = 2.02;
  add(g, memo(geos, 'ph', () => ext(rrect(W, H, 0.2), 0.2, 0.075, 6, 12)), vinyl(C.grape));
  add(g, memo(geos, 'phb', () => ext(rrect(W - 0.06, H - 0.06, 0.175), 0.05, 0.015, 2, 12)), vinyl(C.ink), [0, 0, 0.09], null, NO);
  const sw = W - 0.13, sh = H - 0.13;
  const scr = memo(geos, 'phs', () => { const q = new THREE.ShapeGeometry(rrect(sw, sh, 0.14), 12), u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / sw + 0.5, u.getY(i) / sh + 0.5); return q; });
  add(g, scr, printed('screen', 640, 1390, (x, w, h) => {
    x.fillStyle = C.mist; x.fillRect(0, 0, w, h);
    rr(x, 0, -60, w, 560, 60, '#8B4CF0'); circ(x, 560, 130, 190, '#A06BF5'); circ(x, 60, 420, 130, '#7A38E4');
    text(x, '9:41', 60, 56, 30, C.white, 800); rr(x, 530, 44, 52, 24, 7, C.white);
    text(x, 'Café Ratings', 52, 150, 56, C.white, 900); text(x, 'Student picks near campus', 54, 208, 29, '#EADFFF', 600);
    // illustration
    rr(x, 225, 300, 170, 130, 34, C.white); x.strokeStyle = C.white; x.lineWidth = 22; x.beginPath(); x.arc(402, 352, 36, -1.4, 1.5); x.stroke(); rr(x, 195, 438, 230, 18, 9, C.pale);
    x.lineWidth = 11; x.lineCap = 'round'; for (const a of [272, 310, 348]) { x.beginPath(); x.moveTo(a, 284); x.bezierCurveTo(a - 16, 270, a + 16, 258, a, 244); x.stroke(); }
    // score card
    rr(x, 36, 520, w - 72, 410, 44, C.white); text(x, 'Latte', 72, 594, 72, C.ink, 900);
    for (let i = 0; i < 5; i++) star2(x, 318 + i * 58, 592, 21, i < 4 ? C.butter : '#F4DE8E');
    text(x, 'Your rating', 296, 648, 29, '#75659A', 700);
    [0.92, 0.62, 0.34, 0.16].forEach((v, i) => { const y = 712 + i * 52; text(x, String(5 - i), 76, y, 30, C.ink, 800); rr(x, 112, y - 13, 450, 26, 13, '#E9DFFF'); rr(x, 112, y - 13, 450 * v, 26, 13, i ? '#B98BFF' : C.grape); });
    // chart card
    rr(x, 36, 960, w - 72, 230, 44, '#DCCBFF'); text(x, 'This week', 72, 1008, 32, C.ink, 800);
    [0.4, 0.62, 0.5, 0.78, 1, 0.86, 0.55].forEach((v, i) => rr(x, 76 + i * 72, 1164 - v * 116, 48, v * 116, 14, i === 4 ? C.grape : '#A377F2'));
    rr(x, 36, 1222, w - 72, 100, 50, C.grape); text(x, 'Rate a café', w / 2, 1274, 42, C.white, 800, 'center');
  }, { roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.1, emissive: '#ffffff', emissiveIntensity: 0.12 }), [0, 0, 0.118], null, NO);
  add(g, rbox(0.24, 0.062, 0.02, 0.03, 3), vinyl(C.ink), [0, H / 2 - 0.125, 0.118], null, NO);
  add(g, rbox(0.05, 0.26, 0.08, 0.02, 2), vinyl(C.deep), [W / 2 + 0.005, 0.35, 0]); add(g, rbox(0.05, 0.15, 0.08, 0.02, 2), vinyl(C.deep), [-W / 2 - 0.005, 0.5, 0]); add(g, rbox(0.05, 0.15, 0.08, 0.02, 2), vinyl(C.deep), [-W / 2 - 0.005, 0.3, 0]);
  // back: camera island and a star
  add(g, rbox(0.42, 0.42, 0.08, 0.035, 3), vinyl(C.lilac), [0.22, 0.72, -0.11], null, NO);
  for (const [x, y] of [[0.12, 0.82], [0.32, 0.62]]) { add(g, puck(0.085, 0.05, 0.015, 24, 2), vinyl(C.ink), [x, y, -0.16], [PI / 2, 0, 0], NO); add(g, ball(0.045, 12), vinyl(C.grape), [x, y, -0.18], null, { no: true, s: [1, 1, 0.4] }); }
  add(g, starGeo(0.2, 0.07), vinyl(C.orchid), [0, -0.1, -0.1], null, NO);
  // pop-outs
  const s1 = add(g, starGeo(0.27, 0.16), vinyl(C.butter), [0.5, 0.74, 0.3], [0, 0, -0.25]);
  const B = group(g, [-0.46, -0.42, 0.32], [0, 0, 0.1]);
  add(B, memo(geos, 'bub', () => puff(roundedPoly([[-0.3, -0.17, 0.12], [-0.15, -0.17, 0.03], [-0.19, -0.33, 0.05], [0.06, -0.17, 0.04], [0.3, -0.17, 0.12], [0.3, 0.2, 0.12], [-0.3, 0.2, 0.12]], 0.1), 0.15, 0.2, 8, 0.12)), vinyl(C.orchid));
  add(B, memo(geos, 'heart', () => { const s = new THREE.Shape(); s.moveTo(0, -0.11); s.bezierCurveTo(-0.2, 0.02, -0.13, 0.15, 0, 0.065); s.bezierCurveTo(0.13, 0.15, 0.2, 0.02, 0, -0.11); return puff(s, 0.09, 0.5, 14); }), vinyl(C.white), [0, 0.015, 0.082], null, NO);
  g.rotation.set(-0.1, 0.42, -0.1); g.rotation.order = 'ZYX';
  return (t) => { s1.position.y = 0.74 + sin(t * 1.6) * 0.03; s1.rotation.z = -0.25 + sin(t * 1.1) * 0.14; B.position.y = -0.42 + sin(t * 1.4 + 2) * 0.025; };
}

/* ================= CAR ================= */
function car(g) {
  const K = group(g, [0, 0, 0], [0, -0.68, 0]);
  const wheelZ = 0.64, arch = 0.345;
  const profile = () => {
    const s = new THREE.Shape(), q = 0.42, e = 0.15; s.moveTo(-1.1, 0); // wheel arches with softened lips
    for (const c of [-wheelZ, wheelZ]) { s.lineTo(c - arch - (c < 0 ? 0.08 : e), 0); s.quadraticCurveTo(c - arch, 0, c - arch * cos(q), arch * sin(q)); s.absarc(c, 0, arch, PI - q, q, true); s.quadraticCurveTo(c + arch, 0, c + arch + (c < 0 ? e : 0.08), 0); }
    s.lineTo(1.1, 0);
    s.quadraticCurveTo(1.2, 0, 1.2, 0.12); s.lineTo(1.19, 0.3); s.quadraticCurveTo(1.17, 0.5, 0.95, 0.54); s.quadraticCurveTo(0.7, 0.6, 0.4, 0.62); s.lineTo(-0.9, 0.62); s.quadraticCurveTo(-1.16, 0.62, -1.18, 0.36); s.lineTo(-1.2, 0.12); s.quadraticCurveTo(-1.2, 0, -1.1, 0); return s;
  };
  add(K, memo(geos, 'carb', () => ext(profile(), 1.26, 0.13, 5, 8).rotateY(-PI / 2)), vinyl(C.grape, { clearcoat: 1, clearcoatRoughness: 0.12 }));
  add(K, memo(geos, 'carstripe', () => ext(profile(), 0.26, 0.01, 1, 8).rotateY(-PI / 2).scale(1, 1.012, 1.004)), vinyl(C.cream), [0, 0.002, 0], null, NO);
  add(K, rbox(0.98, 0.34, 2.1, 0.06, 2), matte(C.ink), [0, 0.19, 0], null, NO);
  // cabin and windows share one taper so they stay flush
  const ch = 0.56, tap = (v) => { const k = clamp((v.y + ch / 2) / ch, 0, 1.05); v.x *= 1 - 0.2 * k; v.z *= v.z > 0 ? 1 - 0.46 * k : 1 - 0.14 * k; };
  const cab = (key, geo, off, mat, no) => add(K, memo(geos, key, () => warp(geo.clone().translate(...off), tap)), mat, [0, 0.82, -0.2], null, { no });
  const glassM = vinyl('#2E1658', { roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06 });
  cab('cab', rbox(1.12, ch, 1.42, 0.17, 4, 1, 1, 3), [0, 0, 0], vinyl(C.grape, { clearcoat: 1, clearcoatRoughness: 0.12 }));
  cab('cabst', rbox(0.27, ch + 0.016, 1.22, 0.06, 2, 1, 1, 4), [0, 0, 0], vinyl(C.cream), true);
  cab('wf', rbox(0.86, 0.33, 1.45, 0.06, 3, 1, 1, 2), [0, 0.015, 0], glassM, true);
  cab('ws1', rbox(1.15, 0.31, 0.5, 0.07, 3, 1, 1, 2), [0, 0.02, 0.29], glassM, true); cab('ws2', rbox(1.15, 0.31, 0.47, 0.07, 3, 1, 1, 2), [0, 0.02, -0.29], glassM, true);
  // face
  const chrome = vinyl(C.cream), lamp = puck(0.135, 0.09, 0.035, 32, 3);
  for (const s of [-1, 1]) {
    add(K, lamp, chrome, [s * 0.4, 0.34, 1.165], [PI / 2, 0, 0]); add(K, ball(0.095, 16), led('#FFF3C4'), [s * 0.4, 0.34, 1.19], null, { no: true, s: [1, 1, 0.5] });
    add(K, rbox(0.13, 0.12, 0.17, 0.055, 2), vinyl(C.grape), [s * 0.67, 0.72, 0.36]); // mirrors
    add(K, rbox(0.03, 0.04, 0.17, 0.015, 2), chrome, [s * 0.632, 0.5, -0.08], null, NO); // handle
    add(K, rbox(0.03, 0.1, 0.1, 0.02, 2), vinyl(C.orchid), [s * 0.5, 0.4, -1.17], null, NO);
    add(K, rbox(0.014, 0.4, 0.014, 0.006, 1), vinyl(C.deep), [s * 0.628, 0.36, 0.19], null, NO);
  }
  add(K, rbox(1.2, 0.15, 0.2, 0.07, 2), vinyl(C.pale), [0, 0.07, 1.16]); add(K, rbox(1.2, 0.15, 0.2, 0.07, 2), vinyl(C.pale), [0, 0.07, -1.16]);
  add(K, rbox(0.42, 0.1, 0.04, 0.045, 4), vinyl(C.ink), [0, 0.31, 1.195], null, NO); add(K, rbox(0.3, 0.1, 0.03, 0.02, 2), vinyl(C.butter), [0, 0.07, 1.265], null, NO);
  add(K, memo(geos, 'ant', () => noodle([[0, 0, 0], [0, 0.12, -0.05], [0, 0.25, -0.12]], 0.018, 12, 8, 0.1)), vinyl(C.ink), [0.3, 1.08, -0.62]); add(K, ball(0.042, 14), vinyl(C.orchid), [0.3, 1.34, -0.745]);
  // wheels
  const tyre = memo(geos, 'tyre', () => merge([[puck(0.285, 0.25, 0.08, 30, 2), [0, 0, 0], [0, 0, PI / 2]]]));
  const hub = memo(geos, 'hub', () => { const L = [[puck(0.165, 0.03, 0.012, 24, 1), [0.122, 0, 0], [0, 0, PI / 2]], [puck(0.165, 0.03, 0.012, 24, 1), [-0.122, 0, 0], [0, 0, PI / 2]]]; return merge(L); });
  const nuts = memo(geos, 'nuts', () => { const L = []; for (const s of [-1, 1]) for (let i = 0; i < 5; i++) L.push([ball(0.034, 6), [s * 0.137, sin(i * TAU / 5) * 0.1, cos(i * TAU / 5) * 0.1], [0, 0, 0], [0.4, 1, 1]]); return merge(L); });
  const wheels = []; for (const z of [wheelZ, -wheelZ]) for (const s of [-1, 1]) {
    const w = group(K, [s * 0.535, 0, z]); add(w, tyre, vinyl(C.ink, { clearcoat: 0.2, roughness: 0.55 })); add(w, hub, vinyl(C.cream), null, null, NO); add(w, nuts, vinyl(C.grape), null, null, NO); wheels.push(w);
  }
  // roadside speed gauge
  const G = group(g, [1.0, -0.28, -0.62], [0, -0.12, 0]);
  add(G, puck(0.25, 0.1, 0.04, 36, 3), vinyl(C.deep), [0, 0.05, 0]); add(G, puck(0.05, 1.3, 0.01, 18, 1), vinyl(C.pale), [0, 0.7, 0]);
  add(G, rbox(0.2, 0.16, 0.16, 0.05), vinyl(C.orchid), [0, 0.85, 0.05]); add(G, puck(0.05, 0.03, 0.01, 18, 2), vinyl(C.ink), [0, 0.85, 0.135], [PI / 2, 0, 0], NO);
  const D = group(G, [0, 1.56, 0.05]);
  add(D, puck(0.5, 0.2, 0.07, 48, 4), vinyl(C.grape), null, [PI / 2, 0, 0]);
  const face = memo(geos, 'dial', () => new THREE.CircleGeometry(0.41, 48));
  add(D, face, printed('dial', 512, 512, (x) => {
    x.fillStyle = C.white; x.fillRect(0, 0, 512, 512); x.lineWidth = 46; const a0 = PI * 0.8, a1 = PI * 2.2;
    [[0, 0.45, C.pale], [0.45, 0.75, '#B98BFF'], [0.75, 1, C.orchid]].forEach(([p, q, c]) => { x.strokeStyle = c; x.beginPath(); x.arc(256, 256, 196, a0 + (a1 - a0) * p, a0 + (a1 - a0) * q); x.stroke(); });
    x.lineWidth = 10; x.lineCap = 'round'; x.strokeStyle = C.ink; for (let i = 0; i <= 8; i++) { const a = a0 + (a1 - a0) * i / 8, r = i % 2 ? 150 : 138; x.beginPath(); x.moveTo(256 + cos(a) * r, 256 + sin(a) * r); x.lineTo(256 + cos(a) * 162, 256 + sin(a) * 162); x.stroke(); }
    text(x, '30', 256, 380, 104, C.ink, 900, 'center'); text(x, 'km/h', 256, 448, 40, C.grape, 800, 'center');
  }), [0, 0, 0.102], null, NO);
  const N = group(D, [0, 0.0, 0.115]); add(N, memo(geos, 'needle', () => ext(roundedPoly([[-0.035, -0.06], [0.035, -0.06], [0.012, 0.29], [-0.012, 0.29]], 0.02), 0.03, 0.008, 2, 4)), vinyl('#F2B705'), null, null, NO); add(N, puck(0.055, 0.045, 0.015, 24, 2), vinyl(C.ink), [0, 0, 0.01], [PI / 2, 0, 0], NO);
  g.rotation.set(0.2, 0, 0);
  const upd = (t) => { for (let i = 0; i < 4; i++) wheels[i].rotation.x = t * 2.4; N.rotation.z = 0.25 - 0.75 * sin(t * 0.8) - 0.12 * sin(t * 2.7); };
  upd(0); return upd;
}

/* ================= MUG ================= */
function mug(g) {
  const K = group(g, [0, 0, 0], [0, -0.3, 0]);
  const R = 0.62, H = 1.06, y0 = -0.5, rad = (y) => R - 0.05 * Math.pow(clamp(1 - (y - y0) / 0.5, 0, 1), 2);
  add(K, memo(geos, 'mug', () => {
    const p = [[0, y0], [0.44, y0]]; for (let i = 0; i <= 6; i++) { const a = i / 6 * PI / 2; p.push([0.45 + sin(a) * 0.12, y0 + 0.13 - cos(a) * 0.13]); }
    for (let i = 1; i <= 8; i++) { const y = y0 + 0.13 + (H - 0.18) * i / 8; p.push([rad(y), y]); }
    const c = R - 0.05; for (let i = 1; i <= 6; i++) { const a = i / 6 * PI; p.push([c + cos(a) * 0.05, y0 + H - 0.05 + sin(a) * 0.05]); }
    p.push([c - 0.05, y0 + H - 0.3], [0, y0 + H - 0.3]); return lathe(p, 64);
  }), vinyl(C.pale));
  // glaze drips
  const drip = (a) => 0.27 + 0.26 * Math.pow(0.5 + 0.5 * sin(a * 7 + 0.4), 2.2) * (0.62 + 0.38 * sin(a * 3 + 2.4));
  add(K, memo(geos, 'glaze', () => param((u, w) => {
    const v = 1 - w, a = u * TAU, d = drip(a), T = 0.036; let r, y;
    const c = R - 0.05, top = y0 + H - 0.05;
    if (v < 0.35) { const b = PI * (1 - v / 0.35 * 1); r = c + cos(b) * (0.05 + T * 0.55); y = top + sin(b) * (0.05 + T * 0.55); if (v === 0) y = top - 0.1; }
    else { const k = (v - 0.35) / 0.65; y = top - d * k; r = rad(y) + T * 0.55 + T * 0.75 * k * k; const e = clamp((k - 0.86) / 0.14, 0, 1); r -= (T * 1.35) * (1 - sqrt(1 - e * e)); }
    return [sin(a) * r, y, cos(a) * r];
  }, 112, 24)), vinyl(C.grape, { roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.12 }), null, null, NO);
  // handle
  add(K, memo(geos, 'handle', () => noodle([[0.5, 0.27, 0], [0.76, 0.33, 0], [1.0, 0.2, 0], [1.03, -0.03, 0], [0.88, -0.24, 0], [0.52, -0.28, 0]], 0.105, 48, 16, 0.01)), vinyl(C.grape, { roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.12 }));
  // coffee
  add(K, memo(geos, 'coffee', () => new THREE.CircleGeometry(0.525, 56)), printed('latte', 768, 768, (x) => {
    const f = x.createRadialGradient(384, 384, 60, 384, 384, 384); f.addColorStop(0, '#94532C'); f.addColorStop(0.7, '#7E4322'); f.addColorStop(0.93, '#54290F'); f.addColorStop(1, '#C48A55'); x.fillStyle = f; x.fillRect(0, 0, 768, 768);
    const heart = (cy, s, c) => { x.fillStyle = c; x.beginPath(); x.moveTo(384, cy + s); x.bezierCurveTo(384 - s * 1.75, cy - s * 0.1, 384 - s * 1.0, cy - s * 1.15, 384, cy - s * 0.45); x.bezierCurveTo(384 + s, cy - s * 1.15, 384 + s * 1.75, cy - s * 0.1, 384, cy + s); x.fill(); };
    heart(410, 212, '#FFF1DC'); heart(400, 164, '#8E4F2A'); heart(392, 126, '#FFF1DC'); heart(384, 80, '#9A5A30'); heart(378, 46, '#FFF1DC');
  }, { roughness: 0.28 }), [0, y0 + H - 0.13, 0], [-PI / 2, 0, 0.3], NO);
  // rating stars printed in relief
  const st = starGeo(0.085, 0.04);
  for (let i = -1; i <= 1; i++) { const a = i * 0.33 + 0.3, r = rad(-0.22) + 0.004; add(K, st, vinyl(i === 0 ? C.butter : C.white), [sin(a) * r, -0.24, cos(a) * r], [0, a, 0], NO); }
  // saucer
  add(K, memo(geos, 'saucer', () => { const p = [[0, -0.6], [0.42, -0.6], [0.5, -0.58], [0.8, -0.5], [0.93, -0.44], [0.965, -0.41], [0.95, -0.385], [0.91, -0.39], [0.76, -0.45], [0.5, -0.515], [0, -0.52]]; return lathe(new THREE.SplineCurve(p.map((q) => new THREE.Vector2(...q))).getPoints(22).map((v) => [max(0, v.x), v.y]), 72); }), vinyl(C.orchid));
  // steam
  const steam = [-0.25, 0, 0.25].map((x, i) => { const h = [0.46, 0.62, 0.46][i]; return add(g, memo(geos, 'steam' + i, () => noodle([[0, 0, 0], [0.065, h * 0.2, 0], [0, h * 0.42, 0], [-0.065, h * 0.62, 0], [0, h * 0.84, 0], [0.04, h, 0]], 0.05, 36, 10, 0.14, false, (u) => 0.8 + 0.35 * sin(u * PI))), vinyl(C.white, { roughness: 0.55 }), [x, i === 1 ? 0.78 : 0.74, -0.1]); });
  // floating stars
  const F = [[-0.86, 0.5, 0.2, 0.25, C.butter], [0.84, 0.74, 0, 0.21, C.orchid], [-0.66, 1.02, -0.1, 0.16, C.grape], [0.6, 1.2, -0.1, 0.13, C.butter]].map(([x, y, z, r, c], i) => add(g, starGeo(0.25, 0.14), vinyl(c), [x, y, z], [0, 0, (i % 2 ? -1 : 1) * 0.25], { s: r / 0.25 }));
  const Y = F.map((m) => m.position.y), Z = F.map((m) => m.rotation.z);
  g.rotation.set(0.5, 0, 0);
  return (t) => { for (let i = 0; i < 4; i++) { F[i].position.y = Y[i] + sin(t * 1.5 + i * 1.7) * 0.03; F[i].rotation.z = Z[i] + sin(t * 1.1 + i) * 0.12; } for (let i = 0; i < 3; i++) { steam[i].scale.y = 1 + 0.06 * sin(t * 1.8 + i * 2); steam[i].rotation.y = 0.5 * sin(t * 1.2 + i * 1.4); } };
}

/* ================= DATABASE ================= */
function database(g) {
  const R = 0.8, h = 0.42, gap = 0.52;
  const wrap = (geo, r) => warp(geo, (v) => { const a = v.x / r, q = r + v.z; v.set(sin(a) * q, v.y, cos(a) * q); });
  const cols = [[C.lilac, C.white, C.grape], [C.orchid, C.white, C.deep], [C.grape, C.lilac, C.ink]], L = [], leds = [];
  add(g, puck(0.66, 1.45, 0.03, 48, 2), vinyl(C.ink));
  cols.forEach(([body, panel, dark], i) => {
    const K = group(g, [[0.03, -0.04, 0.02][i], (1 - i) * gap, 0], [0, [-0.12, 0.2, -0.05][i], 0]); L.push(K);
    add(K, puck(R, h, 0.09, 64, 4), vinyl(body));
    add(K, memo(geos, 'dbring', () => lathe([[R - 0.01, -0.02], [R + 0.012, -0.018], [R + 0.018, 0], [R + 0.012, 0.018], [R - 0.01, 0.02]], 72)), vinyl(dark), [0, -0.115, 0], null, NO);
    // drawer
    add(K, memo(geos, 'dbdr', () => wrap(rbox(0.66, 0.2, 0.09, 0.04, 3, 10), R)), vinyl(panel), [0, 0.03, 0], [0, -0.16, 0]);
    add(K, memo(geos, 'dbh', () => wrap(rbox(0.26, 0.045, 0.06, 0.02, 2, 5), R + 0.06)), vinyl(dark), [0, 0.045, 0], [0, -0.16, 0], NO);
    add(K, memo(geos, 'dblab', () => wrap(rbox(0.12, 0.035, 0.02, 0.008, 2, 4), R + 0.045)), vinyl(C.pale), [0, -0.025, 0], [0, -0.16, 0], NO);
    for (let j = 0; j < 3; j++) {
      const a = 0.42 + j * 0.13, m = led(j === i % 3 ? C.butter : C.white); leds.push(m);
      add(K, puck(0.044, 0.03, 0.01, 20, 2), vinyl(C.ink), [sin(a) * (R + 0.004), 0.03, cos(a) * (R + 0.004)], [PI / 2, 0, -a], NO).rotation.order = 'YXZ';
      K.children[K.children.length - 1].rotation.set(PI / 2, a, 0);
      add(K, ball(0.03, 14), m, [sin(a) * (R + 0.018), 0.03, cos(a) * (R + 0.018)], null, NO);
    }
    const sl = []; for (let j = 0; j < 5; j++) { const a = -0.85 - j * 0.1; sl.push([rbox(0.032, 0.16, 0.03, 0.012, 1), [sin(a) * R, 0.03, cos(a) * R], [0, a, 0]]); }
    add(K, memo(geos, 'dbsl', () => merge(sl)), vinyl(C.ink), null, null, NO);
  });
  // lid
  const T = L[0]; add(T, torus(0.6, 0.032, 10, 64), vinyl(C.white), [0, h / 2, 0], [PI / 2, 0, 0], NO);
  add(T, puck(0.53, 0.06, 0.025, 56, 3), vinyl(C.pale), [0, h / 2, 0], null, NO);
  add(T, starGeo(0.27, 0.12), vinyl(C.grape), [0, h / 2 + 0.07, 0.0], [-PI / 2, 0, -0.1], NO);
  g.rotation.set(0.42, -0.2, 0.05);
  const x0 = L[1].position.x;
  return (t) => { const s = sin(t * 0.9); L[1].position.x = x0 - 0.05 + 0.05 * s; L[1].rotation.y = 0.2 + 0.08 * s; for (let i = 0; i < 9; i++) leds[i].emissiveIntensity = sin(t * (1.8 + i * 0.45) + i * 2.3) > -0.3 ? 0.85 : 0.08; };
}

/* ================= PLANE ================= */
function plane(g) {
  const K = group(g);
  // Panel: thick, softly bevelled slab from a planar 3D polygon
  const slab = (pts, th = 0.03, lift = 0, inset = 0) => {
    const v = pts.map((p) => new THREE.Vector3(...p)), o = v[0], X = v[1].clone().sub(o).normalize(), Z = X.clone().cross(v[2].clone().sub(o)).normalize(), Y = Z.clone().cross(X);
    const s = roundedPoly(v.map((p) => { const d = p.clone().sub(o); return [d.dot(X), d.dot(Y)]; }), 0.025);
    return ext(s, th, th * 0.42, 3, 4).applyMatrix4(new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(o.clone().addScaledVector(Z, lift)));
  };
  const nose = [0, 0, 1.25], mk = (s) => ({ tail: [s * 0.1, 0.13, -0.92], tip: [s * 0.98, 0.24, -0.78], keel: [0, -0.52, -0.66], keelF: [0, -0.1, 0.98] });
  const lerp = (a, b, k) => a.map((q, i) => q + (b[i] - q) * k);
  const paper = vinyl(C.white, { roughness: 0.5, clearcoat: 0.2 }), lil = vinyl('#CDB5FF', { roughness: 0.5, clearcoat: 0.2 }), gr = vinyl('#8D55EE', { roughness: 0.48, clearcoat: 0.25 }), orc = vinyl(C.orchid, { roughness: 0.48, clearcoat: 0.25 });
  for (const s of [-1, 1]) {
    const q = mk(s), up = s; // orientation so lift goes upward
    add(K, memo(geos, 'pw' + s, () => slab([nose, q.tail, q.tip], 0.034)), paper);
    // folded-over leading flap, second layer
    add(K, memo(geos, 'pf' + s, () => slab([lerp(nose, q.tail, 0.02), lerp(nose, q.tail, 0.62), lerp(nose, q.tip, 0.72)], 0.024, -up * 0.026)), lil, null, null, NO);
    add(K, memo(geos, 'pe' + s, () => slab([lerp(q.tail, nose, 0.05), lerp(q.tail, nose, 0.13), lerp(q.tip, nose, 0.13), lerp(q.tip, nose, 0.05)], 0.02, up * 0.022)), orc, null, null, NO);
    add(K, memo(geos, 'pk' + s, () => slab([nose, q.keel, q.tail], 0.034)), gr);
    add(K, starGeo(0.12, 0.05), gr, [s * 0.5, 0.19, -0.5], [-PI / 2, s * 0.13, 0.4], NO);
    // winglet
    add(K, memo(geos, 'pt' + s, () => slab([lerp(q.tip, nose, 0.01), lerp(q.tip, nose, 0.27), [s * 0.99, 0.44, -0.74]], 0.03)), orc);
  }
  g.rotation.set(0.42, 0.8, 0.34, 'ZXY');
  return (t) => { K.rotation.z = 0.07 * sin(t * 1.7); K.rotation.x = 0.035 * sin(t * 1.3 + 1); };
}

const BUILD = { cloud, drink, board, phone, car, mug, database, plane };

export function makeToy(kind) {
  const build = BUILD[kind];
  if (!build) throw new Error(`Unknown toy "${kind}"`);
  const root = new THREE.Group(), inner = new THREE.Group();
  root.name = kind; root.add(inner);
  const update = build(inner);
  if (update) { update(0); root.userData.update = update; }
  fit(inner);
  return root;
}
