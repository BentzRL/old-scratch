#!/bin/sh
# One process per skill level, side by side.
npx esbuild tests/balance.ts --bundle --platform=node --outfile=/tmp/balance.cjs --log-level=error
for a in "novice 60" "casual 50" "good 36" "expert 16"; do set -- $a; timeout 110 node /tmp/balance.cjs $1 $2 > /tmp/b_$1.txt 2>&1 & done; wait
for a in novice casual good expert; do grep -v '^    at' /tmp/b_$a.txt | cut -c1-900; done
