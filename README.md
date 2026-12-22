# Bluey — a plush focus friend for Linux + Android

Bluey is a small, fluffy plush companion who lives on your Android phone, propped up next to your laptop. It follows your laptop's mouse cursor, wanders around, sits, stretches, naps under a blanket when you lock up, joins your focus sessions and, now and then, says something nice. Plug the phone in over USB and Bluey just opens. No Wi-Fi pairing, no USB debugging, no developer options.

![Bluey](docs/img/hero.png)

## Demo

<!-- Demo video: on GitHub, click ✏️ to edit this README, then drag your .mp4 file right below this line. GitHub uploads it and embeds a player. -->

*Video coming soon.*

## Inspired by

This project is inspired by **[Bluey by Riley](https://github.com/rbrown101010/bluey-by-riley)** (rbrown101010): a blueberry character on an iPhone that watches your Mac and uses OpenAI to nudge you back on task. I loved the idea of a little desk buddy that keeps you company while you work, so I built my own take on it from scratch for a completely different setup, with its own features.

| | Bluey by Riley | This project |
|---|---|---|
| Laptop | macOS menu bar app (Swift) | Linux, GNOME on Wayland (GNOME Shell extension + Python) |
| Phone | iPhone (SwiftUI) | Android (tiny native app, built without Gradle) |
| Connection | Wi-Fi + QR pairing | **USB cable**, Android Open Accessory: plug in and it opens by itself |
| How it judges focus | Screenshots sent to OpenAI | **No AI, no screenshots, no API key.** Activity, idle time, app and window title stay on your machine |
| Personality | Speech bubbles, voice input, nudges with a pointer | A little **autonomous pet**: walks, sits, stretches, naps, peeks, plays; context-aware speech bubbles you can tune or silence |
| Look | Blueberry character | Soft plush creature drawn as a 2.5D rig (front / ¾ / side / back), 6 fur colors, outfits and backgrounds |
| Extras | Focus sessions with a timeline | **Pomodoro companion, petting & poking, shake, treats, stats & streaks** |

None of the original code is used here; everything in this repo was written for this project.

## Features

### A tiny living companion
![Poses](docs/img/poses.png)

Bluey isn't a static face. It has a small behavior engine with its own rhythm:

- **Follows your cursor**: its eyes and head track your laptop's real cursor (~60×/s, Wayland, all apps). Move the mouse a lot and it strolls over to that side of the phone screen.
- **Wanders** to random spots, **sits** when idle, **stretches** after sitting a while, **looks around** curiously, **lies down** to relax and **peeks** in from the edge of the screen.
- **Little activities**, only occasionally: dancing, listening to music with headphones, playing with a tiny ball, typing on its own tiny laptop.
- **Sleeps** under a blanket when the laptop is locked (or after 2 minutes idle) and **wakes up** with a stretch and a "Welcome back!" when you return.
- **Calm during deep work**: while you're typing steadily it sits still and keeps quiet.
- Every pose is a set of eased values, so walking → sitting → lying → stretching all blend smoothly. It blinks on its own and breathes.

**Personality** (Cheerful, Chill, Sleepy) changes how often it wanders, naps or plays. **Animation** (Lively, Gentle, Still) lets you tone movement down: *Still* keeps Bluey in place with just eyes, expressions and naps.

### Expressions
![Expressions](docs/img/moods.png)

Simple and plush-like: dot eyes, a tiny smile and blush, plus happy ^^ eyes, curious tilt, surprised "o", sleepy, annoyed, sad, love, dizzy, worried and hot. Small accents (yellow cheer lines, z's, hearts, notes, a ?) appear only when they mean something.

| Expression | When it happens |
|---|---|
| calm / focused | normal work / 10+ minutes of steady work or a focus session |
| happy | a finished session, coming back from a break, tapping Bluey's head |
| curious | a notification arrives (it glances up and shows which app) |
| surprised | you poke its belly, or wake it up |
| annoyed | 6 window switches in 10 s, or 4 pokes in a row |
| suspicious | 8+ seconds on YouTube, Instagram, Netflix, Reddit and friends |
| sleepy / asleep | 30 s / 2 min idle, or the laptop is locked |
| love | you stroke Bluey |
| dizzy | you shake the mouse or the phone |
| worried / hot | battery ≤ 15% unplugged / CPU above 85 °C |

### Talks to you (a little)
Small speech bubbles, never a chat window:
*"Hey! What are we working on today?"*, *"You've been focused for a while. Want a little break?"*, *"Nice work! We finished another session."*, *"You seem busy. I'll stay quiet."*, *"It's getting late. Maybe we should wrap up?"*, *"Welcome back!"* and more.

- Context-aware: greetings by time of day, break nudges after long stretches, late-night wrap-up, distraction check, battery and heat warnings.
- Never interrupts: nothing during a focus session, and contextual lines wait until you stop typing.
- Doesn't repeat itself: each line has a cooldown and the same sentence won't come back for a while.
- **Talking**: Off / Rare / Normal / Chatty. **Quiet mode**: only important things (session done, low battery).

### Focus companion
Tap the clock (or pick 25/50 min in the menu) to start a session. Bluey cheers, sits at its tiny laptop with glasses on and stays calm; the ambient screen shows a minimal countdown and a thin progress line. When the session ends it celebrates, you earn a treat 🍪, and it suggests a stretch during the 5-minute break. Without a timer, every 25 minutes of steady work counts as a session too.

### Petting & interactions

| Do this | Bluey does |
|---|---|
| Tap its head | a happy wiggle or a wave |
| Poke its belly | surprised hop (keep poking and it gets annoyed) |
| Stroke it | leans into your finger, heart eyes |
| Tap the floor | walks over there |
| Tap it while it naps | wakes up with a stretch |
| Shake the phone | dizzy |
| Long-press | customization |
| Swipe up | stats & streaks |
| Tap 🍪 | eats a treat (levels up every 5) |

### Ambient mode & laptop info
The default screen is just Bluey, a minimal clock, the date with laptop battery (and CPU temperature when it runs hot), and a bell above Bluey's head when a notification arrives (app name only). After 10 pm the room dims and Bluey yawns more.

### Customization
![Looks](docs/img/looks.png)

Long-press Bluey for one calm sheet: **fur** (Cream, Snow, Honey, Cocoa, Mist, Peach), **outfit** (scarf, bandana, bow tie), **head** (beanie, bow, flower, party hat), **eyewear**, **headphones**, **background** (Studio, Desk lamp, Linen, Sage, Night), **animation**, **personality**, **talking** and **quiet mode**. The default is the plain cream plush.

### Stats & streaks
Swipe up for today's focus time, sessions, longest stretch, day streak (days with 25+ focused minutes) and a 7-day chart. Stored on the phone only.

## How it works

```
 GNOME Shell extension            bluey-link (Python)              Android app
 ─────────────────────            ───────────────────              ───────────
 cursor, idle time, lock,  ──ws──▶ switches the phone into  ──USB──▶ opens by itself,
 typing, window/app,      localhost  accessory mode (AOA) and         draws Bluey in a
 battery, CPU temp,                  relays one JSON line per         WebView canvas
 notification app name               message over USB bulk
```

- **Extension** (`extension/bluey@local`): GJS, a localhost-only web + websocket server (port 8765). It also serves the face, so you can open it in a browser.
- **USB link** (`laptop/bluey-link.py`): no third-party packages. It talks to the kernel's usbfs directly, sends the [Android Open Accessory](https://source.android.com/docs/core/interaction/accessories/aoa) handshake, then streams data. This is the same mechanism car docks use, which is why no USB debugging is needed.
- **Phone app** (`android/`): a single Java activity that declares itself as the handler for the "Bluey" accessory, reads the USB stream and feeds it to the face at 60 fps. It's built with plain `aapt2`, `javac` and `d8`: no Gradle, no Android Studio.
- **Face** (`extension/bluey@local/face`): HTML canvas + vanilla JS, no libraries:
  - `brain.js`: laptop inputs, moods, focus sessions, stats
  - `talk.js`: speech bubbles (priorities, cooldowns, no-repeat, quiet mode)
  - `pet.js`: behavior engine (actions, cursor following, wandering, sleep/wake, ball physics)
  - `draw.js`: the 2.5D plush rig (yaw-projected body parts, fur strands, poses, props, ambient HUD)
  - `ui.js`: touch & shake, customization, stats, main loop

## Setup

**You need:** Linux with GNOME 45+ (tested on Ubuntu, GNOME 46, Wayland), Python 3, an Android phone (8.0+) and a USB cable. To build the APK yourself you also need the Android SDK (build-tools + a platform) and a JDK.

1. **Laptop**
   ```bash
   git clone https://github.com/sahilkarande/bluey-focus-friend.git
   cd bluey-focus-friend
   ./install.sh
   ```
   This builds the app, installs the GNOME extension, adds a udev rule for USB accessory mode (asks for your password once) and starts the USB link with your login. Then **log out and back in** once: GNOME on Wayland loads new extensions only at login.

2. **Phone:** download `Bluey.apk` from [Releases](https://github.com/sahilkarande/bluey-focus-friend/releases/latest) (or use the one `install.sh` built in `android/`) and install it once. Open it on the phone and allow "install unknown apps" when asked, or use `adb install` if you have it.

3. **Plug in.** The first time, Android asks *"Open Bluey when this accessory is connected?"*. Tick **Always** and tap OK. From then on, plugging in opens Bluey.

## Privacy

Nothing leaves your desk. The laptop only talks to `127.0.0.1` and the USB cable: no network, no cloud, no screenshots, no AI. All behavior and conversation logic is local; there is no AI model. Window titles are only used on the phone to spot distracting sites and are never stored. Notifications pass on just the app name. Stats live in the phone's app storage.

## Tinkering

- Open `extension/bluey@local/face/index.html` in a browser to play with Bluey using your mouse. Keys: `1`–`0` force an expression, `Esc` back to auto, `w` walk, `d` dance, `h` music, `k` laptop, `g` ball, `p` peek, `l` lie down, `t` stretch, `y` look around, `f` start focus, `m` menu, `s` stats, `b` add a treat, `n` fake notification.
- Preview options for screenshots: `?preview&act=sit&mood=happy&yaw=0.6&fur=honey&outfit=scarf&hat=beanie&bg=linen&say=Hello`. `docs/make-screenshots.sh` regenerates every image in this README.
- After changes: run `./install.sh`, log out and back in if you touched the extension, and reinstall the APK on the phone.
- Logs: `journalctl --user -u bluey-link -f` (USB link) and `journalctl --user -b /usr/bin/gnome-shell | grep -i bluey` (extension).

## Project layout

```
extension/bluey@local/   GNOME Shell extension + the face (face/index.html, face/js/*)
laptop/bluey-link.py     USB accessory link (Python, no dependencies)
laptop/51-bluey.rules    udev rule for accessory mode
android/                 Android app (manifest, one activity, icon) + build.sh
install.sh               one-shot laptop setup
docs/                    screenshots + make-screenshots.sh
```

## License

MIT. See [LICENSE](LICENSE).
