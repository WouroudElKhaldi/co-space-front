import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DESKS } from './desks.js';

/* The room is one merged mesh plus a few instanced ones, so the whole scene costs
   a few dozen draw calls. Quality steps down by itself on slow machines. */

const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const col = h => new THREE.Color(h), clamp = THREE.MathUtils.clamp, PI = Math.PI;
const P = { wall: '#fbeadb', left: '#f3bf9f', wine: '#6d1f35', deep: '#3b1020', oak: '#eec793', oak2: '#c98a52', dark: '#341520', cream: '#fff6ea', orange: '#ff6f30', leaf: '#4c8a5c', leaf2: '#73ab6b', olive: '#8b8f4e', metal: '#cdbfb6', blue: '#42638f', sand: '#e7b98c' };

/* hour, page colour, sun colour, sun power, sky power, fill power, lamps, sun position */
const SKY = [
  [7, '#ffcfae', '#ffcf9a', 2.6, 1.35, 1.1, 0, [8, 6, -8]], [10, '#ffbf94', '#ffe6c4', 3.3, 1.5, 1.25, 0, [6.5, 9, -8]], [14, '#ffdabb', '#fff4e2', 3.4, 1.6, 1.3, 0, [2.5, 10.5, -8]],
  [18, '#f58a5c', '#ff9c58', 3.4, 1.0, 0.95, 0.45, [-0.5, 4.6, -8]], [20, '#5f1b34', '#d0788a', 0.5, 0.62, 0.5, 1, [-0.5, 5, -8]], [22, '#2f0c1b', '#8a7ad0', 0.4, 0.5, 0.34, 1, [1, 7, -8]],
].map(([h, bg, sun, sp, sky, fill, lamp, at]) => ({ h, bg: col(bg), sun: col(sun), sp, sky, fill, lamp, at }));
const NIGHT = col('#1b0911');

