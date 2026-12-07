#!/bin/bash
# usage: tlc.sh <dir> <cfg> <module> [extra TLC args]   (run from work/)
# prints one summary line; full log in logs/<dir>__<cfg>.log
W="$(cd "$(dirname "$0")" && pwd)"
d=$1; cfg=$2; mod=$3; shift 3
mkdir -p "$W/logs" "$W/meta"
log="$W/logs/${d//\//_}__${cfg%.cfg}.log"
start=$(date +%s)
( cd "$W/$d" && timeout ${TMO:-600} java -XX:+UseParallelGC -cp "$W/../tools/tla2tools-v1.7.4.jar" tlc2.TLC -workers ${WK:-2} \
    -metadir "$W/meta/${d//\//_}_${cfg%.cfg}" -config "$cfg" "$@" "$mod" ) > "$log" 2>&1
rc=$?
rm -rf "$W/meta/${d//\//_}_${cfg%.cfg}"
end=$(date +%s)
st=$(grep -E "distinct states found" "$log" | tail -1 | sed -E 's/.* ([0-9]+) distinct states found.*/\1/')
res=$(grep -E "^Error: Invariant .* is violated|^Error: Action property .* is violated|^Error: Temporal properties were violated|^Error: Deadlock reached|No error has been found|^Error:" "$log" | head -1)
nst=$(grep -cE "^State [0-9]+:" "$log")
echo "$d/$cfg | rc=$rc | cap=${TMO:-600} | distinct=$st | $((end-start))s | $res | trace_states=$nst"
