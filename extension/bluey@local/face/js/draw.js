'use strict';
// ============ Bluey drawing: a round, glossy fruit buddy at its desk ============
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
let W, H;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize);
resize();

// mix: how much moods tint the fruit (1 = full mood colours)
const SKINS = {
  blueberry:  { name: 'Blueberry',   emoji: '🫐', c: [236, 70, 54], mix: 1,  top: 'calyx' },
  strawberry: { name: 'Strawberry',  emoji: '🍓', c: [354, 80, 54], mix: .2, top: 'sepals', seeds: true },
  grape:      { name: 'Grape',       emoji: '🍇', c: [282, 55, 48], mix: .2, top: 'stemleaf' },
  orange:     { name: 'Orange',      emoji: '🍊', c: [28, 95, 55],  mix: .2, top: 'stemleaf', dimples: true },
  lemon:      { name: 'Lemon',       emoji: '🍋', c: [50, 95, 56],  mix: .2, top: 'stemleaf', dimples: true },
  peach:      { name: 'Peach',       emoji: '🍑', c: [18, 92, 70],  mix: .2, top: 'stemleaf', peach: true },
  apple:      { name: 'Green apple', emoji: '🍏', c: [96, 58, 50],  mix: .2, top: 'stemleaf' },
  kiwi:       { name: 'Kiwi',        emoji: '🥝', c: [30, 42, 40],  mix: .2, top: 'stem', fuzz: true },
};
const EYEWEAR = { none: { name: 'None', emoji: '✖️' }, glasses: { name: 'Glasses', emoji: '👓' }, shades: { name: 'Sunglasses', emoji: '🕶️' } };
const HATS = { none: { name: 'None', emoji: '✖️' }, party: { name: 'Party hat', emoji: '🥳' }, crown: { name: 'Crown', emoji: '👑' }, bow: { name: 'Bow', emoji: '🎀' } };

// animated parameters, eased towards the current mood
const P = { c: [...SKINS[store.skin]?.c ?? SKINS.blueberry.c] };
KEYS.forEach(k => P[k] = MOODS.calm[k] ?? DEF[k] ?? 0);
const G = { cx: 0, cy: 0, rx: 1, ry: 1, er: 1, ey: 0, my: 0 };   // last drawn geometry (for touch & feeding)
let gx = 0, gy = 0, blink = 0, nextBlink = now() + 3000, jump = 0, flyBerry = null;
let shownSize = 1;

function moodColor(m, t) {
  const skin = SKINS[store.skin] ?? SKINS.blueberry;
  const mc = m === 'dizzy' ? [(t * .12) % 360, 70, 55] : MOODS[m].c;
  if (skin.mix === 1) return mc;
  if (m === 'calm') return skin.c;
  const k = m === 'dizzy' ? .6 : skin.mix;
  const dh = ((mc[0] - skin.c[0] + 540) % 360) - 180;
  return [(skin.c[0] + clamp(dh * k, -7, 7) + 360) % 360, lerp(skin.c[1], mc[1], k), lerp(skin.c[2], mc[2], k)];
}

