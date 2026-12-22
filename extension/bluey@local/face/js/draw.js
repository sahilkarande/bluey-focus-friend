'use strict';
// ============ Bluey drawing: a soft plush desk companion ============
//
// 2.5D rig in plain Canvas 2D: the body is a rounded bean; face, arms and legs sit at angles around
// the vertical axis and are projected with the yaw (front / three-quarter / side / back). Fur is a
// strand texture plus fuzzy strands along every silhouette. Everything is driven by eased pose values.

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

// fur: [h, s, l] for the body and the face patch
const FURS = {
  cream: { name: 'Cream', fur: [33, 44, 80], face: [26, 62, 87] },
  snow:  { name: 'Snow',  fur: [38, 24, 90], face: [22, 55, 90] },
  honey: { name: 'Honey', fur: [34, 55, 69], face: [28, 66, 86] },
  cocoa: { name: 'Cocoa', fur: [24, 28, 50], face: [27, 50, 80] },
  mist:  { name: 'Mist',  fur: [215, 12, 74], face: [24, 50, 87] },
  peach: { name: 'Peach', fur: [16, 52, 81], face: [26, 66, 89] },
};
const OUTFITS = { none: { name: 'None' }, scarf: { name: 'Scarf' }, bandana: { name: 'Bandana' }, bowtie: { name: 'Bow tie' } };
const HATS = { none: { name: 'None' }, beanie: { name: 'Beanie' }, bow: { name: 'Bow' }, flower: { name: 'Flower' }, party: { name: 'Party hat' } };
const EYEWEAR = { none: { name: 'None' }, glasses: { name: 'Glasses' }, shades: { name: 'Sunglasses' } };
const BGS = {
  studio: { name: 'Studio',    top: '#6b5853', bot: '#3d3130', ink: '#f4ebe2' },
  desk:   { name: 'Desk lamp', top: '#4a3b36', bot: '#241c1b', ink: '#f4e6d6', lamp: true },
  linen:  { name: 'Linen',     top: '#efe7dc', bot: '#d6c8b8', ink: '#4b3e36' },
  sage:   { name: 'Sage',      top: '#a7b39e', bot: '#76836f', ink: '#f6f3ec' },
  night:  { name: 'Night',     top: '#2b2d47', bot: '#141628', ink: '#e7e7f6', moon: true },
};

// expression values, eased towards the current mood
const P = {};
KEYS.forEach(k => P[k] = MOODS.calm[k] ?? DEF[k] ?? 0);
const G = { cx: 0, cy: 0, rx: 1, ry: 1, headY: 0, mx: 0, my: 0, hx: 0, top: 0 };   // last drawn geometry (touch, feeding)
const HUD = { clock: { x: 0, y: 0, w: 0, h: 0 } };
let blink = 0, nextBlink = now() + 3000, flyTreat = null;

// ---------------- small helpers ----------------
function hsl(c, a = 1, dl = 0, ds = 0) {
  return `hsla(${c[0]},${clamp(c[1] + ds, 0, 100)}%,${clamp(c[2] + dl, 0, 100)}%,${a})`;
}
function ell(x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(.1, rx), Math.max(.1, ry), rot, 0, Math.PI * 2); }
function rnd(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function roundRect(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function heartPath(x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * .3);
  ctx.bezierCurveTo(x, y, x - s * .5, y, x - s * .5, y + s * .3);
  ctx.bezierCurveTo(x - s * .5, y + s * .6, x, y + s * .8, x, y + s);
  ctx.bezierCurveTo(x, y + s * .8, x + s * .5, y + s * .6, x + s * .5, y + s * .3);
  ctx.bezierCurveTo(x + s * .5, y, x, y, x, y + s * .3);
}
function pathPts(pts) {
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}
function ellPts(cx, cy, rx, ry, rot = 0, n = 36) {
  const pts = [], cr = Math.cos(rot), sr = Math.sin(rot);
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    pts.push([cx + x * cr - y * sr, cy + x * sr + y * cr]);
  }
  return pts;
}

// the body: a soft bean. asym > 0 makes the left side taller (used when lying down).
const BODY_SEGS = [
  [[0, -1], [.6, -1], [1, -.8], [1, -.47]],
  [[1, -.47], [1, -.12], [.9, 0], [.58, 0]],
  [[.58, 0], [.2, .025], [-.2, .025], [-.58, 0]],
  [[-.58, 0], [-.9, 0], [-1, -.12], [-1, -.47]],
  [[-1, -.47], [-1, -.8], [-.6, -1], [0, -1]],
];
function bodyPts(bw, bh, base, asym, n = 16) {
  const pts = [];
  for (const [a, b, c, d] of BODY_SEGS) for (let i = 0; i < n; i++) {
    const t = i / n, u = 1 - t;
    const x = u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0];
    const y = u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1];
    pts.push([x * bw, base + y * bh * (1 - asym * x * .22)]);
  }
  return pts;
}

// fur texture tile (made once)
let furTile = null;
function makeFurTile() {
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const g = c.getContext('2d'); g.lineCap = 'round';
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 96, y = Math.random() * 96, a = Math.PI / 2 + (Math.random() - .5) * 1.6, l = 1.5 + Math.random() * 3.5;
    g.strokeStyle = Math.random() < .5 ? 'rgba(255,255,255,.13)' : 'rgba(70,40,20,.08)';
    g.lineWidth = .7 + Math.random() * .7;
    for (const ox of [-96, 0, 96]) for (const oy of [-96, 0, 96]) {
      g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke();
    }
  }
  return ctx.createPattern(c, 'repeat');
}

