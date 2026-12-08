/* ==========================================================================
   Hzqhmiera - Three.js anime sakura scene
   One fixed canvas behind the page. Everything is cel-shaded in the
   Sakuga VFX look: a flat light tone, a flat shade tone and a violet line.

   Depth comes from layers, far to near, each hazier than the one in front:
   sky + sun rays > three mountain ranges (one snow-capped) > rolling hills
   > clouds at many distances + birds > a sakura forest and a torii gate
   > the main hill and two big trees > petals in three depth bands
   > blossom branches right in front of the lens, framing the view.

   Scrolling dollies the camera forward and tilts it up into the sky, so the
   layers slide past each other, and moves the day toward dusk.

   Built into ../three-scene.js with `npm run build` (bundles Three.js too).
   ========================================================================== */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const canvas = document.getElementById('sakura-stage');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SMALL = innerWidth < 768;          // fewer objects on phones
const V3 = THREE.Vector3;

/* ---------- palette (matches the Sakuga VFX palette + sakura pinks) ---------- */
const col = (c) => new THREE.Color(c);
const C = {
  line: col('#5a4fd8'),
  ink: col('#1d1a4a'),
  cloud: col('#ffffff'),
  cloudShade: col('#d6d2ff'),
  blossom: col('#ffd3e6'),
  blossomShade: col('#f29cc6'),
  blossomNear: col('#ffc2dc'),
  blossomNearShade: col('#e77fb3'),
  bark: col('#6b4a7a'),
  barkShade: col('#3f2a5c'),
  hill: col('#d4f0d2'),
  hillShade: col('#a8d3c8'),
  petal: col('#ffc2da'),
  petalBack: col('#ff8fbf'),
  torii: col('#ff6b57'),
  toriiShade: col('#d6453f'),
  snow: col('#ffffff'),
  snowShade: col('#d9d4ff'),
};
// Sky keys: [zenith, middle, horizon] for day (top of page) and dusk (bottom).
const SKY_DAY = ['#78c0ff', '#cde7ff', '#ffe6f1'].map(col);
const SKY_DUSK = ['#a39cf2', '#dcc6f6', '#ffc8d8'].map(col);