// ---------------- small drawing helpers ----------------
function hsl(c, a = 1, dl = 0, ds = 0) {
  return `hsla(${c[0].toFixed(1)},${clamp(c[1] + ds, 0, 100).toFixed(1)}%,${clamp(c[2] + dl, 0, 100).toFixed(1)}%,${a})`;
}
function star(x, y, r, pts = 5, inner = .45) {
  ctx.beginPath();
  for (let i = 0; i < pts * 2; i++) {
    const rr = i % 2 ? r * inner : r, a = -Math.PI / 2 + i * Math.PI / pts;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
}
function heart(x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * .3);
  ctx.bezierCurveTo(x, y, x - s * .5, y, x - s * .5, y + s * .3);
  ctx.bezierCurveTo(x - s * .5, y + s * .6, x, y + s * .8, x, y + s);
  ctx.bezierCurveTo(x, y + s * .8, x + s * .5, y + s * .6, x + s * .5, y + s * .3);
  ctx.bezierCurveTo(x + s * .5, y, x, y, x, y + s * .3);
  ctx.fill();
}
function roundRect(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function ell(x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(.1, rx), Math.max(.1, ry), rot, 0, Math.PI * 2); }
function rnd(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function glowText(text, x, y, size, color, glow) {
  ctx.save();
  ctx.font = `800 ${size}px ui-monospace, "DejaVu Sans Mono", monospace`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = glow; ctx.shadowBlur = size * .6;
  ctx.fillStyle = color; ctx.fillText(text, x, y);
  ctx.restore();
}

// ---------------- the scene ----------------
function draw(t, blinkLid, nightLid) {
  ctx.clearRect(0, 0, W, H);
  const c = P.c;
  const skin = SKINS[store.skin] ?? SKINS.blueberry;

  shownSize = lerp(shownSize, 1 + Math.min(.1, store.fed * .005), .02);
  const breathe = (1 + Math.sin(t * .002) * .01) * shownSize;
  const hop = Math.abs(Math.sin(t * .009)) * P.bo * H * .035 + Math.sin(jump * Math.PI) * H * .06;
  const deskY = H * .87;
  const r = Math.min(H * .33, W * .22) * breathe;
  const rx = r * 1.06 * (1 + .05 * P.puff), ry = r * .97;
  const cx = W / 2, cy = deskY - ry * .93 - hop;
  const g = { cx, cy, rx, ry, r, deskY };

  drawRoom(t, c, deskY);

  // shadow on the desk
  ctx.fillStyle = `rgba(0,0,0,${.4 - hop / H})`;
  ell(cx, deskY + r * .02, rx * .85, r * .08); ctx.fill();

  ctx.save();
  const wob = P.dz * Math.sin(t * .015) * .05;
  ctx.translate(cx, deskY); ctx.rotate(wob); ctx.translate(-cx, -deskY);

  drawBody(g, c, skin, t);
  if (skin.top === 'calyx') drawCalyx(g, c);
  if (store.hp) drawBand(g);
  drawTop(g, skin, t);
  const face = drawFace(g, c, t, blinkLid, nightLid);
  drawEyewear(g, face, t);
  if (store.hp) drawCups(g, t);
  drawHat(g);
  if (P.blanket > .02) drawBlanket(g, t);
  ctx.restore();

  drawProps(g, t);
  drawEffects(g, t);
  drawHud(t);
}

function drawRoom(t, c, deskY) {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1a1442'); bg.addColorStop(1, '#0b0a24');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // soft mood glow behind Bluey
  const gl = ctx.createRadialGradient(W / 2, deskY - H * .35, H * .05, W / 2, deskY - H * .35, Math.max(W, H) * .7);
  gl.addColorStop(0, hsl(c, .3)); gl.addColorStop(1, 'rgba(11,10,36,0)');
  ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H);
  // blurry room lights
  for (let i = 0; i < 8; i++) {
    const x = rnd(i + 1) * W, y = rnd(i + 20) * deskY * .8, rr = H * (.04 + rnd(i + 40) * .07);
    const b = ctx.createRadialGradient(x, y, 0, x, y, rr);
    b.addColorStop(0, `hsla(${250 + rnd(i) * 60},80%,65%,${.08 + .04 * Math.sin(t * .0007 + i)})`);
    b.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = b; ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  if (nightLevel() > 0) {
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(255,255,255,${(.15 + .35 * rnd(i + 3)) * (.6 + .4 * Math.sin(t * .001 + i))})`;
      ctx.fillRect(rnd(i) * W, rnd(i + 99) * deskY * .7, 1.6, 1.6);
    }
  }
  // desk with a warm lamp-lit edge
  const dg = ctx.createLinearGradient(0, deskY, 0, H);
  dg.addColorStop(0, '#231d52'); dg.addColorStop(1, '#100d2c');
  ctx.fillStyle = dg; ctx.fillRect(0, deskY, W, H - deskY);
  const eg = ctx.createLinearGradient(0, 0, W, 0);
  eg.addColorStop(0, 'rgba(255,150,80,0)'); eg.addColorStop(.5, 'rgba(255,170,100,.7)'); eg.addColorStop(1, 'rgba(255,150,80,0)');
  ctx.fillStyle = eg; ctx.fillRect(0, deskY - 1, W, 2.5);
  const wg = ctx.createLinearGradient(0, deskY - H * .06, 0, deskY);
  wg.addColorStop(0, 'rgba(255,150,80,0)'); wg.addColorStop(1, 'rgba(255,150,80,.08)');
  ctx.fillStyle = wg; ctx.fillRect(0, deskY - H * .06, W, H * .06);
}

function drawBody(g, c, skin, t) {
  const { cx, cy, rx, ry, r } = g;
  // paws behind the belly line
  for (const s of [-1, 1]) {
    const px = cx + s * rx * .46, py = cy + ry * .84;
    const pg = ctx.createRadialGradient(px - s * r * .04, py - r * .06, r * .02, px, py, r * .22);
    pg.addColorStop(0, hsl(c, 1, 10)); pg.addColorStop(1, hsl(c, 1, -16));
    ctx.fillStyle = pg; ell(px, py, r * .21, r * .14); ctx.fill();
  }
  // body
  const bg = ctx.createRadialGradient(cx - rx * .35, cy - ry * .45, r * .05, cx, cy + ry * .1, r * 1.2);
  bg.addColorStop(0, hsl(c, 1, 20, 5)); bg.addColorStop(.45, hsl(c, 1, 2)); bg.addColorStop(1, hsl(c, 1, -22));
  ctx.fillStyle = bg; ell(cx, cy, rx, ry); ctx.fill();

  ctx.save();
  ell(cx, cy, rx, ry); ctx.clip();
  if (skin.seeds) {
    for (let i = 0; i < 70; i++) {
      const sx = cx + (rnd(i) * 2 - 1) * rx, sy = cy - ry + rnd(i + 50) * ry * 2;
      if (Math.abs(sx - cx) < rx * .62 && sy > cy - ry * .45 && sy < cy + ry * .55) continue;   // keep the face clear
      ctx.fillStyle = 'rgba(255,225,130,.85)';
      ell(sx, sy, r * .012, r * .02, (sx - cx) / rx * .6); ctx.fill();
    }
  }
  if (skin.dimples || skin.fuzz) {
    ctx.fillStyle = skin.fuzz ? 'rgba(70,45,20,.3)' : 'rgba(0,0,0,.07)';
    for (let i = 0; i < 180; i++) {
      ell(cx + (rnd(i) * 2 - 1) * rx, cy - ry + rnd(i + 70) * ry * 2, r * (skin.fuzz ? .006 : .009), r * (skin.fuzz ? .006 : .009));
      ctx.fill();
    }
  }
  if (skin.peach) {
    const pg = ctx.createRadialGradient(cx + rx * .5, cy - ry * .1, r * .05, cx + rx * .5, cy - ry * .1, r * .9);
    pg.addColorStop(0, 'rgba(255,90,90,.35)'); pg.addColorStop(1, 'rgba(255,90,90,0)');
    ctx.fillStyle = pg; ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
    ctx.strokeStyle = hsl(c, .35, -15); ctx.lineWidth = r * .02;
    ctx.beginPath(); ctx.moveTo(cx - rx * .1, cy - ry); ctx.quadraticCurveTo(cx - rx * .3, cy - ry * .3, cx - rx * .2, cy - ry * .55); ctx.stroke();
  }
  // rim light on the right, soft shade at the bottom
  const rim = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
  rim.addColorStop(0, 'rgba(255,255,255,0)'); rim.addColorStop(.75, 'rgba(255,255,255,0)'); rim.addColorStop(1, hsl(c, .7, 35, -10));
  ctx.strokeStyle = rim; ctx.lineWidth = r * .07; ell(cx, cy, rx, ry); ctx.stroke();
  // glossy highlights and dew drops
  ctx.fillStyle = 'rgba(255,255,255,.28)'; ell(cx - rx * .45, cy - ry * .5, r * .2, r * .09, -.7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.45)'; ell(cx - rx * .62, cy - ry * .32, r * .035, r * .035); ctx.fill();
  for (const [dx, dy, s] of [[.42, -.55, .03], [.55, -.35, .02], [-.3, -.72, .022]]) {
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ell(cx + rx * dx, cy + ry * dy, r * s, r * s * 1.2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.8)'; ell(cx + rx * dx - r * s * .3, cy + ry * dy - r * s * .4, r * s * .3, r * s * .3); ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = hsl(c, .5, -32); ctx.lineWidth = 1.5; ell(cx, cy, rx, ry); ctx.stroke();
}

// the frilly crown on top of a blueberry
function drawCalyx(g, c) {
  const { cx, cy, ry, r } = g;
  const y = cy - ry * .9;
  const cg = ctx.createLinearGradient(0, y - r * .1, 0, y + r * .1);
  cg.addColorStop(0, hsl(c, 1, 2)); cg.addColorStop(1, hsl(c, 1, -20));
  ctx.fillStyle = cg;
  ctx.beginPath();
  for (let i = 0; i <= 70; i++) {
    const a = i / 70 * Math.PI * 2, rr = r * .26 * (1 + .14 * Math.cos(a * 8));
    ctx.lineTo(cx + Math.cos(a) * rr, y + Math.sin(a) * rr * .36);
  }
  ctx.fill();
  ctx.strokeStyle = hsl(c, .6, 15); ctx.lineWidth = r * .012; ctx.stroke();
  ctx.fillStyle = hsl(c, 1, -30); ell(cx, y + r * .01, r * .13, r * .04); ctx.fill();
}

function leaf(x, y, len, wid, ang, light = '#86e05a', dark = '#2f8a3b') {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  const lg = ctx.createLinearGradient(0, -wid, 0, wid);
  lg.addColorStop(0, light); lg.addColorStop(1, dark);
  ctx.fillStyle = lg;
  ctx.beginPath(); ctx.moveTo(0, 0);
  ctx.bezierCurveTo(len * .3, -wid, len * .78, -wid * .85, len, 0);
  ctx.bezierCurveTo(len * .78, wid * .8, len * .3, wid, 0, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,80,30,.55)'; ctx.lineWidth = Math.max(1, wid * .1);
  ctx.beginPath(); ctx.moveTo(len * .05, 0); ctx.quadraticCurveTo(len * .5, -wid * .12, len * .92, 0); ctx.stroke();
  ctx.lineWidth = Math.max(1, wid * .06);
  for (let i = 1; i <= 3; i++) {
    const p = i / 4.2;
    ctx.beginPath(); ctx.moveTo(len * p, -wid * .06); ctx.lineTo(len * (p + .12), -wid * .5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(len * p, 0); ctx.lineTo(len * (p + .12), wid * .45); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,.18)';
  ell(len * .4, -wid * .4, len * .18, wid * .12, -.15); ctx.fill();
  ctx.restore();
}

function drawTop(g, skin, t) {
  const { cx, cy, ry, r } = g;
  const sway = Math.sin(t * .0015) * .05;
  const topY = cy - ry * .93;
  if (skin.top === 'calyx') {
    leaf(cx, topY, r * .52, r * .2, -Math.PI * .66 + sway);
    leaf(cx, topY, r * .44, r * .17, -Math.PI * .3 + sway);
  } else if (skin.top === 'sepals') {
    ctx.fillStyle = '#3c9a46';
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + i / 6 * Math.PI;
      leaf(cx, topY + r * .03, r * .26, r * .07, a + sway * .5, '#5fc457', '#2b7a35');
    }
    ctx.strokeStyle = '#2b7a35'; ctx.lineWidth = r * .04; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, topY); ctx.quadraticCurveTo(cx + r * .03, topY - r * .1, cx + r * .02, topY - r * .17); ctx.stroke();
  } else {
    ctx.strokeStyle = '#6b4a2b'; ctx.lineWidth = r * .045; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, topY + r * .04); ctx.quadraticCurveTo(cx + r * .04, topY - r * .08, cx + r * .02, topY - r * .17); ctx.stroke();
    if (skin.top === 'stemleaf') leaf(cx + r * .02, topY - r * .1, r * .42, r * .16, -Math.PI * .18 + sway);
  }
}

function drawBand(g) {
  const { cx, cy, rx, ry, r } = g;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#1b1c33'; ctx.lineWidth = r * .1;
  ctx.beginPath(); ctx.ellipse(cx, cy + r * .05, rx * 1.0, ry * 1.06, 0, Math.PI * 1.07, Math.PI * 1.93); ctx.stroke();
  ctx.strokeStyle = 'rgba(130,150,255,.35)'; ctx.lineWidth = r * .025;
  ctx.beginPath(); ctx.ellipse(cx, cy + r * .05, rx * .98, ry * 1.04, 0, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
}

function drawCups(g, t) {
  const { cx, cy, rx, r } = g;
  for (const s of [-1, 1]) {
    const x = cx + s * rx * .97, y = cy + r * .02;
    const og = ctx.createLinearGradient(x - r * .2, y - r * .3, x + r * .2, y + r * .3);
    og.addColorStop(0, '#34375a'); og.addColorStop(1, '#0e0f1f');
    ctx.fillStyle = og; ell(x, y, r * .22, r * .32); ctx.fill();
    ctx.strokeStyle = '#0a0b16'; ctx.lineWidth = 2; ctx.stroke();
    ctx.save();
    const pulse = .75 + .25 * Math.sin(t * .003 + s);
    ctx.shadowColor = '#3fd2ff'; ctx.shadowBlur = r * .18 * pulse;
    ctx.strokeStyle = `rgba(80,215,255,${.75 + .25 * pulse})`; ctx.lineWidth = r * .03;
    ell(x, y, r * .155, r * .235); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#0c1330'; ell(x, y, r * .14, r * .22); ctx.fill();
    glowText('</>', x, y, r * .1, '#8fe9ff', '#3fd2ff');
  }
}

function drawFace(g, c, t, blinkLid, nightLid) {
  const { cx, cy, rx, ry, r } = g;
  const erx = r * .225, ery = r * .255;
  const ey = cy + r * .04 + gy * r * .03;
  const exOf = s => cx + s * rx * .34 + gx * r * .05;
  const closed = Math.max(P.lid, P.se);
  const lid = clamp(closed + blinkLid + (P.se > .5 ? 0 : nightLid), 0, 1);
  Object.assign(G, { cx, cy, rx, ry, er: erx, ey, my: ey + ery * 1.38 });

  for (const s of [-1, 1]) {
    const ex = exOf(s);
    // eye white
    const wg = ctx.createRadialGradient(ex - erx * .3, ey - ery * .3, erx * .1, ex, ey, ery * 1.05);
    wg.addColorStop(0, '#ffffff'); wg.addColorStop(1, '#dfe4ff');
    ctx.fillStyle = wg; ell(ex, ey, erx, ery); ctx.fill();

    ctx.save();
    ell(ex, ey, erx, ery); ctx.clip();
    // iris + pupil
    const ir = erx * .74 * P.ps;
    let px = gx * (erx - ir * .8), py = gy * (ery - ir * .8);
    if (P.dz > .05) {
      const a = t * .012 * s;
      px = lerp(px, Math.cos(a) * erx * .3, P.dz); py = lerp(py, Math.sin(a) * ery * .3, P.dz);
    }
    const ox = ex + px, oy = ey + py;
    const ig = ctx.createRadialGradient(ox, oy + ir * .35, ir * .1, ox, oy, ir);
    ig.addColorStop(0, '#4a63e0'); ig.addColorStop(.55, '#1a2280'); ig.addColorStop(1, '#090c2e');
    ctx.fillStyle = ig; ell(ox, oy, ir, ir); ctx.fill();
    ctx.fillStyle = '#05071a'; ell(ox, oy, ir * .52, ir * .52); ctx.fill();
    if (P.sp > .3) { ctx.fillStyle = '#fff6c8'; star(ox, oy, ir * .7, 4, .32); ctx.fill(); ctx.fillStyle = '#fff'; star(ox + ir * .4, oy - ir * .45, ir * .25, 4, .35); ctx.fill(); }
    else if (P.hearts > .5) { ctx.fillStyle = '#ff6fae'; heart(ox, oy - ir * .5, ir * 1.05); }
    else {
      ctx.fillStyle = '#fff'; ell(ox - ir * .36, oy - ir * .4, ir * .32, ir * .32); ctx.fill();
      ell(ox + ir * .36, oy + ir * .3, ir * .13, ir * .13); ctx.fill();
    }
    // eyelid
    if (lid > .01) {
      const ly = ey - ery + 2 * ery * lid;
      ctx.fillStyle = hsl(c, 1, 6);
      ctx.beginPath(); ctx.moveTo(ex - erx - 2, ey - ery - 2); ctx.lineTo(ex + erx + 2, ey - ery - 2);
      ctx.lineTo(ex + erx + 2, ly); ctx.quadraticCurveTo(ex, ly + ery * .25 * lid, ex - erx - 2, ly); ctx.fill();
      if (P.se < .5) {
        ctx.strokeStyle = hsl(c, 1, -30); ctx.lineWidth = r * .022;
        ctx.beginPath(); ctx.moveTo(ex - erx, ly); ctx.quadraticCurveTo(ex, ly + ery * .25 * lid, ex + erx, ly); ctx.stroke();
      }
    }
    ctx.restore();
    ctx.strokeStyle = hsl(c, .45, -34); ctx.lineWidth = 1.5; ell(ex, ey, erx, ery); ctx.stroke();

    // happy ^^ eyes
    if (P.se > .3) {
      ctx.strokeStyle = `rgba(10,12,40,${clamp((P.se - .3) / .5, 0, 1)})`; ctx.lineWidth = r * .045; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(ex - erx * .7, ey + ery * .25); ctx.quadraticCurveTo(ex, ey - ery * .65, ex + erx * .7, ey + ery * .25); ctx.stroke();
    }

    // brow
    const by = ey - ery * 1.5 - P.br * ery * .28 - (s === 1 ? P.ba * ery * .3 : 0);
    const inX = ex - s * erx * .55, outX = ex + s * erx * .6;
    ctx.strokeStyle = hsl(c, 1, -32); ctx.lineWidth = r * .045; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(inX, by - P.bt * ery * .28);
    ctx.quadraticCurveTo(ex, by - ery * .14, outX, by + P.bt * ery * .28);
    ctx.stroke();

    // cheeks
    if (P.bl > .02) {
      const cg = ctx.createRadialGradient(ex + s * erx * .5, ey + ery * 1.0, 1, ex + s * erx * .5, ey + ery * 1.0, erx * .55);
      cg.addColorStop(0, `rgba(255,110,170,${P.bl * .75})`); cg.addColorStop(1, 'rgba(255,110,170,0)');
      ctx.fillStyle = cg; ell(ex + s * erx * .5, ey + ery * 1.0, erx * .55, ery * .3); ctx.fill();
    }
  }

  // sweat & tears
  if (P.sweat > .05) {
    const sp = (t * .0006) % 1;
    const sx = cx + rx * .62, sy = ey - ery * 1.3 + sp * ery * 1.2;
    ctx.fillStyle = `rgba(160,220,255,${P.sweat * (1 - sp * .7)})`;
    ctx.beginPath(); ctx.arc(sx, sy, r * .035, 0, Math.PI); ctx.lineTo(sx, sy - r * .08); ctx.closePath(); ctx.fill();
  }
  if (P.tear > .05) {
    const tp = (t * .0004) % 1;
    const tx = exOf(-1) - erx * .6, ty = ey + ery * .7 + tp * ery * 1.4;
    ctx.fillStyle = `rgba(150,210,255,${P.tear * (1 - tp)})`;
    ctx.beginPath(); ctx.arc(tx, ty, r * .03, 0, Math.PI); ctx.lineTo(tx, ty - r * .07); ctx.closePath(); ctx.fill();
  }

  // mouth
  const mx = cx + gx * r * .03, my = ey + ery * 1.38, w = r * .12;
  const op = P.op * (P.chew > .05 ? (1 - P.chew) + P.chew * (.5 + .5 * Math.sin(t * .025)) : 1);
  ctx.fillStyle = '#2a0e2e'; ctx.strokeStyle = '#140820';
  ctx.lineWidth = r * .03; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (P.o < .95) {
    ctx.globalAlpha = 1 - P.o;
    const top = my + P.sm * w * 1.2;
    const bottom = top + op * w * 2.2 * (P.sm < -.05 ? -1 : 1);
    const mouth = new Path2D();
    mouth.moveTo(mx - w, my);
    mouth.quadraticCurveTo(mx, top, mx + w, my);
    if (op > .02) {
      mouth.quadraticCurveTo(mx, bottom, mx - w, my);
      mouth.closePath();
      ctx.fill(mouth);
      if (op > .25) {   // tongue
        ctx.save(); ctx.clip(mouth);
        const mid = (my + (top + bottom) / 2) / 2 + Math.abs(bottom - top) * .22;
        ctx.fillStyle = '#ff5f8f'; ell(mx, mid + w * .2, w * .55, w * .35); ctx.fill();
        ctx.restore();
      }
    }
    ctx.stroke(mouth);
    ctx.globalAlpha = 1;
  }
  if (P.o > .02) {
    ctx.fillStyle = '#2a0e2e';
    ell(mx, my + w * .1, w * .32 * P.o, w * .42 * P.o); ctx.fill();
    ctx.fillStyle = '#ff5f8f'; ell(mx, my + w * .32 * P.o, w * .18 * P.o, w * .12 * P.o); ctx.fill();
  }
  return { exOf, ey, erx, ery };
}

function drawEyewear(g, f, t) {
  let kind = store.eyewear;
  if (kind !== 'none' && isNoon() && ['calm', 'focused', 'happy', 'excited'].includes(mood)) kind = 'shades';
  if (kind === 'none') return;
  const { cx, rx, r } = g;
  const { exOf, ey, erx, ery } = f;
  const shades = kind === 'shades';
  const fw = erx * 2.6, fh = ery * 2.15;
  ctx.lineWidth = r * .035; ctx.strokeStyle = '#13152c'; ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    const ex = exOf(s);
    roundRect(ex - fw / 2, ey - fh / 2, fw, fh, fh * .42);
    ctx.fillStyle = shades ? 'rgba(8,8,22,.92)' : 'rgba(170,195,255,.08)';
    ctx.fill(); ctx.stroke();
    // lens reflection
    ctx.save(); roundRect(ex - fw / 2, ey - fh / 2, fw, fh, fh * .42); ctx.clip();
    ctx.fillStyle = `rgba(255,255,255,${shades ? .2 : .14})`;
    ctx.beginPath(); ctx.moveTo(ex - fw * .35, ey - fh * .5); ctx.lineTo(ex - fw * .1, ey - fh * .5);
    ctx.lineTo(ex - fw * .45, ey + fh * .1); ctx.lineTo(ex - fw * .5, ey - fh * .1); ctx.fill();
    ctx.restore();
    // arms towards the ears / headphones
    ctx.beginPath(); ctx.moveTo(ex + s * fw / 2, ey - fh * .15); ctx.lineTo(cx + s * rx * (store.hp ? .84 : .95), ey - fh * .25); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(exOf(-1) + fw / 2, ey - fh * .12);
  ctx.quadraticCurveTo(cx, ey - fh * .32, exOf(1) - fw / 2, ey - fh * .12); ctx.stroke();
}

function drawHat(g) {
  const { cx, cy, rx, ry, r } = g;
  const topY = cy - ry;
  if (store.hat === 'party') {
    ctx.save(); ctx.translate(cx + rx * .34, topY + ry * .12); ctx.rotate(.35);
    const pg = ctx.createLinearGradient(-r * .2, 0, r * .2, 0);
    pg.addColorStop(0, '#ff7ab8'); pg.addColorStop(1, '#e0407f');
    ctx.fillStyle = pg;
    ctx.beginPath(); ctx.moveTo(-r * .2, 0); ctx.lineTo(r * .2, 0); ctx.lineTo(0, -r * .5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe066';
    for (let i = 1; i <= 3; i++) { ell((2 - i) * r * .05, -r * .12 * i, r * .025, r * .025); ctx.fill(); }
    ell(0, -r * .52, r * .05, r * .05); ctx.fill();
    ctx.restore();
  } else if (store.hat === 'crown') {
    const w = r * .5, y = topY + ry * .12;
    const cg = ctx.createLinearGradient(0, y - r * .25, 0, y);
    cg.addColorStop(0, '#ffe680'); cg.addColorStop(1, '#f0b000');
    ctx.fillStyle = cg; ctx.strokeStyle = '#c98f00'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx - w / 2, y);
    for (let i = 0; i <= 4; i++) ctx.lineTo(cx - w / 2 + i * w / 4, y - (i % 2 ? r * .12 : r * .24));
    ctx.lineTo(cx + w / 2, y); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff4d6d';
    for (const i of [0, 2, 4]) { ell(cx - w / 2 + i * w / 4, y - r * .24, r * .025, r * .025); ctx.fill(); }
  } else if (store.hat === 'bow') {
    const bx = cx - rx * .45, by = topY + ry * .22;
    ctx.fillStyle = '#ff5c8a';
    ell(bx - r * .09, by, r * .1, r * .065, -.3); ctx.fill();
    ell(bx + r * .09, by, r * .1, r * .065, .3); ctx.fill();
    ctx.fillStyle = '#e03e6c'; ell(bx, by, r * .04, r * .04); ctx.fill();
  }
}

function drawBlanket(g, t) {
  const { cx, cy, rx, ry, r, deskY } = g;
  const a = clamp(P.blanket, 0, 1);
  const top = lerp(deskY + r * .2, cy + ry * .35, a);
  ctx.save();
  ctx.globalAlpha = a;
  const bg = ctx.createLinearGradient(0, top, 0, deskY);
  bg.addColorStop(0, '#5468d8'); bg.addColorStop(1, '#2c347e');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(cx - rx * 1.35, deskY + 2);
  ctx.quadraticCurveTo(cx - rx * 1.3, top + r * .1, cx - rx * .8, top + r * .05);
  for (let i = 0; i < 4; i++) {
    const x0 = cx - rx * .8 + i * rx * .4;
    ctx.quadraticCurveTo(x0 + rx * .2, top - r * .06 + Math.sin(t * .002 + i) * r * .015, x0 + rx * .4, top + r * .04);
  }
  ctx.quadraticCurveTo(cx + rx * 1.3, top + r * .1, cx + rx * 1.35, deskY + 2);
  ctx.closePath(); ctx.fill();
  ctx.clip();
  ctx.fillStyle = 'rgba(220,230,255,.55)';
  for (let i = 0; i < 16; i++) { star(cx + (rnd(i) * 2 - 1) * rx * 1.2, top + rnd(i + 30) * (deskY - top), r * .03, 5, .45); ctx.fill(); }
  ctx.strokeStyle = 'rgba(255,255,255,.2)'; ctx.lineWidth = r * .02;
  ctx.beginPath(); ctx.moveTo(cx - rx * .8, top + r * .09); ctx.lineTo(cx + rx * .8, top + r * .09); ctx.stroke();
  ctx.restore();
}

// ---------------- mood props around Bluey ----------------
function drawProps(g, t) {
  const { cx, cy, rx, ry, r, deskY } = g;
  if (P.laptop > .02) {
    ctx.save(); ctx.globalAlpha = clamp(P.laptop, 0, 1);
    const L = r * .8, x = cx + rx * .5;
    const slide = (1 - P.laptop) * r * .4;
    ctx.translate(slide, 0);
    ctx.fillStyle = '#3b4180';
    ctx.beginPath(); ctx.moveTo(x - L * .12, deskY); ctx.lineTo(x + L * .9, deskY); ctx.lineTo(x + L * .8, deskY - L * .07); ctx.lineTo(x, deskY - L * .07); ctx.closePath(); ctx.fill();
    ctx.save(); ctx.translate(x + L * .48, deskY - L * .4); ctx.rotate(-.14);
    ctx.fillStyle = '#2b3068'; roundRect(-L * .44, -L * .32, L * .88, L * .64, L * .05); ctx.fill();
    ctx.strokeStyle = '#5a62b8'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#121845'; roundRect(-L * .38, -L * .26, L * .76, L * .52, L * .03); ctx.fill();
    glowText('</>', 0, 0, L * .2, '#9fdcff', '#4cc3ff');
    ctx.restore();
    ctx.restore();
  }
  if (P.burst > .05) {
    const bx = cx + rx * .92, by = cy - ry * .92, k = .8 + .2 * Math.sin(t * .01);
    ctx.save(); ctx.strokeStyle = `rgba(255,214,70,${P.burst})`; ctx.lineWidth = r * .05; ctx.lineCap = 'round';
    for (const a of [-1.15, -.6, -.05]) {
      ctx.beginPath();
      ctx.moveTo(bx + Math.cos(a) * r * .12, by + Math.sin(a) * r * .12);
      ctx.lineTo(bx + Math.cos(a) * r * (.12 + .2 * k), by + Math.sin(a) * r * (.12 + .2 * k)); ctx.stroke();
    }
    ctx.restore();
  }
  if (P.question > .05) {
    ctx.save(); ctx.globalAlpha = clamp(P.question, 0, 1);
    glowText('?', cx + rx * 1.12, cy - ry * .82 + Math.sin(t * .004) * r * .04, r * .55, '#8fe9ff', '#36c8ff');
    ctx.restore();
  }
  if (P.apps > .05) {
    ctx.save(); ctx.globalAlpha = clamp(P.apps, 0, 1);
    const s = r * .26, x = cx + rx * 1.32;
    const icons = [
      ['#ff2d2d', ctx2 => { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-s * .14, -s * .18); ctx.lineTo(s * .2, 0); ctx.lineTo(-s * .14, s * .18); ctx.fill(); }],
      [null, ctx2 => { ctx.strokeStyle = '#fff'; ctx.lineWidth = s * .08; roundRect(-s * .26, -s * .26, s * .52, s * .52, s * .15); ctx.stroke(); ell(0, 0, s * .12, s * .12); ctx.stroke(); ctx.fillStyle = '#fff'; ell(s * .17, -s * .17, s * .03, s * .03); ctx.fill(); }],
      ['#111', ctx2 => { ctx.fillStyle = '#e50914'; ctx.font = `900 ${s * .7}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', 0, s * .03); }],
    ];
    icons.forEach(([bg, paint], i) => {
      const y = cy - ry * .95 + i * s * 1.25 + Math.sin(t * .004 + i) * r * .02;
      ctx.save(); ctx.translate(x + (i === 1 ? s * .35 : 0), y);
      if (bg) ctx.fillStyle = bg;
      else { const ig = ctx.createLinearGradient(-s / 2, s / 2, s / 2, -s / 2); ig.addColorStop(0, '#feda75'); ig.addColorStop(.4, '#d62976'); ig.addColorStop(1, '#4f5bd5'); ctx.fillStyle = ig; }
      roundRect(-s / 2, -s / 2, s, s, s * .24); ctx.fill();
      paint(); ctx.restore();
    });
    ctx.strokeStyle = 'rgba(255,214,70,.8)'; ctx.lineWidth = r * .02; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x - s * .9, cy - ry * .6 + i * s * .3); ctx.lineTo(x - s * .65, cy - ry * .66 + i * s * .3); ctx.stroke(); }
    ctx.restore();
  }
}