// fuzzy strands along a closed outline (outward by default)
function strands(pts, col, len, seed = 0, inward = false, alpha = 1) {
  const n = pts.length;
  ctx.lineCap = 'round';
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
      let tx = b[0] - a[0], ty = b[1] - a[1];
      const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      let nx = ty, ny = -tx;
      if (inward) { nx = -nx; ny = -ny; }
      for (let k = 0; k < 3; k++) {
        const r1 = rnd(seed + i * 3.1 + k * 17 + pass * 5), r2 = rnd(seed + i * 7.7 + k * 3 + pass);
        const l = len * (.25 + r1 * r1 * .9) * (pass ? .75 : 1);
        const off = (rnd(seed + i * 1.3 + k * 9.1 + pass * 2) - .5) * tl;
        const bx = p[0] + tx * off - nx * l * .5, by = p[1] + ty * off - ny * l * .5;
        const j = (r2 - .5) * 1.1;
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + (nx + tx * j) * l * 1.4, by + (ny + ty * j) * l * 1.4);
      }
    }
    ctx.strokeStyle = pass ? hsl(col, .5 * alpha, -5) : hsl(col, .75 * alpha, -11);
    ctx.lineWidth = pass ? len * .35 : len * .5;
    ctx.stroke();
  }
}

// a furry shape: soft gradient + strand texture + fuzzy edge
function furShape(pts, col, lx, ly, R, fuzz, seed) {
  pathPts(pts);
  const g = ctx.createRadialGradient(lx, ly, R * .05, lx, ly, R);
  g.addColorStop(0, hsl(col, 1, 7)); g.addColorStop(.55, hsl(col, 1, 1)); g.addColorStop(1, hsl(col, 1, -14));
  ctx.fillStyle = g; ctx.fill();
  furTile ??= makeFurTile();
  ctx.fillStyle = furTile; ctx.fill();
  if (fuzz > 0) {
    strands(pts, col, fuzz, seed);
  }
}

// ---------------- the rig ----------------
function rig(t) {
  const st = stage(), h = st.h, tt = t / 1000;
  const th = pet.yaw, s = Math.sin(th), c = Math.cos(th);
  const sit = pose.sit, lie = pose.lie, walk = pose.walk;
  const breath = 1 + .014 * Math.sin(tt * 2.2);
  const sq = jump > 0 ? Math.cos((1 - jump) * Math.PI * 2) * .07 : 0;
  let hopY = jump > 0 ? Math.sin((1 - jump) * Math.PI) * h * .13 : 0;
  hopY += Math.abs(Math.sin(tt * 6)) * h * .035 * pose.dance + Math.abs(Math.sin(pose.phase)) * h * .022 * walk;
  const bw = h * .37 * (1 + .07 * sit + .3 * lie) * (1 + sq) * (1 - .08 * Math.abs(s) * (1 - lie));
  const bh = h * (.84 - .07 * sit - .38 * lie) * breath * (1 - sq) * (1 + .08 * pose.stretch);
  const legL = h * .11 * (1 - sit) * (1 - lie);
  const base = -legL;
  const lean = pose.lean + walk * .06 * Math.sign(s) + Math.sin(tt * 3.2) * .05 * pose.sway;
  const fc = Math.max(0, c);
  const face = {
    x: lerp(s * bw * .66, -bw * .42, lie) + pet.gx * h * .014,
    y: lerp(base - bh * .67, base - bh * .6, lie) + pet.gy * h * .01,
    w: h * .235 * (.32 + .68 * fc), h: h * .16,
    a: clamp((c + .3) * 3, 0, 1),
    tilt: P.tilt + pose.tilt + pet.gx * .04 * fc,
  };
  const head = {
    x: lerp(s * bw * .14, face.x * .9, lie),
    top: lerp(base - bh, base - bh * 1.15, lie),
    earY: lerp(base - bh * .64, base - bh * .72, lie),
    earDX: lerp(bw * .99, h * .26, lie),
  };
  return { h, st, tt, th, s, c, sit, lie, walk, bw, bh, legL, base, lean, hopY, face, head,
           body: bodyPts(bw, bh, base, lie) };
}

// ---------------- main draw ----------------
function draw(t, blinkLid, nightLid) {
  const bg = BGS[store.bg] ?? BGS.studio;
  drawRoom(t, bg);
  const R = rig(t);
  drawShadow(R);
  drawPet(R, t, blinkLid, nightLid);
  drawBall(R);
  drawFx(R, t);
  const n = nightLevel();
  if (n && store.bg !== 'night') { ctx.fillStyle = `rgba(12,10,30,${n * .12})`; ctx.fillRect(0, 0, W, H); }
  drawHud(t, bg);
  drawBubble(R, t);
  drawTreat(t);
}

function drawRoom(t, bg) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, bg.top); g.addColorStop(1, bg.bot);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // soft spotlight around the pet + a gentle floor sweep
  const st = stage();
  const sp = ctx.createRadialGradient(W * .5, st.floor - st.h * .4, 10, W * .5, st.floor - st.h * .4, W * .6);
  sp.addColorStop(0, 'rgba(255,240,225,.10)'); sp.addColorStop(1, 'rgba(255,240,225,0)');
  ctx.fillStyle = sp; ctx.fillRect(0, 0, W, H);
  const fl = ctx.createLinearGradient(0, st.floor - st.h * .15, 0, H);
  fl.addColorStop(0, 'rgba(0,0,0,0)'); fl.addColorStop(.35, 'rgba(255,235,215,.05)'); fl.addColorStop(1, 'rgba(0,0,0,.18)');
  ctx.fillStyle = fl; ctx.fillRect(0, st.floor - st.h * .15, W, H);
  if (bg.lamp) {
    const lg = ctx.createRadialGradient(W * .08, H * .1, 4, W * .08, H * .1, H * .9);
    lg.addColorStop(0, 'rgba(255,200,130,.30)'); lg.addColorStop(1, 'rgba(255,200,130,0)');
    ctx.fillStyle = lg; ctx.fillRect(0, 0, W, H);
    // a little plant at the edge
    ctx.save(); ctx.translate(W * .04, st.floor);
    ctx.fillStyle = '#5a4438'; roundRect(-H * .05, -H * .1, H * .1, H * .1, H * .015); ctx.fill();
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i - 3) * .32, l = H * (.12 + rnd(i) * .08);
      ctx.fillStyle = `hsla(${95 + i * 4},22%,${28 + rnd(i + 9) * 10}%,.85)`;
      ell(Math.cos(a) * l * .4, -H * .1 + Math.sin(a) * l * .4, l * .35, l * .14, a); ctx.fill();
    }
    ctx.restore();
  }
  if (bg.moon) {
    ctx.fillStyle = 'rgba(245,235,205,.85)'; ell(W * .88, H * .16, H * .05, H * .05); ctx.fill();
    ctx.fillStyle = bg.top; ell(W * .88 + H * .022, H * .16 - H * .012, H * .045, H * .045); ctx.fill();
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = `rgba(255,255,255,${.25 + .25 * Math.sin(t / 900 + i * 2)})`;
      ell(rnd(i) * W, rnd(i + 40) * H * .45, 1.2, 1.2); ctx.fill();
    }
  }
}

