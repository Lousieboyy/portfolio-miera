// "Jump in": a printed sheet of violet paper fills the viewport, tears open, and we fall
// through cut-paper clouds until only the live HTML page is left underneath.
import * as THREE from 'three';

const DURATION = 2.6;      // seconds from start() to done
const REVEAL_AT = 0.24;    // progress at which the hole is open enough for the page to zoom in
const FOV = 50;
const VIEW_H = 10;         // world units visible vertically at the sheet (z = 0)
const CAM_Z = VIEW_H / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const OVERSCAN = 1.42;     // the camera pulls back, so the sheet is larger than the viewport
const END_Z = -82;
const MAX_TEX = 2048;

const C = {
  grape: '#6D28D9', ink: '#24103F', orchid: '#D977F5', lilac: '#CDB8FF',
  mist: '#F1EAFF', paper: '#FFFDFF', butter: '#FFE14D', sky: '#B49BFA',
};
const FONT = {
  anton: 'Anton, Impact, "Arial Narrow", sans-serif',
  script: 'Yellowtail, "Brush Script MT", cursive',
  pixel: '"Pixelify Sans", "Courier New", monospace',
  body: 'Onest, "Segoe UI", sans-serif',
};

const TAU = Math.PI * 2;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w));
  c.height = Math.max(2, Math.round(h));
  return c;
}

/* ------------------------------------------------------------------ paper-cut cloud outline */

// Star-shaped outline (around 0,0) of a union of circles, with a flat scissor-cut base.
function cloudBumps(rnd, w) {
  const n = 4 + Math.floor(rnd() * 3);
  const lean = (rnd() - 0.5) * 0.5;
  const bumps = [];
  for (let i = 0; i < n; i++) {
    const u = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
    const env = 1 - Math.pow(Math.abs(u - lean), 2) * 0.62;
    const r = w * (0.115 + 0.085 * env + rnd() * 0.03);
    const cy = Math.min(w * (0.13 * env - 0.04 + rnd() * 0.03), r * 0.74 - w * 0.125); // every bump reaches the base
    bumps.push([u * (w * 0.5 - r), cy, r]);
  }
  bumps.push([0, 0, w * 0.17]);
  return { bumps, base: w * 0.125 };
}
function cloudOutline({ bumps, base }, inset = 0, steps = 220) {
  const pts = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * TAU;
    const ux = Math.cos(a), uy = Math.sin(a);
    let best = 0.01;
    for (const [cx, cy, r0] of bumps) {
      const r = r0 - inset;
      const b = ux * cx + uy * cy;
      const d = r * r - (cx * cx + cy * cy - b * b);
      if (d > 0) best = Math.max(best, b + Math.sqrt(d));
    }
    const floor = base - inset;
    if (uy < 0 && best * -uy > floor) best = floor / -uy;
    pts.push([ux * best, uy * best]);
  }
  return pts;
}

/* ------------------------------------------------------------------ print: background sheet */

function tracePoly(ctx, pts, dx = 0, dy = 0) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    if (i) ctx.lineTo(pts[i][0] + dx, pts[i][1] + dy);
    else ctx.moveTo(pts[i][0] + dx, pts[i][1] + dy);
  }
  ctx.closePath();
}

function drawStar(ctx, x, y, r, rot, fill, rnd) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = rot + (i / 10) * TAU;
    const k = (i % 2 ? 0.46 : 1) * r * (0.92 + rnd() * 0.16);
    pts.push([x + Math.cos(a) * k, y + Math.sin(a) * k]);
  }
  ctx.lineJoin = 'round';
  tracePoly(ctx, pts, r * 0.1, r * 0.14);
  ctx.fillStyle = ctx.strokeStyle = 'rgba(36,16,63,.38)';
  ctx.lineWidth = r * 0.36; ctx.stroke(); ctx.fill();
  tracePoly(ctx, pts);
  ctx.strokeStyle = C.paper; ctx.stroke();
  ctx.fillStyle = fill; ctx.fill();
}

