#!/usr/bin/env bash
# Clone the pinned upstream sources into .upstream/ (gitignored).
set -euo pipefail
cd "$(dirname "$0")/.."
fetch() { # name url sha
  [ -d ".upstream/$1/.git" ] && return 0
  mkdir -p ".upstream/$1" && cd ".upstream/$1"
  git init -q && git remote add origin "$2"
  GIT_LFS_SKIP_SMUDGE=1 git fetch -q --depth 1 origin "$3" && git checkout -q FETCH_HEAD
  cd - >/dev/null
}
fetch ocapn https://github.com/ocapn/ocapn d05fd192be530b448e6d80c14714b9ff16644c4e
fetch syrup https://github.com/ocapn/syrup 931fa528b8ddda976febba577fb09ee0726845d4
fetch ocapn-test-suite https://github.com/ocapn/ocapn-test-suite 31f0b806108a55d76a6ede5af7e413818dfb9221
