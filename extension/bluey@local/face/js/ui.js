'use strict';
// ============ Bluey UI: touch gestures, outfit menu, stats screen, feeding, main loop ============
const dot = document.getElementById('dot');
const lbl = document.getElementById('lbl');
const feedBtn = document.getElementById('feed');
const menu = document.getElementById('menu');
const stats = document.getElementById('stats');

// ---------- gestures: tap / long-press / stroke / swipe up ----------
let gest = null;
const taps = [];
function insideBody(x, y) {
  return ((x - G.cx) / G.rx) ** 2 + ((y - G.cy) / G.ry) ** 2 <= 1;
}
function overlayOpen() { return menu.classList.contains('open') || stats.classList.contains('open'); }

cv.addEventListener('pointerdown', e => {
  lastLocalInput = now();
  if (overlayOpen()) return;
  gest = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: now(), dist: 0, stroke: 0, done: false,
           long: setTimeout(() => { if (gest && gest.dist < 15) { gest.done = true; openMenu(); } }, 650) };
  if (!S.connected) { S.x = e.clientX / W; S.y = e.clientY / H; }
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
  // swipe up from the lower half -> stats
  if (gest.y0 > H * .45 && gest.y0 - gest.y > H * .3 && Math.abs(gest.x - gest.x0) < H * .3) {
    gest.done = true; openStats(); return;
  }
  // stroking Bluey -> love
  if (insideBody(gest.x, gest.y)) {
    gest.stroke += step;
    if (gest.stroke > W * .6) {
      if (!isTransient('love')) { store.pets++; save(); if (Math.random() < .4) say(['Hehe 💕', 'Purrr~', 'More please 🥰'][Math.floor(Math.random() * 3)], 1800); }
      trigger('love', 2500); gest.stroke = 0;
    }
  }
});
addEventListener('pointerup', () => {
  if (!gest) return;
  clearTimeout(gest.long);
  const g = gest; gest = null;
  if (g.done || g.dist > 15 || now() - g.t0 > 450) return;
  const t = now();
  taps.push(t);
  while (taps.length && t - taps[0] > 2000) taps.shift();
  if (taps.length >= 5) { trigger('angry', 3000); say('Hey! Stop poking 😤', 2000); taps.length = 0; }
  else { trigger('happy', 2000); jump = 1; }
});
addEventListener('pointercancel', () => { if (gest) clearTimeout(gest.long); gest = null; });

// ---------- feeding ----------
function updateFeed() {
  feedBtn.textContent = `🫐 ×${store.berries}`;
  feedBtn.classList.toggle('show', store.berries > 0 && !overlayOpen());
}
feedBtn.addEventListener('click', e => {
  e.stopPropagation();
  if (store.berries <= 0) return;
  store.berries--; store.fed++; save();
  flyBerry = performance.now();
  setTimeout(() => { trigger('chomp', 2500); say(store.fed % 5 === 0 ? `Yum! Level ${level()} 🎉` : 'Nom nom 😋', 2200); }, 650);
  updateFeed();
});
function level() { return 1 + Math.floor(store.fed / 5); }

// ---------- outfit menu (long-press) ----------
function openMenu() {
  const rows = { fruits: [SKINS, 'skin'], eyes: [EYEWEAR, 'eyewear'], hats: [HATS, 'hat'] };
  for (const [elId, [items, key]] of Object.entries(rows)) {
    const el = document.getElementById(elId); el.innerHTML = '';
    for (const [id, it] of Object.entries(items))
      el.appendChild(chip(`${it.emoji}<small>${it.name}</small>`, store[key] === id, () => { store[key] = id; save(); openMenu(); }));
  }
  const hp = document.getElementById('hp'); hp.innerHTML = '';
  hp.appendChild(chip('🎧<small>On</small>', store.hp, () => { store.hp = true; save(); openMenu(); }));
  hp.appendChild(chip('✖️<small>Off</small>', !store.hp, () => { store.hp = false; save(); openMenu(); }));
  menu.classList.add('open'); updateFeed();
}
function chip(html, on, fn) {
  const b = document.createElement('button');
  b.innerHTML = html; b.className = on ? 'on' : '';
  b.addEventListener('click', e => { e.stopPropagation(); fn(); trigger('happy', 1500); });
  return b;
}