function drawShadow(R) {
  const x = pet.x, y = R.st.floor, rx = R.bw * (1.15 + .25 * R.lie), k = 1 - clamp(R.hopY / (R.h * .2), 0, .6);
  const g = ctx.createRadialGradient(x, y, 1, x, y, rx);
  g.addColorStop(0, `rgba(20,10,5,${.38 * k})`); g.addColorStop(1, 'rgba(20,10,5,0)');
  ctx.save(); ctx.translate(x, y); ctx.scale(1, .16); ctx.translate(-x, -y);
  ctx.fillStyle = g; ell(x, y, rx, rx); ctx.fill();
  ctx.restore();
}

function drawPet(R, t, blinkLid, nightLid) {
  const { h, bw, bh, base, legL, s, c, th, sit, lie, walk, tt, face, head } = R;
  const fur = (FURS[store.fur] ?? FURS.cream).fur;
  ctx.save();
  ctx.translate(pet.x, R.st.floor - R.hopY);
  ctx.rotate(R.lean);
  const lx = -bw * .35 + face.x * .3, ly = base - bh * .8;         // key light from upper left

  // ---- arms ----
  const arms = [-1, 1].map(i => {
    const phi = i * Math.PI / 2;
    const o = Math.sin(th + phi);
    let depth = Math.cos(th + phi);
    let ax = o * bw * .93, ay = base - bh * .45;
    ax = lerp(ax, face.x + i * h * .12, lie); ay = lerp(ay, base - bh * .1, lie);
    ax *= 1 - .45 * pose.fwd; ay += pose.fwd * h * .05 + Math.sin(tt * 15 + i * 2) * h * .008 * pose.laptop;
    depth = lerp(lerp(depth, 1, lie), 1, pose.fwd);
    let raise = i > 0 ? pose.armR : pose.armL;
    if (i > 0) raise += pose.wave * Math.sin(tt * 9) * .38;
    raise += Math.sin(pose.phase + (i > 0 ? 0 : Math.PI)) * .3 * walk;
    const sg = Math.abs(o) > .15 ? Math.sign(o) : i;
    const ang = sg * (.24 * Math.abs(o) + raise * (1 - lie) * (1 - .7 * pose.fwd)) + sg * .25 * lie;
    const len = h * .23 * (1 - .4 * pose.fwd) * (1 - .45 * lie), r = h * .072;
    const ex = ax + Math.sin(ang) * len, ey = ay + Math.cos(ang) * len;
    return { i, depth, ax, ay, ex, ey, len, r };
  });
  const drawArm = (a, front) => {
    const cx = (a.ax + a.ex) / 2, cy = (a.ay + a.ey) / 2, rot = Math.atan2(a.ey - a.ay, a.ex - a.ax);
    if (front) { ctx.fillStyle = 'rgba(60,30,15,.13)'; ell(cx + a.r * .2, cy + a.r * .3, a.len / 2 + a.r * .6, a.r, rot); ctx.fill(); }
    furShape(ellPts(cx, cy, a.len / 2 + a.r * .65, a.r, rot, 30), fur, cx - a.r * .5, cy - a.r * .8, a.len, h * .012, a.i * 50);
  };

  // ---- legs ----
  const legs = [-1, 1].map(i => {
    const phi = i * .62, lo = Math.sin(th + phi), ld = Math.cos(th + phi);
    const ph = pose.phase + (i > 0 ? 0 : Math.PI);
    const lift = Math.max(0, Math.sin(ph)) * h * .05 * walk;
    const fwd = Math.cos(ph) * h * .06 * walk * s;
    const ry0 = legL * .5 + h * .05;
    const stand = { x: lo * bw * .58 + fwd, y: -ry0 - lift, rx: h * .085, ry: ry0 };
    const sat = { x: (i * .5 * c + s * .22) * bw, y: -h * .08, rx: h * .1, ry: h * .09 };
    return { i, depth: ld, x: lerp(stand.x, sat.x, sit), y: lerp(stand.y, sat.y, sit),
             rx: lerp(stand.rx, sat.rx, sit), ry: lerp(stand.ry, sat.ry, sit) };
  }).sort((a, b) => a.depth - b.depth);
  const drawLeg = L => furShape(ellPts(L.x, L.y, L.rx, L.ry, 0, 30), fur, L.x - L.rx * .4, L.y - L.ry * .6, L.ry * 1.8, h * .011, L.i * 80 + 7);

  // back layer
  for (const a of arms) if (a.depth < -.2) drawArm(a, false);
  if (lie < .9 && sit < .5) { ctx.globalAlpha = 1 - lie; legs.forEach(drawLeg); ctx.globalAlpha = 1; }
  if (pose.hp > .02) drawHeadphones(R, false);

  // body
  furShape(R.body, fur, lx, ly, bh * 1.15, h * .016, 3);
  // soft belly shading
  pathPts(R.body);
  const ao = ctx.createLinearGradient(0, base - bh * .35, 0, base + 2);
  ao.addColorStop(0, 'rgba(60,30,10,0)'); ao.addColorStop(1, 'rgba(60,30,10,.16)');
  ctx.fillStyle = ao; ctx.fill();

  drawOutfit(R);
  if (face.a > 0) drawFace(R, t, blinkLid, nightLid);
  if (pose.blanket > .02) drawBlanket(R);
  if (sit >= .5) legs.forEach(drawLeg);
  for (const a of arms) if (a.depth >= -.2) drawArm(a, true);
  if (pose.hp > .02) drawHeadphones(R, true);
  drawHat(R);
  if (pose.laptop > .02) drawLaptop(R, t);
  ctx.restore();

  // geometry for touch & feeding (screen space, ignoring the small lean)
  const fy = R.st.floor - R.hopY;
  G.cx = pet.x + (lie ? -bw * .1 * lie : 0); G.cy = fy + base - bh * .5;
  G.rx = bw * 1.15; G.ry = bh * .5 + legL + h * .05;
  G.headY = fy + face.y + face.h; G.top = fy + head.top; G.hx = pet.x + head.x;
  G.mx = pet.x + face.x; G.my = fy + face.y + face.h * .4;
}

