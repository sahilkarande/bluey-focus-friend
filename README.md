# Bluey 🫐 — a blueberry focus friend for Linux + Android

Bluey is a glossy little blueberry with glowing `</>` headphones and glasses who lives on your Android phone, propped up next to your laptop. Its eyes follow your laptop's mouse cursor, it reacts to how you work, and it falls asleep when you lock up. Plug the phone in over USB and Bluey just opens. No Wi-Fi pairing, no USB debugging, no developer options.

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
| Personality | Speech bubbles, voice input, nudges with a pointer | **16 moods**, speech bubbles, reacts to typing, apps, battery, heat, notifications and time of day |
| Look | Blueberry character | Glossy 3D-style fruit at a desk with `</>` headphones, glasses and mood props, **8 fruits** to choose from |
| Extras | Focus sessions with a timeline | **Outfits, pet & feed, levels, stats & streaks** |

None of the original code is used here; everything in this repo was written for this project.

## Features

### Follows your cursor, everywhere
A GNOME Shell extension reads the real cursor position about 60 times a second (works on Wayland, across all apps and monitors) and streams it to the phone over USB. Bluey's eyes track it smoothly, and it blinks on its own.

### 16 moods, with props
![Moods](docs/img/moods.png)

Bluey sits at its desk and brings props to match the mood: a laptop when focused, a glowing **?** when curious, a starry blanket and Zzz when sleepy, YouTube/Instagram/Netflix icons when it catches you slacking, sparkles when excited, and little cheer lines when happy.

| Mood | When it happens |
|---|---|
| calm | normal work |
| focused | 10+ minutes of steady work |
| happy | every finished 25-minute session, coming back from a break, tapping Bluey |
| excited | 60+ minute streak |
| curious | cursor in a screen corner, a notification arrives |
| dizzy | you shake the mouse |
| angry | 6 window switches in 10 seconds, 90+ minutes without a break, or poking Bluey 5 times |
| suspicious | 8+ seconds on YouTube, Instagram, Netflix, Reddit and friends |
| worried | laptop battery at 15% or below and not charging |
| hot | CPU above 85 °C |
| sleepy / asleep | 30 seconds / 2 minutes idle, or the laptop is locked |
| sad | 10+ minutes idle without locking |
| love | you stroke Bluey on the phone |

A 2-minute break resets the focus timer. Moods blend smoothly into each other and never flicker.

### Reacts to what you're doing
- **Typing:** looks down at your keyboard.
- **Apps:** cheers when you switch to VS Code, a terminal, Obsidian and similar; side-eyes distracting sites, including browser tab switches.
- **Notifications:** glances up and shows which app pinged you (just the app name, never the content).
- **Laptop info:** clock and battery on screen, worried when the battery is low, happy when you plug in, sweating when the CPU runs hot.

### Day & night
Sunglasses at lunchtime, sleepy eyes and yawns after 10 pm, a starry sky and *"It's late… time to sleep? 🌙"* after midnight, and a greeting the first time you connect each day.

### Fruits & outfits
![Fruits](docs/img/skins.png)

Long-press Bluey to dress it up: **8 fruits** (blueberry, strawberry, grape, orange, lemon, peach, green apple, kiwi), **eyewear** (glasses, sunglasses or none), **headphones** on or off, and a **hat** (party hat, crown, bow). Moods still tint each fruit.

### Pet, feed & level up
Stroke Bluey for heart eyes. Each finished 25-minute focus session earns a berry; tap 🫐 to feed it. Bluey grows a little and levels up every 5 berries.

### Stats & streaks
Swipe up for today's focus time, sessions, your longest streak, your day streak (days with 25+ focused minutes) and a 7-day chart. Everything is stored on the phone.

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
- **Face** (`extension/bluey@local/face`): HTML canvas + vanilla JS (`brain.js` moods & stats, `draw.js` rendering, `ui.js` gestures).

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

## Gestures

| Do this | Bluey does |
|---|---|
| Tap | giggles (5 quick taps make it annoyed) |
| Stroke | heart eyes |
| Long-press | outfit menu |
| Swipe up | stats & streaks |
| Tap 🫐 | eats a berry |

## Privacy

Nothing leaves your desk. The laptop only talks to `127.0.0.1` and the USB cable: no network, no cloud, no screenshots, no AI. Window titles are only used on the phone to spot distracting sites and are never stored. Notifications pass on just the app name. Stats live in the phone's app storage.

## Tinkering

- Open `extension/bluey@local/face/index.html` in a browser to play with the face using your mouse. Keys `1`–`0` force a mood, `Esc` goes back to auto, `m` opens the outfit menu, `s` the stats, `b` adds a berry, `n` fakes a notification. URL options: `?mood=happy&skin=orange&hat=crown&eye=shades&hp=0`.
- After changes: run `./install.sh`, log out and back in if you touched the extension, and reinstall the APK on the phone.
- Logs: `journalctl --user -u bluey-link -f` (USB link) and `journalctl --user -b /usr/bin/gnome-shell | grep -i bluey` (extension).

## Project layout

```
extension/bluey@local/   GNOME Shell extension + the face (face/index.html, face/js/*)
laptop/bluey-link.py     USB accessory link (Python, no dependencies)
laptop/51-bluey.rules    udev rule for accessory mode
android/                 Android app (manifest, one activity, icon) + build.sh
install.sh               one-shot laptop setup
docs/img/                screenshots
```

## License

MIT. See [LICENSE](LICENSE).
