#!/bin/sh
cd "$(dirname "$0")/backend" || exit 1
[ -d node_modules ] || npm install
echo "Starting Roommate... open http://localhost:3000"
node server.js