// ---------------- face ----------------
function drawFace(R, t, blinkLid, nightLid) {
  const { h, face: f, s, c, tt } = R;
  const furC = (FURS[store.fur] ?? FURS.cream);
  ctx.save();
  pathPts(R.body); ctx.clip();
  ctx.translate(f.x, f.y); ctx.rotate(f.tilt);
  ctx.globalAlpha = f.a;
  // hood rim shadow, then the smooth face patch
  ctx.fillStyle = hsl(furC.fur, .3, -20); ell(0, -f.h * .04, f.w * 1.05, f.h * 1.07); ctx.fill();
  const fg = ctx.createRadialGradient(-f.w * .2, -f.h * .25, 2, 0, 0, f.w * 1.1);
  fg.addColorStop(0, hsl(furC.face, 1, 4)); fg.addColorStop(1, hsl(furC.face, 1, -5));
  ctx.fillStyle = fg; ell(0, 0, f.w, f.h); ctx.fill();
  const sh = ctx.createLinearGradient(0, -f.h, 0, -f.h * .2);
  sh.addColorStop(0, 'rgba(90,50,30,.22)'); sh.addColorStop(1, 'rgba(90,50,30,0)');
  ctx.fillStyle = sh; ell(0, 0, f.w, f.h); ctx.fill();
  strands(ellPts(0, 0, f.w * 1.02, f.h * 1.03, 0, 48), furC.fur, h * .012, 11, true, f.a);

  // eyes
  const er = h * .027 * P.big;
  const eyeY = -f.h * .1 + pet.gy * f.h * .1;
  const open = clamp(P.open * (1 - blinkLid) * (1 - nightLid), 0, 1.2);
  const eyes = [-1, 1].map(i => ({ i, x: i * f.w * .45 + pet.gx * f.w * .12 * (P.side ? 1 : 1),
                                   a: clamp((.75 + i * s) * 5, 0, 1) }));
  const dotA = 1 - Math.max(P.happy, P.sleep, P.dz);
  ctx.lineCap = 'round';
  for (const e of eyes) {
    if (e.a <= 0) continue;
    const x = e.x, y = eyeY;
    ctx.globalAlpha = f.a * e.a;
    if (dotA > .02) {
      ctx.globalAlpha = f.a * e.a * dotA;
      if (open > .18) {
        ctx.save();
        if (P.flat > .02) { ctx.beginPath(); ctx.rect(x - er * 2, y - er + er * 2 * P.flat * .85 * (e.i > 0 ? 1 : .8), er * 4, er * 4); ctx.clip(); }
        ctx.fillStyle = '#1c1411'; ell(x, y, er * .95, er * Math.min(1, open)); ctx.fill();
        ctx.fillStyle = `rgba(255,255,255,${.9 * Math.min(1, open)})`; ell(x - er * .3, y - er * .38 * open, er * .3, er * .3 * open); ctx.fill();
        ctx.restore();
      } else {
        ctx.strokeStyle = '#1c1411'; ctx.lineWidth = er * .5;
        ctx.beginPath(); ctx.moveTo(x - er, y); ctx.quadraticCurveTo(x, y + er * .55, x + er, y); ctx.stroke();
      }
    }
    ctx.strokeStyle = '#1c1411'; ctx.lineWidth = er * .5;
    if (P.happy > .02) {
      ctx.globalAlpha = f.a * e.a * P.happy;
      ctx.beginPath(); ctx.moveTo(x - er * 1.1, y + er * .35); ctx.quadraticCurveTo(x, y - er * 1.15, x + er * 1.1, y + er * .35); ctx.stroke();
    }
    if (P.sleep > .02) {
      ctx.globalAlpha = f.a * e.a * P.sleep;
      ctx.beginPath(); ctx.moveTo(x - er * 1.1, y - er * .1); ctx.quadraticCurveTo(x, y + er * 1.05, x + er * 1.1, y - er * .1); ctx.stroke();
    }
    if (P.dz > .02) {
      ctx.globalAlpha = f.a * e.a * P.dz; ctx.lineWidth = er * .3; ctx.beginPath();
      for (let k = 0; k < 26; k++) { const a = k * .55 + tt * 8 * e.i, r = er * k / 22; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
      ctx.stroke();
    }
  }
  ctx.globalAlpha = f.a;

  // blush
  for (const e of eyes) {
    if (P.blush < .02 || e.a <= 0) continue;
    const bx = e.i * f.w * .68, by = f.h * .24, rx = f.w * .22;
    const g = ctx.createRadialGradient(bx, by, 1, bx, by, rx);
    g.addColorStop(0, `rgba(238,128,128,${.5 * P.blush * e.a})`); g.addColorStop(1, 'rgba(238,128,128,0)');
    ctx.fillStyle = g; ell(bx, by, rx, rx * .7); ctx.fill();
  }

  // mouth
  const mw = h * .032 * (.4 + .6 * Math.max(0, c));
  const mx = pet.gx * f.w * .08 + s * f.w * .1, my = f.h * .36;
  const mo = clamp(P.mo + (Math.sin(tt * 14) * .5 + .5) * .4 * P.chew, 0, 1.3);
  const lineA = 1 - clamp(Math.max(mo, P.o) * 3, 0, 1);
  ctx.strokeStyle = '#2a1b17'; ctx.lineWidth = h * .0085; ctx.lineCap = 'round';
  if (lineA > .02) {
    ctx.globalAlpha = f.a * lineA;
    ctx.beginPath(); ctx.moveTo(mx - mw, my - P.smile * mw * .15);
    ctx.quadraticCurveTo(mx, my + P.smile * mw * 1.1, mx + mw, my - P.smile * mw * .15); ctx.stroke();
  }
  if (P.o > mo && P.o > .02) {
    ctx.globalAlpha = f.a * clamp(P.o * 3, 0, 1);
    ctx.fillStyle = '#4a2420'; ell(mx, my + mw * .2, mw * (.3 + .25 * P.o), mw * (.3 + .4 * P.o) * (1 + mo * .6)); ctx.fill();
  } else if (mo > .02) {
    ctx.globalAlpha = f.a * clamp(mo * 3, 0, 1);
    const ww = mw * (1 + .1 * mo), dd = mw * (.5 + .9 * mo);
    ctx.beginPath(); ctx.moveTo(mx - ww, my); ctx.quadraticCurveTo(mx, my + mw * .25 * P.smile, mx + ww, my);
    ctx.quadraticCurveTo(mx + ww * .8, my + dd, mx, my + dd); ctx.quadraticCurveTo(mx - ww * .8, my + dd, mx - ww, my); ctx.closePath();
    ctx.fillStyle = '#4a2420'; ctx.fill();
    ctx.save(); ctx.clip(); ctx.fillStyle = '#e08787'; ell(mx, my + dd, ww * .6, dd * .45); ctx.fill(); ctx.restore();
  }
  ctx.globalAlpha = f.a;

  // eyewear
  const glasses = store.eyewear === 'glasses' || (store.eyewear === 'none' && pose.glasses > .05);
  const ga = store.eyewear === 'glasses' ? 1 : store.eyewear === 'shades' ? 1 : pose.glasses;
  if ((glasses || store.eyewear === 'shades') && ga > .02) {
    ctx.globalAlpha = f.a * ga;
    const rr = er * 2.25;
    ctx.lineWidth = h * .0075; ctx.strokeStyle = '#2b2220';
    for (const e of eyes) {
      if (e.a <= 0) continue;
      ell(e.x, eyeY, rr, rr * .92);
      if (store.eyewear === 'shades') { ctx.fillStyle = 'rgba(30,24,24,.86)'; ctx.fill(); }
      ctx.stroke();
    }
    if (eyes[0].a > 0 && eyes[1].a > 0) {
      ctx.beginPath(); ctx.moveTo(eyes[0].x + rr, eyeY - rr * .1);
      ctx.quadraticCurveTo((eyes[0].x + eyes[1].x) / 2, eyeY - rr * .45, eyes[1].x - rr, eyeY - rr * .1); ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------------- clothes & accessories ----------------
function drawOutfit(R) {
  const o = store.outfit; if (o === 'none') return;
  const { h, bw, face: f, s, c, lie } = R;
  const a = (1 - lie) * 1; if (a < .05) return;
  const y = f.y + f.h * 1.08 + h * .025;
  ctx.save(); ctx.globalAlpha = a;
  if (o === 'scarf') {
    ctx.save(); pathPts(R.body); ctx.clip();
    const hh = h * .042, w2 = bw * 1.1, sag = h * .03 * Math.max(.2, c);
    ctx.beginPath(); ctx.moveTo(-w2, y - hh); ctx.quadraticCurveTo(0, y - hh + sag, w2, y - hh);
    ctx.lineTo(w2, y + hh); ctx.quadraticCurveTo(0, y + hh + sag, -w2, y + hh); ctx.closePath();
    ctx.fillStyle = 'hsl(12,42%,52%)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,230,210,.25)'; ctx.lineWidth = 1.2;
    for (let k = -8; k <= 8; k++) { const x = k * bw * .13; ctx.beginPath(); ctx.moveTo(x, y - hh + sag * .8); ctx.lineTo(x + h * .01, y + hh + sag * .8); ctx.stroke(); }
    ctx.restore();
    if (c > -.2) {
      const tx = s * bw * .5 + bw * .28 * c;
      ctx.fillStyle = 'hsl(12,40%,47%)'; roundRect(tx - h * .035, y, h * .07, h * .2, h * .02); ctx.fill();
      ctx.strokeStyle = 'rgba(255,230,210,.35)'; ctx.lineWidth = 1.4;
      for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(tx - h * .025 + k * h * .025, y + h * .2); ctx.lineTo(tx - h * .025 + k * h * .025, y + h * .23); ctx.stroke(); }
    }
  } else if (o === 'bandana' && c > -.1) {
    const cx = f.x, w = bw * .62 * (.35 + .65 * Math.max(0, c));
    ctx.beginPath(); ctx.moveTo(cx - w, y - h * .015); ctx.quadraticCurveTo(cx, y + h * .02, cx + w, y - h * .015);
    ctx.lineTo(cx + w * .05, y + h * .17); ctx.closePath();
    ctx.fillStyle = 'hsl(208,30%,56%)'; ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    for (let k = 0; k < 7; k++) { ell(cx + (rnd(k) - .5) * w * 1.1, y + h * .015 + rnd(k + 3) * h * .09 * (1 - Math.abs(rnd(k) - .5)), 1.6, 1.6); ctx.fill(); }
  } else if (o === 'bowtie' && c > 0) {
    const cx = f.x, w = h * .06 * (.4 + .6 * c);
    ctx.fillStyle = 'hsl(350,38%,52%)';
    ctx.beginPath(); ctx.moveTo(cx, y); ctx.lineTo(cx - w, y - h * .035); ctx.lineTo(cx - w, y + h * .035); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx, y); ctx.lineTo(cx + w, y - h * .035); ctx.lineTo(cx + w, y + h * .035); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'hsl(350,36%,44%)'; ell(cx, y, h * .015, h * .018); ctx.fill();
  }
  ctx.restore();
}

function drawHat(R) {
  const hat = store.hat; if (hat === 'none') return;
  const { h, bw, head, face: f, c, lie } = R;
  ctx.save();
  ctx.translate(head.x, head.top); ctx.rotate(f.tilt * .6);
  if (hat === 'beanie') {
    const w = lerp(bw * .78, h * .26, lie);
    ctx.beginPath(); ctx.moveTo(-w, h * .1); ctx.bezierCurveTo(-w, -h * .1, w, -h * .1, w, h * .1); ctx.closePath();
    ctx.fillStyle = 'hsl(150,18%,52%)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 1.5;
    for (let k = -5; k <= 5; k++) { ctx.beginPath(); ctx.moveTo(k * w * .17, h * .09); ctx.quadraticCurveTo(k * w * .1, -h * .02, k * w * .05, -h * .04); ctx.stroke(); }
    ctx.fillStyle = 'hsl(150,18%,45%)'; roundRect(-w * 1.02, h * .07, w * 2.04, h * .065, h * .03); ctx.fill();
    ctx.fillStyle = 'hsl(40,40%,90%)'; ell(0, -h * .055, h * .045, h * .045); ctx.fill();
    strands(ellPts(0, -h * .055, h * .04, h * .04, 0, 18), [40, 40, 88], h * .012, 5);
  } else if (hat === 'bow') {
    ctx.translate(bw * .42 * Math.max(.2, c), h * .06);
    ctx.fillStyle = 'hsl(352,45%,68%)';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-h * .08, -h * .07, -h * .08, h * .03); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(h * .08, -h * .07, h * .08, h * .03); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'hsl(352,42%,60%)'; ell(0, -h * .005, h * .02, h * .02); ctx.fill();
  } else if (hat === 'flower') {
    ctx.translate(-bw * .4 * Math.max(.2, c), h * .07);
    for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2; ctx.fillStyle = '#fbf8f1'; ell(Math.cos(a) * h * .03, Math.sin(a) * h * .03, h * .024, h * .014, a); ctx.fill(); }
    ctx.fillStyle = '#e8b64a'; ell(0, 0, h * .018, h * .018); ctx.fill();
  } else if (hat === 'party') {
    ctx.translate(bw * .1, h * .03); ctx.rotate(.18);
    ctx.beginPath(); ctx.moveTo(-h * .07, h * .02); ctx.lineTo(0, -h * .17); ctx.lineTo(h * .07, h * .02); ctx.closePath();
    ctx.fillStyle = 'hsl(200,35%,62%)'; ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.6)'; for (let k = 0; k < 3; k++) { ell(-h * .02 + k * h * .02, -h * .02 - k * h * .045, 2, 2); ctx.fill(); }
    ctx.fillStyle = '#f0c35a'; ell(0, -h * .175, h * .018, h * .018); ctx.fill();
  }
  ctx.restore();
}

