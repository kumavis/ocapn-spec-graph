#!/bin/sh
# usage: mk.sh name vats objs home holds msgs rule hop cells invariants [script] [constraint]
# writes check/<name>.cfg
cat > "$(dirname "$0")/$1.cfg" <<EOF
\* bound: vats $2, objects $3 (Home $4, Holds $5); MaxMsgs $6; Rule $7; MaxHop $8; MaxCells $9; Script ${11:-NoScript}
CONSTANTS Vats = $2
          Objs = $3
          Home <- $4
          Holds <- $5
          MaxMsgs = $6
          Rule = "$7"
          MaxHop = $8
          MaxCells = $9
          Script <- ${11:-NoScript}
SPECIFICATION Spec
CONSTRAINT Bounds
ACTION_CONSTRAINT ${12:-Serial}
INVARIANTS ${10}
CHECK_DEADLOCK FALSE
EOF