/* ---------- small helpers ---------- */
function rng(seed) { // mulberry32: the same world on every load
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/* ---------- renderer, scene, camera ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  document.documentElement.classList.add('no-webgl');
  throw err;
}
const pixelRatio = () => Math.min(devicePixelRatio || 1, innerWidth < 768 ? 1.5 : 1.75);
renderer.setPixelRatio(pixelRatio());
renderer.setSize(innerWidth, innerHeight, false);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 600);
camera.position.set(0, 4, 22);
scene.add(camera); // the camera carries the foreground branches

/* ---------- shared uniforms: light and distance haze ---------- */
const shared = {
  uLightDir: { value: new V3(-0.45, 0.8, 0.45).normalize() },
  uFogColor: { value: SKY_DAY[2].clone() },
  uFogNear: { value: 28 },
  uFogFar: { value: 290 },
};

const TOON_VERT = /* glsl */`
  varying vec3 vN;
  varying vec3 vWorld;
  void main() {
    mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
      m = modelMatrix * instanceMatrix;
    #endif
    vec4 wp = m * vec4(position, 1.0);
    vWorld = wp.xyz;
    vN = normalize(mat3(m) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
// Atmospheric perspective: the farther away, the more it melts into the horizon colour.
const FOG_FRAG = /* glsl */`
  uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar;
  vec3 haze(vec3 c, vec3 world) {
    float f = smoothstep(uFogNear, uFogFar, length(world - cameraPosition));
    return mix(c, uFogColor, f * 0.93);
  }`;

// Two flat tones split hard on the light direction: no gradients, like a cel.
function toonMat(base, shade, cut = 0.12) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uBase: { value: base }, uShade: { value: shade }, uCut: { value: cut } },
    vertexShader: TOON_VERT,
    fragmentShader: /* glsl */`
      uniform vec3 uBase; uniform vec3 uShade; uniform vec3 uLightDir; uniform float uCut;
      varying vec3 vN; varying vec3 vWorld;
      ${FOG_FRAG}
      void main() {
        float d = dot(normalize(vN), uLightDir);
        vec3 c = mix(uShade, uBase, step(uCut, d));
        gl_FragColor = vec4(haze(c, vWorld), 1.0);
      }`,
  });
}

// The line: an inverted hull pushed out along the normals, drawn from behind.
function lineMat(color, thick) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { ...shared, uColor: { value: color }, uThick: { value: thick } },
    vertexShader: /* glsl */`
      uniform float uThick;
      varying vec3 vWorld;
      void main() {
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = modelMatrix * instanceMatrix;
        #endif
        vec4 wp = m * vec4(position + normal * uThick, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      varying vec3 vWorld;
      ${FOG_FRAG}
      void main() { gl_FragColor = vec4(haze(uColor, vWorld), 1.0); }`,
  });
}

// A mesh with its line, or an instanced mesh with its line.
function inked(geo, base, shade, line, thick, count = 0) {
  const g = new THREE.Group();
  if (count) {
    const fill = new THREE.InstancedMesh(geo, toonMat(base, shade), count);
    const edge = new THREE.InstancedMesh(geo, lineMat(line, thick), count);
    edge.instanceMatrix = fill.instanceMatrix; // share one set of matrices
    fill.frustumCulled = edge.frustumCulled = false;
    g.add(edge, fill); g.userData.fill = fill;
  } else {
    g.add(new THREE.Mesh(geo, lineMat(line, thick)), new THREE.Mesh(geo, toonMat(base, shade)));
  }
  return g;
}
// Bake a transform into a geometry so many pieces can merge into one draw.
function placed(geo, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) {
  const m = new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(s, s, s));
  return geo.applyMatrix4(m);
}

/* ---------- 1. sky: gradient, soft bands, a cel sun with an outlined rim ---------- */
const skyU = {
  uTop: { value: SKY_DAY[0].clone() },
  uMid: { value: SKY_DAY[1].clone() },
  uBot: { value: SKY_DAY[2].clone() },
  uSunDir: { value: new V3(-0.35, 0.3, -1).normalize() },
  uSunCol: { value: col('#fff4d6') },
  uLine: { value: C.line },
};
scene.add(new THREE.Mesh(
  new THREE.SphereGeometry(400, 48, 24),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: skyU,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBot; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uLine;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.2, 1.0);
        vec3 c = h < 0.18 ? mix(uBot, uMid, smoothstep(-0.05, 0.18, h)) : mix(uMid, uTop, smoothstep(0.18, 0.75, h));
        float lum = dot(c, vec3(0.333));                       // anime skies are painted in soft bands
        c *= mix(1.0, floor(lum * 14.0 + 0.5) / 14.0 / max(lum, 0.001), 0.35);
        float s = dot(d, uSunDir);
        c = mix(c, uSunCol, smoothstep(0.96, 1.0, s) * 0.3);            // halo
        c = mix(c, mix(uSunCol, vec3(1.0), 0.4), step(0.993, s) * 0.3);  // outer ring
        c = mix(c, uLine, step(0.99875, s) * (1.0 - step(0.9990, s)));   // the line
        c = mix(c, uSunCol, step(0.9990, s));                            // the disc
        gl_FragColor = vec4(c, 1.0);
      }`,
  }),
));

/* ---------- 2. sun rays: flat translucent bands fanning from the sun ---------- */
const rays = new THREE.Group();
{
  const r = rng(4), mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  for (let i = 0; i < 7; i++) {
    const w = lerp(0.04, 0.11, r()), len = lerp(260, 420, r());
    const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(len, -len * w); s.lineTo(len, len * w); s.closePath();
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), mat);
    m.rotation.z = -Math.PI / 2 + lerp(-0.95, 0.95, i / 6) + lerp(-0.08, 0.08, r());
    m.userData.base = m.rotation.z; m.userData.ph = r() * 6;
    rays.add(m);
  }
  rays.position.copy(skyU.uSunDir.value).multiplyScalar(380);
  rays.lookAt(0, 0, 0);
  scene.add(rays);
}

