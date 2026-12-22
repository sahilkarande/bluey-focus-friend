'use strict';
// ============ Bluey pet: a tiny autonomous plush that walks, sits, naps and plays ============
//
// The pet runs one *action* at a time (stand, walk, sit, lie, sleep, stretch, wave, look, dance,
// music, laptop, ball, peek, follow, goto). Each action sets *pose targets*; every pose value is
// eased every frame, so any action can blend smoothly into any other.

const pet = { x: null, vx: 0, yaw: 0, act: null, sitSince: 0, lastActivity: -Infinity, lastFollow: -Infinity,
              wokeUntil: 0, lastCursor: -Infinity, leanTo: 0, petting: 0, gx: 0, gy: 0 };
const POSE0 = { sit: 0, lie: 0, armL: 0, armR: 0, wave: 0, fwd: 0, lean: 0, stretch: 0, laptop: 0, hp: 0,
                blanket: 0, dance: 0, sway: 0, walk: 0, glasses: 0, tilt: 0 };
const pose = { ...POSE0, phase: 0 };
const ball = { on: false, x: 0, y: 0, vx: 0, vy: 0, spin: 0, alpha: 0 };
let jump = 0;
function hop(s = 1) { jump = Math.max(jump, s); }

function petH() { return Math.min(H * .55, W * .3); }
function stage() {
  const h = petH();
  return { h, floor: H * .87, min: Math.max(h * .55, W * .12), max: Math.min(W - h * .55, W * .88) };
}
const ACTIVITIES = new Set(['dance', 'music', 'ball', 'peek', 'laptop']);
const CALM_ACTS = new Set(['stand', 'look', 'sit', 'walk', 'lie']);
const rand = (a, b) => a + Math.random() * (b - a);

function setAct(name, o = {}) {
  const t = now();
  if (pet.act?.name !== 'sit' && name === 'sit') pet.sitSince = t;
  if (ACTIVITIES.has(name)) pet.lastActivity = t;
  pet.act = { name, t0: t, dur: 5000, ...o };
}
const actP = () => (now() - pet.act.t0) / pet.act.dur;      // 0..1 progress
const actDone = () => now() - pet.act.t0 > pet.act.dur;

// ---------------- picking what to do next ----------------
const PERSONA = {
  cheerful: { stand: 3, walk: 4, sit: 3, look: 2, wave: .6, lie: 1, dance: .8, ball: .8, music: .5, laptop: .3, peek: .5, nap: .1 },
  chill:    { stand: 3, walk: 2.5, sit: 5, look: 2, wave: .3, lie: 2, dance: .3, ball: .4, music: .8, laptop: .3, peek: .3, nap: .3 },
  sleepy:   { stand: 2, walk: 1.5, sit: 4, look: 1.5, wave: .2, lie: 3, dance: .2, ball: .2, music: .5, laptop: .2, peek: .2, nap: 1 },
};
function chooseNext() {
  const st = stage(), t = now();
  const prev = pet.act?.name;
  if (prev === 'sit' && t - pet.sitSince > 50000) return setAct('stretch', { dur: 2800 });
  if (prev === 'lie' || prev === 'nap') return setAct('sit', { dur: rand(6000, 14000) });

  const w = { ...(PERSONA[store.persona] ?? PERSONA.cheerful) };
  if (store.anim === 'still') { for (const k in w) if (!['stand', 'sit', 'look', 'lie'].includes(k)) w[k] = 0; }
  if (store.anim === 'gentle') { w.walk *= .5; w.dance *= .3; w.ball *= .3; w.peek *= .3; w.wave *= .5; }
  if (t - pet.lastActivity < 150000) for (const k of ACTIVITIES) w[k] = 0;     // activities stay occasional
  if (nightLevel() > 0) { w.lie *= 2; w.nap *= 3; w.dance *= .3; w.ball *= .3; }
  if (prev) w[prev] *= .3;                                                     // variety
  let r = Math.random() * Object.values(w).reduce((a, b) => a + b, 0);
  let choice = 'stand';
  for (const [k, v] of Object.entries(w)) { r -= v; if (r <= 0) { choice = k; break; } }

  switch (choice) {
    case 'walk': {
      let tx = rand(st.min, st.max);
      if (Math.abs(tx - pet.x) < st.h * .6) tx = pet.x + (tx < pet.x ? -1 : 1) * st.h * rand(.8, 1.5);
      return setAct('walk', { tx: clamp(tx, st.min, st.max), dur: 20000 });
    }
    case 'sit': return setAct('sit', { dur: rand(10000, 30000) });
    case 'lie': return setAct('lie', { dur: rand(10000, 22000) });
    case 'nap': return setAct('nap', { dur: rand(20000, 45000) });
    case 'look': return setAct('look', { dur: 4800 });
    case 'wave': return setAct('wave', { dur: 2200 });
    case 'dance': return setAct('dance', { dur: 6500 });
    case 'music': return setAct('music', { dur: rand(12000, 18000) });
    case 'laptop': return setAct('laptop', { dur: rand(12000, 20000) });
    case 'ball': return setAct('ball', { dur: 14000 });
    case 'peek': {
      const side = pet.x < W / 2 ? -1 : 1;
      return setAct('peek', { side, stage: 'out', dur: 30000 });
    }
    default: return setAct('stand', { dur: rand(3500, 8000) });
  }
}

