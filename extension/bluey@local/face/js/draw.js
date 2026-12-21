'use strict';
// ============ Bluey drawing: body, skins, face, accessories, effects ============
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

const SKINS = {
  blueberry:  { name: 'Blueberry',  emoji: '🫐', c: [228, 78, 56], mix: 1,   top: 'star' },
  strawberry: { name: 'Strawberry', emoji: '🍓', c: [354, 78, 54], mix: .2, top: 'leaves', seeds: true },
  grape:      { name: 'Grape',      emoji: '🍇', c: [284, 52, 46], mix: .22, top: 'stem' },
  orange:     { name: 'Orange',     emoji: '🍊', c: [28, 94, 55],  mix: .2, top: 'leaf', dimples: true },
  kiwi:       { name: 'Kiwi',       emoji: '🥝', c: [88, 55, 45],  mix: .2, top: 'none', fuzz: true },
};
const ACCESSORIES = {
  none: { name: 'None', emoji: '✖️' },
  party: { name: 'Party hat', emoji: '🥳' },
  shades: { name: 'Sunglasses', emoji: '🕶️' },
  bow: { name: 'Bow', emoji: '🎀' },
  crown: { name: 'Crown', emoji: '👑' },
  headphones: { name: 'Headphones', emoji: '🎧' },
  glasses: { name: 'Glasses', emoji: '👓' },
};

// animated parameters, eased towards the current mood
const P = { c: [...SKINS[store.skin]?.c ?? SKINS.blueberry.c] };
KEYS.forEach(k => P[k] = MOODS.calm[k] ?? DEF[k] ?? 0);
const G = { cx: 0, cy: 0, rx: 1, ry: 1, er: 1, ey: 0 };   // last drawn geometry (for touch)
let gx = 0, gy = 0, blink = 0, nextBlink = now() + 3000, jump = 0, flyBerry = null;
let shownSize = 1;

function moodColor(m, t) {
  const skin = SKINS[store.skin] ?? SKINS.blueberry;
  let mc = m === 'dizzy' ? [(t * .12) % 360, 70, 55] : MOODS[m].c;
  if (skin.mix === 1) return mc;
  if (m === 'calm') return skin.c;
  const k = m === 'dizzy' ? .6 : skin.mix;
  const dh = ((mc[0] - skin.c[0] + 540) % 360) - 180;
  return [(skin.c[0] + clamp(dh * k, -12, 12) + 360) % 360, lerp(skin.c[1], mc[1], k), lerp(skin.c[2], mc[2], k)];
}

