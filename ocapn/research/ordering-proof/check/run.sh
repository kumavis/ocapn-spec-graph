#!/bin/sh
# usage: check/run.sh <cfg> [extra TLC args]   (run from anywhere)
# Runs TLC on check/MC.tla with the given cfg; the model is found in ..
here=$(cd "$(dirname "$0")" && pwd)
jar="$here/../../../.tools/tla2tools-v1.7.4.jar"
meta="${TLC_META:-/tmp/ordering-proof-states}"
cfg="$1"; shift
cd "$here" && exec java -XX:+UseParallelGC -DTLA-Library="$here/.." -cp "$jar" tlc2.TLC \
  -metadir "$meta/$(basename "$cfg" .cfg)-$$" -cleanup -workers "${TLC_WORKERS:-2}" -config "$cfg" "$@" "${TLC_MODULE:-MC}"