function drawSheet(sheetW, sheetH, viewW, viewH, ring) {
  const s = MAX_TEX / Math.max(sheetW, sheetH);
  const cv = makeCanvas(sheetW * s, sheetH * s);
  const ctx = cv.getContext('2d');
  const rnd = mulberry(71);
  // world units, origin in the centre, y down
  ctx.setTransform(cv.width / sheetW, 0, 0, cv.height / sheetH, cv.width / 2, cv.height / 2);
  const hw = sheetW / 2, hh = sheetH / 2;
  ctx.fillStyle = C.grape;
  ctx.fillRect(-hw, -hh, sheetW, sheetH);

  // Tone-on-tone sunburst: everything points at the spot we jump through.
  const R = Math.hypot(hw, hh) * 1.1, rays = 22;
  ctx.fillStyle = '#7A38E3';
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * TAU + 0.05, w = (TAU / rays) * (0.44 + rnd() * 0.12);
    ctx.beginPath(); ctx.moveTo(0, ring.cy);
    ctx.lineTo(Math.cos(a) * R, ring.cy + Math.sin(a) * R);
    ctx.lineTo(Math.cos(a + w) * R, ring.cy + Math.sin(a + w) * R);
    ctx.fill();
  }

  // Perforated "tear here" ring around the label.
  ctx.save();
  ctx.strokeStyle = 'rgba(241,234,255,.8)';
  ctx.lineWidth = 0.05; ctx.lineCap = 'round';
  ctx.setLineDash([0.24, 0.2]);
  ctx.beginPath(); ctx.ellipse(0, ring.y, ring.rx, ring.ry, -0.03, 0, TAU); ctx.stroke();
  ctx.restore();

  // Layered paper clouds hugging the edges of the viewport.
  const u = Math.min(viewW, viewH * 1.5);
  const cloud = (x, y, w, tint, flip) => {
    const c = cloudBumps(rnd, w);
    if (flip) for (const b of c.bumps) b[0] *= -1;
    const up = (p) => p.map(([px, py]) => [x + px, y - py]);
    const outer = up(cloudOutline(c, 0, 160)), inner = up(cloudOutline(c, w * 0.014, 160));
    tracePoly(ctx, outer, 0.07, 0.13); ctx.fillStyle = 'rgba(36,16,63,.32)'; ctx.fill();
    tracePoly(ctx, outer); ctx.fillStyle = C.paper; ctx.fill();
    tracePoly(ctx, inner); ctx.fillStyle = tint; ctx.fill();
  };
  const vx = viewW / 2, vy = viewH / 2;
  const tones = ['#8E56EC', '#A67DF3', C.lilac, C.mist];
  // top corners
  cloud(-vx * 0.98, -vy * 0.86, u * 0.42, tones[0], false);
  cloud(vx * 1.0, -vy * 0.74, u * 0.46, tones[1], true);
  // bottom bank: three rows, darkest at the back
  for (let row = 0; row < 3; row++) {
    const w = u * (0.5 - row * 0.03);
    const n = Math.ceil(sheetW / (w * 0.72)) + 1;
    for (let i = 0; i < n; i++) {
      const x = -hw + (i + (row % 2 ? 0.5 : 0.1)) * w * 0.72;
      // valley in the middle keeps the label clear
      const valley = Math.exp(-Math.pow(x / (viewW * 0.3), 2)) * viewH * 0.06;
      const y = vy * (0.84 + row * 0.12) + valley + (rnd() - 0.5) * 0.4;
      cloud(x, y, w * (0.9 + rnd() * 0.25), tones[row + 1], rnd() > 0.5);
    }
  }
  ctx.fillStyle = C.mist;
  ctx.fillRect(-hw, vy * 1.14, sheetW, hh);

  // Stars riding the perforation, where the label never reaches.
  const sr = Math.max(0.17, u * 0.02);
  const star = (a, k, fill) => drawStar(ctx, Math.cos(a) * ring.rx, ring.y + Math.sin(a) * ring.ry, sr * k, a, fill, rnd);
  star(-2.05, 1.25, C.orchid); star(-0.98, 0.8, C.lilac); star(0.42, 1.1, C.orchid); star(2.8, 0.8, C.mist);

  // Fold creases: a lit lip and a shaded lip on each side of the fold.
  const cw = Math.min(1, viewW / 11);
  const crease = (x0, y0, x1, y1, w, k, taper) => {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l;
    for (const side of [1, -1]) {
      const g = ctx.createLinearGradient(x0, y0, x0 + nx * w * side, y0 + ny * w * side);
      const col = side > 0 ? '255,250,255' : '30,8,66';
      g.addColorStop(0, `rgba(${col},${k})`); g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
      if (taper) ctx.quadraticCurveTo((x0 + x1) / 2 + nx * w * 2 * side, (y0 + y1) / 2 + ny * w * 2 * side, x0, y0);
      else { ctx.lineTo(x1 + nx * w * side, y1 + ny * w * side); ctx.lineTo(x0 + nx * w * side, y0 + ny * w * side); }
      ctx.fill();
    }
  };
  crease(-viewW * 0.262, -hh, -viewW * 0.25, hh, 1.1 * cw, 0.15);
  crease(viewW * 0.255, -hh, viewW * 0.246, hh, 1.1 * cw, 0.15);
  crease(-hw, viewH * 0.012, hw, -viewH * 0.008, 1.2, 0.14);
  for (let i = 0; i < 16; i++) {
    const x = (rnd() - 0.5) * sheetW, y = (rnd() - 0.5) * sheetH, a = rnd() * TAU, l = 0.6 + rnd() * 2.2;
    crease(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 0.14 + rnd() * 0.16, 0.13, true);
  }

  // Fibres.
  ctx.lineCap = 'round';
  for (let i = 0; i < 2600; i++) {
    const x = (rnd() - 0.5) * sheetW, y = (rnd() - 0.5) * sheetH, a = rnd() * TAU, l = 0.05 + rnd() * 0.16;
    ctx.strokeStyle = rnd() > 0.45 ? `rgba(255,250,255,${0.05 + rnd() * 0.13})` : `rgba(36,16,63,${0.05 + rnd() * 0.12})`;
    ctx.lineWidth = 0.008 + rnd() * 0.01;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + 0.9) * l * 1.5, y + Math.sin(a + 0.9) * l * 1.5);
    ctx.stroke();
  }
  return cv;
}

/* ------------------------------------------------------------------ print: label */

// Splits a title into cut-out groups: condensed caps, one pixel letter, script tail, punctuation.
function splitTitle(title) {
  const m = /^(.*?)([.!?]*)$/.exec(title.trim());
  const word = m[1], n = word.length;
  const cut = n > 4 ? Math.max(2, Math.round(n * 0.44)) : n;
  const out = [];
  for (let i = 0; i < cut; i++) {
    out.push({ text: word[i].toUpperCase(), style: n > 4 && i === cut - 1 ? 'pixel' : 'anton', head: true });
  }
  if (cut < n) out.push({ text: word.slice(cut), style: 'script', head: false });
  if (m[2]) out.push({ text: m[2], style: 'dot', head: false });
  return out;
}

