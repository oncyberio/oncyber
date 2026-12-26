#!/bin/bash
# Packs the `oncyber` command from this checkout and makes the three kinds of
# game with it, as a person would: a plain one, one with the rounds example,
# and the furnished one. Then runs each one's own tests.
#
#   handoff/empty-starter/make-games.sh /tmp/trial
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="${1:?make-games.sh <an empty folder to work in>}"
mkdir -p "$out" && cd "$out" && out="$PWD"
pack="$out/$(cd "$here/../../games/cli" && npm pack --silent --pack-destination "$out" | tail -1)"
make() { # id, name, flags
    npx --yes --package="$pack" oncyber new "$1" --name "$2" ${3:-} >"$out/new-$1.log" 2>&1
    (cd "$1" && npm pkg set "devDependencies.oncyber=file:$pack" && npm install --no-audit --no-fund >/dev/null)
}
make tile-rush "Tile Rush"
make tiles "Tiles"
make roof "Roof" --experience

example=node_modules/oncyber/sdk/docs/games/examples/rounds
(cd tiles && cp -r "$example/src" "$example/test" . && git apply "$example/starter.patch" && cp "$here/rounds-brief.md" BRIEF.md)
for game in tile-rush tiles roof; do
    echo "$game" && (cd "$game" && npm test 2>&1 | grep -E "^not ok|^# (tests|pass|fail)")
done
