#!/usr/bin/env bash
# Regenerates docs/img/*.png from the face using headless Chrome + ImageMagick.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
F="$ROOT/extension/bluey@local/face/index.html"
OUT="$ROOT/docs/img"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
FONT="$(fc-match -f '%{file}' 'DejaVu Sans:bold')"
CHROME="$(command -v google-chrome || command -v chromium || command -v chromium-browser)"
cd "$TMP"

# shot NAME "url options" [WxH] [crop]
shot() {
  "$CHROME" --headless=new --disable-gpu --window-size="${3:-700,420}" --virtual-time-budget=1500 \
    --screenshot="$1.png" "file://$F?preview&$2" 2>/dev/null
  [ -n "${4:-}" ] && convert "$1.png" -crop "$4" +repage "$1.png"
  return 0
}
grid() {   # grid OUTFILE COLS GEOMETRY name:label...
  local out=$1 cols=$2 geo=$3; shift 3
  local args=()
  for pair in "$@"; do args+=(-label "${pair#*:}" "${pair%%:*}.png"); done
  montage "${args[@]}" -tile "${cols}x" -geometry "$geo" -font "$FONT" -pointsize 15 \
    -fill '#f1e6dc' -background '#2a2120' "$out"
}
C=360x330+170+85

shot p1 "act=stand&yaw=0" "" $C & shot p2 "act=stand&yaw=-0.65" "" $C & shot p3 "act=stand&yaw=1.55" "" $C & shot p4 "act=stand&yaw=3.14" "" $C & wait
shot p5 "act=walk&yaw=0.9" "" $C & shot p6 "act=sit&mood=happy" "" $C & shot p7 "act=lie" "" $C & shot p8 "act=peek&x=.75&mood=love" "" $C & wait
shot p9 "act=wave&mood=happy" "" $C & shot p10 "act=stretch&mood=stretchy" "" $C & shot p11 "act=sleep&mood=asleep" "" $C & shot p12 "act=laptop&mood=focused" "" $C & wait
shot p13 "act=music" "" $C & shot p14 "act=dance&mood=happy" "" $C & shot p15 "act=ball&mood=happy" "" $C & shot p16 "act=stand&mood=curious" "" $C & wait
grid "$OUT/poses.png" 4 300x275+6+6 p1:Front "p2:3/4 view" p3:Side p4:Back p5:Walking p6:Sitting "p7:Lying (relax)" p8:Peek \
  p9:Waving p10:Stretching p11:Sleeping p12:Focused p13:Music p14:Dancing "p15:Playing ball" p16:Curious

E=260x170+220+135
for m in calm happy curious surprised annoyed sleepy sad love; do shot "e_$m" "act=stand&mood=$m" "" $E & done; wait
grid "$OUT/moods.png" 4 260x170+6+6 e_calm:calm e_happy:happy e_curious:curious e_surprised:surprised \
  e_annoyed:annoyed e_sleepy:sleepy e_sad:sad e_love:love

shot l1 "act=stand&fur=cream&outfit=scarf&hat=beanie&mood=happy" "" $C & shot l2 "act=stand&fur=snow&hat=flower&outfit=bowtie" "" $C &
shot l3 "act=stand&fur=honey&eyewear=glasses&outfit=bandana&bg=linen" "" $C & shot l4 "act=stand&fur=cocoa&hat=bow&bg=sage&mood=love" "" $C & wait
shot l5 "act=sit&fur=mist&hp=1&bg=night&mood=relaxed" "" $C & shot l6 "act=stand&fur=peach&hat=party&eyewear=shades&bg=desk&mood=happy" "" $C & wait
grid "$OUT/looks.png" 3 300x275+6+6 "l1:Cream · scarf + beanie" "l2:Snow · flower + bow tie" "l3:Honey · glasses (Linen)" \
  "l4:Cocoa · bow (Sage)" "l5:Mist · headphones (Night)" "l6:Peach · party hat (Desk lamp)"

shot hero "hud&act=wave&mood=happy&bg=desk&x=.5&say=Hey!%20What%20are%20we%20working%20on%20today%3F" 1000,460
cp hero.png "$OUT/hero.png"
echo "Updated $OUT"