// ---------- stats screen (swipe up) ----------
function openStats() {
  const d = day();
  const cur = S.connected && !wasAway ? Math.floor((now() - workStart) / 60000) : 0;
  document.getElementById('st-today').textContent = fmtMin(d.min);
  document.getElementById('st-sessions').textContent = d.sessions;
  document.getElementById('st-longest').textContent = fmtMin(Math.max(d.longest, cur));
  document.getElementById('st-streak').textContent = `${dayStreak()} 🔥`;
  document.getElementById('st-level').textContent = `Lv ${level()} · ${store.fed} 🫐 fed · ${store.pets} pets`;
  const bars = document.getElementById('st-bars'); bars.innerHTML = '';
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(); dt.setDate(dt.getDate() - i);
    const k = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    days.push([dt.toLocaleDateString(undefined, { weekday: 'short' }), store.days[k]?.min ?? 0]);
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

for (const el of [menu, stats]) {
  el.querySelector('.close').addEventListener('click', e => { e.stopPropagation(); el.classList.remove('open'); updateFeed(); });
}
// swipe down closes stats
let sy0 = null;
stats.addEventListener('pointerdown', e => { sy0 = e.clientY; });
stats.addEventListener('pointerup', e => { if (sy0 !== null && e.clientY - sy0 > H * .2) { stats.classList.remove('open'); updateFeed(); } sy0 = null; });

// ---------- keyboard (testing in a browser) ----------
addEventListener('keydown', e => {
  const i = '1234567890'.indexOf(e.key);
  if (i >= 0) forced = MOOD_NAMES[i];
  else if (e.key === '`' || e.key === 'Escape') forced = null;
  else if (e.key === 'm') openMenu();
  else if (e.key === 's') openStats();
  else if (e.key === 'b') { store.berries++; save(); updateFeed(); }
  else if (e.key === 'n') onNotif({ app: 'Slack' });
});

// ---------- main loop ----------
let last = now();
function frame(t) {
  const dt = Math.min(.05, (t - last) / 1000); last = t;
  const tn = now();

  tickStats(tn);
  tickDayNight(tn);
  const want = decideMood(tn);
  if (want !== mood && (tn - moodSince > 1500 || PRIORITY.has(want) || forced)) { mood = want; moodSince = tn; }
  const M = MOODS[mood];

  const PREVIEW = document.documentElement.classList.contains('preview');
  const k = PREVIEW ? 1 : 1 - Math.exp(-dt * 5);
  const tc = moodColor(mood, t);
  const dh = ((tc[0] - P.c[0] + 540) % 360) - 180;
  P.c[0] = (P.c[0] + dh * (mood === 'dizzy' ? 1 : k) + 360) % 360;
  P.c[1] = lerp(P.c[1], tc[1], k); P.c[2] = lerp(P.c[2], tc[2], k);
  KEYS.forEach(key => P[key] = lerp(P[key], M[key] ?? DEF[key] ?? 0, k));
  P.look = lerp(P.look, S.typing && mood !== 'asleep' ? 1 : 0, k);

  // gaze: cursor, but glance down while typing, sideways when suspicious, up-right at notifications
  let tx = clamp((S.x - .5) * 2.2, -1, 1), ty = clamp((S.y - .5) * 2.2, -1, 1);
  tx = lerp(tx, tx * .3, P.look); ty = lerp(ty, 1, P.look);
  tx = lerp(tx, .95, P.side); ty = lerp(ty, .1, P.side);
  if (tn < S.notifUntil) { tx = .9; ty = -.9; }
  if (mood === 'asleep') { tx = 0; ty = .3; }
  const gk = PREVIEW ? 1 : 1 - Math.exp(-dt * 14);
  gx = lerp(gx, tx, gk); gy = lerp(gy, ty, gk);

  if (tn > nextBlink) { blink = tn; nextBlink = tn + 2200 + Math.random() * 4000; }
  const bp = (tn - blink) / 150;               // blink lasts 150 ms of real time
  const blinkLid = bp >= 0 && bp < 1 ? Math.sin(bp * Math.PI) : 0;
  jump = Math.max(0, jump - dt * 2.5);
  const night = nightLevel();
  const nightLid = mood === 'asleep' ? 0 : night === 2 ? .2 : night === 1 ? .1 : 0;

  draw(t, blinkLid, nightLid);
  dot.style.background = S.connected ? '#3ddc84' : '#555';
  lbl.textContent = mood + (S.connected ? '' : ' · not connected');
  requestAnimationFrame(frame);
}

updateFeed();
setInterval(updateFeed, 2000);
connect();
requestAnimationFrame(frame);
