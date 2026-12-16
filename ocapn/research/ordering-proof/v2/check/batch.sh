#!/bin/sh
# usage: batch.sh <timeout-seconds> <cfg-name>...   appends one summary line per run to $OUT/results.txt
here=$(cd "$(dirname "$0")" && pwd); t=$1; shift
for c in "$@"; do
  timeout "$t" "$here/run.sh" "$c.cfg" > "$OUT/$c.txt" 2>&1; rc=$?
  verdict=$(grep -E 'Invariant .* is violated|No error has been found|rror:' "$OUT/$c.txt" | grep -v 'behavior up to' | head -1)
  [ $rc -eq 124 ] && verdict="TIMEOUT after ${t}s"
  gen=$(grep -E 'states generated, .* distinct' "$OUT/$c.txt" | tail -1)
  [ -z "$gen" ] && gen=$(grep Progress "$OUT/$c.txt" | tail -1)
  depth=$(grep -E 'depth of the complete|^State [0-9]+:' "$OUT/$c.txt" | tail -1 | cut -c1-60)
  fin=$(grep -E '^Finished in' "$OUT/$c.txt" | tail -1)
  echo "$c | $verdict | $gen | $depth | $fin | workers ${TLC_WORKERS:-2}" >> "$OUT/${RESULTS:-results.txt}"
done
