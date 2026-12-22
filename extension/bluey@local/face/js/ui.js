'use strict';
// ============ Bluey UI: touch, shake, customization, stats, feeding, main loop ============
const dot = document.getElementById('dot');
const lbl = document.getElementById('lbl');
const feedBtn = document.getElementById('feed');
const menu = document.getElementById('menu');
const stats = document.getElementById('stats');

// ---------- gestures ----------
// tap head: happy / wave · tap belly: poke (surprised) · stroke: pet · hold: customize
// tap the floor: walk there · tap the clock: start focus · swipe up: stats
let gest = null;
const pokes = [];
function onBody(x, y) { return ((x - G.cx) / G.rx) ** 2 + ((y - G.cy) / G.ry) ** 2 <= 1; }
function onClock(x, y) { const c = HUD.clock; return x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h; }
function overlayOpen() { return menu.classList.contains('open') || stats.classList.contains('open'); }

cv.addEventListener('pointerdown', e => {
  lastLocalInput = now();
  if (overlayOpen()) return;
  gest = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: now(), dist: 0, stroke: 0, done: false,
           body: onBody(e.clientX, e.clientY),
           long: setTimeout(() => { if (gest && gest.dist < 15) { gest.done = true; openMenu(); } }, 650) };
});
addEventListener('pointermove', e => {
  if (!gest) {
    if (S.connected || overlayOpen()) return;
    const nx = e.clientX / W, ny = e.clientY / H;          // demo mode: follow the local pointer
    moves.push([now(), Math.hypot(nx - S.x, ny - S.y)]);
    S.x = nx; S.y = ny; lastLocalInput = now();
    return;
  }
  const step = Math.hypot(e.clientX - gest.x, e.clientY - gest.y);
  gest.x = e.clientX; gest.y = e.clientY;
  gest.dist = Math.hypot(gest.x - gest.x0, gest.y - gest.y0);
  if (gest.dist > 15) clearTimeout(gest.long);
  if (gest.done) return;
  if (!gest.body && gest.y0 > H * .45 && gest.y0 - gest.y > H * .3 && Math.abs(gest.x - gest.x0) < H * .3) {
    gest.done = true; openStats(); return;
  }
  if (onBody(gest.x, gest.y)) {             // stroking
    pet.petting = now(); pet.leanTo = gest.x;
    gest.stroke += step;
    if (gest.stroke > G.rx * 1.6) {
      if (!isTransient('love')) { store.pets++; save(); talkReact('pet', .4); }
      trigger('love', 2500); gest.stroke = 0;
    }
  }
});
addEventListener('pointerup', () => {
  if (!gest) return;
  clearTimeout(gest.long);
  const g = gest; gest = null;
  if (g.done || g.dist > 15 || now() - g.t0 > 450) return;
  if (onClock(g.x, g.y)) { clockTap(); return; }
  if (!g.body) { petGoto(clamp(g.x, stage().min * .6, W - stage().min * .6)); return; }
  if (sleepingNow()) { petWake(); trigger('surprised', 900); talkReact('wake', .6); return; }
  const t = now();
  if (g.y < G.headY) {                      // head: a happy little reaction
    trigger('happy', 1800);
    if (Math.random() < .5) petWave(); else hop(.7);
    return;
  }
  pokes.push(t);                            // belly: poke
  while (pokes.length && t - pokes[0] > 3000) pokes.shift();
  if (pokes.length >= 4) { trigger('annoyed', 3000); talkReact('annoyed', .9); pokes.length = 0; }
  else { trigger('surprised', 1100); hop(.6); talkReact('poke', .25); }
});
addEventListener('pointercancel', () => { if (gest) clearTimeout(gest.long); gest = null; });

function clockTap() {
  if (sess.phase === 'focus') say(`${fmtClock(sess.until - now())} left. You've got this.`, 2500);
  else startFocus();
}

// shake the phone: dizzy
let lastShake = 0;
addEventListener('devicemotion', e => {
  const a = e.acceleration || {};
  const m = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
  if (m > 14 && now() - lastShake > 3000) {
    lastShake = now(); trigger('dizzy', 2500); hop(.8); talkReact('shake', .7);
  }
});

