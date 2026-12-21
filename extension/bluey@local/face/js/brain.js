'use strict';
// ============ Bluey brain: inputs from the laptop, moods, stats ============

// c: colour [h,s,l]. lid: top eyelid. se: happy ^^ eyes. br: brow raise. bt: brow tilt (+ worried, - angry)
// ba: one brow up. sm: smile. op: mouth open. o: little "o" mouth. bl: blush. bo: bounce. ps: pupil size.
// sp: sparkles. dz: dizzy. puff: puffed up. tear. zz: sleeping z's. side: side-eye. sweat. hearts. chew.
// props: laptop, burst (happy lines), question (?), apps (YouTube/Instagram/Netflix), blanket.
const MOODS = {
  calm:       { c: [236, 70, 54], o: 1, bl: .35 },
  focused:    { c: [244, 68, 48], lid: .3, br: -.3, bt: -.35, sm: -.25, bl: .25, ps: .9, laptop: 1 },
  happy:      { c: [214, 80, 56], se: 1, br: .5, sm: 1, op: .8, bl: .9, bo: 1, burst: 1 },
  excited:    { c: [275, 82, 62], br: .8, sm: 1, op: 1, bl: .8, bo: 1.6, ps: 1.25, sp: 1 },
  curious:    { c: [196, 62, 50], lid: .05, br: .3, ba: 1, o: .6, bl: .4, ps: 1.1, question: 1 },
  dizzy:      { c: [0, 70, 55], lid: .1, br: .4, ba: -.6, sm: -.2, op: .3, o: .4, bl: .3, bo: .5, ps: .8, dz: 1 },
  angry:      { c: [352, 72, 50], lid: .25, br: -.4, bt: -1, sm: -.6, bl: .1, ps: .75, puff: 1 },
  sad:        { c: [215, 28, 48], lid: .3, br: .2, bt: .8, sm: -.8, ps: 1.15, tear: 1 },
  sleepy:     { c: [230, 48, 44], lid: .75, br: -.1, bt: .3, op: .7, sm: .02, bl: .3, blanket: 1, zz: .6 },
  asleep:     { c: [230, 30, 34], lid: 1, br: -.2, bt: .2, sm: .1, zz: 1, blanket: 1 },
  suspicious: { c: [256, 45, 46], lid: .5, br: -.1, bt: -.5, ba: .7, sm: -.3, side: 1, ps: .85, apps: 1 },
  worried:    { c: [208, 45, 55], lid: .02, br: .7, bt: 1, sm: -.45, op: .15, ps: 1.2, sweat: 1, bl: .1 },
  hot:        { c: [14, 78, 55], lid: .35, br: .2, bt: .6, sm: -.15, op: .6, sweat: 1, bl: 1 },
  love:       { c: [322, 72, 64], se: 1, br: .4, sm: .8, op: .2, bl: 1, hearts: 1, bo: .3 },
  chomp:      { c: [198, 85, 58], se: .7, br: .45, sm: .5, chew: 1, bl: .8, bo: .4 },
  yawn:       { c: [226, 50, 46], lid: .75, br: .3, bt: .4, op: 1.2, sm: .02, bl: .1 },
};
const KEYS = ['lid','se','br','bt','ba','sm','op','o','bl','bo','ps','sp','dz','puff','tear','zz',
              'side','sweat','hearts','chew','look','laptop','burst','question','apps','blanket'];
const DEF = { ps: 1 };
const MOOD_NAMES = Object.keys(MOODS);

const DISTRACT = /youtube|instagram|netflix|reddit|facebook|twitter|\bx\.com\b|tiktok|twitch|prime video|hotstar|9gag/i;
const WORK_APP = /code|jetbrains|idea|pycharm|webstorm|android-studio|terminal|kitty|alacritty|konsole|tilix|obsidian|libreoffice|notion|figma|zed|sublime|gedit|texstudio|claude/i;

const now = () => performance.now();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;