/* ---------- 3. three mountain ranges, each merged into one draw ---------- */
function range(seed, n, z, zJitter, hMin, hMax, rMin, rMax, yBase, base, shade, thick, peak) {
  const r = rng(seed), body = [], caps = [];
  for (let i = 0; i < n; i++) {
    const h = lerp(hMin, hMax, r()), rad = lerp(rMin, rMax, r());
    const x = lerp(-260, 260, i / (n - 1)) + lerp(-15, 15, r()), zz = z + lerp(-zJitter, zJitter, r()), ry = r() * Math.PI;
    body.push(placed(new THREE.ConeGeometry(rad, h, 6, 1), x, yBase + h / 2, zz, 0, ry));
    if (peak && h > hMax * 0.8) caps.push(placed(new THREE.ConeGeometry(rad * 0.3, h * 0.3, 6, 1), x, yBase + h * 0.855 + 0.4, zz, 0, ry));
  }
  scene.add(inked(mergeGeometries(body), col(base), col(shade), C.line, thick));
  if (caps.length) scene.add(inked(mergeGeometries(caps), C.snow, C.snowShade, C.line, thick * 0.6));
}
range(7, SMALL ? 9 : 13, -330, 20, 80, 130, 60, 95, -20, '#e3defd', '#cbc4f7', 0.8, true);  // farthest, snow-capped
range(8, SMALL ? 8 : 11, -250, 15, 45, 80, 40, 65, -14, '#cfc9f7', '#ada6ee', 0.6, false);
range(9, SMALL ? 8 : 10, -175, 12, 26, 48, 28, 44, -10, '#c3d7ee', '#9fb7e3', 0.5, false);

// One tall, centred, snow-capped peak to anchor the horizon
{
  const h = 115, rad = 95, x = 40, z = -300;
  const body = inked(new THREE.ConeGeometry(rad, h, 7, 1), col('#ddd8fc'), col('#c1b9f5'), C.line, 0.8);
  body.position.set(x, -20 + h / 2, z);
  scene.add(body);
  const cap = inked(new THREE.ConeGeometry(rad * 0.32, h * 0.32, 7, 1), C.snow, C.snowShade, C.line, 0.5);
  cap.position.set(x, -20 + h * 0.84 + 0.6, z);
  scene.add(cap);
}

/* ---------- 4. rolling hills: ellipsoids at several distances ---------- */
const hills = [];
function hill(cx, cz, rx, ry, rz, top, base, shade) {
  const g = inked(new THREE.SphereGeometry(1, 64, 32), col(base), col(shade), col(shade).multiplyScalar(0.9), 0.004);
  g.scale.set(rx, ry, rz);
  g.position.set(cx, top - ry, cz);
  scene.add(g);
  const h = { cx, cz, rx, ry, rz, cy: top - ry };
  h.surf = (x, z) => h.cy + h.ry * Math.sqrt(Math.max(0, 1 - ((x - h.cx) / h.rx) ** 2 - ((z - h.cz) / h.rz) ** 2));
  hills.push(h);
  return h;
}
const hillFar = hill(-70, -125, 120, 30, 40, 5, '#c7e6d4', '#9fcac8');
const hillMidR = hill(75, -95, 95, 22, 34, 3, '#cbecce', '#a0d0c2');
const hillMidL = hill(-35, -70, 70, 14, 26, 0.5, '#d0eed0', '#a6d4c4');

// The main hill: one huge sphere so the near horizon curves
const HILL_R = 170, HILL_C = new V3(0, -HILL_R - 1.5, -25);
{
  // a soft green edge, not the violet line: this curve runs right across the page
  const g = inked(new THREE.SphereGeometry(HILL_R, 96, 48), C.hill, C.hillShade, col('#9fcfb6'), 0.15);
  g.position.copy(HILL_C);
  scene.add(g);
}
const groundY = (x, z) => HILL_C.y + Math.sqrt(Math.max(0, HILL_R * HILL_R - x * x - (z - HILL_C.z) ** 2));