// ---------- feeding ----------
function updateFeed() {
  feedBtn.textContent = `🍪 ×${store.berries}`;
  feedBtn.classList.toggle('show', store.berries > 0 && !overlayOpen());
}
feedBtn.addEventListener('click', e => {
  e.stopPropagation();
  if (store.berries <= 0) return;
  store.berries--; store.fed++; save();
  flyTreat = performance.now();
  setTimeout(() => { trigger('chomp', 2500); if (store.fed % 5 === 0) say(`Yum! Level ${level()}`); else talkReact('treat', .6); }, 650);
  updateFeed();
});
function level() { return 1 + Math.floor(store.fed / 5); }

// ---------- customization (long-press) ----------
const OPTIONS = {
  outfit: OUTFITS, hat: HATS, eyewear: EYEWEAR, bg: BGS,
  anim: { lively: { name: 'Lively' }, gentle: { name: 'Gentle' }, still: { name: 'Still' } },
  persona: { cheerful: { name: 'Cheerful' }, chill: { name: 'Chill' }, sleepy: { name: 'Sleepy' } },
  talk: { off: { name: 'Off' }, rare: { name: 'Rare' }, normal: { name: 'Normal' }, chatty: { name: 'Chatty' } },
};
function openMenu() {
  // focus row
  const fr = document.getElementById('o-focus'); fr.innerHTML = '';
  if (sess.phase === 'idle') {
    for (const m of [25, 50]) fr.appendChild(chip(`${m} min`, false, () => { store.focusMin = m; save(); startFocus(m); closeAll(); }));
  } else {
    fr.appendChild(chip(`${sess.phase === 'focus' ? 'Focus' : 'Break'} · ${fmtClock(sess.until - now())}`, true, () => {}));
    fr.appendChild(chip('Stop', false, () => { stopFocus(); openMenu(); }));
  }
  // fur swatches
  const fu = document.getElementById('o-fur'); fu.innerHTML = '';
  for (const [id, f] of Object.entries(FURS)) {
    const b = chip('', store.fur === id, () => { store.fur = id; save(); openMenu(); });
    b.classList.add('sw'); b.style.background = hsl(f.fur); b.title = f.name;
    fu.appendChild(b);
  }
  for (const [key, items] of Object.entries(OPTIONS)) {
    const el = document.getElementById('o-' + key); el.innerHTML = '';
    for (const [id, it] of Object.entries(items))
      el.appendChild(chip(it.name, store[key] === id, () => { store[key] = id; save(); openMenu(); }));
  }
  const hp = document.getElementById('o-hp'); hp.innerHTML = '';
  hp.appendChild(chip('On', store.hp, () => { store.hp = true; save(); openMenu(); }));
  hp.appendChild(chip('Off', !store.hp, () => { store.hp = false; save(); openMenu(); }));
  const q = document.getElementById('o-quiet'); q.innerHTML = '';
  q.appendChild(chip('On', store.quiet, () => { store.quiet = true; save(); openMenu(); }));
  q.appendChild(chip('Off', !store.quiet, () => { store.quiet = false; save(); openMenu(); }));
  menu.classList.add('open'); updateFeed();
}
function chip(text, on, fn) {
  const b = document.createElement('button');
  b.textContent = text; b.className = on ? 'on' : '';
  b.addEventListener('click', e => { e.stopPropagation(); fn(); });
  return b;
}
function closeAll() { menu.classList.remove('open'); stats.classList.remove('open'); updateFeed(); }