// ---------------- persistent store (stats, skins, berries) ----------------
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const STORE_KEY = 'bluey.v1';
const store = (() => {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch (e) {}
  const st = Object.assign({ days: {}, berries: 0, fed: 0, pets: 0, skin: 'blueberry', eyewear: 'glasses', hp: true,
                             hat: 'none', lastGreet: '', hinted: false }, s);
  if (st.acc) {   // migrate the old single-accessory setting
    if (st.acc === 'shades' || st.acc === 'glasses') st.eyewear = st.acc;
    else if (st.acc === 'headphones') st.hp = true;
    else if (st.acc !== 'none') st.hat = st.acc;
    delete st.acc;
  }
  return st;
})();
// preview overrides (?skin=strawberry&hat=crown&eye=shades&hp=0) — not saved
const _qs = new URLSearchParams(location.search);
if (_qs.get('skin')) store.skin = _qs.get('skin');
if (_qs.get('hat')) store.hat = _qs.get('hat');
if (_qs.get('eye')) store.eyewear = _qs.get('eye');
if (_qs.get('hp')) store.hp = _qs.get('hp') !== '0';
if (_qs.has('preview')) { store.lastGreet = today(); document.documentElement.classList.add('preview'); }   // clean screenshots
function save() { if (_qs.has('preview')) return;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) {} }
function day(key = today()) { return store.days[key] ??= { min: 0, sessions: 0, longest: 0 }; }
function dayStreak() {
  const d = new Date(); let n = 0;
  if ((store.days[today()]?.min ?? 0) < 25) d.setDate(d.getDate() - 1);   // today still in progress
  for (;;) {
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if ((store.days[k]?.min ?? 0) >= 25) { n++; d.setDate(d.getDate() - 1); } else return n;
  }
}

// ---------------- live state ----------------
const S = { x: .5, y: .5, idle: 0, locked: false, connected: false, typing: false,
            app: '', title: '', bat: null, ac: true, temp: null, notifUntil: 0 };
let lastLocalInput = now();
let workStart = now(), lastMilestone = 0, wasAway = false;
let transient = null;
let forced = new URLSearchParams(location.search).get('mood');
if (forced && !MOODS[forced]) forced = null;
let mood = 'calm', moodSince = 0;
let distractSince = 0, lastWorkCheer = 0, warnedBat = false, warnedHot = false;
let activeSec = 0, lastSecond = now();
const moves = [], switches = [];

// speech bubble
const bubble = { text: '', until: 0, born: 0 };
function say(text, ms = 3500) { bubble.text = text; bubble.until = now() + ms; bubble.born = now(); }

function trigger(m, ms) { transient = { m, until: now() + ms }; }
function isTransient(m) { return transient && transient.m === m && now() < transient.until; }

// ---------------- messages from the laptop ----------------
function onState(d) {
  const nx = d.w ? d.x / d.w : .5, ny = d.h ? d.y / d.h : .5;
  const dist = Math.hypot(nx - S.x, ny - S.y);
  if (dist > 0) moves.push([now(), dist]);
  S.x = nx; S.y = ny; S.idle = d.i; S.locked = !!d.l; S.typing = !!d.k;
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
    if (switches.length >= 6) { trigger('angry', 5000); say('Stop jumping around! 😤', 3000); switches.length = 0; return; }
    if (WORK_APP.test(S.app) && !wasWork && t - lastWorkCheer > 60000) { lastWorkCheer = t; trigger('happy', 1500); }
  }
}

function onInfo(d) {
  const wasAc = S.ac;
  S.bat = d.bat; S.ac = !!d.ac; S.temp = d.temp;
  if (S.ac && !wasAc && S.bat !== null && S.bat <= 30) { trigger('happy', 3000); say('Ahh, power! ⚡'); }
  if (S.bat !== null && S.bat <= 15 && !S.ac && !warnedBat) { warnedBat = true; say(`Battery ${S.bat}%! Plug in 🔌`, 5000); }
  if (S.ac || (S.bat ?? 100) > 20) warnedBat = false;
  if ((S.temp ?? 0) >= 85 && !warnedHot) { warnedHot = true; say(`Phew, ${Math.round(S.temp)}°C! 🥵`, 4000); }
  if ((S.temp ?? 0) < 78) warnedHot = false;
}