function layoutLabel(ctx, title, subtitle, viewW, viewH) {
  const rnd = mulberry(9);
  const stacked = viewW / viewH < 0.85;
  const measure = (font, text) => {
    ctx.font = font;
    const m = ctx.measureText(text);
    return { l: -m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight, a: m.actualBoundingBoxAscent, d: m.actualBoundingBoxDescent };
  };
  const px = 200; // measuring size; the drawing scales it
  const capA = measure(`${px}px ${FONT.anton}`, 'H').a || px * 0.86;
  const capP = measure(`700 ${px}px ${FONT.pixel}`, 'H').a || px * 0.6;
  const xS = measure(`${px}px ${FONT.script}`, 'm').a || px * 0.4;
  const unit = { anton: px / capA, pixel: (px * 0.86) / capP, script: (px * 0.62) / xS, dot: px / capA };

  // Lay everything out with cap height = 1.
  const rows = stacked ? [[], []] : [[]];
  for (const part of splitTitle(title)) rows[stacked && !part.head ? 1 : 0].push(part);
  const parts = [];
  let y = 0, W = 0;
  for (const row of rows) {
    if (!row.length) continue;
    const k = stacked && !row[0].head ? 1.12 : 1;
    let x = 0;
    row.forEach((p, i) => {
      p.size = unit[p.style] * k;
      p.font = (s) => `${p.style === 'pixel' ? '700 ' : ''}${s}px ${FONT[p.style === 'dot' ? 'anton' : p.style]}`;
      const b = measure(p.font(px), p.text), q = p.size / px;
      p.l = b.l * q; p.w = (b.r - b.l) * q; p.a = b.a * q; p.d = b.d * q;
      if (i) x += p.style === 'dot' ? 0.05 : p.style === 'script' ? 0.17 : 0.2;
      p.x = x; x += p.w;
      const wob = { anton: 0.05, pixel: 0.05, script: 0, dot: 0 }[p.style];
      p.y = y + (i % 2 ? 1 : -1) * wob + (p.style === 'pixel' ? -0.07 : 0) + (p.style === 'script' ? -0.02 : 0);
      p.rot = p.style === 'script' ? -0.05 : p.style === 'dot' ? 0 : ((i % 2 ? 1 : -1) * (0.035 + rnd() * 0.035));
      parts.push(p); p.row = row;
    });
    row.w = x; W = Math.max(W, x); y += 1.32;
  }
  for (const p of parts) p.x += (W - p.row.w) / 2 - W / 2;
  const nRows = rows.filter((r) => r.length).length;
  const blockH = 1 + (nRows - 1) * 1.32;
  const pad = 0.2;
  const cap = Math.min((viewW * (stacked ? 0.84 : 0.8)) / (W + pad * 2), (viewH * (stacked ? 0.4 : 0.295)) / blockH);

  // Subtitle word slips.
  const words = subtitle.trim().split(/\s+/);
  let ss = Math.min(cap * 0.26, viewH * 0.06);
  const slipPad = 0.5;
  const slipW = words.map((w) => { const b = measure(`800 ${px}px ${FONT.body}`, w); return (b.r - b.l) / px; });
  const total = slipW.reduce((a, b) => a + b + slipPad * 2 + 0.28, -0.28);
  ss = Math.min(ss, (viewW * 0.84) / total);
  return { parts, cap, blockH, pad, words, slipW, slipPad, ss, total, titleW: (W + pad * 2) * cap, stacked };
}

