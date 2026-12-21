#!/usr/bin/env bash
# One-time laptop setup for Bluey. Safe to re-run (also use it after editing the face).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
UUID=bluey@local
EXT_DIR="$HOME/.local/share/gnome-shell/extensions/$UUID"

echo "• Building phone app"
"$ROOT/android/build.sh" >/dev/null

echo "• Installing GNOME extension"
mkdir -p "$EXT_DIR"
cp -r "$ROOT/extension/$UUID/." "$EXT_DIR/"
gsettings set org.gnome.shell disable-user-extensions false
python3 - "$UUID" <<'PY'
import ast, subprocess, sys
uuid = sys.argv[1]
cur = subprocess.run(["gsettings", "get", "org.gnome.shell", "enabled-extensions"],
                     capture_output=True, text=True).stdout.strip()
lst = ast.literal_eval(cur.replace("@as ", "")) if cur else []
if uuid not in lst:
    lst.append(uuid)
    subprocess.run(["gsettings", "set", "org.gnome.shell", "enabled-extensions", str(lst)], check=True)
PY

echo "• USB permission for accessory mode (asks for your password once)"
if ! cmp -s "$ROOT/laptop/51-bluey.rules" /etc/udev/rules.d/51-bluey.rules; then
  sudo install -m 644 "$ROOT/laptop/51-bluey.rules" /etc/udev/rules.d/51-bluey.rules
  sudo udevadm control --reload-rules && sudo udevadm trigger --subsystem-match=usb
fi

echo "• Installing USB link (starts with your login)"
chmod +x "$ROOT/laptop/bluey-link.py"
mkdir -p "$HOME/.config/systemd/user"
systemctl --user disable --now bluey-usb.service 2>/dev/null || true
rm -f "$HOME/.config/systemd/user/bluey-usb.service"
cat > "$HOME/.config/systemd/user/bluey-link.service" <<UNIT
[Unit]
Description=Bluey phone USB link (Android Open Accessory)

[Service]
ExecStart=/usr/bin/python3 -u $ROOT/laptop/bluey-link.py
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable bluey-link.service
systemctl --user restart bluey-link.service

if command -v adb >/dev/null && adb devices 2>/dev/null | grep -q 'device$'; then
  echo "• Phone found with USB debugging, updating app"
  adb install -r "$ROOT/android/Bluey.apk" >/dev/null && echo "  installed"
fi

echo
echo "Done. Log out and back in once so GNOME loads the extension (Wayland requirement)."