/* ---------- 5. clouds: puffs of spheres at many distances ---------- */
const clouds = [];
{
  const r = rng(21), puff = new THREE.IcosahedronGeometry(1, 3), dummy = new THREE.Object3D();
  const N = SMALL ? 10 : 16;
  for (let i = 0; i < N; i++) {
    // depth bands: far and low, middle, and a few near and high that the camera rises past
    const band = i % 3, z = band === 0 ? lerp(-240, -170, r()) : band === 1 ? lerp(-130, -60, r()) : lerp(-45, -20, r());
    const y = band === 0 ? lerp(18, 40, r()) : band === 1 ? lerp(18, 42, r()) : lerp(30, 48, r());
    const sc = band === 0 ? lerp(1.6, 2.4, r()) : band === 1 ? 1 : lerp(0.8, 1.1, r());
    const n = 5 + Math.floor(r() * 4);
    const g = inked(puff, C.cloud, C.cloudShade, C.line, 0.06, n);
    for (let j = 0; j < n; j++) {
      const s = lerp(2.2, 4.2, r()) * (j === 0 ? 1.3 : 1);
      dummy.position.set((j - n / 2) * 2.6 + lerp(-1, 1, r()), lerp(-0.4, 1.6, r()) * (j === 0 ? 1.4 : 1), lerp(-1.5, 1.5, r()));
      dummy.scale.set(s * 1.15, s * 0.82, s);
      dummy.updateMatrix(); g.userData.fill.setMatrixAt(j, dummy.matrix);
    }
    g.scale.setScalar(sc);
    g.position.set(lerp(-180, 180, r()), y, z);
    g.userData.speed = lerp(0.5, 1.4, r()) * (band === 2 ? 1.6 : band === 0 ? 0.6 : 1); // nearer clouds drift faster
    scene.add(g); clouds.push(g);
  }
}

/* ---------- 6. birds: a small flock of flapping chevrons ---------- */
const flock = new THREE.Group();
{
  const r = rng(77), mat = new THREE.MeshBasicMaterial({ color: col('#4a4590'), side: THREE.DoubleSide });
  const wing = new THREE.PlaneGeometry(1.7, 0.36); wing.translate(0.85, 0, 0);
  for (let i = 0; i < 7; i++) {
    const b = new THREE.Group(), L = new THREE.Mesh(wing, mat), R = new THREE.Mesh(wing, mat);
    R.scale.x = -1; b.add(L, R);
    b.position.set(-Math.abs(i - 3) * 3 + lerp(-0.6, 0.6, r()), i * 0.9 - Math.abs(i - 3) * 0.6, lerp(-2, 2, r()));
    b.userData = { L, R, ph: r() * 6 };
    flock.add(b);
  }
  flock.position.set(-160, 34, -140);
  scene.add(flock);
}

/* ---------- 7. sakura trees and branches ---------- */
// Recursive branches; blossom clusters at the tips. `dir` lets the same builder make a sideways branch.
function sakura(seed, size, { dir = new V3(0.08, 1, 0), depth = 4, bloom = 4, rise = [0.15, 0.5], trunk = 0.34, base = C.blossom, shade = C.blossomShade, line = C.line } = {}) {
  const r = rng(seed), parts = [], tips = [], up = new V3(0, 1, 0);
  function branch(start, d, len, rad, lvl) {
    const end = start.clone().addScaledVector(d, len);
    const geo = new THREE.CylinderGeometry(rad * 0.68, rad, len, 7, 1);
    geo.translate(0, len / 2, 0);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d));
    geo.translate(start.x, start.y, start.z);
    parts.push(geo);
    if (lvl === 0) {
      for (let i = 0; i < bloom; i++) {
        tips.push({
          p: end.clone().add(new V3(lerp(-1, 1, r()), lerp(-0.5, 1, r()), lerp(-1, 1, r())).multiplyScalar(size * 0.11)),
          s: size * lerp(0.07, 0.13, r()),
        });
      }
      return;
    }
    const kids = lvl > 2 ? 2 : 2 + Math.floor(r() * 2);
    for (let k = 0; k < kids; k++) {
      const a = (k / kids) * Math.PI * 2 + r() * 1.2, spread = lerp(0.45, 0.85, r());
      const nd = d.clone().add(new V3(Math.cos(a) * spread, lerp(rise[0], rise[1], r()), Math.sin(a) * spread * 0.7)).normalize();
      branch(end, nd, len * lerp(0.66, 0.8, r()), rad * 0.62, lvl - 1);
    }
  }
  branch(new V3(), dir.clone().normalize(), size * trunk, size * 0.06, depth);

  const tree = new THREE.Group();
  tree.add(inked(mergeGeometries(parts), C.bark, C.barkShade, C.ink, size * 0.006));
  const crown = inked(new THREE.IcosahedronGeometry(1, 2), base, shade, line, 0.07, tips.length);
  const dummy = new THREE.Object3D();
  tips.forEach((b, i) => {
    dummy.position.copy(b.p);
    dummy.scale.set(b.s * 1.2, b.s, b.s * 1.1);
    dummy.rotation.set(r() * 3, r() * 3, r() * 3);
    dummy.updateMatrix(); crown.userData.fill.setMatrixAt(i, dummy.matrix);
  });
  tree.add(crown);
  tree.userData.crown = crown;
  return tree;
}

