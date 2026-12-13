#!/usr/bin/env bash
# app.js gyors szerkezeti térkép: szekciók, függvények, fontos constok.
set -euo pipefail
cd "$(dirname "$0")/.."
grep -nE '^(async )?function |^const [A-Z_]+|^/\* ----------' app.js
