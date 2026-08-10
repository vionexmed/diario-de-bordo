#!/usr/bin/env bash
# Gera os PNGs do PWA a partir de assets/favicon.svg usando o Chrome headless.
# Uso: bash scripts/make-icons.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

[ -x "$CHROME" ] || { echo "Chrome não encontrado em $CHROME"; exit 1; }

render() {           # render <arquivo-saida> <tamanho> <padding-%>
  local out="$1" size="$2" pad="$3"
  cat > "$TMP/page.html" <<HTML
<!DOCTYPE html><meta charset="utf-8">
<style>
  html,body{margin:0;width:${size}px;height:${size}px;overflow:hidden;background:#16293a}
  img{position:absolute;inset:${pad}%;width:$((100 - 2 * pad))%;height:$((100 - 2 * pad))%}
  .plate{position:absolute;inset:0;background:#16293a}
</style>
<div class="plate"></div>
<img src="favicon.svg">
HTML
  cp "$ROOT/assets/favicon.svg" "$TMP/favicon.svg"
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars \
    --screenshot="$ROOT/assets/$out" --window-size="$size,$size" \
    "file://$TMP/page.html" >/dev/null 2>&1
  echo "  assets/$out"
}

echo "Gerando ícones:"
render "icon-192.png" 192 0
render "icon-512.png" 512 0
render "apple-touch-icon.png" 180 0
render "icon-maskable-512.png" 512 12   # margem para o recorte do Android
echo "Pronto."
