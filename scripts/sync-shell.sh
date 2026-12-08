#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
for lab in lab-02-mac lab-03-rbac; do
  cp lab-01-dac/src/core.js lab-01-dac/src/cli.js "$lab/src/"
  cp lab-01-dac/tests/common.test.js lab-01-dac/tests/helpers.cjs "$lab/tests/"
done