const trees = [];
function plant(seed, size, x, z, rotY, surface = groundY, opts) {
  const t = sakura(seed, size, opts);
  t.position.set(x, surface(x, z) - 0.3, z);
  t.rotation.y = rotY;
  scene.add(t); trees.push(t);
}
// near: two big trees framing the hero
plant(3, 16, -23, -6, 0.4);
plant(11, 13, 21, -16, 2.2);
// middle: a scattered grove on the main hill
plant(5, 9, -40, -45, 1.1);
plant(17, 8, 44, -55, 0.3);
plant(29, 7, 8, -70, 2.8);
plant(31, 6, -14, -80, 1.7);
if (!SMALL) {
  plant(41, 7.5, 32, -36, 0.9);
  plant(43, 6.5, -30, -62, 2.4);
}
// far: smaller trees along the distant hills, simpler so they stay cheap
{
  const r = rng(55), far = SMALL ? 8 : 16, small = { depth: 3, bloom: 3 };
  for (let i = 0; i < far; i++) {
    const h = [hillFar, hillMidR, hillMidL][i % 3];
    const x = h.cx + lerp(-0.75, 0.75, r()) * h.rx, z = h.cz + lerp(-0.15, 0.45, r()) * h.rz;
    plant(100 + i, lerp(5, 8, r()), x, z, r() * 6, h.surf, small);
  }
}

/* ---------- 8. a torii gate on the hill: gives the scene a sense of scale ---------- */
{
  const red = [], black = [];
  const H = 7.2, W = 9.5;
  for (const sx of [-1, 1]) {
    red.push(placed(new THREE.CylinderGeometry(0.32, 0.4, H, 10), sx * W * 0.36, H / 2, 0));
    black.push(placed(new THREE.CylinderGeometry(0.5, 0.5, 0.7, 10), sx * W * 0.36, 0.35, 0));
  }
  red.push(placed(new THREE.BoxGeometry(W * 0.92, 0.42, 0.5), 0, H * 0.78, 0));               // nuki
  red.push(placed(new THREE.BoxGeometry(0.4, H * 0.2, 0.42), 0, H * 0.88, 0));                // gakuzuka
  red.push(placed(new THREE.BoxGeometry(W * 1.08, 0.5, 0.75), 0, H, 0));                      // shimaki
  black.push(placed(new THREE.BoxGeometry(W * 1.25, 0.45, 0.95), 0, H + 0.45, 0));            // kasagi
  for (const sx of [-1, 1]) black.push(placed(new THREE.BoxGeometry(1.1, 0.42, 0.95), sx * W * 0.66, H + 0.6, 0, 0, 0, sx * 0.22)); // upturned ends
  const gate = new THREE.Group();
  gate.add(inked(mergeGeometries(red), C.torii, C.toriiShade, C.ink, 0.06));
  gate.add(inked(mergeGeometries(black), col('#3a2f5c'), col('#241c40'), C.ink, 0.05));
  const gx = 9, gz = -40;
  gate.position.set(gx, groundY(gx, gz) - 0.2, gz);
  gate.rotation.y = -0.25;
  scene.add(gate);
}