function drawHeadphones(R, front) {
  const { h, th, head, c } = R;
  ctx.save(); ctx.globalAlpha = pose.hp;
  const cups = [-1, 1].map(i => ({ i, x: lerp(Math.sin(th + i * Math.PI / 2) * head.earDX, head.x + i * head.earDX, R.lie),
                                   d: lerp(Math.cos(th + i * Math.PI / 2), 0, R.lie) }));
  if (front) {
    ctx.strokeStyle = '#3a3436'; ctx.lineWidth = h * .03; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cups[0].x, head.earY - h * .03);
    ctx.bezierCurveTo(cups[0].x, head.top - h * .1, cups[1].x, head.top - h * .1, cups[1].x, head.earY - h * .03); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = h * .008; ctx.stroke();
  }
  for (const cp of cups) {
    if ((cp.d >= -.3) !== front) continue;
    ctx.fillStyle = '#3a3436'; ell(cp.x, head.earY, h * .055 * (.5 + .5 * Math.abs(Math.sin(th + cp.i * Math.PI / 2)) + .2), h * .08); ctx.fill();
    ctx.fillStyle = '#4b4447'; ell(cp.x, head.earY, h * .03, h * .055); ctx.fill();
  }
  ctx.restore();
}

function drawBlanket(R) {
  const { h, bw, body, base, bh, face } = R;
  const cy = base - bh * .5, x0 = face.x + face.w * 1.1;
  const pts = body.map(p => [p[0] * 1.06, Math.min(2, (p[1] - cy) * 1.1 + cy)]);
  ctx.save(); ctx.globalAlpha = pose.blanket;
  pathPts(pts); ctx.clip();
  // the blanket: everything right of a soft, wavy fold
  ctx.beginPath(); ctx.moveTo(x0 + h * .03, 4);
  ctx.bezierCurveTo(x0 - h * .03, -bh * .4, x0 + h * .06, -bh * .8, x0 + h * .02, -bh * 1.6);
  ctx.lineTo(bw * 2, -bh * 1.6); ctx.lineTo(bw * 2, 4); ctx.closePath();
  const g = ctx.createLinearGradient(0, base - bh * 1.1, 0, 0);
  g.addColorStop(0, 'hsl(214,40%,72%)'); g.addColorStop(1, 'hsl(217,34%,57%)');
  ctx.fillStyle = g; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,.09)'; ctx.lineWidth = h * .02;
  for (let x = x0 - bh; x < bw * 2; x += h * .06) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + bh, -bh * 1.5); ctx.stroke(); }
  const sh = ctx.createLinearGradient(x0, 0, x0 + h * .12, 0);
  sh.addColorStop(0, 'rgba(255,255,255,.28)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sh; ctx.fillRect(x0 - h * .05, -bh * 1.6, h * .2, bh * 1.7);
  ctx.restore();
  ctx.restore();
}

