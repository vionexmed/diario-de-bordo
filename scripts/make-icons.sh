#!/usr/bin/env bash
# Gera os PNGs do PWA com o Chrome headless.
#   assets/icon.svg     -> ícones do app (fundo até a borda)
#   assets/favicon.svg  -> aba do navegador (traço grosso, legível em 16px)
# O desenho sai de um canvas no tamanho exato: tirar print da janela cortava os
# ícones menores que a largura mínima do Chrome.
# Uso: bash scripts/make-icons.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

[ -x "$CHROME" ] || { echo "Chrome não encontrado em $CHROME"; exit 1; }

render() {           # render <saida> <svg> <tamanho> <canto-%> <escala-da-âncora>
  local out="$1" b64
  b64="$(base64 < "$ROOT/assets/$2" | tr -d '\n')"
  cat > "$TMP/page.html" <<HTML
<!DOCTYPE html><meta charset="utf-8"><pre id="o"></pre><script>
var t = new TextDecoder().decode(Uint8Array.from(atob("$b64"), function (c) { return c.charCodeAt(0); }));
if ($5 !== 1) t = t.replace('id="ancora"', 'id="ancora" transform="translate(256 256) scale($5) translate(-256 -242)"');
var i = new Image();
i.onload = function () {
  var c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = c.height = $3;
  if ($4) { x.beginPath(); x.roundRect(0, 0, $3, $3, $3 * $4 / 100); x.clip(); }
  x.drawImage(i, 0, 0, $3, $3);
  document.getElementById('o').textContent = 'PNG:' + c.toDataURL('image/png').split(',')[1] + ':FIM';
};
i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(t);
</script>
HTML
  "$CHROME" --headless=new --disable-gpu --user-data-dir="$TMP/perfil" --virtual-time-budget=4000 \
    --dump-dom "file://$TMP/page.html" 2>/dev/null > "$TMP/dom.html"
  sed -n 's/.*PNG:\([A-Za-z0-9+/=]*\):FIM.*/\1/p' "$TMP/dom.html" | base64 -d > "$TMP/out.png"
  [ -s "$TMP/out.png" ] || { echo "Falhou: $out"; exit 1; }
  mv "$TMP/out.png" "$ROOT/assets/$out"
  echo "  assets/$out"
}

echo "Gerando ícones:"
render "favicon-48.png"        favicon.svg 48  0  1
render "icon-192.png"          icon.svg    192 22 1
render "icon-512.png"          icon.svg    512 22 1
render "apple-touch-icon.png"  icon.svg    180 0  1      # o iPhone arredonda sozinho
render "icon-maskable-512.png" icon.svg    512 0  0.84   # âncora dentro da área segura do Android
echo "Pronto."