/* ---------- geometry helpers ---------- */
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const cache = {}, G = (k, f) => cache[k] ??= f();
const box = (w, h, d, r = 0.04) => G(`b${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, r > 0.03 ? 2 : 1, Math.min(r, w / 2.02, h / 2.02, d / 2.02)));
const cyl = (a, b, h, n = 18) => G(`c${a},${b},${h},${n}`, () => new THREE.CylinderGeometry(a, b, h, n));
const ball = (r, part = 1, n = 18) => G(`s${r},${part},${n}`, () => new THREE.SphereGeometry(r, n, Math.round(n * 0.7), 0, PI * 2, 0, PI * part));
const ringG = (r, t, arc = PI * 2, n = 20) => G(`t${r},${t},${arc},${n}`, () => new THREE.TorusGeometry(r, t, 7, n, arc));
const lathe = (pts, n = 16) => G('l' + pts, () => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n));

/* collects coloured pieces, then welds them into one mesh */
function bag(ao) {
  const list = [], stack = [new THREE.Matrix4()];
  const b = {
    add(g, color, x = 0, y = 0, z = 0, o = {}) {
      const q = g.index ? g.toNonIndexed() : g.clone(); for (const k in q.attributes) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k);
      const s = o.s ?? 1; if (o.q) q4.copy(o.q); else q4.setFromEuler(e3.set(o.rx || 0, o.ry || 0, o.rz || 0));
      q.applyMatrix4(m4.compose(v1.set(x, y, z), q4, Array.isArray(s) ? v2.set(...s) : v2.setScalar(s))).applyMatrix4(stack.at(-1));
      const n = q.attributes.position.count, c = col(color), a = new Float32Array(n * 3), py = q.attributes.position;
      for (let i = 0; i < n; i++) { const k = ao ? 0.74 + 0.26 * clamp(py.getY(i) / 0.7, 0, 1) : 1; a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; }
      q.setAttribute('color', new THREE.BufferAttribute(a, 3)); list.push(q); return b;
    },
    limb(a, z, r, color, n = 10) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...z), d = B.clone().sub(A), L = d.length(); return b.add(G(`k${r},${L.toFixed(3)}`, () => new THREE.CapsuleGeometry(r, L, 4, n)), color, ...A.add(B).multiplyScalar(0.5).toArray(), { q: new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()) }); },
    at(x, y, z, ry, fn, s = 1) { stack.push(stack.at(-1).clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s)))); fn(); stack.pop(); return b; },
    geo: () => mergeGeometries(list),
  }; return b;
}
function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(77);

/* ---------- painted floor: oak herringbone, cement tiles, soft contact shadows ---------- */
const floorTexture = () => canvas(1440, 1040, (c, W, H) => {
  const S = 100, X = x => (x + 7.2) * S, Z = z => (z + 5.2) * S; c.fillStyle = '#d9a36c'; c.fillRect(0, 0, W, H);
  const oak = ['#dfab75', '#d79f66', '#e5b684', '#d29960', '#dca56d'], L = 96, B = 24; c.save(); c.translate(0, 0); c.rotate(PI / 4);
  for (let i = -30; i < 60; i++) for (let j = -50; j < 50; j++) { const ox = i * L + j * B, oy = j * B - i * 0; if ((i + j) % 1 === 0) { c.fillStyle = oak[Math.floor(rnd() * 5)]; if ((i & 1) === 0) c.fillRect(ox, oy, L - 1.2, B - 1.2); else { c.save(); c.translate(ox, oy); c.fillRect(0, 0, L - 1.2, B - 1.2); c.restore(); } } } c.restore();
  // coffee corner tiles
  const T = 40, x0 = X(-7), x1 = X(-4.6), z0 = Z(-1), z1 = Z(3.4); c.fillStyle = '#fbe8d5'; c.fillRect(x0, z0, x1 - x0, z1 - z0);
  for (let x = x0; x < x1 - 1; x += T) for (let y = z0; y < z1 - 1; y += T) { c.save(); c.translate(x + T / 2, y + T / 2); c.fillStyle = '#a53f4e'; c.fillRect(-9, -9, 18, 18); c.rotate(PI / 4); c.fillRect(-9, -9, 18, 18); c.fillStyle = '#fbe8d5'; c.beginPath(); c.arc(0, 0, 5, 0, 7); c.fill(); c.restore(); c.fillStyle = '#eda072'; for (const [a, b] of [[0, 0], [T, 0], [0, T], [T, T]]) { c.save(); c.beginPath(); c.rect(x, y, T, T); c.clip(); c.beginPath(); c.arc(x + a, y + b, 8, 0, 7); c.fill(); c.restore(); } c.strokeStyle = '#e2c4ac'; c.strokeRect(x, y, T, T); }
  c.strokeStyle = '#6d1f35'; c.lineWidth = 5; c.strokeRect(x0, z0, x1 - x0, z1 - z0);
  // rugs
  const rug = (x, z, rx, rz, a, b) => { c.save(); c.translate(X(x), Z(z)); c.scale(rx, rz); [[1, a], [0.93, b], [0.88, a]].forEach(([r, f]) => { c.fillStyle = f; c.beginPath(); c.arc(0, 0, r * S, 0, 7); c.fill(); }); c.restore(); };
  rug(4.8, 1.2, 2.15, 2.15, '#a53f4e', '#f3c9a6'); rug(5.2, 4, 1.3, 0.95, '#f3c9a6', '#e07b4a');
  // contact shadows
  const soft = (x, z, rx, rz, o) => { c.save(); c.translate(X(x), Z(z)); c.scale(rx, rz); const g = c.createRadialGradient(0, 0, 10, 0, 0, S); g.addColorStop(0, `rgba(70,20,20,${o})`); g.addColorStop(1, 'rgba(70,20,20,0)'); c.fillStyle = g; c.fillRect(-S, -S, 2 * S, 2 * S); c.restore(); };
  DESKS.forEach(d => { soft(d.x, d.z, 1.35, 0.9, 0.42); soft(d.x, d.z + d.s * 0.8, 0.55, 0.5, 0.4); }); soft(4.8, 1.2, 1.6, 1.6, 0.35); soft(-5.5, 1.5, 1, 2.2, 0.45); soft(5.5, 4, 0.9, 0.8, 0.4);
  for (const [x, y, w, h, gx, gy] of [[0, 0, W, 120, 0, 120], [0, 0, 110, H, 110, 0]]) { const g = c.createLinearGradient(0, 0, gx, gy); g.addColorStop(0, 'rgba(70,20,20,.4)'); g.addColorStop(1, 'rgba(70,20,20,0)'); c.fillStyle = g; c.fillRect(x, y, w, h); }
});
/* ---------- the city outside: sea, mountain, flat roofs with water tanks ---------- */
const cityTexture = night => canvas(1024, 256, (c, W, H) => {
  const g = c.createLinearGradient(0, 0, 0, H); (night ? ['#2a1a4a', '#2a1a4a', '#2a1a4a'] : ['#bfe0ee', '#bfe0ee', '#bfe0ee']).forEach((k, i) => g.addColorStop(i / 2, k)); c.fillStyle = g; c.fillRect(0, 0, W, H);
  if (night) { c.fillStyle = '#ffe9c9'; c.beginPath(); c.arc(760, 46, 13, 0, 7); c.fill(); } c.fillStyle = night ? '#33204d' : '#b5cfd6'; c.beginPath(); c.moveTo(0, 150); for (let x = 0; x <= W; x += 32) c.lineTo(x, 138 - Math.sin(x / 130) * 26 - Math.sin(x / 47) * 9); c.lineTo(W, H); c.lineTo(0, H); c.fill();
  for (let r = 0; r < 2; r++) for (let x = -10; x < W;) { const w = 34 + rnd() * 46, h = 60 + rnd() * 58 - r * 18, y = H - h; c.fillStyle = (night ? [['#2a1838', '#331b3c'], ['#1c0e26', '#241029']] : [['#f2dcc6', '#eccbb0'], ['#e2b18f', '#f5e6d6']])[r][Math.floor(rnd() * 2)]; c.fillRect(x, y, w, h); c.fillRect(x + w * 0.6, y - 9, 10, 9); for (let a = x + 6; a < x + w - 8; a += 12) for (let b = y + 9; b < H - 8; b += 17) { c.fillStyle = night ? (rnd() > 0.45 ? '#ffc36b' : '#3a2346') : '#a9735b'; c.beginPath(); c.rect(a, b + 3, 6, 7); c.arc(a + 3, b + 3, 3, PI, 0); c.fill(); } x += w + (r ? 3 : 1); }
});

/* ---------- people ---------- */
const SK = ['#f3c19c', '#d79a6c', '#9a623f', '#e9b08a', '#6f4329'];
const CAST = [
  { skin: 0, hair: 'hijab', h: '#f2e3d3', top: '#42638f', glasses: 1 }, { skin: 1, hair: 'curly', h: '#2a1512', top: '#ff8a4a' }, { skin: 3, hair: 'short', h: '#3a1d14', top: '#fff3e4', beard: 1 }, { skin: 0, hair: 'bun', h: '#a5532a', top: '#4c8a5c' },
  { skin: 2, hair: 'short', h: '#1c1013', top: '#f5c451', phones: 1 }, { skin: 1, hair: 'hijab', h: '#a53f4e', top: '#f7d9c2' }, { skin: 3, hair: 'long', h: '#2a1512', top: '#a53f4e' }, { skin: 4, hair: 'curly', h: '#150b0c', top: '#f2b8a6', glasses: 1 },
  { skin: 0, hair: 'beanie', h: '#ff6f30', top: '#341520', beard: 1 }, { skin: 1, hair: 'long', h: '#6b3520', top: '#fff3e4', phones: 1 }, { skin: 3, hair: 'bun', h: '#1c1013', top: '#e3b23c' }, { skin: 0, hair: 'short', h: '#d8d0c8', top: '#42638f', glasses: 1 },
  { skin: 2, hair: 'hijab', h: '#42638f', top: '#fff3e4' }, { skin: 1, hair: 'beanie', h: '#4c8a5c', top: '#ff8a4a', glasses: 1 }, { skin: 3, hair: 'curly', h: '#8a4525', top: '#341520' }, { skin: 0, hair: 'long', h: '#e0a25c', top: '#73ab6b' }, { skin: 1, hair: 'short', h: '#241110', top: '#6d1f35', beard: 1 }, { skin: 3, hair: 'bun', h: '#3a1d14', top: '#ff6f30' },
];
function person(k, mat, stand) {
  const c = CAST[k % CAST.length], skin = SK[c.skin], up = stand ? 0.34 : 0, g = new THREE.Group(), body = bag(), head = bag(), arms = bag();
  body.add(lathe([[0, 0.5], [0.19, 0.5], [0.225, 0.62], [0.215, 0.84], [0.225, 1.0], [0.19, 1.14], [0.09, 1.22], [0, 1.23]]), c.top, 0, up, 0, { s: [1, 1, 0.76] }).add(cyl(0.075, 0.085, 0.14, 12), skin, 0, 1.25 + up, 0);
  if (!stand) for (const s of [-1, 1]) body.limb([s * 0.1, 0.56, 0], [s * 0.12, 0.57, -0.4], 0.092, P.dark).limb([s * 0.12, 0.55, -0.42], [s * 0.13, 0.13, -0.36], 0.072, P.dark).add(box(0.13, 0.1, 0.26, 0.045), P.cream, s * 0.13, 0.06, -0.42);
  for (const s of [-1, 1]) { const mug = stand && s > 0, hand = mug ? [0.2, 1.02 + up, -0.36] : stand ? [s * 0.27, 0.66 + up, -0.04] : [s * 0.13, 0.885, -0.46], el = mug ? [0.3, 0.84 + up, -0.1] : stand ? [s * 0.3, 0.86 + up, 0.03] : [s * 0.31, 0.86, -0.12]; arms.limb([s * 0.215, 1.09 + up, 0], el, 0.066, c.top).limb(el, hand, 0.056, c.top).add(ball(0.062, 1, 10), skin, ...hand); if (mug) arms.add(cyl(0.055, 0.045, 0.12, 12), P.cream, 0.2, 1.1 + up, -0.4); }
  head.add(ball(0.205), skin, 0, 0, 0, { s: [0.95, 1.06, 0.98] }).add(ball(0.032, 1, 8), skin, 0, -0.02, -0.205); for (const s of [-1, 1]) { head.add(ball(0.022, 1, 8), '#241013', s * 0.075, 0.025, -0.186, { s: [1, 1.3, 0.6] }).add(box(0.062, 0.014, 0.02, 0.006), c.hair === 'hijab' ? '#4a2a20' : c.h === '#ff6f30' || c.h === '#4c8a5c' ? '#3a1d14' : c.h, s * 0.078, 0.082, -0.186, { rz: -s * 0.12 }); if (c.hair !== 'hijab') head.add(ball(0.042, 1, 8), skin, s * 0.198, -0.01, 0.01); if (c.glasses) head.add(ringG(0.05, 0.009, PI * 2, 14), P.dark, s * 0.077, 0.02, -0.208); }
  if (c.glasses) head.add(box(0.05, 0.012, 0.012, 0.005), P.dark, 0, 0.03, -0.212); head.add(ringG(0.04, 0.009, PI, 8), '#8a3434', 0, -0.072, -0.178, { rz: PI, rx: -0.2 });
  const H = c.h; if (c.beard) head.add(ball(0.175, 0.5), c.hair === 'beanie' ? '#3a1d14' : H, 0, -0.045, -0.02, { rx: PI - 0.25, s: [1.08, 1.05, 1.08] });
  if (c.hair === 'hijab') head.add(ball(0.246), H, 0, 0.02, 0.062, { s: [0.97, 1.05, 1] }).add(lathe([[0.15, 0], [0.2, -0.08], [0.26, -0.2], [0.25, -0.23], [0, -0.2]]), H, 0, -0.14, 0.02);
  else if (c.hair === 'beanie') head.add(ball(0.23, 0.5), H, 0, 0.045, 0.015, { s: [1, 1.1, 1] }).add(ringG(0.212, 0.034), H, 0, 0.055, 0.012, { rx: PI / 2 });
  else if (c.hair === 'curly') { for (let i = 0; i < 17; i++) { const a = i * 2.4, r = 0.05 + (i / 17) * 0.17, y = 0.2 - (i / 17) * 0.17; if (Math.cos(a) * r < -0.12 && y < 0.1) continue; head.add(ball(0.088, 1, 9), H, Math.sin(a) * r, y, Math.cos(a) * r + 0.035); } }
  else { head.add(ball(0.226, 0.54), H, 0, 0.012, 0.022, { rx: 0.42 }); if (c.hair === 'bun') head.add(ball(0.1, 1, 12), H, 0, 0.19, 0.15); if (c.hair === 'long') head.add(lathe([[0, 0.12], [0.2, 0.08], [0.215, -0.12], [0.17, -0.32], [0, -0.35]]), H, 0, 0, 0.075, { s: [1, 1, 0.62] }); }
  if (c.phones) { head.add(ringG(0.235, 0.02, PI), P.cream, 0, 0.02, 0.01); for (const s of [-1, 1]) head.add(cyl(0.07, 0.07, 0.05, 14), P.orange, s * 0.222, 0, 0.01, { rz: PI / 2 }); }
  const mk = b => { const o = new THREE.Mesh(b.geo(), mat); o.castShadow = true; g.add(o); return o; }; mk(body); const hd = mk(head); hd.position.y = 1.46 + up; const ar = mk(arms);
  if (stand) g.legs = [-1, 1].map(s => { const l = bag().limb([0, 0, 0], [0, -0.68, 0], 0.085, P.dark).add(box(0.14, 0.1, 0.27, 0.045), P.cream, 0, -0.76, -0.05), o = mk(l); o.position.set(s * 0.1, 0.84, 0); return o; });
  return Object.assign(g, { head: hd, arms: ar, s: 0, v: 0 });
}

export function createRoom(el, { labels, onPick, onPerson, onCat, onBg, onReady, quality, keep } = {}) {
  let R; try { R = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'default', preserveDrawingBuffer: !!keep }); } catch { return null; }
  /* 3 best … 0 lightest */
  const LV = [{ px: 0.7e6, dpr: 1, sh: 0, gap: 48 }, { px: 1.3e6, dpr: 1, sh: 1024, gap: 32 }, { px: 2.4e6, dpr: 1.5, sh: 1024, gap: 30 }, { px: 4.2e6, dpr: 2, sh: 2048, gap: 30 }];
  let q = quality ?? ((navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 8) <= 4 ? 1 : innerWidth < 800 ? 2 : 3), frozen = false;
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.shadowMap.autoUpdate = false; R.toneMapping = THREE.NeutralToneMapping; R.toneMappingExposure = 0.96; el.append(R.domElement);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 1, 90), world = new THREE.Group(); scene.add(world);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), put = (g, m, cast = true, recv = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = recv; world.add(o); return o; };

  /* shell */
  const f = put(new THREE.PlaneGeometry(14.4, 10.4), new THREE.MeshLambertMaterial({ map: floorTexture() }), false); f.rotation.x = -PI / 2; f.position.y = 0.002;
  const A = bag(true), WX = [-5, -2.7, -0.4, 1.9, 4.2], W = 1.62, SILL = 0.98, SPR = 2.4, r = W / 2;
  A.add(box(14.9, 0.34, 10.9, 0.12), P.oak2, 0, -0.18, 0).add(box(15.3, 0.3, 11.3, 0.14), P.wine, 0, -0.48, 0);
  const arch = (x, g) => { const p = new THREE.Path(), a = r + g; p.moveTo(x - a, SILL - g); p.lineTo(x + a, SILL - g); p.lineTo(x + a, SPR); p.absarc(x, SPR, a, 0, PI, false); p.lineTo(x - a, SILL - g); return p; };
  const wall = new THREE.Shape([[-7.5, 0], [7.2, 0], [7.2, 4], [-7.5, 4]].map(p => new THREE.Vector2(...p))); WX.forEach(x => wall.holes.push(arch(x, 0))); A.add(new THREE.ExtrudeGeometry(wall, { depth: 0.34, bevelEnabled: false, curveSegments: 9 }), P.wall, 0, 0, -5.54);
  WX.forEach(x => { const fr = new THREE.Shape(arch(x, 0.07).getPoints(9)); fr.holes.push(arch(x, -0.05)); A.add(new THREE.ExtrudeGeometry(fr, { depth: 0.12, bevelEnabled: false, curveSegments: 9 }), P.wine, 0, 0, -5.3); A.add(box(0.05, 2.1, 0.06, 0.01), P.wine, x, 2.05, -5.26).add(box(W, 0.05, 0.06, 0.01), P.wine, x, SPR, -5.26).add(box(W + 0.3, 0.07, 0.36, 0.03), P.cream, x, SILL - 0.05, -5.14); for (const a of [0.8, 2.34]) A.limb([x, SPR, -5.26], [x + Math.cos(a) * r, SPR + Math.sin(a) * r, -5.26], 0.018, P.wine, 5); });
  A.add(box(0.34, 4, 10.75, 0.02), P.left, -7.37, 2, -0.17).add(box(14.85, 0.07, 0.42, 0.02), P.wine, -0.1, 4.03, -5.37).add(box(0.42, 0.07, 10.5, 0.02), P.wine, -7.37, 4.03, 0).add(box(14.3, 0.16, 0.05, 0.02), P.cream, 0, 0.08, -5.17).add(box(0.05, 0.16, 10.3, 0.02), P.cream, -7.17, 0.08, 0);
  // coffee bar
  A.add(box(0.8, 1.04, 3.3, 0.06), P.wine, -5.55, 0.52, 1.5).add(box(0.98, 0.08, 3.5, 0.035), P.oak, -5.55, 1.08, 1.5); for (let i = 0; i < 9; i++) A.add(box(0.03, 0.8, 0.22, 0.01), '#82304a', -5.13, 0.52, 0.1 + i * 0.35);
  A.add(box(0.55, 0.5, 0.75, 0.08), P.metal, -5.65, 1.4, 0.55).add(box(0.46, 0.12, 0.66, 0.04), P.orange, -5.65, 1.7, 0.55).add(box(0.26, 0.05, 0.5, 0.02), P.dark, -5.3, 1.16, 0.55); for (const z of [0.4, 0.68]) A.add(cyl(0.035, 0.035, 0.16, 8), P.dark, -5.33, 1.42, z);
  for (const [z, x] of [[1.25, -5.4], [1.42, -5.6], [1.6, -5.4]]) A.add(cyl(0.07, 0.05, 0.1, 12), P.cream, x, 1.17, z); A.add(lathe([[0.09, 0], [0.115, 0.06], [0.06, 0.15], [0.085, 0.2]]), '#b9773f', -5.45, 1.12, 2.05).limb([-5.36, 1.28, 2.05], [-5.12, 1.36, 2.05], 0.014, P.dark, 6).add(cyl(0.2, 0.2, 0.03), P.cream, -5.55, 1.16, 2.7).add(lathe([[0, 0.2], [0.17, 0.12], [0.18, 0]]), '#e9b27a', -5.55, 1.17, 2.7);
  // shelves, pictures, bicycle on the left wall
  for (const y of [2.05, 2.75]) { A.add(box(0.34, 0.06, 2.7, 0.02), P.oak2, -7.02, y, 1.5); for (let i = 0; i < 9; i++) { const z = 0.35 + i * 0.29, k = (i * 3 + (y > 2.5 ? 2 : 0)) % 4; k < 2 ? A.add(cyl(0.075, 0.06, 0.15, 10), [P.cream, P.orange][k], -7, y + 0.11, z) : A.add(cyl(0.09, 0.09, 0.26, 10), ['#f0c98f', '#8a4a2c'][k - 2], -7, y + 0.16, z).add(cyl(0.095, 0.095, 0.04, 10), P.dark, -7, y + 0.3, z); } }
  A.add(box(0.05, 1.25, 0.95, 0.02), P.cream, -7.17, 2.2, -3.6).add(box(0.02, 1.08, 0.78, 0.005), '#ff8a4a', -7.135, 2.2, -3.6).add(cyl(0.26, 0.26, 0.02), P.wine, -7.12, 2.32, -3.55, { rz: PI / 2 }).add(box(0.05, 0.75, 0.6, 0.02), P.dark, -7.17, 2.55, -2.45).add(box(0.02, 0.63, 0.48, 0.005), '#7fae8a', -7.135, 2.55, -2.45).add(box(0.05, 0.55, 0.6, 0.02), P.dark, -7.17, 1.75, -2.45).add(box(0.02, 0.43, 0.48, 0.005), '#f3d9b8', -7.135, 1.75, -2.45);
  A.at(-6.85, 0, 4.35, PI / 2, () => { for (const x of [-0.52, 0.52]) { A.add(ringG(0.35, 0.028, PI * 2, 24), P.dark, x, 0.38, 0); for (let i = 0; i < 4; i++) A.add(box(0.66, 0.008, 0.008, 0.003), P.metal, x, 0.38, 0, { rz: i * PI / 4 }); } const L = (a, b, c = P.orange, w = 0.024) => A.limb([...a, 0], [...b, 0], w, c, 7); L([-0.52, 0.38], [-0.05, 0.36]); L([-0.52, 0.38], [-0.2, 0.82]); L([-0.05, 0.36], [-0.22, 0.9]); L([-0.2, 0.82], [0.4, 0.84]); L([-0.05, 0.36], [0.4, 0.78]); L([0.52, 0.38], [0.36, 0.98]); A.add(box(0.26, 0.06, 0.13, 0.03), P.dark, -0.24, 0.95, 0).limb([0.36, 0.98, -0.2], [0.36, 0.98, 0.2], 0.02, P.dark, 7); });
  // meeting room behind glass
  A.add(cyl(1.15, 1.12, 0.09, 36), P.oak, 4.8, 0.78, 1.2).add(cyl(0.13, 0.13, 0.7), P.dark, 4.8, 0.4, 1.2).add(cyl(0.5, 0.55, 0.05, 24), P.dark, 4.8, 0.03, 1.2); for (const [x, z, w, d] of [[2.55, 1.2, 0.07, 4.5], [4.75, -1.05, 4.46, 0.07]]) A.add(box(w, 0.07, d, 0.02), P.dark, x, 2.3, z).add(box(w, 0.06, d, 0.02), P.dark, x, 0.04, z); for (const [x, z] of [[2.55, -1.05], [2.55, 1.2], [2.55, 3.45], [4.75, -1.05], [6.98, -1.05]]) A.add(box(0.06, 2.3, 0.06, 0.01), P.dark, x, 1.15, z);
  A.add(box(0.3, 0.02, 0.21, 0.005), P.cream, 4.5, 0.84, 1.45, { ry: 0.5 }).add(box(0.3, 0.02, 0.21, 0.005), '#f5c451', 5.2, 0.84, 1.1, { ry: -0.3 }).add(cyl(0.06, 0.05, 0.1, 12), P.orange, 4.9, 0.87, 0.75);
  const SEAT = [0, 1, 2, 3, 4].map(i => { const a = i / 5 * PI * 2 + 0.35; return [4.8 + Math.sin(a) * 1.6, 1.2 + Math.cos(a) * 1.6, a]; });
  // armchair, floor lamp, side table
  A.at(5.5, 0, 3.95, 0.75 + PI, () => A.add(box(0.95, 0.36, 0.9, 0.12), P.wine, 0, 0.34, 0).add(box(0.95, 0.75, 0.24, 0.11), P.wine, 0, 0.68, 0.38).add(box(0.2, 0.55, 0.88, 0.09), P.wine, -0.5, 0.42, 0).add(box(0.2, 0.55, 0.88, 0.09), P.wine, 0.5, 0.42, 0).add(box(0.66, 0.14, 0.62, 0.07), '#8c3049', 0, 0.56, -0.06));
  A.add(cyl(0.2, 0.22, 0.04), P.dark, 6.6, 0.02, 3.3).add(cyl(0.018, 0.018, 1.7, 8), P.dark, 6.6, 0.87, 3.3).add(cyl(0.26, 0.26, 0.04), P.oak, 4.5, 0.5, 4.5).add(cyl(0.025, 0.025, 0.5, 8), P.dark, 4.5, 0.25, 4.5).add(box(0.2, 0.04, 0.27, 0.01), P.blue, 4.5, 0.54, 4.5, { ry: 0.4 });
  // plants
  const plant = (x, z, s, tall, pot) => A.at(x, 0, z, x, () => { A.add(lathe([[0, 0], [0.2, 0], [0.27, 0.42], [0.24, 0.44], [0.22, 0.38], [0, 0.38]]), pot, 0, 0, 0); const n = tall ? 11 : 13; for (let i = 0; i < n; i++) { const a = i * 2.4, t = i / n, h = tall ? 0.6 + t * 1.2 : 0.55 + t * 0.45, o = tall ? 0.28 - t * 0.12 : 0.3 - t * 0.18; A.limb([0, 0.36, 0], [Math.sin(a) * o * 0.7, h * 0.86, Math.cos(a) * o * 0.7], 0.012, P.leaf, 5).add(ball(0.19, 1, 10), i % 3 ? P.leaf : P.leaf2, Math.sin(a) * o, h, Math.cos(a) * o, { ry: a, rx: 0.75 - t * 0.5, s: tall ? [0.75, 0.12, 1.15] : [0.6, 0.14, 1.35] }); } }, s);
  plant(6.5, -4.3, 1.25, 1, P.cream); plant(1.9, 4.5, 1, 0, P.orange); plant(6.6, 4.65, 0.9, 0, P.cream); plant(-6.6, -4.55, 1.2, 1, P.wine); plant(-6.65, 3.3, 0.8, 0, P.orange);
  // desks and the little things people leave on them
  DESKS.forEach((d, i) => A.at(d.x, 0, d.z, d.s < 0 ? PI : 0, () => {
    A.add(box(1.72, 0.07, 0.82, 0.03), P.oak, 0, 0.78, 0).add(box(1.5, 0.1, 0.04, 0.01), P.oak2, 0, 0.7, -0.32); for (const x of [-0.76, 0.76]) { for (const z of [-0.32, 0.32]) A.limb([x, 0.75, z], [x * 1.06, 0.03, z * 1.1], 0.026, P.oak2, 7); }
    const L = i % 2 ? 1 : -1; d.lamp = [L * 0.64, -0.2]; A.add(cyl(0.1, 0.11, 0.03, 14), P.dark, L * 0.64, 0.83, -0.2).limb([L * 0.64, 0.84, -0.2], [L * 0.7, 1.12, -0.24], 0.012, P.dark, 6).limb([L * 0.7, 1.12, -0.24], [L * 0.58, 1.33, -0.16], 0.012, P.dark, 6);
    const k = i % 5; if (k === 0) A.add(cyl(0.055, 0.045, 0.1, 12), P.orange, -L * 0.6, 0.87, 0.05).add(box(0.24, 0.035, 0.32, 0.008), P.wine, -L * 0.62, 0.835, -0.24, { ry: 0.2 }); if (k === 1) A.add(lathe([[0, 0], [0.07, 0], [0.085, 0.12], [0, 0.12]]), P.cream, -L * 0.66, 0.815, -0.22).add(ball(0.11, 1, 9), P.leaf2, -L * 0.66, 1.0, -0.22); if (k === 2) ['#42638f', P.cream, P.orange].forEach((c, j) => A.add(box(0.3 - j * 0.03, 0.045, 0.22, 0.008), c, -L * 0.6, 0.84 + j * 0.046, -0.2, { ry: j * 0.22 })); if (k === 3) A.add(cyl(0.04, 0.04, 0.22, 10), P.leaf, -L * 0.7, 0.92, -0.2).add(box(0.1, 0.004, 0.1, 0.001), '#f5c451', -L * 0.5, 0.818, 0.18, { ry: 0.2 }); if (k === 4) A.add(ringG(0.09, 0.014, PI * 2, 16), P.dark, -L * 0.6, 0.83, 0, { rx: PI / 2 }).add(box(0.2, 0.02, 0.28, 0.006), '#f3d9b8', -L * 0.62, 0.825, -0.2, { ry: -0.25 });
  }));
  const shell = put(A.geo(), mat);
  const glass = put(mergeGeometries([new THREE.PlaneGeometry(4.46, 2.2).rotateY(PI / 2).translate(2.55, 1.17, 1.2), new THREE.PlaneGeometry(4.46, 2.2).translate(4.75, 1.17, -1.05)]), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.1, side: 2, depthWrite: false }), false, false); glass.renderOrder = 3;
  const day = put(new THREE.PlaneGeometry(12.6, 3.15), new THREE.MeshBasicMaterial({ map: cityTexture(false), toneMapped: false }), false, false), night = put(new THREE.PlaneGeometry(12.6, 3.15), new THREE.MeshBasicMaterial({ map: cityTexture(true), transparent: true, opacity: 0, toneMapped: false }), false, false); day.position.set(-0.4, 2.2, -5.62); night.position.set(-0.4, 2.2, -5.61);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(24, 19), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.5, toneMapped: false, map: canvas(128, 128, c => { const g = c.createRadialGradient(64, 64, 18, 64, 64, 64); g.addColorStop(0, 'rgba(59,16,32,.85)'); g.addColorStop(1, 'rgba(59,16,32,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }) })); blob.visible = false; blob.rotation.x = -PI / 2; blob.position.set(0.6, -0.66, 0.9); world.add(blob);

  /* repeated pieces */
  const inst = (g, m, n, cast = true) => { const o = new THREE.InstancedMesh(g, m, n); o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; world.add(o); return o; }, dummy = new THREE.Object3D(), setI = (o, i, x, y, z, ry = 0, s = 1, rx = 0) => { dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, 0); dummy.scale.setScalar(Math.max(s, 0.0001)); dummy.updateMatrix(); o.setMatrixAt(i, dummy.matrix); o.instanceMatrix.needsUpdate = true; };
  const ch = bag(); ch.add(box(0.5, 0.09, 0.48, 0.045), '#fff', 0, 0.48, 0).add(box(0.48, 0.4, 0.07, 0.035), '#fff', 0, 0.84, 0.25, { rx: 0.12 }).limb([0, 0.5, 0.22], [0, 0.7, 0.26], 0.02, '#8a7a78', 6).add(cyl(0.03, 0.03, 0.36, 8), '#8a7a78', 0, 0.26, 0); for (let i = 0; i < 5; i++) ch.limb([0, 0.08, 0], [Math.sin(i * 1.257) * 0.25, 0.05, Math.cos(i * 1.257) * 0.25], 0.02, '#8a7a78', 6);
  const N = DESKS.length, chairs = inst(ch.geo(), mat, N + 5), CC = ['#ff7a3d', '#8c2c44', '#5c8f68', '#f0b552'].map(col); for (let i = 0; i < N + 5; i++) chairs.setColorAt(i, i >= N ? CC[1] : CC[(i * 3 + (i >> 2)) % 4]); SEAT.forEach((s, i) => setI(chairs, N + i, s[0], 0, s[1], s[2]));
  const shadeM = new THREE.MeshLambertMaterial({ color: '#ff7436', emissive: '#ffb066', emissiveIntensity: 0, side: 2 }), shades = inst(lathe([[0.055, 0.13], [0.075, 0.12], [0.165, 0]], 18), shadeM, N + 1), poolM = new THREE.MeshBasicMaterial({ color: '#ffb45e', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, map: canvas(64, 64, c => { const g = c.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(1, '#000'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }) }), pools = inst(new THREE.PlaneGeometry(1.5, 1).rotateX(-PI / 2), poolM, N, false); pools.receiveShadow = false; setI(shades, N, 6.6, 1.62, 3.3, 0, 1.7);
  DESKS.forEach((d, i) => { setI(shades, i, d.x + d.lamp[0] * 0.9 * d.s, 1.25, d.z + (d.lamp[1] + 0.05) * d.s); setI(pools, i, d.x + d.lamp[0] * 0.5 * d.s, 0.822, d.z); });
  const lp = bag().add(box(0.44, 0.02, 0.3, 0.008), P.metal, 0, 0, 0).add(box(0.44, 0.3, 0.018, 0.008), P.metal, 0, 0.15, -0.17, { rx: -0.25 }).add(box(0.36, 0.004, 0.14, 0.001), '#6b5a58', 0, 0.011, -0.04), laptops = inst(lp.geo(), mat, N), screenM = new THREE.MeshBasicMaterial({ color: '#ffeedb' }), screens = inst(new THREE.PlaneGeometry(0.4, 0.26).rotateX(-0.25).translate(0, 0.15, -0.158), screenM, N, false);

  /* people, cat, the picked desk */
  const desks = DESKS.map((d, i) => { const who = person(i, mat); who.visible = false; world.add(who); return { ...d, i, who, want: 0, pull: 0, s: 0, v: 0 }; }), byId = new Map(desks.map(d => [d.id, d])), hits = desks.map(d => { const h = new THREE.Mesh(G('hit', () => new THREE.BoxGeometry(1.8, 1.7, 1.7)), new THREE.MeshBasicMaterial({ visible: false })); h.position.set(d.x, 0.85, d.z + d.s * 0.35); h.userData.d = d; world.add(h); return h; });
  const meet = [0, 2, 3].map((n, j) => { const p = person(14 + j, mat); p.position.set(SEAT[n][0], 0.02, SEAT[n][1]); p.rotation.y = SEAT[n][2]; world.add(p); return p; }), barista = person(17, mat, true); barista.position.set(-6.4, 0.02, 1.5); barista.rotation.y = -PI / 2; world.add(barista); const walker = person(13, mat, true); world.add(walker);
  const cb = bag().add(ball(0.2, 1, 16), '#f0a35c', 0, 0.1, 0, { s: [1.25, 0.72, 0.95] }).add(ringG(0.2, 0.045, PI * 1.1, 14), '#e38d44', 0, 0.06, 0.02, { rx: PI / 2, rz: 0.4 }).add(ball(0.115, 1, 14), '#f0a35c', 0.2, 0.15, -0.1).add(ball(0.05, 1, 8), P.cream, 0.28, 0.12, -0.15); for (const s of [-1, 1]) cb.add(cyl(0.001, 0.04, 0.08, 4), '#e38d44', 0.2 + s * 0.055, 0.265, -0.1 - s * 0.03); const cat = put(cb.geo(), mat); cat.position.set(5.46, 0.63, 3.92); cat.rotation.y = -0.7; const catHit = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), hits[0].material); catHit.position.copy(cat.position); world.add(catHit);
  const pick = put(box(1.76, 0.085, 0.86, 0.035), new THREE.MeshLambertMaterial({ color: '#ff5f1f', emissive: '#ff4a10', emissiveIntensity: 0.28 }), false), hoverM = put(box(1.75, 0.08, 0.85, 0.035), new THREE.MeshLambertMaterial({ color: '#ffd7a6', emissive: '#ffb066', emissiveIntensity: 0.25 }), false), ring = put(new THREE.RingGeometry(1.1, 1.17, 48).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: '#ff5f1f', transparent: true, depthWrite: false }), false, false); pick.visible = hoverM.visible = ring.visible = false;
  const PATH = new THREE.CatmullRomCurve3([[-4.65, 1.5], [-4.7, -1], [-4.3, -2.15], [0, -2.2], [1.95, -2.1], [2.0, 1.5], [-1, 1.95], [-4.2, 1.95]].map(p => new THREE.Vector3(p[0], 0, p[1])), true, 'catmullrom', 0.25), PLEN = PATH.getLength(); PATH.getSpacedPoints(60);
  const steam = [0, 1, 2].map(i => { const s = new THREE.Mesh(ball(0.05, 1, 8), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0, depthWrite: false })); s.o = i / 3; world.add(s); return s; });
  if (labels) desks.forEach(d => { const b = document.createElement('button'); b.type = 'button'; b.className = 'dot'; b.textContent = d.id; b.onclick = () => onPick?.(d.id); b.onmouseenter = b.onfocus = () => { hover = d; wake(); }; b.onmouseleave = b.onblur = () => { hover = null; wake(); }; labels.append(b); d.btn = b; });

  /* light */
  const sun = new THREE.DirectionalLight('#fff', 3), sc = sun.shadow.camera; sun.castShadow = true; Object.assign(sc, { left: -11, right: 11, top: 9, bottom: -9, near: 1, far: 34 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025; sun.shadow.radius = 4; scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight('#fff0e0', 1.2); fill.position.set(6, 7, 10); const hemi = new THREE.HemisphereLight('#fff8f0', '#e6a27a', 1.4); scene.add(fill, hemi); const bulbs = [[-2.4, -2.6, 9], [0.6, 2.2, 8], [5, 1.8, 7]].map(([x, z, d]) => { const l = new THREE.PointLight('#ff9d52', 0, d, 1.5); l.position.set(x, 2.1, z); scene.add(l); return l; });

  /* ---------- state and loop ---------- */
  let hover = null, sel = null, dark = false, hour = 10, hourT = 10, seen = true, w = 1, h = 1, yaw = 0, yawT = 0, px = 0, py = 0, t = 0, first = true, dirty = true, busyTill = 0, lastDraw = 0, tick = 0, acc = 0, cnt = 0, drag = null, hopped = 0;
  const V = { az: 0.66, pol: 0.98, r: 28, x: 0, y: 0.6, z: 0, sx: 0, sy: 0 }, VT = { ...V }, pv = new THREE.Vector3(), bg = new THREE.Color(), tmp = new THREE.Color();
  const wake = (ms = 1400) => { dirty = true; busyTill = performance.now() + ms; }, ease = (a, b, k, dt) => CALM || first ? b : Math.abs(a - b) < 1e-4 ? b : a + (b - a) * (1 - Math.exp(-k * dt));
  const size = () => { w = el.clientWidth || 1; h = el.clientHeight || 1; const L = LV[q]; R.setPixelRatio(Math.min(devicePixelRatio, L.dpr, Math.sqrt(L.px / (w * h)))); R.setSize(w, h); cam.aspect = w / h; wake(); };
  const level = n => { q = n; const s = LV[q].sh; sun.castShadow = !!s; if (s && sun.shadow.mapSize.x !== s) { sun.shadow.mapSize.set(s, s); sun.shadow.map?.dispose(); sun.shadow.map = null; } R.shadowMap.needsUpdate = true; size(); };
  level(q); new ResizeObserver(size).observe(el); new IntersectionObserver(e => { seen = e[0].isIntersecting; if (seen) wake(300); }, { rootMargin: '60px' }).observe(el);

  function sky(dt) {
    const old = hour; hour = ease(hour, hourT, 3.2, dt); if (Math.abs(hour - old) > 0.004 || first || dirty) {
      let i = 0; while (i < SKY.length - 2 && hour > SKY[i + 1].h) i++; const a = SKY[i], b = SKY[i + 1], k = clamp((hour - a.h) / (b.h - a.h), 0, 1), L = p => a[p] + (b[p] - a[p]) * k, lamp = L('lamp');
      bg.copy(a.bg).lerp(b.bg, k); if (dark) bg.lerp(NIGHT, 0.975); onBg?.(`#${bg.getHexString()}`, bg.r * 0.3 + bg.g * 0.59 + bg.b * 0.11 > 0.2);
      sun.color.copy(a.sun).lerp(b.sun, k); sun.intensity = L('sp'); sun.position.set(...a.at.map((n, j) => n + (b.at[j] - n) * k)).multiplyScalar(1.4); hemi.intensity = L('sky'); hemi.groundColor.set('#e6a27a').lerp(tmp.set('#5a2233'), lamp); hemi.color.set('#fff8f0').lerp(tmp.set('#c9a6c4'), lamp); fill.intensity = L('fill'); night.material.opacity = lamp; shadeM.emissiveIntensity = lamp * 1.1; poolM.opacity = lamp * 0.75; bulbs.forEach(l => l.intensity = lamp * 15); blob.material.opacity = dark || lamp > 0.8 ? 0.75 : 0.42; if (tick % 2 === 0 || first) R.shadowMap.needsUpdate = true;
    }
  }
  const spring = (o, want, dt) => { if (CALM || first) { o.s = want; o.v = 0; return; } if (Math.abs(want - o.s) < 0.002 && Math.abs(o.v) < 0.01) { o.s = want; o.v = 0; return; } o.v += ((want - o.s) * 130 - o.v * 15) * dt; o.s += o.v * dt; busyTill = Math.max(busyTill, performance.now() + 120); if (tick % 2 === 0) R.shadowMap.needsUpdate = true; };
  const live = (p, s, i) => { p.visible = s > 0.02; if (!p.visible) return; p.scale.setScalar(s); if (CALM) return; const typing = Math.sin(t * 0.6 + i * 1.3) > -0.35; p.arms.position.y = typing ? Math.abs(Math.sin(t * 8 + i)) * 0.012 : 0; p.head.rotation.set(-0.1 + Math.sin(t * 0.8 + i) * 0.05, Math.sin(t * 0.45 + i * 1.7) * 0.32, Math.sin(t * 0.3 + i) * 0.05); };

  function draw(dt) {
    t += dt; tick++; sky(dt); let moving = false; for (const k in V) { const o = V[k]; V[k] = ease(V[k], VT[k], 3.4, dt); if (Math.abs(o - V[k]) > 4e-4) moving = true; } if (!CALM && !drag) yawT *= Math.exp(-dt * 0.35); yaw = ease(yaw, yawT, 7, dt); if (moving) busyTill = Math.max(busyTill, performance.now() + 100);
    const az = V.az + yaw + (CALM ? 0 : Math.sin(t * 0.2) * 0.03 + px * 0.04), pol = V.pol + (CALM ? 0 : py * 0.025), asp = w / h, rr = V.r * Math.max(1, Math.min(2.1, 1.2 / Math.max(asp * (1 - Math.abs(V.sx) * 0.9), 0.3)));
    cam.aspect = asp; cam.position.set(V.x + Math.sin(az) * Math.sin(pol) * rr, V.y + Math.cos(pol) * rr, V.z + Math.cos(az) * Math.sin(pol) * rr); cam.lookAt(V.x, V.y, V.z); cam.setViewOffset(w, h, -V.sx * w * 0.5, -V.sy * h * 0.5, w, h); cam.updateMatrixWorld();
    const X = p => (p.x * 0.5 + 0.5) * w, Y = p => (-p.y * 0.5 + 0.5) * h;
    for (const d of desks) {
      spring(d, d.want, dt); live(d.who, d.s, d.i); const p0 = d.pull; d.pull = ease(d.pull, (sel === d.id || hover === d) && !d.want ? 1 : 0, 8, dt);
      if (first || p0 !== d.pull) setI(chairs, d.i, d.x, 0, d.z + d.s0 * (0.72 + d.pull * 0.24), (d.s0 < 0 ? PI : 0) + d.pull * 0.55); if (d.seen !== d.s) { d.seen = d.s; setI(laptops, d.i, d.x, 0.828, d.z + 0.02 * d.s0, d.s0 < 0 ? PI : 0, d.s); setI(screens, d.i, d.x, 0.828, d.z + 0.02 * d.s0, d.s0 < 0 ? PI : 0, d.s); d.who.position.set(d.x, 0.02, d.z + d.s0 * 0.7); d.who.rotation.y = d.s0 < 0 ? PI : 0; }
      if (d.btn && !d.btn.hidden) { pv.set(d.x, 1.62, d.z).project(cam); d.btn.style.transform = `translate(${X(pv).toFixed(1)}px,${Y(pv).toFixed(1)}px) translate(-50%,-50%)`; }
    }
    const on = hourT > 9.5 && hourT < 18.5; meet.forEach((p, j) => { spring(p, on ? 1 : 0, dt); live(p, p.s, j + 20); });
    if (!CALM) {
      const u = (t * 0.42 / PLEN) % 1, a = PATH.getPointAt(u), b = PATH.getPointAt((u + 0.008) % 1); walker.position.set(a.x, Math.abs(Math.sin(t * 4.2)) * 0.02, a.z); walker.rotation.y = Math.atan2(a.x - b.x, a.z - b.z); walker.legs.forEach((l, i) => l.rotation.x = Math.sin(t * 4.2 + i * PI) * 0.42); barista.rotation.y = -PI / 2 + Math.sin(t * 0.5) * 0.35; barista.arms.position.y = Math.sin(t * 2) * 0.012;
      cat.scale.y = 1 + Math.sin(t * 1.7) * 0.035; hopped = Math.max(0, hopped - dt); cat.position.y = 0.63 + Math.abs(Math.sin(hopped * 9)) * 0.14 * hopped; steam.forEach(s => { const k = (t * 0.33 + s.o) % 1; s.position.set(-5.4 + Math.sin(k * 6) * 0.04, 1.28 + k * 0.65, 1.25); s.scale.setScalar(0.5 + k * 1.4); s.material.opacity = Math.sin(k * PI) * 0.42; });
    } else walker.position.set(-4.65, 0, 1.2);
    const sd = byId.get(sel); pick.visible = ring.visible = !!sd; if (sd) { pick.position.set(sd.x, 0.782, sd.z); ring.position.set(sd.x, 0.02, sd.z + sd.s0 * 0.25); const k = CALM ? 0.3 : (t * 0.6) % 1; ring.scale.setScalar(0.92 + k * 0.4); ring.material.opacity = 1 - k; } hoverM.visible = !!hover && !hover.want && hover !== sd; if (hoverM.visible) hoverM.position.set(hover.x, 0.784, hover.z);
    api.tags.forEach(({ node, at }) => { pv.set(...at).project(cam); const half = node.offsetWidth / 2 + 10; node.style.transform = `translate(${clamp(X(pv), half, Math.max(half, w - half)).toFixed(1)}px,${Y(pv).toFixed(1)}px) translate(-50%,-100%)`; });
    R.render(scene, cam); dirty = false; if (first) { first = false; R.shadowMap.needsUpdate = true; wake(); onReady?.(); }
  }
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame); if (!seen || document.hidden) { last = now; acc = cnt = 0; return; }
    const raw = Math.max(0, now - last); last = now; if (raw < 400) { acc += raw; if (++cnt === 50) { const ms = acc / 50; acc = cnt = 0; if (quality == null && ms > 27 && t > 1.5) { if (q > 0) level(q - 1); else if (ms > 70) frozen = true; } } }
    const busy = dirty || now < busyTill, since = now - lastDraw; if (!busy && (frozen || CALM || since < LV[q].gap)) return; lastDraw = now; draw(Math.min(since / 1000, 0.06));
  }

  /* pointer */
  const cv = R.domElement, ray = new THREE.Raycaster(), at = new THREE.Vector2(), find = e => { const b = cv.getBoundingClientRect(); at.set((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2); ray.setFromCamera(at, cam); return ray.intersectObjects([...hits, catHit])[0]?.object; };
  cv.setAttribute('aria-hidden', 'true'); cv.style.touchAction = 'pan-y'; cv.onpointerdown = e => drag = { x: e.clientX, y: yawT, m: 0 };
  addEventListener('pointermove', e => { if (drag) { const dx = e.clientX - drag.x; drag.m = Math.max(drag.m, Math.abs(dx)); yawT = clamp(drag.y - dx * 0.006, -0.6, 0.75); wake(600); } else if (e.pointerType === 'mouse' && seen) { px = e.clientX / innerWidth * 2 - 1; py = e.clientY / innerHeight * 2 - 1; if (e.target === cv) { const o = find(e), d = o?.userData.d || null; if (d !== hover) { hover = d; wake(500); } cv.style.cursor = o ? 'pointer' : 'grab'; } } }, { passive: true });
  addEventListener('pointerup', e => { if (drag && drag.m < 7 && e.target === cv) { const o = find(e), d = o?.userData.d; if (o === catHit) { hopped = 0.7; wake(900); onCat?.([5.46, 1.2, 3.92]); } else if (d) d.want ? onPerson?.(d.id, [d.x, 2, d.z + d.s0 * 0.7]) : onPick?.(d.id); } drag = null; }); addEventListener('pointercancel', () => drag = null);

  desks.forEach(d => { d.s0 = d.s_ ?? DESKS[d.i].s; d.s = 0; }); // s0 is the side of the desk the chair is on
  const api = { tags: [], view: o => { Object.assign(VT, o); wake(); }, hour: x => { if (x !== hourT) { hourT = x; wake(); } }, dark: x => { if (x !== dark) { dark = x; wake(); } }, select: id => { sel = id; desks.forEach(d => d.btn?.setAttribute('aria-pressed', d.id === id)); wake(); }, occupy: fn => desks.forEach(d => { const n = fn(d.id) ? 1 : 0; if (n !== d.want) { d.want = n; wake(); } if (d.btn) d.btn.hidden = !!n; }), info: () => ({ level: q, frozen, calls: R.info.render.calls, triangles: R.info.render.triangles, ratio: +R.getPixelRatio().toFixed(2) }), canvas: cv, snap: () => { draw(0.016); return cv.toDataURL('image/webp', 0.86); } };
  requestAnimationFrame(frame); return api;
}
