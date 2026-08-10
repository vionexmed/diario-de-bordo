#!/usr/bin/env bash
# Sobe um servidor local para usar o app com todos os recursos de PWA
# (service worker e instalação só funcionam em http/https, não em file://).
#
#   bash scripts/servir.sh          -> http://localhost:8080
#   bash scripts/servir.sh 3000     -> http://localhost:3000
set -euo pipefail

PORTA="${1:-8080}"
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"

echo "Diário de Bordo servindo em:"
echo "  http://localhost:$PORTA          (app)"
echo "  http://localhost:$PORTA/tests/smoke.html   (testes)"
echo
echo "No celular, use o IP desta máquina na mesma rede Wi-Fi:"
ipconfig getifaddr en0 2>/dev/null | sed "s|^|  http://|; s|$|:$PORTA|" || true
echo
echo "Ctrl+C para parar."

cd "$RAIZ"
if command -v python3 >/dev/null 2>&1; then
  exec python3 -m http.server "$PORTA"
else
  exec npx --yes serve -l "$PORTA" .
fi