function drawLaptop(R, t) {
  const { h } = R, k = pose.laptop;
  ctx.save(); ctx.globalAlpha = clamp(k * 1.5, 0, 1);
  ctx.translate(h * .1, 0); ctx.scale(.6 + .4 * k, .6 + .4 * k);
  const w = h * .46, lh = h * .3;
  ctx.fillStyle = '#2f2c2e'; roundRect(-w * .58, -h * .03, w * 1.16, h * .03, h * .01); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-w / 2, -h * .025); ctx.lineTo(-w / 2 + h * .02, -h * .025 - lh); ctx.lineTo(w / 2 - h * .02, -h * .025 - lh); ctx.lineTo(w / 2, -h * .025); ctx.closePath();
  const g = ctx.createLinearGradient(0, -lh, 0, 0); g.addColorStop(0, '#57535a'); g.addColorStop(1, '#3b383d');
  ctx.fillStyle = g; ctx.fill();
  ctx.font = `600 ${h * .07}px ui-monospace, "DejaVu Sans Mono", monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = `rgba(160,195,240,${.65 + .1 * Math.sin(t / 700)})`; ctx.fillText('</>', 0, -h * .025 - lh * .5);
  ctx.restore();
}

function drawBall(R) {
  if (!ball.on || ball.alpha < .02) return;
  const r = R.h * .075, x = ball.x, y = R.st.floor + ball.y - r;
  ctx.save(); ctx.globalAlpha = ball.alpha;
  ctx.fillStyle = `rgba(20,10,5,${.25 * (1 - clamp(-ball.y / R.h, 0, .8))})`; ell(x, R.st.floor, r * 1.1, r * .22); ctx.fill();
  ctx.translate(x, y); ctx.rotate(ball.spin);
  ctx.fillStyle = 'hsl(10,55%,64%)'; ell(0, 0, r, r); ctx.fill();
  ctx.save(); ell(0, 0, r, r); ctx.clip();
  ctx.fillStyle = 'hsl(40,50%,92%)'; ctx.fillRect(-r, -r * .18, r * 2, r * .36);
  ctx.restore(); ctx.rotate(-ball.spin);
  const g = ctx.createRadialGradient(-r * .4, -r * .4, 1, 0, 0, r);
  g.addColorStop(0, 'rgba(255,255,255,.25)'); g.addColorStop(1, 'rgba(0,0,0,.18)');
  ctx.fillStyle = g; ell(0, 0, r, r); ctx.fill();
  ctx.restore();
}

// ---------------- little effects around the head ----------------
function drawFx(R, t) {
  const tt = t / 1000, h = R.h;
  const hx = G.hx, top = G.top, side = pet.yaw >= 0 ? 1 : -1;
  const ax = hx + side * R.bw * .75, ay = top + h * .05;
  ctx.save(); ctx.lineCap = 'round';
  if (P.lines > .05) {
    ctx.strokeStyle = `rgba(242,193,78,${P.lines})`; ctx.lineWidth = h * .014;
    for (let k = 0; k < 3; k++) {
      const a = -1.1 + k * .45, r0 = h * .1, r1 = h * .16;
      ctx.beginPath(); ctx.moveTo(ax + Math.cos(a) * r0 * side, ay + Math.sin(a) * r0); ctx.lineTo(ax + Math.cos(a) * r1 * side, ay + Math.sin(a) * r1); ctx.stroke();
    }
  }
  const ink = (BGS[store.bg] ?? BGS.studio).ink;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (P.zz > .05) {
    for (let k = 0; k < 3; k++) {
      const ph = (tt * .35 + k / 3) % 1;
      ctx.globalAlpha = P.zz * Math.sin(ph * Math.PI);
      ctx.fillStyle = '#a8c8ff'; ctx.font = `700 ${h * (.06 + ph * .05)}px system-ui, sans-serif`;
      ctx.fillText('z', ax + side * ph * h * .25, ay - ph * h * .3);
    }
    ctx.globalAlpha = 1;
  }
  if (P.q > .05) {
    ctx.globalAlpha = P.q * (.7 + .3 * Math.sin(tt * 3)); ctx.fillStyle = ink;
    ctx.font = `700 ${h * .12}px system-ui, sans-serif`; ctx.fillText('?', ax + side * h * .1, ay - h * .08); ctx.globalAlpha = 1;
  }
  if (P.hearts > .05) {
    for (let k = 0; k < 2; k++) {
      const ph = (tt * .45 + k * .5) % 1;
      ctx.globalAlpha = P.hearts * Math.sin(ph * Math.PI);
      const s = h * .07, x = hx + (k ? 1 : -1) * R.bw * .7, y = top - ph * h * .25;
      heartPath(x, y, s); ctx.fillStyle = 'rgba(240,150,170,.35)'; ctx.fill();
      ctx.strokeStyle = '#f2a0b4'; ctx.lineWidth = h * .009; ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  if (P.sweat > .05) {
    ctx.globalAlpha = P.sweat; ctx.fillStyle = '#a9d2f5';
    const x = hx - side * R.bw * .8, y = top + h * .14 + (tt * 20 % 10);
    ctx.beginPath(); ctx.moveTo(x, y - h * .04); ctx.quadraticCurveTo(x + h * .025, y, x, y + h * .015); ctx.quadraticCurveTo(x - h * .025, y, x, y - h * .04); ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (P.tear > .05) {
    ctx.globalAlpha = P.tear * .85; ctx.fillStyle = '#a9d2f5';
    ell(G.mx - R.face.w * .45, G.my - R.face.h * .2 + (tt * 15 % 12), h * .01, h * .016); ctx.fill(); ctx.globalAlpha = 1;
  }
  if (P.grr > .05) {
    ctx.globalAlpha = P.grr * .7; ctx.strokeStyle = ink; ctx.lineWidth = h * .009;
    const x = ax, y = ay - h * .02;
    ctx.beginPath();
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + .6; ctx.moveTo(x + Math.cos(a) * h * .02, y + Math.sin(a) * h * .02); ctx.lineTo(x + Math.cos(a) * h * .05, y + Math.sin(a) * h * .05); }
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  if (pose.sway > .3 || pose.dance > .3) {
    for (let k = 0; k < 2; k++) {
      const ph = (tt * .4 + k * .5) % 1;
      ctx.globalAlpha = Math.max(pose.sway, pose.dance) * Math.sin(ph * Math.PI) * .8; ctx.fillStyle = ink;
      ctx.font = `600 ${h * .09}px system-ui, sans-serif`;
      ctx.fillText(k ? '♫' : '♪', hx + (k ? 1 : -1) * R.bw * .95 + Math.sin(tt * 3 + k) * h * .03, top + h * .05 - ph * h * .3);
    }
    ctx.globalAlpha = 1;
  }
  if (now() < S.notifUntil) {
    ctx.font = `${h * .08}px system-ui, sans-serif`; ctx.globalAlpha = .9;
    ctx.fillText('🔔', ax + side * h * .12, ay - h * .1 + Math.sin(tt * 12) * 2); ctx.globalAlpha = 1;
  }
  ctx.restore();
}

// ---------------- ambient HUD: clock, focus progress, laptop info ----------------
function fmtClock(ms) { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function drawHud(t, bg) {
  if (PREVIEW && !_qs.has('hud')) return;
  const pad = Math.max(16, H * .06), d = new Date();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const big = clamp(H * .1, 26, 64), small = clamp(H * .033, 11, 17);
  ctx.save();
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = bg.ink; ctx.globalAlpha = .78;
  ctx.font = `300 ${big}px system-ui, sans-serif`;
  ctx.fillText(time, pad, pad + big * .8);
  const tw = Math.max(ctx.measureText(time).width, big * 2.2);
  let line;
  const tn = now();
  if (sess.phase === 'focus') line = `Focus · ${fmtClock(sess.until - tn)}`;
  else if (sess.phase === 'break') line = `Break · ${fmtClock(sess.until - tn)}`;
  else {
    line = d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
    if (S.bat !== null) line += ` · ${S.bat}%${S.ac ? '⚡' : ''}`;
    if (S.temp !== null && S.temp >= 70) line += ` · ${Math.round(S.temp)}°`;
  }
  ctx.globalAlpha = .5; ctx.font = `500 ${small}px system-ui, sans-serif`;
  ctx.fillText(line, pad + 2, pad + big + small * .9);
  if (sess.phase !== 'idle') {
    const total = sess.phase === 'focus' ? store.focusMin * 60000 : 5 * 60000;
    const k = clamp(1 - (sess.until - tn) / total, 0, 1), y = pad + big + small * 1.9;
    ctx.globalAlpha = .14; ctx.fillRect(pad + 2, y, tw, 2);
    ctx.globalAlpha = .9; ctx.fillStyle = sess.phase === 'focus' ? '#e9b47c' : '#9fc7a8'; ctx.fillRect(pad + 2, y, tw * k, 2);
  }
  HUD.clock = { x: pad - 10, y: pad - 10, w: tw + 20, h: big + small * 2.5 + 20 };
  ctx.restore();
}

// ---------------- speech bubble ----------------
function wrapText(text, maxW) {
  const words = text.split(' '), lines = []; let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; } else cur = test;
  }
  if (cur) lines.push(cur);
  return lines;
}
function drawBubble(R, t) {
  const tn = now();
  const text = PREVIEW && _qs.get('say') ? _qs.get('say') : bubble.text;
  if (!text || (!PREVIEW && tn > bubble.until)) return;
  const age = PREVIEW ? 1 : (tn - bubble.born) / 180, left = PREVIEW ? 1 : (bubble.until - tn) / 300;
  const a = clamp(Math.min(age, left), 0, 1), sc = .88 + .12 * clamp(age, 0, 1);
  const fs = clamp(H * .042, 13, 22);
  ctx.save();
  ctx.font = `500 ${fs}px system-ui, sans-serif`;
  const lines = wrapText(text, Math.min(W * .3, 340));
  const lw = Math.max(...lines.map(l => ctx.measureText(l).width));
  const bw = lw + fs * 1.5, bh = lines.length * fs * 1.3 + fs * .9;
  const hx = G.hx, hy = G.top;
  let right = hx + R.h * .3 + bw < W - 10;
  let bx = right ? hx + R.h * .28 : hx - R.h * .28 - bw;
  let by = clamp(hy - bh * .55, 10, H - bh - 10);
  bx = clamp(bx, 10, W - bw - 10);
  const tailX = right ? bx + fs * .4 : bx + bw - fs * .4, tailY = by + bh * .75;
  ctx.globalAlpha = a;
  ctx.translate(tailX, tailY); ctx.scale(sc, sc); ctx.translate(-tailX, -tailY);
  ctx.fillStyle = 'rgba(20,10,5,.16)'; roundRect(bx, by + 3, bw, bh, fs * .9); ctx.fill();
  ctx.fillStyle = '#fbf6ef';
  roundRect(bx, by, bw, bh, fs * .9); ctx.fill();
  ctx.beginPath(); ctx.moveTo(tailX, tailY - fs * .4); ctx.lineTo(right ? bx - fs * .55 : bx + bw + fs * .55, tailY + fs * .55); ctx.lineTo(tailX + (right ? fs * .6 : -fs * .6), tailY); ctx.fill();
  ctx.fillStyle = '#3d302a'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, bx + fs * .75, by + fs * .5 + i * fs * 1.3));
  ctx.restore();
}

// a treat flying from the feed button into Bluey's mouth
function drawTreat(t) {
  if (flyTreat === null) return;
  const k = (now() - flyTreat) / 650;
  if (k >= 1) { flyTreat = null; return; }
  const sx = W - 60, sy = H - 30, x = lerp(sx, G.mx, k), y = lerp(sy, G.my, k) - Math.sin(k * Math.PI) * H * .25;
  const r = stage().h * .045 * (1 - k * .4);
  ctx.fillStyle = 'hsl(32,55%,58%)'; ell(x, y, r, r); ctx.fill();
  ctx.fillStyle = 'hsl(20,40%,28%)';
  for (let i = 0; i < 4; i++) { ell(x + (rnd(i) - .5) * r, y + (rnd(i + 5) - .5) * r, r * .14, r * .14); ctx.fill(); }
}