/* ---------- 9. foreground: blossom branches right in front of the lens ---------- */
// Children of the camera, so they frame the view at every scroll position; they slide away as you scroll.
const fore = [];
function foreBranch(seed, side) {
  const b = sakura(seed, 2.6, {
    dir: new V3(side * 1, -0.22, 0.1), depth: 3, bloom: 4, rise: [-0.3, 0.25], trunk: 0.45,
    base: C.blossomNear, shade: C.blossomNearShade,
  });
  b.userData.side = side;
  camera.add(b); fore.push(b);
}
foreBranch(201, 1);                 // from the top-left corner
if (!SMALL) foreBranch(203, -1);    // from the top-right corner
function placeFore() {
  const d = 7, halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * d, halfW = halfH * camera.aspect;
  for (const b of fore) {
    const s = b.userData.side;
    b.userData.home = new V3(-s * (halfW + 0.3), halfH * 1.04, -d);
    b.userData.halfH = halfH;
    b.scale.setScalar(Math.min(1, Math.max(0.6, halfW / 6)) * (s > 0 ? 1 : 0.8));
  }
}

/* ---------- 10. petals: one instanced mesh in three depth bands ---------- */
function petalGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.34, 0.12, 0.46, 0.58, 0.2, 0.96);
  s.lineTo(0, 0.82); // the notch at the tip that makes it read as sakura
  s.lineTo(-0.2, 0.96);
  s.bezierCurveTo(-0.46, 0.58, -0.34, 0.12, 0, 0);
  const g = new THREE.ShapeGeometry(s, 6), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getX(i) ** 2 * 0.9 - p.getY(i) * 0.12); // a gentle cup
  g.translate(0, -0.45, 0);
  return g;
}
const PETALS = SMALL ? 190 : 440;
const petals = new THREE.InstancedMesh(petalGeometry(), new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  uniforms: { ...shared, uFront: { value: C.petal }, uBack: { value: C.petalBack } },
  vertexShader: /* glsl */`
    varying float vY; varying vec3 vWorld;
    void main() {
      vY = position.y;
      vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 uFront; uniform vec3 uBack;
    varying float vY; varying vec3 vWorld;
    ${FOG_FRAG}
    void main() {
      vec3 c = gl_FrontFacing ? uFront : uBack;
      c = mix(c, vec3(1.0), step(0.2, vY) * 0.35); // pale tip, two flat tones
      gl_FragColor = vec4(haze(c, vWorld), 1.0);
    }`,
}), PETALS);
petals.frustumCulled = false;
scene.add(petals);