function drawEffects(g, t) {
  const { cx, cy, rx, ry, r } = g;
  if (P.sp > .05) {
    const spots = [[-1.15, -.75, .14], [1.12, -.85, .16], [-1.3, -.1, .08], [1.3, -.2, .09], [-.9, -1.05, .07], [1.0, -1.1, .07]];
    spots.forEach(([dx, dy, s], i) => {
      ctx.fillStyle = `rgba(255,220,90,${P.sp * (.55 + .45 * Math.sin(t * .006 + i * 2))})`;
      star(cx + dx * rx, cy + dy * ry, r * s * (.85 + .15 * Math.sin(t * .008 + i)), 4, .3); ctx.fill();
    });
  }
  if (P.hearts > .05) {
    for (let i = 0; i < 5; i++) {
      const p = ((t * .0004) + i / 5) % 1;
      ctx.fillStyle = `rgba(255,105,170,${P.hearts * Math.sin(p * Math.PI)})`;
      heart(cx + (rnd(i) - .5) * rx * 1.8, cy - ry * .2 - p * ry * 1.0, r * (.08 + rnd(i + 9) * .06));
    }
  }
  if (P.dz > .05) {
    for (let i = 0; i < 3; i++) {
      const a = t * .004 + i * 2.09;
      ctx.fillStyle = `rgba(255,230,120,${P.dz})`;
      star(cx + Math.cos(a) * rx * .45, cy - ry * 1.05 + Math.sin(a) * ry * .08, r * .06); ctx.fill();
    }
  }
  if (P.zz > .05) {
    for (let i = 0; i < 3; i++) {
      const p = ((t * .0003) + i / 3) % 1;
      ctx.save();
      ctx.globalAlpha = P.zz * Math.sin(p * Math.PI);
      glowText('Z', cx + rx * .75 + p * r * .45, cy - ry * .85 - p * r * .55, r * (.12 + p * .16), '#9fe0ff', '#4cc3ff');
      ctx.restore();
    }
  }
  if (flyBerry) {
    const p = (t - flyBerry) / 700;
    if (p >= 1) flyBerry = null;
    else {
      const x = lerp(W - 60, G.cx, p), y = lerp(H - 50, G.my, p) - Math.sin(p * Math.PI) * H * .25;
      ctx.font = `${r * .22 * (1 - p * .5)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🫐', x, y);
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    }
  }
}

// ---------------- clock, battery, temperature, speech bubble ----------------
function drawHud(t) {
  if (document.documentElement.classList.contains('preview')) { drawBubble(); return; }
  const d = new Date();
  ctx.fillStyle = 'rgba(255,255,255,.45)';
  ctx.font = `600 ${Math.max(14, H * .055)}px system-ui, sans-serif`;
  ctx.textBaseline = 'top';
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  ctx.fillText(time, 16, 12);
  let x = 16 + ctx.measureText(time).width + 14;
  const bh = Math.max(10, H * .03), bw = bh * 2, by = 12 + (H * .055 - bh) / 2;
  if (S.connected && S.bat !== null) {
    const low = S.bat <= 20 && !S.ac;
    const col = low ? `rgba(255,90,90,${.6 + .4 * Math.sin(t * .008)})` : 'rgba(255,255,255,.45)';
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.5;
    roundRect(x, by, bw, bh, 3); ctx.stroke();
    ctx.fillRect(x + bw, by + bh * .3, 2.5, bh * .4);
    ctx.fillRect(x + 2, by + 2, (bw - 4) * clamp(S.bat / 100, 0, 1), bh - 4);
    const label = `${S.bat}%${S.ac ? ' ⚡' : ''}`;
    ctx.font = `${bh * 1.1}px system-ui`; ctx.fillText(label, x + bw + 7, by - bh * .05);
    x += bw + 7 + ctx.measureText(label).width + 12;
  }
  if (S.connected && (S.temp ?? 0) >= 80) {
    ctx.fillStyle = 'rgba(255,140,90,.8)'; ctx.font = `${bh * 1.1}px system-ui`;
    ctx.fillText(`🔥 ${Math.round(S.temp)}°C`, x, by - bh * .05);
  }
  ctx.textBaseline = 'alphabetic';
  drawBubble();
}

function drawBubble() {
  if (!bubble.text || now() >= bubble.until) return;
  const age = now() - bubble.born, left = bubble.until - now();
  const a = Math.min(1, age / 200, left / 300);
  const fs = Math.max(14, H * .05);
  ctx.font = `600 ${fs}px system-ui, sans-serif`;
  const tw = ctx.measureText(bubble.text).width;
  const bw = tw + fs * 1.4, bh = fs * 2;
  // above-left of Bluey's head, tail pointing at it
  const bx = clamp(G.cx - G.rx * .55 - bw, 8, W - bw - 8);
  const by = clamp(G.cy - G.ry * 1.05 - bh * .3, H * .12, H - bh - 8);
  ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(255,255,255,.95)';
  roundRect(bx, by, bw, bh, bh / 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(bx + bw - bh * 1.1, by + bh - 1); ctx.lineTo(bx + bw - bh * .2, by + bh + fs * .7); ctx.lineTo(bx + bw - bh * .5, by + bh - 1); ctx.fill();
  ctx.fillStyle = '#1b1f3b'; ctx.textBaseline = 'middle';
  ctx.fillText(bubble.text, bx + fs * .7, by + bh / 2 + 1);
  ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
}