// ---------- stats screen (swipe up) ----------
function openStats() {
  const d = day();
  const cur = S.connected && !wasAway ? Math.floor((now() - workStart) / 60000) : 0;
  document.getElementById('st-today').textContent = fmtMin(d.min);
  document.getElementById('st-sessions').textContent = d.sessions;
  document.getElementById('st-longest').textContent = fmtMin(Math.max(d.longest, cur));
  document.getElementById('st-streak').textContent = dayStreak();
  document.getElementById('st-level').textContent = `Level ${level()} · ${store.fed} treats · ${store.pets} pets`;
  const bars = document.getElementById('st-bars'); bars.innerHTML = '';
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(); dt.setDate(dt.getDate() - i);
    days.push([dt.toLocaleDateString(undefined, { weekday: 'short' }), store.days[dkey(dt)]?.min ?? 0]);
  }
  const max = Math.max(60, ...days.map(x => x[1]));
  for (const [name, m] of days) {
    const col = document.createElement('div'); col.className = 'bar';
    col.innerHTML = `<span class="v">${m ? fmtMin(m) : ''}</span><i style="height:${Math.max(2, m / max * 100)}%"></i><span>${name}</span>`;
    bars.appendChild(col);
  }
  stats.classList.add('open'); updateFeed();
}
function fmtMin(m) { return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; }

for (const el of [menu, stats]) el.querySelector('.close').addEventListener('click', e => { e.stopPropagation(); closeAll(); });
let sy0 = null;
stats.addEventListener('pointerdown', e => { sy0 = e.clientY; });
stats.addEventListener('pointerup', e => { if (sy0 !== null && e.clientY - sy0 > H * .2) closeAll(); sy0 = null; });

// ---------- keyboard (testing in a browser) ----------
addEventListener('keydown', e => {
  const i = '1234567890'.indexOf(e.key);
  if (i >= 0) forced = MOOD_NAMES[i];
  else if (e.key === '`' || e.key === 'Escape') forced = null;
  else if (e.key === 'm') openMenu();
  else if (e.key === 's') openStats();
  else if (e.key === 'b') { store.berries++; save(); updateFeed(); }
  else if (e.key === 'n') onNotif({ app: 'Slack' });
  else if (e.key === 'f') clockTap();
  else if ('wdlkpgthy'.includes(e.key)) {
    const a = { w: 'walk', d: 'dance', l: 'lie', k: 'laptop', p: 'peek', g: 'ball', t: 'stretch', h: 'music', y: 'look' }[e.key];
    setAct(a, { dur: a === 'peek' ? 30000 : 9000, tx: Math.random() * W, side: pet.x < W / 2 ? -1 : 1, stage: 'out' });
  }
});

// ---------- main loop ----------
let last = now();
function frame(t) {
  const dt = Math.min(.05, (t - last) / 1000); last = t;
  const tn = now();

  tickStats(tn); tickDayNight(tn); tickFocus(tn); tickTalk(tn);
  const want = decideMood(tn);
  if (want !== mood && (tn - moodSince > 1500 || PRIORITY.has(want) || forced)) { mood = want; moodSince = tn; }
  const actMood = updatePet(dt, tn);
  let m = mood;
  if (!forced && actMood && !(transient && tn < transient.until) && ['calm', 'focused', 'sleepy'].includes(m)) m = actMood;
  if (!forced && m === 'asleep' && !sleepingNow()) m = actMood ?? 'sleepy';     // woken up by a tap while locked
  const M = MOODS[m] ?? MOODS.calm;

  const k = PREVIEW ? 1 : 1 - Math.exp(-dt * 7);
  KEYS.forEach(key => P[key] = lerp(P[key], M[key] ?? DEF[key] ?? 0, k));

  if (tn > nextBlink) { blink = tn; nextBlink = tn + 2200 + Math.random() * 4000; if (Math.random() < .15) nextBlink = tn + 260; }
  const bp = (tn - blink) / 150;
  const blinkLid = !PREVIEW && bp >= 0 && bp < 1 ? Math.sin(bp * Math.PI) : 0;
  const night = nightLevel();
  const nightLid = PREVIEW || m === 'asleep' ? 0 : night === 2 ? .15 : night === 1 ? .07 : 0;

  draw(t, blinkLid, nightLid);
  dot.style.background = S.connected ? '#7fc89a' : '#6b5f5a';
  lbl.textContent = S.connected ? '' : 'not connected';
  requestAnimationFrame(frame);
}

updateFeed();
setInterval(updateFeed, 2000);
connect();
requestAnimationFrame(frame);
