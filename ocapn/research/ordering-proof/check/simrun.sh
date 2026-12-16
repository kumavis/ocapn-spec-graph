#!/bin/sh
# usage: simrun.sh <seconds> <depth> <cfg-name>...   random simulation, one line per run in $OUT/$RESULTS
here=$(cd "$(dirname "$0")" && pwd); t=$1; d=$2; shift 2
for c in "$@"; do
  timeout "$t" "$here/run.sh" "$c.cfg" -simulate -depth "$d" > "$OUT/$c.txt" 2>&1
  v=$(grep -E 'Invariant .* is violated' "$OUT/$c.txt" | head -1)
  n=$(grep -E 'Progress: [0-9,]+ states checked' "$OUT/$c.txt" | tail -1)
  [ -z "$n" ] && n=$(grep -E 'states checked|traces' "$OUT/$c.txt" | tail -1)
  echo "$c | ${v:-no violation found} | $n" >> "$OUT/${RESULTS:-results.txt}"
done