function drawLabel(title, subtitle, viewW, viewH) {
  const L = layoutLabel(makeCanvas(8, 8).getContext('2d'), title, subtitle, viewW, viewH);
  const gap = L.cap * 0.42 + L.ss * 0.6;
  const contentH = L.blockH * L.cap + gap + L.ss * 1.9;
  const w = Math.max(L.titleW, L.total * L.ss) + L.cap * 0.9;
  const h = contentH + L.cap * 1.2;
  const s = MAX_TEX / Math.max(w, h);
  const cv = makeCanvas(w * s, h * s);
  const ctx = cv.getContext('2d');
  const rnd = mulberry(33);
  const jit = (k) => (rnd() - 0.5) * k;
  const cy = -viewH * 0.035;                         // optical centre, slightly high
  // Local units: cap height = 1, origin on the first baseline, centred in x.
  const top = (-h / 2 + (h - contentH) / 2);
  ctx.setTransform(s * L.cap, 0, 0, s * L.cap, cv.width / 2, cv.height / 2 + (top + L.cap) * s);

  const cutPiece = (p) => {
    const { l, r, t, b } = p.box;
    const q = 0.05;
    if (p.style === 'script') {
      const pts = [], n = 6;
      for (let i = 0; i <= n; i++) pts.push([lerp(l, r, i / n) + jit(0.05), t + (i === 0 ? 0.16 : 0) + jit(0.11)]);
      for (let i = n; i >= 0; i--) pts.push([lerp(l, r, i / n) + jit(0.05), b + jit(0.08)]);
      return pts;
    }
    return [[l + jit(q), t + jit(q * 2)], [lerp(l, r, 0.55), t + jit(q * 1.4)], [r + jit(q), t + jit(q * 2)],
      [r + jit(q), b + jit(q * 2)], [lerp(l, r, 0.4), b + jit(q * 1.2)], [l + jit(q), b + jit(q * 2)]];
  };
  const place = (p, fn, dx = 0, dy = 0) => {
    ctx.save();
    ctx.translate(p.x + p.w / 2 + dx, p.y - 0.5 + dy); ctx.rotate(p.rot); ctx.translate(-p.w / 2, 0.5);
    fn(); ctx.restore();
  };
  for (const p of L.parts) {
    const e = L.pad;
    p.box = { l: -e, r: p.w + e, t: -Math.max(p.a, p.style === 'script' ? 0.9 : 0.8) - e * 0.8, b: Math.max(p.d, 0.02) + e * 0.8 };
    if (p.style === 'dot') p.box = null;
    if (p.style === 'script') { const d = L.parts.find((q) => q.style === 'dot'); if (d) p.box.r += d.w + 0.08; }
    if (p.box) p.cut = cutPiece(p);
  }
  const pieces = L.parts.filter((p) => p.cut);
  // One hard shadow for the whole label, then the individual cut pieces overlapping each other.
  ctx.fillStyle = 'rgba(36,16,63,.5)';
  for (const p of pieces) place(p, () => { tracePoly(ctx, p.cut); ctx.fill(); }, 0.07, 0.1);
  pieces.forEach((p, i) => {
    place(p, () => {
      tracePoly(ctx, p.cut); ctx.fillStyle = C.paper; ctx.fill();
      ctx.strokeStyle = 'rgba(36,16,63,.13)'; ctx.lineWidth = 0.012; ctx.lineJoin = 'round'; ctx.stroke();
    });
  });

  // Letters.
  const F = 200;
  const glyph = (p, fn) => place(p, () => {
    const q = p.size / F;
    ctx.scale(q, q); ctx.translate(-p.l / q, 0);
    ctx.font = p.font(F); ctx.lineJoin = 'round'; ctx.miterLimit = 2;
    fn(1 / q);
  });
  for (const p of L.parts) {
    glyph(p, (one) => {
      if (p.style === 'anton') {
        ctx.fillStyle = C.ink; ctx.fillText(p.text, one * 0.045, one * 0.05);
        ctx.strokeStyle = C.ink; ctx.lineWidth = one * 0.075; ctx.strokeText(p.text, 0, 0);
        ctx.fillStyle = C.orchid; ctx.fillText(p.text, 0, 0);
      } else {
        ctx.fillStyle = p.style === 'pixel' ? C.grape : C.ink;
        if (p.style === 'dot') ctx.fillStyle = C.orchid;
        if (p.style === 'dot') { ctx.strokeStyle = C.ink; ctx.lineWidth = one * 0.075; ctx.strokeText(p.text, 0, 0); }
        if (p.style === 'script') { ctx.strokeStyle = C.ink; ctx.lineWidth = one * 0.022; ctx.strokeText(p.text, 0, 0); }
        ctx.fillText(p.text, 0, 0);
      }
    });
  }

  // Butter tape on the first and last pieces.
  const tape = (x, y, len, rot) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    const hh = 0.105, pts = [], teeth = 5;
    for (let i = 0; i <= teeth; i++) pts.push([len / 2 + (i % 2 ? 0.035 : 0), lerp(-hh, hh, i / teeth)]);
    for (let i = teeth; i >= 0; i--) pts.push([-len / 2 - (i % 2 ? 0.035 : 0), lerp(-hh, hh, i / teeth)]);
    tracePoly(ctx, pts, 0.015, 0.03); ctx.fillStyle = 'rgba(36,16,63,.22)'; ctx.fill();
    tracePoly(ctx, pts); ctx.fillStyle = C.butter; ctx.globalAlpha = 0.94; ctx.fill();
    ctx.globalAlpha = 0.35; ctx.fillStyle = C.paper; ctx.fillRect(-len / 2, -hh * 0.55, len, hh * 0.35);
    ctx.restore();
  };
  const first = pieces[0], last = pieces[pieces.length - 1];
  tape(first.x - 0.08, first.y + first.box.t + 0.04, 0.6, -0.62);
  tape(last.x + last.box.r - 0.1, last.y + last.box.t + 0.1, 0.6, 0.55);

  // Word slips.
  ctx.setTransform(s, 0, 0, s, cv.width / 2, cv.height / 2 + (top + L.blockH * L.cap + gap + L.ss * 0.95) * s);
  let x = -(L.total * L.ss) / 2;
  const looks = [[C.paper, C.ink], [C.orchid, C.ink], [C.paper, C.ink], [C.ink, C.paper]];
  L.words.forEach((word, i) => {
    const sw = (L.slipW[i] + L.slipPad * 2) * L.ss, sh = L.ss * 1.72;
    const [bg, fg] = looks[i % looks.length];
    ctx.save();
    ctx.translate(x + sw / 2, (i % 2 ? 1 : -1) * L.ss * 0.1); ctx.rotate((i % 2 ? 1 : -1) * (0.025 + rnd() * 0.03));
    const j = L.ss * 0.12;
    const pts = [[-sw / 2 + jit(j), -sh / 2 + jit(j)], [sw / 2 + jit(j), -sh / 2 + jit(j)], [sw / 2 + jit(j), sh / 2 + jit(j)], [-sw / 2 + jit(j), sh / 2 + jit(j)]];
    tracePoly(ctx, pts, L.ss * 0.1, L.ss * 0.15); ctx.fillStyle = 'rgba(36,16,63,.45)'; ctx.fill();
    tracePoly(ctx, pts); ctx.fillStyle = bg; ctx.fill();
    ctx.font = `800 ${100}px ${FONT.body}`; ctx.fillStyle = fg; ctx.textAlign = 'center';
    ctx.scale(L.ss / 100, L.ss / 100); ctx.fillText(word, 0, 35);
    ctx.restore();
    x += sw + 0.28 * L.ss;
  });
  return { canvas: cv, w, h, cy, titleY: cy + top + (L.blockH * L.cap) / 2 };
}

function drawGrain() {
  const cv = makeCanvas(256, 256), ctx = cv.getContext('2d'), rnd = mulberry(5);
  const img = ctx.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 226 + rnd() * 29;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  ctx.lineWidth = 1;
  for (let i = 0; i < 170; i++) {
    const x = rnd() * 256, y = rnd() * 256, a = rnd() * TAU, l = 4 + rnd() * 10;
    ctx.strokeStyle = rnd() > 0.5 ? 'rgba(255,255,255,.7)' : 'rgba(150,130,190,.4)';
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + 1) * l * 1.5, y + Math.sin(a + 1) * l * 1.5);
    ctx.stroke();
  }
  return cv;
}

/* ------------------------------------------------------------------ geometry */

function voronoiCells(sheetW, sheetH, viewW, viewH) {
  const rnd = mulberry(2024);
  const hw = sheetW / 2, hh = sheetH / 2;
  const sites = [];
  // Rings that get coarser outwards: small splinters at the impact, large sheets at the rim.
  const rings = [[0.07, 5], [0.19, 9], [0.36, 13], [0.58, 17], [0.86, 21], [1.18, 25], [1.55, 26]];
  for (const [r, n] of rings) {
    const off = rnd() * TAU;
    for (let i = 0; i < n; i++) {
      const a = off + ((i + (rnd() - 0.5) * 0.75) / n) * TAU, q = r * (1 + (rnd() - 0.5) * 0.3);
      const x = Math.cos(a) * q * viewW * 0.5, y = Math.sin(a) * q * viewH * 0.5;
      if (Math.abs(x) < hw * 1.02 && Math.abs(y) < hh * 1.02) sites.push([x, y]);
    }
  }
  const cells = [];
  sites.forEach((s, i) => {
    let poly = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    sites.forEach((o, j) => {
      if (i === j || !poly.length) return;
      const nx = o[0] - s[0], ny = o[1] - s[1];
      const c = (o[0] * o[0] + o[1] * o[1] - s[0] * s[0] - s[1] * s[1]) / 2;
      const next = [];
      for (let k = 0; k < poly.length; k++) {
        const A = poly[k], B = poly[(k + 1) % poly.length];
        const da = nx * A[0] + ny * A[1] - c, db = nx * B[0] + ny * B[1] - c;
        if (da <= 0) next.push(A);
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
          const t = da / (da - db);
          next.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]);
        }
      }
      poly = next;
    });
    if (poly.length > 2) cells.push(poly);
  });
  return cells;
}