// ---------------- reactions (called from touch, brain events) ----------------
function react(name, dur, o = {}) { setAct(name, { dur, react: true, ...o }); }
function petWave() { if (!sleepingNow()) react('wave', 2200); }
function petCelebrate() { react('dance', 4500, { celebrate: true }); hop(); }
function petStretch() { react('stretch', 2800); }
function sleepingNow() { return pet.act && (pet.act.name === 'sleep' || pet.act.name === 'nap'); }
function petWake() { pet.wokeUntil = now() + 15000; react('stretch', 2800); }
function petGoto(x) {
  if (store.anim === 'still' || focusing()) { hop(.5); return; }
  if (sleepingNow()) petWake();
  else react('goto', 20000, { tx: x });
}

// ---------------- context: what *should* be happening right now ----------------
function contextAct() {
  if (PREVIEW) return null;
  const t = now();
  if (mood === 'asleep' && t > pet.wokeUntil) return 'sleep';
  if (focusing()) return 'laptop';
  return null;
}

// ---------------- per-frame update ----------------
function updatePet(dt, t) {
  const st = stage(), h = st.h;
  if (pet.x === null) pet.x = PREVIEW ? W * Number(_qs.get('x') ?? .5) : W * .45;
  if (!pet.act) {
    if (PREVIEW) { const a = _qs.get('act') || 'stand'; setAct(a, { dur: 1e9, tx: pet.x, side: 1, stage: 'peek' }); if (a === 'ball') { ball.on = true; ball.x = pet.x + h * .55; ball.alpha = 1; } }
    else setAct('stand', { dur: 3000 });
  }

  // cursor activity (from the laptop)
  const motion = moves.reduce((a, m) => a + m[1], 0);
  if (motion > .03) pet.lastCursor = t;
  const cursorX = st.min + S.x * (st.max - st.min);

  // context overrides
  const want = contextAct();
  const a = pet.act;
  if (want && a.name !== want && !(a.react && !actDone())) {
    setAct(want, { dur: 1e9, ctx: true });
  } else if (a.ctx && want !== a.name) {
    if (a.name === 'sleep') { petStretch(); } else chooseNext();
  }

  // sleepy laptop: sit down and stay mostly still
  if (mood === 'sleepy' && CALM_ACTS.has(pet.act.name) && pet.act.name !== 'sit' && pet.act.name !== 'lie' && !PREVIEW) {
    setAct(Math.random() < .5 ? 'sit' : 'lie', { dur: 30000 });
  }
  // deep work (busy typing): calm, no wandering
  const busy = t - S.lastTyping < 8000;
  if (busy && pet.act.name === 'walk' && !PREVIEW) setAct('sit', { dur: 20000 });

  // follow the cursor when it moves a lot and Bluey is free
  const free = ['stand', 'look', 'walk'].includes(pet.act.name) || (pet.act.name === 'sit' && t - pet.sitSince > 8000);
  const far = Math.abs(cursorX - pet.x) > h * (store.anim === 'gentle' ? 1.4 : .8);
  if (!PREVIEW && free && store.anim !== 'still' && !busy && mood !== 'sleepy' && S.connected &&
      t - pet.lastCursor < 300 && far && t - pet.lastFollow > 4000) {
    pet.lastFollow = t;
    setAct('follow', { dur: 25000 });
  }

  if (!PREVIEW && actDone() && !pet.act.ctx) chooseNext();

  // ----- run the action: produce pose targets -----
  const T = { ...POSE0, hp: store.hp ? 1 : 0 };
  let vxT = 0, yawT = 0, actMood = null;
  let gxT = clamp((cursorX - pet.x) / (W * .35), -1, 1), gyT = clamp((S.y - .45) * 2.2, -1, 1);
  if (!S.connected && t - lastLocalInput > 4000) { gxT = 0; gyT = 0; }
  const A = pet.act, p = actP(), at = (t - A.t0) / 1000;
  const walkTo = (tx, speed = .6) => {
    const dx = tx - pet.x;
    if (Math.abs(dx) < h * .04) return true;
    vxT = Math.sign(dx) * Math.min(h * speed, Math.abs(dx) * 3 + h * .05);
    return false;
  };

  switch (A.name) {
    case 'stand':
      yawT = gxT * .35;
      break;
    case 'walk':
      if (PREVIEW) break;
      if (walkTo(A.tx)) chooseNext();
      break;
    case 'goto':
      if (walkTo(A.tx, .8)) { react('wave', 1800); talkReact('still_here', .15); }
      break;
    case 'follow': {
      const tx = cursorX - Math.sign(cursorX - pet.x) * h * .25;
      const arrived = walkTo(clamp(tx, st.min, st.max), .85);
      if (arrived && t - pet.lastCursor > 1500) setAct('stand', { dur: rand(3000, 6000) });
      break;
    }
    case 'sit':
      T.sit = 1; yawT = gxT * .2;
      break;
    case 'lie':
      T.lie = 1; actMood = 'relaxed';
      break;
    case 'nap':
      T.lie = 1; T.blanket = 1; actMood = 'asleep';
      break;
    case 'sleep':
      T.lie = 1; T.blanket = 1; gxT = 0; gyT = .3;
      break;
    case 'stretch': {
      const k = PREVIEW ? 1 : Math.sin(clamp(p, 0, 1) * Math.PI);
      T.stretch = k; T.armL = T.armR = 2.75 * k; actMood = k > .3 ? 'stretchy' : null;
      gyT = -.5 * k;
      break;
    }
    case 'wave':
      T.armR = 2.4; T.wave = 1; actMood = 'happy'; yawT = gxT * .2;
      break;
    case 'look': {
      const s = Math.sin(p * Math.PI * 2);
      gxT = s * .95; gyT = -.35 + Math.cos(p * Math.PI * 4) * .25; yawT = s * .55;
      actMood = 'curious';
      break;
    }
    case 'dance':
      T.dance = 1; actMood = 'happy';
      T.armL = 1.6 + Math.sin(at * 6) * .9; T.armR = 1.6 - Math.sin(at * 6) * .9;
      T.lean = Math.sin(at * 6) * .1; yawT = Math.sin(at * 3) * .35;
      if (jump < .05 && Math.sin(at * 6) > .95) hop(.4);
      break;
    case 'music':
      T.sit = 1; T.hp = 1; actMood = 'relaxed'; T.sway = 1; T.tilt = Math.sin(at * 3.2) * .12;
      break;
    case 'laptop':
      T.sit = 1; T.laptop = 1; T.fwd = 1; T.glasses = 1; actMood = 'focused';
      gxT = .25 + Math.sin(at * .7) * .2; gyT = .55;
      break;
    case 'ball': {
      if (!ball.on) { ball.on = true; ball.alpha = 0; ball.x = clamp(pet.x + (pet.x < W / 2 ? 1 : -1) * h * 1.2, st.min, st.max); ball.y = -h * 1.1; ball.vx = 0; ball.vy = 0; }
      if (p > .92) { break; }
      const side = Math.sign(ball.x - pet.x) || 1;
      const spot = ball.x - side * h * .34;
      gxT = clamp((ball.x - pet.x) / (h * 1.5), -1, 1); gyT = clamp(ball.y / h, -1, .6) + .4;
      actMood = 'happy';
      if (Math.abs(ball.vx) < h * .4 && ball.y > -h * .05) {
        if (walkTo(spot, .7)) {
          ball.vx = side * h * rand(1.4, 2.4); ball.vy = -h * rand(.6, 1.1); hop(.5); T.armR = T.armL = 1.2;
          if (Math.random() < .2) talkReact('ball', .5);
        }
      }
      break;
    }
    case 'peek': {
      const edge = A.side < 0 ? -h * .05 : W + h * .05;       // standing here, about half of Bluey is visible
      const off = A.side < 0 ? -h * .7 : W + h * .7;
      if (A.stage === 'out') { if (walkTo(off, .7)) { A.stage = 'hide'; A.ts = t; } }
      else if (A.stage === 'hide') { if (t - A.ts > 1800) { A.stage = 'in'; } }
      else if (A.stage === 'in') { if (walkTo(edge, .3)) { A.stage = 'peek'; A.ts = t; } }
      else if (A.stage === 'peek') {
        T.lean = -A.side * .22; yawT = -A.side * .45; actMood = Math.random() < .002 ? 'happy' : null;
        if (!PREVIEW && t - A.ts > 5000) { A.stage = 'back'; A.tx = rand(st.min, st.max); }
      } else if (walkTo(A.tx)) chooseNext();
      break;
    }
  }

  // petting: lean into the hand
  if (t - pet.petting < 400) { T.lean += clamp((pet.leanTo - pet.x) / h, -1, 1) * .12; actMood = actMood ?? null; }

  // ----- integrate motion -----
  const ease = r => PREVIEW ? 1 : 1 - Math.exp(-dt * r);
  pet.vx = lerp(pet.vx, vxT, ease(vxT === 0 ? 8 : 5));
  pet.x += pet.vx * dt;
  const moving = Math.abs(pet.vx) > h * .05;
  if (moving) yawT = Math.sign(pet.vx) * .95;
  T.walk = clamp(Math.abs(pet.vx) / (h * .6), 0, 1);
  if (T.sit || T.lie) yawT *= .4;
  pet.yaw = lerp(pet.yaw, yawT, ease(6));
  pose.phase += dt * Math.abs(pet.vx) / h * 9;
  if (PREVIEW && A.name === 'walk') { pose.phase = 1.2; T.walk = 1; pet.yaw = Number(_qs.get('yaw') ?? .95); }
  if (PREVIEW && _qs.get('yaw')) pet.yaw = Number(_qs.get('yaw'));

  const rates = { sit: 4, lie: 2.5, blanket: 2, laptop: 4, hp: 4, glasses: 4, walk: 10 };
  for (const k in POSE0) pose[k] = lerp(pose[k], T[k], ease(rates[k] ?? 7));
  if (store.anim === 'still') { pose.dance *= .3; pose.sway *= .3; }

  // gaze (notifications pull it up-right; suspicious looks aside)
  if (t < S.notifUntil) { gxT = .9; gyT = -.8; }
  if (P.side > .5) { gxT = .9; gyT = .2; }
  const gk = ease(12);
  pet.gx = lerp(pet.gx, gxT, gk); pet.gy = lerp(pet.gy, gyT, gk);

  updateBall(dt, st);
  jump = Math.max(0, jump - dt * 2.4);
  return actMood;
}

function updateBall(dt, st) {
  if (!ball.on) return;
  const h = st.h, r = h * .075;
  const playing = pet.act?.name === 'ball' && actP() < .92;
  ball.alpha = lerp(ball.alpha, playing ? 1 : 0, PREVIEW ? 1 : 1 - Math.exp(-dt * 3));
  if (!playing && ball.alpha < .02) { ball.on = false; return; }
  if (PREVIEW) { ball.y = 0; return; }
  ball.vy += h * 5 * dt;
  ball.x += ball.vx * dt; ball.y += ball.vy * dt;
  if (ball.y > 0) { ball.y = 0; ball.vy = Math.abs(ball.vy) > h * .3 ? -ball.vy * .45 : 0; }
  ball.vx *= Math.exp(-dt * (ball.y >= 0 ? 1.4 : .2));
  if (ball.x < r) { ball.x = r; ball.vx = Math.abs(ball.vx) * .6; }
  if (ball.x > W - r) { ball.x = W - r; ball.vx = -Math.abs(ball.vx) * .6; }
  ball.spin += ball.vx * dt / r;
}
