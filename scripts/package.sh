#!/usr/bin/env bash
# Builds a store-ready zip with only the files the extension needs.
set -euo pipefail
cd "$(dirname "$0")/.."
VER=$(python3 -c "import json;print(json.load(open('manifest.json'))['version'])")
mkdir -p dist
rm -f "dist/adshrink-$VER.zip"
zip -rq "dist/adshrink-$VER.zip" manifest.json src icons LICENSE
echo "dist/adshrink-$VER.zip"