const hash2 = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };

// Torn edge between two shared corners. Same result whichever side asks, so shards fit exactly.
function tornEdge(A, B) {
  const flip = A[0] > B[0] || (A[0] === B[0] && A[1] > B[1]);
  const [P, Q] = flip ? [B, A] : [A, B];
  const dx = Q[0] - P[0], dy = Q[1] - P[1], l = Math.hypot(dx, dy);
  const n = Math.max(1, Math.min(18, Math.round(l / 0.2)));
  const amp = Math.min(0.1, l * 0.07);
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const taper = Math.min(1, Math.min(t, 1 - t) * 5);
    const x = P[0] + dx * t, y = P[1] + dy * t;
    const o = (hash2(Math.round(x * 50), Math.round(y * 50)) - 0.5 + Math.sin(t * 7 + P[0] * 3) * 0.45) * 2 * amp * taper;
    out.push([x - (dy / l) * o, y + (dx / l) * o]);
  }
  if (!flip) return out;                 // P..Q without Q
  out.push(Q); out.reverse(); out.pop(); // Q..P without P
  return out;
}

function buildShards(sheetW, sheetH, viewW, viewH) {
  const rimK = Math.min(1, 0.45 + viewW / 20);
  const rnd = mulberry(77);
  const pos = [], cen = [], rn = [], dirs = [], idx = [];
  const snap = (v) => Math.round(v * 1e4) / 1e4;
  for (const raw of voronoiCells(sheetW, sheetH, viewW, viewH)) {
    const cell = raw.map(([x, y]) => [snap(x), snap(y)])
      .filter((p, i, a) => { const q = a[(i + 1) % a.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.004; });
    if (cell.length < 3) continue;
    let cx = 0, cy = 0;
    for (const p of cell) { cx += p[0] / cell.length; cy += p[1] / cell.length; }
    const rim = [];
    cell.forEach((p, i) => rim.push(...tornEdge(p, cell[(i + 1) % cell.length])));
    let ang = Math.atan2(cy, cx) + (rnd() - 0.5) * 0.35;
    if (Math.hypot(cx, cy) < 0.4) ang += (rnd() - 0.5) * 0.9;
    const r4 = [rnd(), rnd(), rnd(), rnd()];
    for (let layer = 0; layer < 2; layer++) {
      const base = pos.length / 3;
      const put = (x, y) => {
        pos.push(x, y, layer); cen.push(cx, cy); rn.push(r4[0], r4[1], r4[2], r4[3]); dirs.push(Math.cos(ang), Math.sin(ang));
      };
      put(cx, cy);
      const RINGS = [0.36, 0.7, 1];
      for (const t of RINGS) {
        rim.forEach(([x, y], i) => {
          let ex = 0;
          if (layer) { // the torn white core sticks out past the print by an uneven amount
            const e = hash2(x * 9.1 + layer, y * 7.7);
            const wide = 0.5 + 0.5 * Math.sin(i * 0.55 + r4[2] * 20);
            ex = (0.03 + 0.05 * e + 0.09 * wide * wide) * rimK;
          }
          const dx = x - cx, dy = y - cy, l = Math.hypot(dx, dy) || 1;
          put(cx + dx * t + (dx / l) * ex * t, cy + dy * t + (dy / l) * ex * t);
        });
      }
      const m = rim.length;
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m;
        idx.push(base, base + 1 + i, base + 1 + j);
        for (let k = 0; k < RINGS.length - 1; k++) {
          const a = base + 1 + k * m, b = a + m;
          idx.push(a + i, b + i, b + j, a + i, b + j, a + j);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aCentre', new THREE.Float32BufferAttribute(cen, 2));
  g.setAttribute('aRnd', new THREE.Float32BufferAttribute(rn, 4));
  g.setAttribute('aDir', new THREE.Float32BufferAttribute(dirs, 2));
  g.setIndex(idx);
  return g;
}

function buildCloud(rnd, w, face, low) {
  const pos = [], col = [], idx = [];
  const c0 = new THREE.Color(), c1 = new THREE.Color(), cc = new THREE.Color();
  const fan = (pts, z, topCol, botCol, dx = 0, dy = 0) => {
    const base = pos.length / 3; c0.set(topCol); c1.set(botCol);
    const put = (x, y) => {
      pos.push(x + dx, y + dy, z);
      cc.copy(c1).lerp(c0, clamp01((y / w + 0.13) / 0.36)); col.push(cc.r, cc.g, cc.b);
    };
    put(0, 0); for (const p of pts) put(p[0], p[1]);
    for (let i = 0; i < pts.length; i++) idx.push(base, base + 1 + i, base + 1 + ((i + 1) % pts.length));
  };
  const def = cloudBumps(rnd, w), th = w * 0.022;
  const outer = cloudOutline(def, 0);
  const inset = w * 0.02;
  fan(outer, 0, C.paper, C.paper);
  // side walls
  const b = pos.length / 3; cc.set('#A88BEF');
  for (const [x, y] of outer) { pos.push(x, y, 0, x, y, -th); col.push(cc.r, cc.g, cc.b, cc.r, cc.g, cc.b); }
  for (let i = 0; i < outer.length; i++) {
    const p = b + i * 2, q = b + ((i + 1) % outer.length) * 2;
    idx.push(p, p + 1, q, q, p + 1, q + 1);
  }
  const step = th * 0.7;
  fan(cloudOutline(def, inset), step, face, low);
  // a smaller cut-out stacked on the front, with a hard paper shadow under it
  const d2 = cloudBumps(rnd, w * 0.56), sx = (rnd() - 0.5) * w * 0.3, sy = -w * 0.032;
  const o2 = cloudOutline(d2, 0, 160);
  fan(o2, step * 1.5, '#A78BEE', '#A78BEE', sx + w * 0.008, sy - w * 0.012);
  fan(o2, step * 2, C.paper, C.mist, sx, sy);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/* ------------------------------------------------------------------ shaders */

// Shared by the intact sheet and the shards, so swapping one for the other is invisible.
const SHEET_VERT = /* glsl */`
  uniform float uT, uIdle, uTime, uSpread;
  uniform vec2 uView;
  #ifdef SHARD
  attribute vec2 aCentre, aDir;
  attribute vec4 aRnd;
  #endif
  varying vec2 vRest;
  varying vec3 vN, vView;
  varying float vLayer;

  // Paper as a height field: slow breathing at rest, a dent once we lean in.
  float height(vec2 p) {
    float breathe = sin(p.x * .42 + uTime * .8) * cos(p.y * .5 - uTime * .6) * .11 * uIdle;
    float press = smoothstep(.0, .36, uT);
    vec2 q = p / vec2(min(uView.x, uView.y * 1.5) * .3, uView.y * .34);
    float r2 = dot(q, q);
    float folds = 1. + .13 * sin(atan(q.y, q.x) * 9.) * smoothstep(.02, 1., r2);
    return breathe - 1.9 * press * exp(-r2 * 1.15) * folds;
  }
  vec3 rot(vec3 v, vec3 k, float a) {
    float c = cos(a), s = sin(a);
    return v * c + cross(k, v) * s + k * dot(k, v) * (1. - c);
  }
  void main() {
    vec2 p = position.xy;
    vRest = p;
    vec3 P, n;
    #ifdef SHARD
      vLayer = position.z;
      float rad = length(aCentre / uView * 2.);
      float go = .30 + rad * .15 + aRnd.x * .05;
      float s = max(0., uT - go);
      float free = smoothstep(0., .16, s);
      // hairline cracks race outwards just before the sheet lets go
      float crack = smoothstep(.12 + rad * .16, .3 + rad * .16, uT);
      vec2 local = p - aCentre;

      vec2 g = vec2(.06, 0.);
      float hc = height(aCentre);
      vec2 grad = vec2(height(p + g.xy) - height(p - g.xy), height(p + g.yx) - height(p - g.yx)) / (2. * g.x);
      float hp = height(p) - hc;

      vec2 cd = vec2(cos(aRnd.y * 6.283), sin(aRnd.y * 6.283));
      float size = .22 + aRnd.z * .3;
      float d = dot(local, cd);
      float k = size * free * (aRnd.w > .5 ? 1. : -1.);
      float bend = k * d * d / (1. + .35 * abs(d));
      vec3 q = vec3(local * (1. - .035 * crack), mix(hp, bend, free) - vLayer * .018);
      n = normalize(vec3(-mix(grad, cd * 2. * k * d, free), 1.));

      vec3 axis = normalize(vec3(-aDir.y, aDir.x, (aRnd.y - .5) * .9) + (vec3(aRnd.z, aRnd.w, aRnd.x) - .5) * .7);
      float spin = (3.2 + aRnd.w * 5.) * (aRnd.z > .3 ? -1. : 1.);
      float ang = spin * s * smoothstep(0., .3, s) + crack * (aRnd.x - .5) * .16;
      q = rot(q, axis, ang); n = rot(n, axis, ang);

      // Some shards are blown back at us, the others are dragged along and tumble beside us as we fall.
      float along = step(.42, aRnd.x);
      float burst = s * mix(5. + aRnd.y * 6., 3.5 + aRnd.y * 4., along) + s * s * mix(12., 3., along);
      P = vec3(aCentre + aDir * (burst * uSpread + crack * .03), hc);
      P.z += mix(s * (3. + aRnd.z * 7.), -s * (12. + aRnd.z * 26.), along) - .9 * free * exp(-s * 7.);
      P += q;
    #else
      vLayer = 0.;
      vec2 g = vec2(.06, 0.);
      P = vec3(p, height(p));
      n = normalize(vec3(-(height(p + g.xy) - height(p - g.xy)) / (2. * g.x), -(height(p + g.yx) - height(p - g.yx)) / (2. * g.x), 1.));
    #endif
    vN = n;
    vec4 mv = viewMatrix * vec4(P, 1.);
    vView = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
const SHEET_FRAG = /* glsl */`
  uniform sampler2D uSheet, uLabel, uGrain;
  uniform vec2 uSize, uLabelSize;
  uniform float uLabelY;
  varying vec2 vRest;
  varying vec3 vN, vView;
  varying float vLayer;
  void main() {
    if (vLayer < .5 && !gl_FrontFacing) discard;
    vec3 grain = texture2D(uGrain, vRest * .32).rgb;
    vec3 col;
    if (vLayer < .5) {
      col = texture2D(uSheet, vRest / uSize + .5).rgb;
      vec2 l = (vRest - vec2(0., uLabelY)) / uLabelSize + .5;
      vec4 lab = texture2D(uLabel, l);
      lab *= step(0., l.x) * step(l.x, 1.) * step(0., l.y) * step(l.y, 1.);
      col = col * (1. - lab.a) + lab.rgb;
      col *= mix(vec3(1.), grain, .35) * 1.04;
    } else {
      col = mix(vec3(.80, .72, .98), vec3(1., .985, 1.), grain.r * grain.r * 1.1);
    }
    vec3 n = normalize(vN) * (gl_FrontFacing ? 1. : -1.);
    float lit = dot(n, normalize(vec3(-.42, .62, .66)));
    // neutral (1.0) for a flat sheet, so the print keeps its exact colours
    float shade = clamp(1. + (lit - .66) * .62, .52, 1.13);
    col *= mix(vec3(.62, .5, .86), vec3(1.), clamp(shade, 0., 1.)) * max(1., shade);
    gl_FragColor = vec4(min(col, 1.), 1.);
    #include <colorspace_fragment>
  }`;

const PAPER_VERT = /* glsl */`
  attribute vec3 color;
  varying vec3 vCol; varying vec2 vUv2; varying float vDist; varying vec3 vLit;
  void main() {
    vCol = color; vUv2 = position.xy;
    vec4 w = vec4(position, 1.);
    vLit = vec3(1.);
    #ifdef USE_INSTANCING
      w = instanceMatrix * w; vCol *= instanceColor;
      vec3 n = normalize(mat3(instanceMatrix) * vec3(0., 0., 1.));
      vLit = mix(vec3(.78, .68, .97), vec3(1.), abs(dot(n, normalize(vec3(-.3, .6, .7)))));
    #endif
    vec4 mv = modelViewMatrix * w;
    vDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const PAPER_FRAG = /* glsl */`
  uniform sampler2D uGrain; uniform vec3 uHaze;
  varying vec3 vCol; varying vec2 vUv2; varying float vDist; varying vec3 vLit;
  void main() {
    vec3 col = vCol * mix(vec3(1.), texture2D(uGrain, vUv2 * .3).rgb, .5) * 1.04 * vLit;
    col = mix(min(col, 1.), uHaze, smoothstep(14., 48., vDist) * .8);
    gl_FragColor = vec4(col, 1.);
    #include <colorspace_fragment>
  }`;

/* ------------------------------------------------------------------ main */

export function createJump({ renderer, title = 'Hzqhmiera.', subtitle = 'Welcome to my space' } = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 160);
  camera.position.z = CAM_Z;
  const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 1;

  const tex = (cv, premultiply) => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    t.premultiplyAlpha = !!premultiply;
    return t;
  };
  const grain = tex(drawGrain());
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;

  const uniforms = {
    uT: { value: 0 }, uIdle: { value: 1 }, uTime: { value: 0 }, uSpread: { value: 1 },
    uView: { value: new THREE.Vector2(1, 1) }, uSize: { value: new THREE.Vector2(1, 1) },
    uLabelSize: { value: new THREE.Vector2(1, 1) }, uLabelY: { value: 0 },
    uSheet: { value: null }, uLabel: { value: null }, uGrain: { value: grain },
  };
  const sheetMat = new THREE.ShaderMaterial({ uniforms, vertexShader: SHEET_VERT, fragmentShader: SHEET_FRAG });
  const shardMat = new THREE.ShaderMaterial({ uniforms, vertexShader: SHEET_VERT, fragmentShader: SHEET_FRAG, side: THREE.DoubleSide, defines: { SHARD: 1 } });
  const paperMat = new THREE.ShaderMaterial({
    uniforms: { uGrain: { value: grain }, uHaze: { value: new THREE.Color('#C3AEFB') } },
    vertexShader: PAPER_VERT, fragmentShader: PAPER_FRAG, side: THREE.DoubleSide,
  });
  const sheet = new THREE.Mesh(new THREE.BufferGeometry(), sheetMat);
  const shards = new THREE.Mesh(new THREE.BufferGeometry(), shardMat);
  sheet.frustumCulled = shards.frustumCulled = false;
  scene.add(sheet, shards);

  /* clouds: every one clears the camera axis, so it always leaves through the side of the frame */
  const clouds = [];
  {
    const rnd = mulberry(415);
    const N = 19;
    const faces = [[C.paper, C.lilac], [C.mist, '#BBA0FA'], [C.lilac, '#A584F4'], [C.paper, '#DCCBFF'], ['#E9B4FA', C.orchid]];
    for (let i = 0; i < N; i++) {
      const w = 5.5 + rnd() * 5.5;
      const f = faces[i % 7 === 5 ? 4 : i % 4];
      const m = new THREE.Mesh(buildCloud(rnd, w, f[0], f[1]), paperMat);
      m.frustumCulled = false;
      m.userData = { w, a: i * 2.39996 + rnd() * 0.5, gap: 0.45 + Math.pow(rnd(), 1.3) * 3.4, spin: (rnd() - 0.5) * 0.5, ry: (rnd() - 0.5) * 0.5 };
      m.position.z = lerp(-7, -77, Math.pow(i / (N - 1), 0.92));
      clouds.push(m); scene.add(m);
    }
  }

  /* confetti: tumbling slips plus long streamers aligned with the fall */
  const SLIPS = 130;
  const slipGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
  slipGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Array(12).fill(1), 3));
  const slips = new THREE.InstancedMesh(slipGeo, paperMat, SLIPS);
  slips.frustumCulled = false;
  const slipData = [];
  {
    const rnd = mulberry(88), c = new THREE.Color();
    const cols = [C.paper, C.orchid, C.lilac, C.grape, C.paper, C.mist];
    for (let i = 0; i < SLIPS; i++) {
      const streamer = i % 3 === 0;
      const a = rnd() * TAU, r = 1.1 + rnd() * 4.6;
      slipData.push({
        streamer, a, x: Math.cos(a) * r, y: Math.sin(a) * r, z: lerp(-1, -70, rnd()),
        sx: streamer ? 1.8 + rnd() * 3.2 : 0.22 + rnd() * 0.3, sy: streamer ? 0.05 + rnd() * 0.06 : 0.1 + rnd() * 0.14,
        rx: rnd() * TAU, ry: rnd() * TAU, wx: (rnd() - 0.5) * 9, wy: (rnd() - 0.5) * 9,
      });
      slips.setColorAt(i, c.set(i % 13 === 7 ? C.butter : cols[i % cols.length]));
    }
  }
  scene.add(slips);

  let viewW = 0, builtAspect = 0, started = false, done = false, t = 0, idleT = 0, progress = 0;

  function buildSheet(aspect) {
    builtAspect = aspect;
    viewW = VIEW_H * aspect;
    const w = viewW * OVERSCAN, h = VIEW_H * OVERSCAN;
    uniforms.uSheet.value?.dispose(); uniforms.uLabel.value?.dispose();
    const label = drawLabel(title, subtitle, viewW, VIEW_H);
    const ring = {
      y: label.cy, cy: label.titleY,
      rx: Math.min(label.w * 0.56, viewW * 0.475), ry: Math.min(label.h * 0.66, VIEW_H * 0.4),
    };
    uniforms.uSheet.value = tex(drawSheet(w, h, viewW, VIEW_H, ring));
    uniforms.uLabel.value = tex(label.canvas, true);
    uniforms.uSize.value.set(w, h);
    uniforms.uView.value.set(viewW, VIEW_H);
    uniforms.uLabelSize.value.set(label.w, label.h);
    uniforms.uLabelY.value = -label.cy;
    uniforms.uSpread.value = Math.min(1.25, Math.max(0.75, aspect * 0.7));
    sheet.geometry.dispose(); shards.geometry.dispose();
    sheet.geometry = new THREE.PlaneGeometry(w, h, 72, 72);
    shards.geometry = buildShards(w, h, viewW, VIEW_H);
    // place the clouds for this aspect
    const k = Math.min(1.25, Math.max(0.62, aspect * 0.78));
    for (const m of clouds) {
      const d = m.userData, cw = d.w * k, ch = cw * 0.42;
      const ca = Math.cos(d.a), sa = Math.sin(d.a);
      const reach = Math.min((cw * 0.54 + d.gap) / Math.max(1e-3, Math.abs(ca)), (ch * 0.62 + d.gap) / Math.max(1e-3, Math.abs(sa)));
      d.k = k; d.x = ca * reach; d.y = sa * reach;
    }
  }

  function resize(w, h) {
    const aspect = Math.max(0.2, w / Math.max(1, h));
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    // The overscan absorbs small changes (mobile URL bars); never swap the print mid-jump.
    if (!started && Math.abs(aspect / (builtAspect || 1e-6) - 1) > 0.05) buildSheet(aspect);
  }

  const mat = new THREE.Matrix4(), quat = new THREE.Quaternion(), eul = new THREE.Euler();
  const vPos = new THREE.Vector3(), vScl = new THREE.Vector3();
  const LEAN = 0.35, TRAVEL_FROM = CAM_Z * 1.13;

  function pose() {
    uniforms.uT.value = t;
    uniforms.uTime.value = idleT;
    const idle = 1 - smooth(0, 0.35, t);
    uniforms.uIdle.value = idle;
    const cracked = t > 0.1;
    sheet.visible = !cracked;
    shards.visible = cracked && t < 2.2;

    // camera: lean back, dive, glide out
    const u = clamp01((t - LEAN) / (DURATION - LEAN));
    const fall = 1 - Math.pow(1 - Math.pow(u, 1.7), 2.6);
    const z = lerp(CAM_Z, TRAVEL_FROM, smooth(0, LEAN, t));
    camera.position.set(
      Math.sin(idleT * 0.5) * 0.12 * idle,
      Math.cos(idleT * 0.42) * 0.08 * idle,
      lerp(z, END_Z, fall) + Math.sin(idleT * 0.7) * 0.1 * idle,
    );
    const env = Math.sin(Math.PI * Math.pow(u, 0.75));
    const hit = Math.exp(-Math.pow((t - 0.5) / 0.09, 2));
    camera.rotation.set(
      Math.sin(t * 61) * 0.007 * hit - camera.position.y * 0.05 * idle,
      Math.sin(t * 53) * 0.006 * hit + camera.position.x * 0.05 * idle,
      env * 0.13 * Math.sin(u * 4.4),
    );
    const fov = FOV + 20 * env * (1 - u * 0.5);
    if (Math.abs(fov - camera.fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); }

    const flying = cracked && t < DURATION;
    for (const m of clouds) {
      const d = m.userData, dist = camera.position.z - m.position.z;
      m.visible = flying && dist > 0;
      if (!m.visible) continue;
      const s = d.k * smooth(54, 30, dist);
      m.scale.setScalar(Math.max(1e-4, s));
      m.position.x = d.x; m.position.y = d.y;
      m.rotation.set(0, d.ry, d.spin * smooth(0, 50, dist) + (d.x > 0 ? -0.04 : 0.04));
    }
    slips.visible = flying;
    if (flying) {
      for (let i = 0; i < SLIPS; i++) {
        const d = slipData[i], dist = camera.position.z - d.z;
        const s = dist > 0 ? smooth(52, 30, dist) : 0;
        if (d.streamer) eul.set(d.a, Math.PI / 2, 0, 'ZYX');
        else eul.set(d.rx + d.wx * t, d.ry + d.wy * t, 0, 'XYZ');
        quat.setFromEuler(eul);
        vPos.set(d.x, d.y, d.z); vScl.set(Math.max(1e-4, d.sx * s), Math.max(1e-4, d.sy * s), 1);
        slips.setMatrixAt(i, mat.compose(vPos, quat, vScl));
      }
      slips.instanceMatrix.needsUpdate = true;
    }
  }

  const api = {
    scene, camera, resize,
    revealAt: REVEAL_AT,
    duration: DURATION,
    get done() { return done; },
    get progress() { return progress; },
    start() { started = true; },
    update(dt) {
      const step = Math.min(1 / 30, Math.max(0, dt || 0));
      idleT += step;
      if (started && !done) {
        t = Math.min(DURATION, t + step);
        progress = t / DURATION;
        if (progress >= 1) { progress = 1; done = true; }
      }
      pose();
      return progress;
    },
    // Debug / reduced motion: jump straight to a progress value.
    seek(p) {
      started = p > 0; progress = clamp01(p); t = progress * DURATION; done = progress >= 1;
      pose();
    },
    dispose() {
      sheet.geometry.dispose(); shards.geometry.dispose(); slipGeo.dispose(); slips.dispose();
      for (const m of clouds) m.geometry.dispose();
      sheetMat.dispose(); shardMat.dispose(); paperMat.dispose();
      uniforms.uSheet.value?.dispose(); uniforms.uLabel.value?.dispose(); grain.dispose();
      scene.clear();
    },
  };

  const size = renderer ? renderer.getSize(new THREE.Vector2()) : new THREE.Vector2(16, 9);
  resize(size.x || 16, size.y || 9);
  pose();
  return api;
}