function onNotif(d) {
  S.notifUntil = now() + 3500;
  if (!transient || now() > transient.until) trigger('curious', 2500);
  say(`🔔 ${d.app || 'Notification'}`, 3000);
}

// ---------------- connection ----------------
// Two ways in: the Android app pushes USB data via blueyFeed() (no USB debugging needed),
// or a websocket (browser testing / adb reverse).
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
  trigger('happy', 3000);
  say(h < 12 ? 'Good morning! ☀️' : h < 17 ? 'Good afternoon! 🌤️' : 'Good evening! 🌙', 4000);
  if (!store.hinted) {
    store.hinted = true; save();
    setTimeout(() => say('Psst: long-press me for outfits, swipe up for stats', 6000), 4500);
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
function isNoon() { const h = new Date().getHours(); return h >= 12 && h < 14; }
function tickDayNight(t) {
  const n = nightLevel();
  const sleepyish = mood === 'sleepy' || (n > 0 && (mood === 'calm' || mood === 'focused'));
  if (sleepyish && t > nextYawn && !transient) {
    trigger('yawn', 2200);
    nextYawn = t + (mood === 'sleepy' ? 20000 : 90000 + Math.random() * 90000);
  }
  if (n === 2 && S.connected && S.idle < 30000 && t - lastNightNudge > 10 * 60000) {
    lastNightNudge = t;
    say("It's late... time to sleep? 🌙", 6000);
  }
}

// ---------------- the mood decision ----------------
const PRIORITY = new Set(['asleep', 'happy', 'angry', 'dizzy', 'love', 'chomp', 'curious']);
function decideMood(t) {
  if (!S.connected) S.idle = t - lastLocalInput;
  if (S.locked || S.idle >= 120000) wasAway = true;
  else if (wasAway && S.idle < 2000) {
    wasAway = false; workStart = t; lastMilestone = 0;
    trigger('happy', 4000); jump = 1; say('Welcome back! 💙');
  }
  const work = t - workStart;
  const ms = Math.floor(work / (25 * 60000));
  if (ms > lastMilestone && S.idle < 30000) {
    lastMilestone = ms; trigger('happy', 5000); jump = 1;
    if (S.connected) { store.berries++; day().sessions++; save(); say('Focus session done! +1 🫐', 5000); }
  }
  while (moves.length && t - moves[0][0] > 1000) moves.shift();
  const shake = moves.reduce((a, m) => a + m[1], 0);
  if (shake > 3.5 && !isTransient('dizzy')) { trigger('dizzy', 3000); moves.length = 0; say('Whoaaa 😵‍💫', 2000); }

  if (forced) return forced;
  if (S.locked) return 'asleep';
  if (transient && t < transient.until) return transient.m;
  transient = null;
  if (S.idle >= 600000) return 'sad';
  if (S.idle >= 120000) return 'asleep';
  if (S.idle >= 30000) return 'sleepy';
  if ((S.temp ?? 0) >= 85) return 'hot';
  if (S.bat !== null && S.bat <= 15 && !S.ac) return 'worried';
  if (distractSince && t - distractSince > 8000) {
    if (t - distractSince < 9000 && bubble.until < t) say('Hmm... 👀 is this focus time?', 3000);
    return 'suspicious';
  }
  if (work >= 90 * 60000) return 'angry';
  if (work >= 60 * 60000) return 'excited';
  if (work >= 10 * 60000) return 'focused';
  if (S.x < .03 || S.x > .97 || S.y < .03 || S.y > .97) return 'curious';
  return 'calm';
}
