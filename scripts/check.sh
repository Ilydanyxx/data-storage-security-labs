#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
for lab in lab-01-dac lab-02-mac lab-03-rbac; do
  (
    cd "$lab"
    results=$(mktemp)
    trap 'rm -f "$results"' EXIT
    {
      printf '\044 node --version\n'
      node --version
      printf '\044 uname -sm\n'
      uname -sm
      printf '\044 npm test\n'
      npm test &&
      printf '\n\044 LAB_SHOW_TRANSCRIPT=1 node --test --test-reporter=tap tests/cli.test.js\n' &&
      LAB_SHOW_TRANSCRIPT=1 node --test --test-reporter=tap tests/cli.test.js
    } > "$results" 2>&1 || { cat "$results"; exit 1; }
    cp "$results" test-results.txt
    printf '%s\n' "$lab"
    awk '/^# (tests|pass|fail) / {print} /^\$ LAB_SHOW_TRANSCRIPT/ {exit}' test-results.txt
  )
done
