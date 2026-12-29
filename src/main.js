import { createStage } from './stage.js';
import { createJump } from './jump.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- page behaviour that needs no 3D ---------- */
const nav = $('#nav'), burger = $('.burger');
const menu = open => { nav.classList.toggle('open', open); burger.setAttribute('aria-expanded', open); burger.textContent = open ? 'Close' : 'Menu'; };
burger.addEventListener('click', () => menu(!nav.classList.contains('open')));
nav.addEventListener('click', e => e.target.matches('a') && menu(false));
addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { menu(false); burger.focus(); } });
document.addEventListener('pointerdown', e => { if (!e.target.closest('.top')) menu(false); });

const links = $$('a', nav), spy = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) links.forEach(a => a.hash === '#' + e.target.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
}), { rootMargin: '-45% 0px -50% 0px' });
$$('main > section').forEach(s => spy.observe(s));

const slap = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { const k = [...e.target.parentElement.children].indexOf(e.target); e.target.style.transitionDelay = Math.min(k, 4) * 80 + 'ms'; e.target.classList.add('in'); slap.unobserve(e.target); }
}), { threshold: .2 });
$$('.slap').forEach(el => slap.observe(el));
$$('.degree span').forEach((s, i) => s.style.setProperty('--i', i));
$$('[data-depth]').forEach(el => el.style.setProperty('--d', el.dataset.depth));

/* contact: honest mailto, the visitor's own email app does the sending */
$('.postcard').noValidate = true;
const form = $('.postcard'), status = $('.status');
const rules = { message: v => v ? '' : 'Write a message first.', name: v => v ? '' : 'Add your name.', email: v => !v ? 'Add your email address.' : /^\S+@\S+\.\S+$/.test(v) ? '' : 'Use the format you@example.com.' };
const check = id => { const f = form.elements[id], m = rules[id](f.value.trim()); $('#e-' + id).textContent = m; m ? f.setAttribute('aria-invalid', 'true') : f.removeAttribute('aria-invalid'); f.setAttribute('aria-describedby', 'e-' + id); return !m; };
Object.keys(rules).forEach(id => form.elements[id].addEventListener('input', e => e.target.hasAttribute('aria-invalid') && check(id)));
let sendAt = 0;
form.addEventListener('submit', e => {
  e.preventDefault(); if (sendAt) return;
  const bad = Object.keys(rules).filter(id => !check(id));
  if (bad.length) { form.elements[bad[0]].focus(); status.textContent = 'Fill in the marked fields to continue.'; return; }
  const v = id => form.elements[id].value.trim(), btn = $('.btn', form); btn.setAttribute('aria-disabled', 'true'); status.textContent = 'Opening your email app…'; sendAt = performance.now();
  setTimeout(() => {
    location.href = `mailto:hzqhummira@gmail.com?subject=${encodeURIComponent('Portfolio message from ' + v('name'))}&body=${encodeURIComponent(v('message') + '\n\n' + v('name') + '\n' + v('email'))}`;
    status.textContent = 'Your email app should now be open. Press send there to deliver it. Nothing opened? Write to hzqhummira@gmail.com.';
    btn.removeAttribute('aria-disabled'); if (calm || !stage || root.classList.contains('lost')) sendAt = 0;
  }, calm ? 0 : 900);
});

/* education flight path, drawn through the crests */
const route = $('.route'), path = $('.route-line path'), flyer = $('[data-route]'); let plen = 0;
function drawRoute() {
  const b = route.getBoundingClientRect(), p = $$('.crest', route).map(c => { const r = c.getBoundingClientRect(); return [r.left + r.width / 2 - b.left, r.top + r.height / 2 - b.top]; });
  const sway = innerWidth > 760 ? 70 : 0; let d = `M${p[0]}`;
  for (let i = 1; i < p.length; i++) { const [x0, y0] = p[i - 1], [x1, y1] = p[i], h = (y1 - y0) / 2, s = i % 2 ? sway : -sway; d += `C${x0 + s} ${y0 + h},${x1 + s} ${y1 - h},${x1} ${y1}`; }
  path.setAttribute('d', d); plen = path.getTotalLength();
}
let routeP = 0;
function fly(it) {
  const b = route.getBoundingClientRect(), want = Math.min(1, Math.max(0, (innerHeight * .55 - b.top) / b.height)); routeP += (want - routeP) * (calm ? 1 : .09);
  const l = routeP * plen, a = path.getPointAtLength(l), c = path.getPointAtLength(Math.min(plen, l + 6)), w = flyer.offsetWidth;
  flyer.style.transform = `translate(${a.x - w / 2 + (innerWidth > 760 ? 0 : -14)}px,${a.y - w / 2}px)`; if (it) it.extra.z = Math.max(-.7, Math.min(.7, (c.x - a.x) * -.09)) - .35;
}