function hsl(c, a = 1, dl = 0) {
  return `hsla(${c[0].toFixed(1)},${c[1].toFixed(1)}%,${clamp(c[2] + dl, 0, 100).toFixed(1)}%,${a})`;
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
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
// deterministic pseudo-random for seeds/dimples
function rnd(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

function draw(t, blinkLid, nightLid) {
  ctx.clearRect(0, 0, W, H);
  const c = P.c;
  const skin = SKINS[store.skin] ?? SKINS.blueberry;
  const night = nightLevel();

  // night sky
  if (night > 0) {
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(255,255,255,${(.15 + .35 * rnd(i + 3)) * (.6 + .4 * Math.sin(t * .001 + i))})`;
      ctx.fillRect(rnd(i) * W, rnd(i + 99) * H * .6, 1.6, 1.6);
    }
  }

  // body geometry (grows a little with every berry fed)
  shownSize = lerp(shownSize, 1 + Math.min(.1, store.fed * .005), .02);
  const breathe = (1 + Math.sin(t * .002) * .008) * shownSize;
  const hop = Math.abs(Math.sin(t * .009)) * P.bo * H * .03 + Math.sin(jump * Math.PI) * H * .05;
  const wob = P.dz * Math.sin(t * .015) * .04;
  const cx = W / 2, cy = H * .87 - hop;
  const rx = Math.min(W * .47, H * 1.05) * breathe * (1 + .04 * P.puff);
  const ry = H * .74 * breathe;

  const g = ctx.createRadialGradient(cx, cy - ry * .4, ry * .2, cx, cy - ry * .4, Math.max(W, H) * .8);
  g.addColorStop(0, hsl(c, .28)); g.addColorStop(1, 'rgba(7,9,26,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(wob); ctx.translate(-cx, -cy);

  // body
  const bg = ctx.createRadialGradient(cx - rx * .3, cy - ry * .75, ry * .05, cx, cy - ry * .2, ry * 1.1);
  bg.addColorStop(0, hsl(c, 1, 14)); bg.addColorStop(.6, hsl(c, 1, 0)); bg.addColorStop(1, hsl(c, 1, -14));
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();

  // skin texture
  ctx.save();
  ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.clip();
  if (skin.seeds) {
    ctx.fillStyle = 'rgba(255,230,140,.8)';
    for (let i = 0; i < 70; i++) {
      const sx = cx + (rnd(i) * 2 - 1) * rx, sy = cy - ry + rnd(i + 50) * ry * 1.2;
      if (Math.hypot(sx - cx, sy - (cy - ry * .42)) < rx * .55 && sy < cy - ry * .1) continue;   // keep face clear
      ctx.beginPath(); ctx.ellipse(sx, sy, rx * .006, rx * .011, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (skin.dimples || skin.fuzz) {
    ctx.fillStyle = skin.fuzz ? 'rgba(60,40,20,.25)' : 'rgba(0,0,0,.08)';
    for (let i = 0; i < 160; i++) {
      const sx = cx + (rnd(i) * 2 - 1) * rx, sy = cy - ry + rnd(i + 70) * ry * 1.3;
      ctx.beginPath(); ctx.arc(sx, sy, rx * (skin.fuzz ? .003 : .005), 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
  ctx.lineWidth = 3; ctx.strokeStyle = hsl(c, .6, 20);
  ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();

  // top: calyx / leaves / stem
  const topY = cy - ry;
  if (skin.top === 'star') { ctx.fillStyle = hsl(c, 1, -22); star(cx, cy - ry * .87, ry * .085); ctx.fill(); }
  else if (skin.top === 'leaves') {
    ctx.fillStyle = '#3fa34d';
    for (let i = -3; i <= 3; i++) {
      ctx.save(); ctx.translate(cx + i * rx * .045, topY + ry * .02); ctx.rotate(i * .35);
      ctx.beginPath(); ctx.ellipse(0, 0, rx * .03, ry * .09, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
  } else if (skin.top === 'stem' || skin.top === 'leaf') {
    ctx.strokeStyle = '#6b4a2b'; ctx.lineWidth = rx * .02; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, topY + ry * .03); ctx.quadraticCurveTo(cx + rx * .02, topY - ry * .02, cx + rx * .01, topY - ry * .06); ctx.stroke();
    ctx.fillStyle = '#4caf50';
    ctx.save(); ctx.translate(cx + rx * .06, topY - ry * .02); ctx.rotate(-.5);
    ctx.beginPath(); ctx.ellipse(0, 0, rx * .06, ry * .035, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }

  // eyes
  const er = Math.min(rx * .19, ry * .25);
  const ey = cy - ry * .42 + gy * ry * .03;
  Object.assign(G, { cx, cy, rx, ry, er, ey });
  const lid = clamp(P.lid + blinkLid + (P.se > .5 ? 0 : nightLid), 0, 1);
  const eyeX = s => cx + s * rx * .3 + gx * rx * .04;
  for (const s of [-1, 1]) {
    const ex = eyeX(s);
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
    const pr = er * .5 * P.ps;
    const maxOff = er - pr - er * .07;
    let px = gx * maxOff, py = gy * maxOff;
    if (P.dz > .05) {
      const a = t * .012 * s;
      px = lerp(px, Math.cos(a) * maxOff * .7, P.dz); py = lerp(py, Math.sin(a) * maxOff * .7, P.dz);
    }
    const ox = ex + px, oy = ey + py;
    ctx.fillStyle = '#0b1030';
    ctx.beginPath(); ctx.arc(ox, oy, pr, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    if (P.sp > .3) { star(ox - pr * .3, oy - pr * .3, pr * .45, 4, .35); ctx.fill(); }
    else if (P.hearts > .5) { ctx.fillStyle = '#ff6fae'; heart(ox, oy - pr * .5, pr); ctx.fillStyle = '#fff'; }
    else { ctx.beginPath(); ctx.arc(ox - pr * .35, oy - pr * .35, pr * .33, 0, Math.PI * 2); ctx.fill(); }
    ctx.beginPath(); ctx.arc(ox + pr * .32, oy + pr * .32, pr * .14, 0, Math.PI * 2); ctx.fill();

    ctx.save();
    ctx.beginPath(); ctx.arc(ex, ey, er + 1, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = hsl(c, 1, 4);
    if (lid > .01) {
      const ly = ey - er + 2 * er * lid;
      ctx.fillRect(ex - er - 2, ey - er - 2, er * 2 + 4, ly - (ey - er) + 2);
      ctx.strokeStyle = hsl(c, 1, -25); ctx.lineWidth = er * .08;
      ctx.beginPath(); ctx.moveTo(ex - er, ly); ctx.lineTo(ex + er, ly); ctx.stroke();
    }
    if (P.se > .01) {
      ctx.beginPath(); ctx.arc(ex, ey + er * 2.6 - P.se * er * 1.3, er * 1.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    ctx.lineWidth = 2; ctx.strokeStyle = hsl(c, .5, -30);
    ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.stroke();

    const by = ey - er * 1.32 - P.br * er * .28 - (s === 1 ? P.ba * er * .3 : 0);
    const inX = ex - s * er * .55, outX = ex + s * er * .55;
    ctx.strokeStyle = hsl(c, 1, -30); ctx.lineWidth = er * .15; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(inX, by - P.bt * er * .3);
    ctx.quadraticCurveTo(ex, by - er * .12, outX, by + P.bt * er * .3);
    ctx.stroke();

    if (P.bl > .02) {
      ctx.fillStyle = `hsla(340,90%,72%,${P.bl * .55})`;
      ctx.beginPath(); ctx.ellipse(cx + s * rx * .5, ey + er * 1.05, er * .42, er * .22, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  // sweat drop
  if (P.sweat > .05) {
    const sp = (t * .0006) % 1;
    const sx = cx + rx * .52, sy = ey - er * 1.1 + sp * er * 1.2;
    ctx.fillStyle = `rgba(160,220,255,${P.sweat * (1 - sp * .7)})`;
    ctx.beginPath(); ctx.arc(sx, sy, er * .14, 0, Math.PI); ctx.lineTo(sx, sy - er * .35); ctx.closePath(); ctx.fill();
  }
  if (P.tear > .05) {
    const tp = (t * .0004) % 1;
    const tx = eyeX(-1) - er * .7, ty = ey + er * .6 + tp * er * 1.6;
    ctx.fillStyle = `rgba(150,210,255,${P.tear * (1 - tp)})`;
    ctx.beginPath(); ctx.arc(tx, ty, er * .12, 0, Math.PI); ctx.lineTo(tx, ty - er * .3); ctx.closePath(); ctx.fill();
  }

  // mouth
  const mx = cx + gx * rx * .03, my = ey + er * 1.55, w = er * .5;
  const op = P.op * (P.chew > .05 ? (1 - P.chew) + P.chew * (.5 + .5 * Math.sin(t * .025)) : 1);
  ctx.fillStyle = '#0b1030'; ctx.strokeStyle = '#0b1030';
  ctx.lineWidth = er * .12; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (P.o < .95) {
    ctx.globalAlpha = 1 - P.o;
    const top = my + P.sm * w * .9;
    ctx.beginPath(); ctx.moveTo(mx - w, my);
    ctx.quadraticCurveTo(mx, top, mx + w, my);
    if (op > .02) {
      ctx.quadraticCurveTo(mx, top + op * w * 1.2 * (P.sm < -.05 ? -1 : 1), mx - w, my);
      ctx.closePath(); ctx.fill();
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (P.o > .02) {
    ctx.beginPath(); ctx.ellipse(mx, my + er * .05, er * .14 * P.o, er * .17 * P.o, 0, 0, Math.PI * 2); ctx.fill();
  }

  drawAccessory(t, cx, cy, rx, ry, er, ey, eyeX);
  ctx.restore();

  drawEffects(t, cx, cy, rx, ry, er);
}

function drawAccessory(t, cx, cy, rx, ry, er, ey, eyeX) {
  let acc = store.acc;
  if (acc === 'none' && isNoon() && ['calm', 'focused', 'happy', 'excited'].includes(mood)) acc = 'shades';
  const topY = cy - ry;
  if (acc === 'party') {
    const hx = cx + rx * .2, hy = topY + ry * .09;
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(.25);
    ctx.fillStyle = '#ff5fa2';
    ctx.beginPath(); ctx.moveTo(-er * .7, 0); ctx.lineTo(er * .7, 0); ctx.lineTo(0, -er * 1.25); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe066';
    for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.arc((2 - i) * er * .18, -er * .3 * i, er * .08, 0, Math.PI * 2); ctx.fill(); }
    ctx.beginPath(); ctx.arc(0, -er * 1.3, er * .15, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } else if (acc === 'crown') {
    const w = er * 1.3, y = topY + ry * .14;
    ctx.fillStyle = '#ffd43b'; ctx.strokeStyle = '#e0a800'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx - w / 2, y);
    for (let i = 0; i <= 4; i++) ctx.lineTo(cx - w / 2 + i * w / 4, y - (i % 2 ? er * .35 : er * .7));
    ctx.lineTo(cx + w / 2, y); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff4d6d';
    for (const i of [0, 2, 4]) { ctx.beginPath(); ctx.arc(cx - w / 2 + i * w / 4, y - er * .7, er * .08, 0, Math.PI * 2); ctx.fill(); }
  } else if (acc === 'bow') {
    const bx = cx - rx * .42, by = topY + ry * .2;
    ctx.fillStyle = '#ff5c8a';
    ctx.beginPath(); ctx.ellipse(bx - er * .35, by, er * .38, er * .25, -.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(bx + er * .35, by, er * .38, er * .25, .3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e03e6c'; ctx.beginPath(); ctx.arc(bx, by, er * .14, 0, Math.PI * 2); ctx.fill();
  } else if (acc === 'headphones') {
    ctx.strokeStyle = '#2b2d42'; ctx.lineWidth = er * .22; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.ellipse(cx, ey + er * .2, rx * .74, ry * .62, 0, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    ctx.fillStyle = '#ef476f';
    for (const s of [-1, 1]) { roundRect(cx + s * rx * .74 - er * .3, ey - er * .1, er * .6, er * 1.1, er * .25); ctx.fill(); }
  } else if (acc === 'shades' || acc === 'glasses') {
    const shades = acc === 'shades';
    ctx.lineWidth = er * .12; ctx.strokeStyle = shades ? '#111' : '#3a3a3a';
    for (const s of [-1, 1]) {
      const ex = eyeX(s);
      ctx.fillStyle = shades ? 'rgba(10,10,20,.92)' : 'rgba(200,230,255,.12)';
      if (shades) { roundRect(ex - er * 1.1, ey - er * .75, er * 2.2, er * 1.5, er * .5); }
      else { ctx.beginPath(); ctx.arc(ex, ey, er * 1.15, 0, Math.PI * 2); }
      ctx.fill(); ctx.stroke();
      if (shades) { ctx.fillStyle = 'rgba(255,255,255,.25)'; roundRect(ex - er * .8, ey - er * .55, er * .5, er * .2, er * .1); ctx.fill(); }
    }
    ctx.beginPath(); ctx.moveTo(eyeX(-1) + er * 1.1, ey - er * .2); ctx.lineTo(eyeX(1) - er * 1.1, ey - er * .2); ctx.stroke();
  }
}

function drawEffects(t, cx, cy, rx, ry, er) {
  if (P.sp > .05) {
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + t * .0005;
      const sx = cx + Math.cos(a) * rx * .95, sy = cy - ry * .45 + Math.sin(a) * ry * .55;
      ctx.fillStyle = `rgba(255,240,180,${P.sp * (.5 + .5 * Math.sin(t * .006 + i * 2))})`;
      star(sx, sy, er * .16, 4, .3); ctx.fill();
    }
  }
  if (P.hearts > .05) {
    for (let i = 0; i < 5; i++) {
      const p = ((t * .0004) + i / 5) % 1;
      ctx.fillStyle = `rgba(255,105,170,${P.hearts * Math.sin(p * Math.PI)})`;
      heart(cx + (rnd(i) - .5) * rx * 1.4, cy - ry * .2 - p * ry * .7, er * (.25 + rnd(i + 9) * .2));
    }
  }
  if (P.dz > .05) {
    for (let i = 0; i < 3; i++) {
      const a = t * .004 + i * 2.09;
      ctx.fillStyle = `rgba(255,230,120,${P.dz})`;
      star(cx + Math.cos(a) * rx * .35, cy - ry * .98 + Math.sin(a) * ry * .06, er * .2); ctx.fill();
    }
  }
  if (P.zz > .05) {
    for (let i = 0; i < 3; i++) {
      const p = ((t * .0003) + i / 3) % 1;
      ctx.fillStyle = `rgba(200,215,255,${P.zz * Math.sin(p * Math.PI)})`;
      ctx.font = `bold ${er * (.35 + p * .5)}px system-ui, sans-serif`;
      ctx.fillText('z', cx + rx * .45 + p * er * 1.2, cy - ry * .75 - p * er * 2.2);
    }
  }
  // berry flying into the mouth
  if (flyBerry) {
    const p = (t - flyBerry) / 700;
    if (p >= 1) flyBerry = null;
    else {
      const sx = W - 60, sy = H - 50, ex = cx, ey2 = G.ey + er * 1.55;
      const x = lerp(sx, ex, p), y = lerp(sy, ey2, p) - Math.sin(p * Math.PI) * H * .25;
      ctx.font = `${er * .7 * (1 - p * .5)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🫐', x, y);
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    }
  }
  drawHud(t, er);
}

// clock, battery, temperature, speech bubble
function drawHud(t, er) {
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
    ctx.font = `${bh * 1.1}px system-ui`; ctx.fillText(`${S.bat}%${S.ac ? ' ⚡' : ''}`, x + bw + 7, by - bh * .05);
    x += bw + 7 + ctx.measureText(`${S.bat}%${S.ac ? ' ⚡' : ''}`).width + 12;
  }
  if (S.connected && (S.temp ?? 0) >= 80) {
    ctx.fillStyle = 'rgba(255,140,90,.8)'; ctx.font = `${bh * 1.1}px system-ui`;
    ctx.fillText(`🔥 ${Math.round(S.temp)}°C`, x, by - bh * .05);
  }
  ctx.textBaseline = 'alphabetic';
  drawBubble();
}

function drawBubble() {
  if (bubble.text && now() < bubble.until) {
    const age = now() - bubble.born, left = bubble.until - now();
    const a = Math.min(1, age / 200, left / 300);
    const fs = Math.max(14, H * .05);
    ctx.font = `600 ${fs}px system-ui, sans-serif`;
    const tw = ctx.measureText(bubble.text).width;
    const bw2 = tw + fs * 1.4, bh2 = fs * 2;
    const bx = clamp(G.cx + G.rx * .25, 8, W - bw2 - 8), byy = Math.max(8, G.cy - G.ry - bh2 * .2 + H * .12);
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    roundRect(bx, byy, bw2, bh2, bh2 / 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(bx + bh2 * .6, byy + bh2 - 1); ctx.lineTo(bx + bh2 * .3, byy + bh2 + fs * .6); ctx.lineTo(bx + bh2 * 1.1, byy + bh2 - 1); ctx.fill();
    ctx.fillStyle = '#1b1f3b'; ctx.textBaseline = 'middle';
    ctx.fillText(bubble.text, bx + fs * .7, byy + bh2 / 2 + 1);
    ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
  }
}
