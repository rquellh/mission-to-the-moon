#!/bin/bash
# Photographs every flight, paused, at the moments where a path line could
# start or end in empty space, and lays the pictures out as contact sheets.
#
#   bash .claude/skills/animation-review/scripts/path-sweep.sh http://localhost:5199 <out-dir>
#
# A flight to the Moon: in its parking orbit (1:30) in the journey and Earth
# views, then at lunar orbit insertion and at splashdown in the journey view.
# A flight that stays in Earth orbit: reaching orbit, coming down (retrofire
# or deorbit) and splashdown, in the Earth view. The moments are found by
# event id (earth-orbit-insertion or in-orbit, lunar-orbit-insertion,
# retrofire or deorbit, splashdown); a flight without one of them misses that
# picture, and the script says so.
#
# Needs a dev server at the address given, Node and Google Chrome
# (tools/screenshot.mjs). About 70 pictures, 8 minutes.
set -u
base="${1:?the address of the dev server, such as http://localhost:5199}"
out="${2:?a folder for the pictures}"
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../../../.." && pwd)"
mkdir -p "$out" && out="$(cd "$out" && pwd)"
cd "$root" || exit 1

has() { grep -q "id: '$2'" "src/content/missions/$1/story.ts"; }

# shot <mission> <name> <query>
shot() {
  node tools/screenshot.mjs "$base/?mission=$1&start=explore&$3" --size 1280x800 \
    --step waitfor:body.is-ready --step wait:3000 --step "shot:$out/$1-$2.png" >/dev/null 2>&1 ||
    echo "no picture: $1 $2"
}

# at <mission> <name> <view> <event id>...: the first of the event ids the flight has.
at() {
  local mission="$1" name="$2" view="$3"
  shift 3
  for id in "$@"; do
    if has "$mission" "$id"; then
      shot "$mission" "$name" "event=$id&view=$view"
      return
    fi
  done
  echo "no event for $name on $mission (tried: $*)"
}

for dir in src/content/missions/*/; do
  mission="$(basename "$dir")"
  [ -f "$dir/flight.ts" ] || continue
  if grep -q "destination: 'earth-orbit'" "$dir/story.ts"; then
    at "$mission" earth-1-orbit earth earth-orbit-insertion in-orbit
    at "$mission" earth-2-down earth retrofire deorbit
    at "$mission" earth-3-splash earth splashdown
  else
    shot "$mission" moon-1-park-journey "t=001:30:00&view=journey"
    shot "$mission" moon-2-park-earth "t=001:30:00&view=earth"
    at "$mission" moon-3-loi-journey journey lunar-orbit-insertion
    at "$mission" moon-4-splash-journey journey splashdown
  fi
done

python3 "$here/path-sheets.py" "$out" | while read -r name size; do
  node tools/screenshot.mjs "file://$out/sheets/$name.html" --size "$size" --step wait:1200 \
    --step "shot:$out/sheets/$name.png" >/dev/null 2>&1 && echo "sheet: $out/sheets/$name.png"
done
