'use strict';
// ============ Bluey brain: inputs from the laptop, moods, focus sessions, stats ============

// Expressions for the plush face.
// open: eye openness. happy: ^^ eyes. sleep: closed ‿ eyes. big: eye size. flat: annoyed flat lids.
// smile (-1..1). mo: mouth open. o: little "o" mouth. blush. tilt: head tilt. chew. dz: dizzy swirl eyes. side: side-eye.
// fx: lines (little yellow dashes), q (?), zz, hearts, sweat, tear, grr.
const MOODS = {
  calm:       { open: 1, smile: .45, blush: .55 },
  focused:    { open: .85, flat: .12, smile: .2, blush: .4 },
  happy:      { happy: 1, smile: 1, mo: .55, blush: .95, lines: 1 },
  curious:    { open: 1, big: 1.1, o: .35, smile: .1, blush: .5, tilt: .2, q: .7 },
  surprised:  { open: 1, big: 1.28, o: 1, blush: .45, lines: 1 },
  annoyed:    { open: 1, flat: .5, smile: -.35, blush: .25, grr: 1, tilt: -.06 },
  suspicious: { open: 1, flat: .38, smile: -.1, blush: .3, side: 1 },
  sleepy:     { open: .3, smile: .3, blush: .45, zz: .5 },
  asleep:     { sleep: 1, smile: .35, blush: .5, zz: 1 },
  relaxed:    { sleep: 1, smile: .55, blush: .6 },
  sad:        { open: 1, big: 1.08, smile: -.55, blush: .3, tear: 1 },
  worried:    { open: 1, big: 1.12, smile: -.3, blush: .2, sweat: 1 },
  hot:        { open: .7, smile: -.1, mo: .35, blush: 1, sweat: 1 },
  love:       { happy: 1, smile: .85, mo: .2, blush: 1, hearts: 1, tilt: .1 },
  chomp:      { happy: .8, smile: .5, chew: 1, blush: .8 },
  yawn:       { open: .15, mo: 1, o: .4, smile: 0, blush: .3 },
  dizzy:      { open: 1, dz: 1, smile: -.1, mo: .3, blush: .4 },
  stretchy:   { happy: 1, o: .8, smile: .3, blush: .7 },
};
const KEYS = ['open', 'happy', 'sleep', 'big', 'flat', 'smile', 'mo', 'o', 'blush', 'tilt', 'chew', 'dz', 'side',
              'lines', 'q', 'zz', 'hearts', 'sweat', 'tear', 'grr'];
const DEF = { big: 1 };
const MOOD_NAMES = ['calm', 'happy', 'curious', 'surprised', 'annoyed', 'sleepy', 'asleep', 'love', 'sad', 'dizzy'];

const DISTRACT = /youtube|instagram|netflix|reddit|facebook|twitter|\bx\.com\b|tiktok|twitch|prime video|hotstar|9gag/i;
const WORK_APP = /code|jetbrains|idea|pycharm|webstorm|android-studio|terminal|kitty|alacritty|konsole|tilix|obsidian|libreoffice|notion|figma|zed|sublime|gedit|texstudio|claude/i;

const now = () => performance.now();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const pick = a => a[Math.floor(Math.random() * a.length)];

// ---------------- persistent store ----------------
const dkey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => dkey(new Date());
const STORE_KEY = 'bluey.v2';
const store = (() => {
  let s = null, old = {};
  try { s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) {}
  if (!s) {      // first run of the plush version: keep stats from the fruit version
    try { old = JSON.parse(localStorage.getItem('bluey.v1') || '{}'); } catch (e) {}
    s = { days: old.days, berries: old.berries, fed: old.fed, pets: old.pets, lastGreet: old.lastGreet, hinted: false };
    for (const k in s) if (s[k] === undefined) delete s[k];
  }
  return Object.assign({
    days: {}, berries: 0, fed: 0, pets: 0, lastGreet: '', hinted: false,
    fur: 'cream', outfit: 'none', hat: 'none', eyewear: 'none', hp: false, bg: 'studio',
    anim: 'lively', talk: 'normal', quiet: false, persona: 'cheerful', focusMin: 25,
  }, s);
})();
// preview overrides for screenshots — not saved
const _qs = new URLSearchParams(location.search);
const PREVIEW = _qs.has('preview');
for (const k of ['fur', 'outfit', 'hat', 'eyewear', 'bg', 'persona']) if (_qs.get(k)) store[k] = _qs.get(k);
if (_qs.get('hp')) store.hp = _qs.get('hp') !== '0';
if (PREVIEW) { store.lastGreet = today(); store.hinted = true; document.documentElement.classList.add('preview'); }
function save() { if (PREVIEW) return;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) {} }
function day(key = today()) { return store.days[key] ??= { min: 0, sessions: 0, longest: 0 }; }
function dayStreak() {
  const d = new Date(); let n = 0;
  if ((store.days[today()]?.min ?? 0) < 25) d.setDate(d.getDate() - 1);   // today still in progress
  for (;;) {
    if ((store.days[dkey(d)]?.min ?? 0) >= 25) { n++; d.setDate(d.getDate() - 1); } else return n;
  }
}