const P = {
  pos: new Float32Array(PETALS * 3), vel: new Float32Array(PETALS * 3), axis: new Float32Array(PETALS * 3),
  ang: new Float32Array(PETALS), spin: new Float32Array(PETALS), phase: new Float32Array(PETALS),
  size: new Float32Array(PETALS), fall: new Float32Array(PETALS),
};
const pr = rng(99);
// half the visible width at depth z, so every band fills the screen
const halfWidthAt = (z) => Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.max(4, camera.position.z - z) * camera.aspect;
function spawn(i, anywhere) {
  const k = i * 3, cy = camera.position.y, band = i % 10;
  // 2 in 10 near the lens (big, fast), 5 in the middle, 3 far away (small, slow)
  const z = band < 2 ? lerp(6, camera.position.z - 6, pr()) : band < 7 ? lerp(-18, 6, pr()) : lerp(-70, -18, pr());
  const hw = halfWidthAt(z) * 1.15, span = (camera.position.z - z) * 0.55;
  P.pos[k] = lerp(-hw, hw, pr());
  P.pos[k + 1] = anywhere ? lerp(cy - span, cy + span * 1.4, pr()) : cy + span * lerp(0.9, 1.3, pr());
  P.pos[k + 2] = z;
  P.vel[k] = P.vel[k + 1] = P.vel[k + 2] = 0;
  const ax = new V3(pr() - 0.5, pr() - 0.5, pr() - 0.5).normalize();
  P.axis[k] = ax.x; P.axis[k + 1] = ax.y; P.axis[k + 2] = ax.z;
  P.ang[i] = pr() * Math.PI * 2;
  P.spin[i] = lerp(1.2, 3.2, pr()) * (pr() < 0.5 ? -1 : 1);
  P.phase[i] = pr() * Math.PI * 2;
  P.size[i] = lerp(0.3, 0.55, pr()) * (band < 2 ? 0.9 : band < 7 ? 1 : 1.6);
  P.fall[i] = lerp(1.3, 2.6, pr()) * (band < 2 ? 1.4 : band < 7 ? 1 : 1.5);
}

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpV = new V3(), tmpS = new V3(), tmpA = new V3();
let wind = 0;
function stepPetals(dt, t) {
  const cy = camera.position.y;
  for (let i = 0; i < PETALS; i++) {
    const k = i * 3, sway = Math.sin(t * 1.3 + P.phase[i]);
    P.vel[k] *= 0.97; P.vel[k + 1] *= 0.97; P.vel[k + 2] *= 0.97;
    P.pos[k] += (sway * 1.4 + 1.1 + wind + P.vel[k]) * dt;
    P.pos[k + 1] += (-P.fall[i] * (0.75 + 0.25 * Math.abs(sway)) + P.vel[k + 1]) * dt;
    P.pos[k + 2] += (Math.cos(t * 0.9 + P.phase[i]) * 0.5 + P.vel[k + 2]) * dt;
    P.ang[i] += P.spin[i] * dt * (1 + Math.abs(wind) * 0.15);
    const z = P.pos[k + 2], hw = halfWidthAt(z) * 1.3, span = (camera.position.z - z) * 0.55;
    if (P.pos[k + 1] < cy - span * 1.2 || Math.abs(P.pos[k]) > hw || z > camera.position.z - 2) spawn(i, false);
    tmpA.set(P.axis[k], P.axis[k + 1], P.axis[k + 2]);
    tmpQ.setFromAxisAngle(tmpA, P.ang[i]);
    tmpV.set(P.pos[k], P.pos[k + 1], P.pos[k + 2]);
    petals.setMatrixAt(i, tmpM.compose(tmpV, tmpQ, tmpS.setScalar(P.size[i])));
  }
  petals.instanceMatrix.needsUpdate = true;
}

// A click on empty page throws a ring of petals out from that spot.
const ray = new THREE.Raycaster(), hit = new V3(), clickPlane = new THREE.Plane(new V3(0, 0, 1), -4);
function petalBurst(clientX, clientY) {
  ray.setFromCamera({ x: (clientX / innerWidth) * 2 - 1, y: -(clientY / innerHeight) * 2 + 1 }, camera);
  if (!ray.ray.intersectPlane(clickPlane, hit)) return;
  const n = SMALL ? 18 : 28;
  for (let j = 0; j < n; j++) {
    const i = 2 + 10 * Math.floor(pr() * (PETALS / 10 - 1)) + Math.floor(pr() * 5); // borrow mid-band petals
    const k = i * 3, a = (j / n) * Math.PI * 2 + pr() * 0.3, sp = lerp(7, 13, pr());
    P.pos[k] = hit.x; P.pos[k + 1] = hit.y; P.pos[k + 2] = hit.z + lerp(-1, 1, pr());
    P.vel[k] = Math.cos(a) * sp; P.vel[k + 1] = Math.sin(a) * sp + 3; P.vel[k + 2] = lerp(-3, 3, pr());
    P.spin[i] = lerp(4, 8, pr()) * (pr() < 0.5 ? -1 : 1);
  }
}
addEventListener('pointerdown', (e) => {
  if (reduceMotion || e.button !== 0) return;
  if (e.target.closest('a, button, input, textarea, select, label, [role="button"], sakuga-button, sakuga-toast, .header, .mobile-menu, .hero-content, .avatar-profile-photo-container')) return;
  petalBurst(e.clientX, e.clientY);
});

/* ---------- input: mouse parallax and gusts, scroll progress ---------- */
const mouse = { x: 0, y: 0, tx: 0, ty: 0, lastX: null };
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return; // touch scrolling should not swing the camera
  mouse.tx = (e.clientX / innerWidth) * 2 - 1;
  mouse.ty = (e.clientY / innerHeight) * 2 - 1;
  if (mouse.lastX !== null) wind = clamp(wind + (e.clientX - mouse.lastX) * 0.02, -9, 9);
  mouse.lastX = e.clientX;
}, { passive: true });

