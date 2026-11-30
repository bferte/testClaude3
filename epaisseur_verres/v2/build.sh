#!/usr/bin/env bash
# Compile le CSS Tailwind de la V2 et l'insère dans la page : epaisseur_verres/v2.html
# Usage (depuis la racine du dépôt) : bash epaisseur_verres/v2/build.sh
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"
CSS="$(mktemp)"
npx --yes tailwindcss@3.4.17 -c "$ICI/tailwind.config.js" -i "$ICI/entree.css" -o "$CSS" --minify
python3 - "$ICI/page.src.html" "$CSS" "$ICI/../v2.html" <<'PY'
import sys
src, css, out = sys.argv[1:4]
page = open(src, encoding="utf-8").read()
assert "/*TAILWIND*/" in page
open(out, "w", encoding="utf-8").write(page.replace("/*TAILWIND*/", open(css, encoding="utf-8").read().strip()))
PY
rm -f "$CSS"
echo "Page générée : $ICI/../v2.html"