// ---------------- live state ----------------
const S = { x: .5, y: .5, idle: 0, locked: false, connected: false, typing: false, lastTyping: -1e9,
            app: '', title: '', bat: null, ac: true, temp: null, notifUntil: 0 };
let lastLocalInput = now();
let workStart = now(), lastMilestone = 0, wasAway = false;
let transient = null;
let forced = _qs.get('mood');
if (forced && !MOODS[forced]) forced = null;
let mood = 'calm', moodSince = 0;
let distractSince = 0, lastWorkCheer = 0, warnedBat = false, warnedHot = false;
let activeSec = 0, lastSecond = now();
const moves = [], switches = [];

function trigger(m, ms) { transient = { m, until: now() + ms }; }
function isTransient(m) { return transient && transient.m === m && now() < transient.until; }

// ---------------- focus sessions (pomodoro) ----------------
const sess = { phase: 'idle', start: 0, until: 0 };
function startFocus(min = store.focusMin) {
  sess.phase = 'focus'; sess.start = now(); sess.until = now() + min * 60000;
  trigger('happy', 1800); hop();
  talk('focus_start', 2);
}
function stopFocus() {
  sess.phase = 'idle';
  lastMilestone = Math.floor((now() - workStart) / (25 * 60000));
}
function tickFocus(t) {
  if (sess.phase === 'focus' && t >= sess.until) {
    sess.phase = 'break'; sess.start = t; sess.until = t + 5 * 60000;
    store.berries++; day().sessions++; save();
    trigger('happy', 5000);
    petCelebrate();
    talk('session_done', 2);
    setTimeout(() => talk('stretch', 1), 12000);
  } else if (sess.phase === 'break' && t >= sess.until) {
    stopFocus();
    talk('break_over', 1);
  }
}
const focusing = () => sess.phase === 'focus';

// ---------------- messages from the laptop ----------------
function onState(d) {
  const nx = d.w ? d.x / d.w : .5, ny = d.h ? d.y / d.h : .5;
  const dist = Math.hypot(nx - S.x, ny - S.y);
  if (dist > 0) moves.push([now(), dist]);
  S.x = nx; S.y = ny; S.idle = d.i; S.locked = !!d.l; S.typing = !!d.k;
  if (S.typing) S.lastTyping = now();
}

function onFocus(d) {
  const t = now();
  const wasWork = WORK_APP.test(S.app);
  S.app = d.app || ''; S.title = d.title || '';
  const distracted = DISTRACT.test(S.title) || DISTRACT.test(S.app);
  if (distracted && !distractSince) distractSince = t;
  if (!distracted) distractSince = 0;
  if (d.initial) return;
  if (d.sw) {
    switches.push(t);
    while (switches.length && t - switches[0] > 10000) switches.shift();
    if (switches.length >= 6) { trigger('annoyed', 4000); talk('switching', 1); switches.length = 0; return; }
    if (WORK_APP.test(S.app) && !wasWork && t - lastWorkCheer > 60000) { lastWorkCheer = t; trigger('happy', 1500); }
  }
}

function onInfo(d) {
  const wasAc = S.ac;
  S.bat = d.bat; S.ac = !!d.ac; S.temp = d.temp;
  if (S.ac && !wasAc && S.bat !== null && S.bat <= 30) { trigger('happy', 3000); talk('power', 1); }
  if (S.bat !== null && S.bat <= 15 && !S.ac && !warnedBat) { warnedBat = true; talk('battery', 2, S.bat); }
  if (S.ac || (S.bat ?? 100) > 20) warnedBat = false;
  if ((S.temp ?? 0) >= 85 && !warnedHot) { warnedHot = true; talk('hot', 2, Math.round(S.temp)); }
  if ((S.temp ?? 0) < 78) warnedHot = false;
}

function onNotif(d) {
  S.notifUntil = now() + 3000;
  if (!transient || now() > transient.until) trigger('curious', 2200);
  talk('notif', 0, d.app || 'Something');
}

// ---------------- connection ----------------
// Two ways in: the Android app pushes USB data via blueyFeed() (no USB debugging needed),
// or a websocket (browser testing on the laptop).
let wsUp = false, usbLast = 0;
function updateConnected() {
  const was = S.connected;
  S.connected = wsUp || now() - usbLast < 4000;
  if (S.connected && !was) greet();
  if (!S.connected && was) S.locked = false;
}
function handleMsg(d) {
  if (d.t === 's') onState(d);
  else if (d.t === 'f') onFocus(d);
  else if (d.t === 'i') onInfo(d);
  else if (d.t === 'n') onNotif(d);
}
window.blueyFeed = raw => {
  let d; try { d = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return; }
  usbLast = now(); updateConnected();
  handleMsg(d);
};
window.blueyLinkLost = () => { usbLast = 0; updateConnected(); };
setInterval(updateConnected, 1000);

