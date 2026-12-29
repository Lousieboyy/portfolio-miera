// One shared canvas. Every [data-toy] box in the page gets a live 3D toy drawn exactly over it.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeToy } from './toys.js';

const FOV = 28, hulls = new Map();
const uniforms = { uRes: { value: new THREE.Vector2(1, 1) } };

// White die-cut edge: the mesh is redrawn, pushed outward by N screen pixels, at the far end of the
// depth range, so it only ever fills pixels the toy itself left empty. The shadow sits one step further.
function hullMaterial(px, color, opacity, depth, ox = 0, oy = 0) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uPx: { value: px }, uOff: { value: new THREE.Vector2(ox, oy) }, uC: { value: new THREE.Vector4(...color, opacity) }, uZ: { value: depth } },
    vertexShader: `uniform vec2 uRes,uOff;uniform float uPx,uZ;
      void main(){vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);vec2 n=normalize((normalMatrix*normal).xy+1e-5);
      float a=atan(n.y,n.x);float w=uPx*(1.+.22*sin(a*3.+1.)+.14*sin(a*7.));p.xy+=(n*w+uOff)*2./uRes*p.w;p.z=uZ*p.w;gl_Position=p;}`,
    fragmentShader: `uniform vec4 uC;void main(){gl_FragColor=uC;}`,
    side: THREE.DoubleSide, transparent: true, depthFunc: THREE.LessDepth,
  });
}
const edge = hullMaterial(9, [1, .992, 1], 1, .99990);
const shade = hullMaterial(8, [.14, .06, .25], .2, .99998, 5, -13);

function hullGeometry(g) {
  if (!hulls.has(g.uuid)) {
    let h = new THREE.BufferGeometry();
    h.setAttribute('position', g.attributes.position.clone());
    if (g.index) h.setIndex(g.index.clone());
    h = mergeVertices(h, 1e-4); h.computeVertexNormals(); hulls.set(g.uuid, h);
  }
  return hulls.get(g.uuid);
}
function dress(toy) {
  const list = []; toy.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !o.userData.noOutline) list.push(o); });
  for (const m of list) {
    const g = hullGeometry(m.geometry);
    [edge, shade].forEach((mat, i) => { const h = new THREE.Mesh(g, mat); h.renderOrder = -2 + i; h.frustumCulled = false; h.userData.hull = true; m.add(h); });
  }
}

export function createStage(canvas, { calm }) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 10, 10000);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .55; pm.dispose();
  const key = new THREE.DirectionalLight(0xfff4ff, 2.3); key.position.set(-.6, 1, .9); scene.add(key);
  const rim = new THREE.DirectionalLight(0xc59bff, 1.6); rim.position.set(1, .2, -.4); scene.add(rim);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9a78ea, .8));

  let W = 0, H = 0, blank = false;
  const items = [...document.querySelectorAll('[data-toy]')].map((el, i) => {
    const holder = new THREE.Group(), toy = makeToy(el.dataset.toy); dress(toy); holder.add(toy); holder.visible = false; scene.add(holder);
    const it = { el, holder, toy, i, rx: 0, ry: 0, vx: 0, vy: 0, pop: calm ? 1 : 0, pv: 0, wait: 0, drag: null, extra: { x: 0, y: 0, z: 0, s: 1 } };
    el.addEventListener('pointerdown', e => { it.drag = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', e => {
      if (!it.drag) return; const dx = e.clientX - it.drag.x, dy = e.clientY - it.drag.y; it.drag = { x: e.clientX, y: e.clientY };
      it.ry += dx * .011; it.rx += dy * .008; it.vy = dx * .011; it.vx = dy * .008; api.dirty = true;
    });
    const up = () => { it.drag = null; }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return it;
  });

  const api = {
    renderer, items, dirty: true, active: calm,
    resize() {
      W = canvas.clientWidth; H = canvas.clientHeight;
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, W < 760 ? 1.75 : 2)); renderer.setSize(W, H, false);
      uniforms.uRes.value.set(W, H); camera.aspect = W / H; camera.position.z = H / 2 / Math.tan(FOV * Math.PI / 360); camera.updateProjectionMatrix(); api.dirty = true;
    },
    // returns true if something was drawn
    render(t, dt, mouse) {
      let any = false;
      if (api.active) for (const it of items) {
        const r = it.el.getBoundingClientRect(), pad = r.height * .35;
        const on = r.width > 0 && r.bottom > -pad && r.top < H + pad && r.right > -pad && r.left < W + pad;
        it.holder.visible = on; if (!on) continue; any = true;
        if (!calm) {
          if (it.wait > 0) it.wait -= dt;
          else { it.pv += ((1 - it.pop) * 150 - it.pv * 13) * dt; it.pop += it.pv * dt; }
          if (!it.drag) { it.ry += it.vy; it.rx += it.vx; const k = Math.exp(-dt * 2.6); it.vy *= k; it.vx *= k; it.rx *= Math.exp(-dt * 1.8); it.ry -= Math.sin(it.ry) * dt * .9; }
          it.toy.userData.update?.(t + it.i * 1.7);
        }
        const size = Math.min(r.width, r.height), x = r.left + r.width / 2 - W / 2, y = H / 2 - r.top - r.height / 2, e = it.extra;
        const bob = calm ? 0 : Math.sin(t * 1.1 + it.i * 2.1), drift = calm ? 0 : (r.top + r.height / 2 - H / 2) / H;
        it.holder.position.set(x + e.x, y + bob * size * .022 + e.y, 0);
        it.holder.scale.setScalar(Math.max(.001, size * it.pop * e.s));
        it.holder.rotation.set(it.rx - mouse.y * .16 + drift * .35, it.ry + mouse.x * .28 + drift * .5 + (1 - it.pop) * 3, e.z + bob * .035);
      }
      if (!any && blank) return false;
      renderer.render(scene, camera); blank = !any; api.dirty = false; return any;
    },
  };
  api.warm = () => renderer.compileAsync(scene, camera); // build shaders before the intro lands
  return api;
}
