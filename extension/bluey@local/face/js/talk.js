'use strict';
// ============ Bluey talk: small, context-aware speech bubbles that never nag ============
//
// prio 2 = important (session done, battery) — shown even in quiet mode
// prio 1 = contextual (welcome back, long focus, late)  — waits until you stop typing
// prio 0 = chit-chat (idle thoughts, reactions)          — only when there's room for it

const LINES = {
  hello_morning:   ['Good morning! What are we working on today?', 'Morning! Ready when you are.'],
  hello_afternoon: ['Hey! What are we working on today?', 'Good afternoon! Nice to see you.'],
  hello_evening:   ["Evening! Let's keep it gentle tonight.", 'Hey there, good evening.'],
  welcome:         ['Welcome back!', "Oh, you're back!", 'Hi again!'],
  still_here:      ["Hey, I'm still here!", 'Just keeping you company.'],
  long_focus:      ["You've been focused for a while. Want a little break?", 'Long stretch! Maybe some water?'],
  stretch:         ['Want to take a quick stretch break?', 'Stretch with me?'],
  sleepy:          ["I'm getting sleepy...", '*yawn*... still here.'],
  session_done:    ['Nice work! We finished another session.', 'That was a productive session!'],
  focus_start:     ["Let's focus. I'll be right here.", 'Deep work time. I got your back.'],
  break_over:      ['Break over. Ready for another round?', 'Feeling fresh? Back at it?'],
  busy:            ["You seem busy. I'll stay quiet."],
  late:            ["It's getting late. Maybe we should wrap up?", "It's late... rest soon?"],
  distract:        ['Hmm... is this focus time?', 'Just a quick peek, right?'],
  switching:       ['So many windows!', 'Slow down, one thing at a time.'],
  power:           ['Ahh, power. Thank you!'],
  battery:         [b => `Battery at ${b}%. Plug in?`],
  hot:             [c => `Phew, ${c}°C in there!`],
  notif:           [a => `${a} wants you.`],
  idle:            ['I like it here.', 'Hm hm hm...', 'Nice and cozy.', 'What a calm day.', '*wiggles*'],
  pet:             ['Hehe.', 'That tickles!', 'Mmm, nice.', 'More please.'],
  poke:            ['Oh!', 'Eep!', 'Boop!'],
  annoyed:         ['Hey! Gently, please.', 'Okay okay, I’m awake!'],
  shake:           ['Whoa, whoa!', 'Everything is spinning...'],
  treat:           ['Yum!', 'Nom nom. Thank you!'],
  wake:            ['Mm? Oh, hi.', 'Five more minutes...'],
  ball:            ['Ball!'],
};
const KEY_COOLDOWN = { long_focus: 40, stretch: 20, late: 30, busy: 60, distract: 10, idle: 4, still_here: 15,
                       sleepy: 10, switching: 5, notif: 1, shake: 1, pet: .3, poke: .2, annoyed: .5 };   // minutes
const GAP = { off: Infinity, rare: 10, normal: 4, chatty: 1.5 };                                       // minutes
const PERSONA_CHAT = { cheerful: 1, chill: 1.6, sleepy: 1.3 };

const bubble = { text: '', until: 0, born: 0 };
const lineUsed = {}, keyUsed = {};
let lastSpoke = -Infinity, pending = null;

// low-level: show a bubble right now
function say(text, ms) {
  ms ??= clamp(1800 + text.length * 55, 2200, 6500);
  bubble.text = text; bubble.until = now() + ms; bubble.born = now();
  lastSpoke = now();
}

function busyTyping() { return now() - S.lastTyping < 5000; }

function chooseLine(key, arg) {
  const lines = LINES[key]; if (!lines) return null;
  const t = now();
  // never repeat a line within 25 minutes if there's another option; otherwise use the least recent
  const sorted = lines.map((l, i) => [l, lineUsed[key + i] ?? -Infinity, i]).sort((a, b) => a[1] - b[1]);
  const fresh = sorted.filter(s => t - s[1] > 25 * 60000);
  const [l, , i] = fresh.length ? pick(fresh) : sorted[0];
  lineUsed[key + i] = t;
  return typeof l === 'function' ? l(arg) : l;
}

// talk(key, prio, arg, force): ask Bluey to say something from a category
function talk(key, prio = 0, arg = null, force = false) {
  if (PREVIEW) return false;
  const t = now(), mode = store.talk;
  if (mode === 'off') return false;
  if (store.quiet && prio < 2) return false;
  if (focusing() && prio < 2) return false;                     // never interrupt deep work
  const cd = (KEY_COOLDOWN[key] ?? 3) * 60000;
  if (t - (keyUsed[key] ?? -Infinity) < cd) return false;
  if (prio < 2 && !force) {
    if (bubble.until > t) return false;
    if (busyTyping()) {                                         // hold contextual lines until you pause
      if (prio === 1) pending = { key, prio, arg, expires: t + 90000 };
      return false;
    }
    if (prio === 0) {
      const gap = GAP[mode] * 60000 * (PERSONA_CHAT[store.persona] ?? 1);
      if (t - lastSpoke < gap) return false;
    }
  }
  const text = chooseLine(key, arg);
  if (!text) return false;
  keyUsed[key] = t;
  say(text);
  return true;
}

// reactions to your touch: only sometimes, so it stays charming
function talkReact(key, chance = .35) {
  if (Math.random() < chance) talk(key, 0, null, true);
}

let nextIdleThought = now() + 6 * 60000;
function tickTalk(t) {
  if (pending) {
    if (t > pending.expires) pending = null;
    else if (!busyTyping() && bubble.until < t) { const p = pending; pending = null; talk(p.key, p.prio, p.arg); }
  }
  if (t > nextIdleThought) {
    nextIdleThought = t + (3 + Math.random() * 6) * 60000;
    if (!S.connected || S.idle > 30000 || S.locked) return;
    if (t - S.lastTyping < 60000) return;                       // only in calm moments
    talk(Math.random() < .25 ? 'still_here' : 'idle', 0);
  }
}