const WS_URL = location.protocol.startsWith('http') ? `ws://${location.host}/ws` : 'ws://127.0.0.1:8765/ws';
function connect() {
  if (PREVIEW) return;
  let ws;
  try { ws = new WebSocket(WS_URL); } catch (e) { setTimeout(connect, 3000); return; }
  ws.onopen = () => { wsUp = true; updateConnected(); };
  ws.onmessage = ev => { let d; try { d = JSON.parse(ev.data); } catch (e) { return; } handleMsg(d); };
  ws.onclose = () => { wsUp = false; updateConnected(); setTimeout(connect, 3000); };
  ws.onerror = () => { try { ws.close(); } catch (e) {} };
}

function greet() {
  if (store.lastGreet === today()) return;
  store.lastGreet = today(); save();
  const h = new Date().getHours();
  trigger('happy', 3000); petWave();
  talk(h < 12 ? 'hello_morning' : h < 17 ? 'hello_afternoon' : 'hello_evening', 1);
  if (!store.hinted) {
    store.hinted = true; save();
    setTimeout(() => say('Tip: hold me to dress me up. Tap the clock to focus.', 6500), 6000);
  }
}

// ---------------- stats: count active focus time ----------------
function tickStats(t) {
  if (t - lastSecond < 1000) return;
  lastSecond = t;
  if (!S.connected || S.locked || S.idle >= 30000) return;
  activeSec++;
  if (activeSec % 60 === 0) {
    const d = day();
    d.min++;
    d.longest = Math.max(d.longest, Math.floor((t - workStart) / 60000));
    save();
  }
}

// ---------------- day & night ----------------
let nextYawn = now() + 60000, lastNightNudge = -Infinity;
function nightLevel() {
  const h = new Date().getHours();
  return h < 5 ? 2 : h >= 22 ? 1 : 0;
}
function tickDayNight(t) {
  const n = nightLevel();
  const sleepyish = mood === 'sleepy' || (n > 0 && (mood === 'calm' || mood === 'focused')) ||
                    (store.persona === 'sleepy' && mood === 'calm');
  if (sleepyish && t > nextYawn && !transient) {
    trigger('yawn', 2200);
    nextYawn = t + (mood === 'sleepy' ? 20000 : 90000 + Math.random() * 120000);
  }
  if (n >= 1 && S.connected && S.idle < 30000 && t - lastNightNudge > 30 * 60000) {
    lastNightNudge = t;
    talk('late', 1);
  }
}

// ---------------- the mood decision ----------------
const PRIORITY = new Set(['asleep', 'happy', 'annoyed', 'dizzy', 'love', 'chomp', 'curious', 'surprised', 'yawn']);
let saidLong = 0, saidBusy = -Infinity;
function decideMood(t) {
  if (!S.connected) S.idle = t - lastLocalInput;
  if (S.locked || S.idle >= 120000) wasAway = true;
  else if (wasAway && S.idle < 2000) {
    wasAway = false; workStart = t; saidLong = 0;
    if (!focusing()) lastMilestone = 0;
    trigger('happy', 3500);
    setTimeout(() => talk('welcome', 1), 2600);
  }
  const work = t - workStart;
  const ms = Math.floor(work / (25 * 60000));
  if (sess.phase === 'idle' && ms > lastMilestone && S.idle < 30000) {     // automatic sessions
    lastMilestone = ms;
    if (S.connected) { store.berries++; day().sessions++; save(); trigger('happy', 4000); talk('session_done', 2); petCelebrate(); }
  }
  if (!focusing() && work > 50 * 60000 && !saidLong && S.idle < 30000) { saidLong = t; talk('long_focus', 1); }
  if (t - S.lastTyping < 2000 && t - saidBusy > 60 * 60000 && work > 15 * 60000 && !focusing()) {
    saidBusy = t; talk('busy', 1, null, true);
  }
  while (moves.length && t - moves[0][0] > 1000) moves.shift();
  const shake = moves.reduce((a, m) => a + m[1], 0);
  if (shake > 3.5 && !isTransient('dizzy')) { trigger('dizzy', 2600); moves.length = 0; talk('shake', 0); }

  if (forced) return forced;
  if (S.locked) return 'asleep';
  if (transient && t < transient.until) return transient.m;
  transient = null;
  if (S.idle >= 120000) return 'asleep';
  if (S.idle >= 30000) return 'sleepy';
  if ((S.temp ?? 0) >= 85) return 'hot';
  if (S.bat !== null && S.bat <= 15 && !S.ac) return 'worried';
  if (distractSince && t - distractSince > 8000) {
    if (t - distractSince < 9000) talk('distract', 1);
    return 'suspicious';
  }
  if (focusing() || work >= 10 * 60000) return 'focused';
  return 'calm';
}