/* ---------- 3D ---------- */
const shut = on => $$('.skip, .top, main, .foot').forEach(el => { el.inert = on; });
const land = animate => { clearTimeout(window.__bail); shut(false); root.classList.remove('intro', 'gl-on'); root.classList.add('landed'); if (animate) { root.classList.add('landing'); setTimeout(() => root.classList.remove('landing'), 2200); } };
let stage;
const faces = ['400 80px Anton', '400 80px Yellowtail', '700 80px "Pixelify Sans"', '400 20px "Rock Salt"', '800 40px Onest'];
const boot = () => {
try { stage = createStage($('#stage'), { calm }); root.classList.add('gl'); } catch (e) { console.info('3D unavailable, showing still images.'); }
drawRoute(); addEventListener('load', drawRoute); new ResizeObserver(drawRoute).observe(route);

if (!stage) { land(false); fly(); addEventListener('scroll', () => fly(), { passive: true }); }
else {
  const world = $('.hero-world'), warm = Promise.race([stage.warm().catch(() => {}), new Promise(r => setTimeout(r, 4000))]);
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  if (!calm && matchMedia('(hover:hover)').matches) addEventListener('pointermove', e => { mouse.tx = e.clientX / innerWidth * 2 - 1; mouse.ty = 1 - e.clientY / innerHeight * 2; }, { passive: true });
  let jump = null, revealed = false, timer = 0, lost = false;
  const plane = stage.items.find(i => i.el === flyer), post = stage.items.find(i => 'send' in i.el.dataset);
  // Weak devices can drop the 3D context at any time: fall back to the still images, never a blank page.
  $('#stage').addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; shut(false); root.classList.remove('gl'); root.classList.add('lost'); clearTimeout(timer); jump = null; if (!root.classList.contains('landed')) land(false); root.classList.remove('intro', 'gl-on'); });
  const popHero = () => { let k = 0; stage.active = true; for (const it of stage.items) if (it.el.closest('.hero')) { it.pop = 0; it.pv = 0; it.wait = .15 + k++ * .12; } };
  

  function beginIntro() {
    try { jump = createJump({ renderer: stage.renderer, title: 'Hzqhmiera.', subtitle: 'Welcome to my space' }); } catch (e) { console.warn('Intro skipped', e); endIntro(); return; }
    jump.resize(innerWidth, innerHeight); revealed = false; stage.active = false; clearTimeout(window.__bail);
    root.classList.add('intro', 'gl-on'); root.classList.remove('landed', 'landing'); shut(true); $('.skip-intro').focus({ preventScroll: true });
    const j = jump; timer = setTimeout(() => warm.then(() => { if (jump === j) j.start(); }), 1500);
  }
  function endIntro() { clearTimeout(timer); jump?.dispose(); jump = null; if (!revealed) { land(true); popHero(); } else root.classList.remove('intro', 'gl-on'); shut(false); revealed = true; stage.dirty = true; }
  $('.skip-intro').addEventListener('click', endIntro);
  $('#stage').addEventListener('pointerdown', () => { clearTimeout(timer); jump?.start(); });
  addEventListener('keydown', e => { if (jump && (e.key === 'Escape' || e.key === 'Enter' && e.target === document.body)) endIntro(); });
  $('.again').addEventListener('click', () => { if (calm || jump || lost) return; scrollTo({ top: 0, behavior: 'instant' }); beginIntro(); });

  const size = () => { stage.resize(); jump?.resize(innerWidth, innerHeight); }; addEventListener('resize', size); size();
  let last = performance.now(), t = 0;
  function frame(now) {
    if (lost) return;
    const dt = Math.min(.033, (now - last) / 1000); last = now; t += dt;
    if (jump) {
      const p = jump.update(dt); stage.renderer.render(jump.scene, jump.camera);
      if (!revealed && p >= (jump.revealAt ?? .5)) { revealed = true; root.classList.add('landed', 'landing'); setTimeout(() => root.classList.remove('landing'), 2200); popHero(); }
      if (jump.done) endIntro();
    } else {
      mouse.x += (mouse.tx - mouse.x) * .06; mouse.y += (mouse.ty - mouse.y) * .06;
      if (scrollY < innerHeight * 1.4) { world.style.setProperty('--mx', (-mouse.x).toFixed(3)); world.style.setProperty('--my', mouse.y.toFixed(3)); }
      fly(plane);
      if (post) { const s = sendAt ? (now - sendAt) / 1000 : 0, e = post.extra; if (s > 0 && s < 1.3) { const k = s * s; e.x = k * innerWidth * .9; e.y = k * innerHeight * .5; e.z = .5 * s; e.s = 1 + k * .3; } else { if (sendAt && s >= 1.3) { sendAt = 0; post.pop = 0; } e.x = e.y = e.z = 0; e.s = 1; } }
      stage.render(t, dt, mouse);
    }
    requestAnimationFrame(frame); // browsers pause this in hidden tabs; stage.render skips when no toy is on screen
  }
  const go = () => {
    if (root.classList.contains('intro')) beginIntro(); else { stage.active = true; }
    if (calm) { const draw = () => { fly(plane); stage.render(0, 0, mouse); }; draw(); addEventListener('scroll', draw, { passive: true }); addEventListener('resize', draw); $$('[data-toy]').forEach(el => el.addEventListener('pointermove', draw)); $('.again').hidden = true; }
    else requestAnimationFrame(n => { last = n; frame(n); });
  };
  go();
}
};
Promise.race([Promise.all(faces.map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 2500))]).then(boot, boot);
