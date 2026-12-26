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

# Tela de abertura do iPhone: o ícone no centro, no fundo do app. Uma por tamanho
# de aparelho (os mesmos do index.html), todas numa rodada só do Chrome.
TAMANHOS="750x1334 828x1792 1125x2436 1170x2532 1179x2556 1206x2622 1242x2688 1260x2736 1284x2778 1290x2796 1320x2868"
mkdir -p "$ROOT/assets/abertura"
b64="$(base64 < "$ROOT/assets/icon.svg" | tr -d '\n')"
cat > "$TMP/page.html" <<HTML
<!DOCTYPE html><meta charset="utf-8"><pre id="o"></pre><script>
var i = new Image();
i.onload = function () {
  document.getElementById('o').textContent = '$TAMANHOS'.split(' ').map(function (n) {
    var d = n.split('x'), w = +d[0], h = +d[1], l = Math.round(w * .28);
    var c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = w; c.height = h;
    x.fillStyle = '#0c1720'; x.fillRect(0, 0, w, h);
    x.translate((w - l) / 2, (h - l) / 2);
    x.beginPath(); x.roundRect(0, 0, l, l, l * .22); x.clip();
    x.drawImage(i, 0, 0, l, l);
    return '\\n' + n + ':' + c.toDataURL('image/png').split(',')[1] + ':FIM';
  }).join('') + '\\n';
};
i.src = 'data:image/svg+xml;base64,$b64';
</script>
HTML
"$CHROME" --headless=new --disable-gpu --user-data-dir="$TMP/perfil" --virtual-time-budget=8000 \
  --dump-dom "file://$TMP/page.html" 2>/dev/null > "$TMP/dom.html"
for n in $TAMANHOS; do
  sed -n "s/^$n:\([A-Za-z0-9+\/=]*\):FIM.*/\1/p" "$TMP/dom.html" | base64 -d > "$ROOT/assets/abertura/$n.png"
  [ -s "$ROOT/assets/abertura/$n.png" ] || { echo "Falhou: abertura $n"; exit 1; }
done
echo "  assets/abertura/ ($(echo $TAMANHOS | wc -w | tr -d ' ') telas)"
echo "Pronto."