let scrollP = 0;
const readScroll = () => {
  const max = document.documentElement.scrollHeight - innerHeight;
  scrollP = max > 0 ? clamp(scrollY / max) : 0;
};
addEventListener('scroll', readScroll, { passive: true });

function onResize() {
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 0.8 ? 64 : camera.aspect < 1.2 ? 56 : 50; // portrait screens need a wider lens
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(innerWidth, innerHeight, false);
  placeFore();
  readScroll();
  if (reduceMotion) render(0, 0);
}
addEventListener('resize', onResize);

/* ---------- the frame ---------- */
const look = new V3(), tmpC = new THREE.Color(), duskSun = col('#ffd0b0'), daySun = col('#fff4d6');
let camP = 0;
function render(dt, t) {
  camP += (scrollP - camP) * (reduceMotion ? 1 : Math.min(1, dt * 4)); // glide, don't jump
  mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 3);
  mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 3);

  // dolly forward and tilt up toward the clouds as the page scrolls; the mouse leans the camera
  const tilt = Math.sin(clamp(camP * 1.4) * Math.PI / 2);
  camera.position.set(mouse.x * 2.6, lerp(4, 10, tilt) - mouse.y * 1.1, lerp(22, 12, tilt));
  look.set(mouse.x * 0.8, lerp(6, 26, tilt), lerp(0, -30, tilt));
  camera.lookAt(look);

  // the day turns to dusk toward the bottom of the page
  const dusk = clamp((camP - 0.35) / 0.65);
  skyU.uTop.value.copy(SKY_DAY[0]).lerp(SKY_DUSK[0], dusk);
  skyU.uMid.value.copy(SKY_DAY[1]).lerp(SKY_DUSK[1], dusk);
  skyU.uBot.value.copy(SKY_DAY[2]).lerp(SKY_DUSK[2], dusk);
  shared.uFogColor.value.copy(skyU.uBot.value);
  skyU.uSunCol.value.copy(tmpC.copy(daySun).lerp(duskSun, dusk));

  for (const r of rays.children) r.rotation.z = r.userData.base + Math.sin(t * 0.25 + r.userData.ph) * 0.025;
  for (const c of clouds) {
    c.position.x += c.userData.speed * dt;
    if (c.position.x > 200) c.position.x = -200;
  }
  flock.position.x += dt * 5.5;
  if (flock.position.x > 190) flock.position.x = -190;
  flock.position.y = 34 + Math.sin(t * 0.3) * 2;
  for (const b of flock.children) {
    const f = Math.sin(t * 7 + b.userData.ph) * 0.6;
    b.userData.L.rotation.y = f; b.userData.R.rotation.y = -f;
  }

  const gust = 1 + Math.abs(wind) * 0.2;
  for (const tr of trees) tr.userData.crown.rotation.z = Math.sin(t * 0.8 + tr.position.x) * 0.012 * gust;
  for (const b of fore) {
    const h = b.userData.home;
    // sway in the wind and slide up out of frame as the page scrolls
    b.position.set(h.x - mouse.x * 0.5, h.y + tilt * b.userData.halfH * 1.6 + mouse.y * 0.25, h.z);
    b.rotation.set(0, 0, Math.sin(t * 0.9 + b.userData.side) * 0.035 * gust + wind * 0.004);
  }

  wind *= Math.pow(0.35, dt); // gusts die down
  if (!reduceMotion) stepPetals(Math.min(dt, 0.05), t);
  renderer.render(scene, camera);
}

onResize();
for (let i = 0; i < PETALS; i++) spawn(i, true);
if (reduceMotion) {
  stepPetals(0, 0);
  render(0, 0);
  addEventListener('scroll', () => render(0, 0), { passive: true });
} else {
  const clock = new THREE.Clock();
  let running = true;
  const loop = () => {
    if (!running) return;
    render(Math.min(clock.getDelta(), 0.1), clock.elapsedTime);
    requestAnimationFrame(loop);
  };
  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running) { clock.getDelta(); requestAnimationFrame(loop); }
  });
  requestAnimationFrame(loop);
}

document.documentElement.classList.add('three-ready');
