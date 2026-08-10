/* ============ swipe: arrastar o lançamento para excluir (celular) ============ */
window.App = window.App || {};

App.swipe = (function () {
  'use strict';

  var U = App.utils;
  var LIMIAR = 96;       // px para confirmar a exclusão
  var TRAVA = 12;        // px antes de decidir se o gesto é horizontal

  var alvo = null, x0 = 0, y0 = 0, dx = 0, engatado = false, decidido = false, excluir = null;

  /** container: a lista. aoConfirmar(id): recebe o id do lançamento arrastado. */
  function mount(container, aoConfirmar) {
    excluir = aoConfirmar;
    container.addEventListener('pointerdown', inicio);
    container.addEventListener('pointermove', mover, { passive: true });
    container.addEventListener('pointerup', fim);
    container.addEventListener('pointercancel', cancelar);
  }

  function inicio(ev) {
    // só dedo/caneta: no mouse os botões de hover já resolvem
    if (ev.pointerType === 'mouse') return;
    var linha = ev.target.closest ? ev.target.closest('.entry') : null;
    if (!linha || ev.target.closest('.entry__act')) return;
    alvo = linha;
    x0 = ev.clientX; y0 = ev.clientY;
    dx = 0; engatado = false; decidido = false;
  }

  function mover(ev) {
    if (!alvo) return;
    var ddx = ev.clientX - x0, ddy = ev.clientY - y0;

    if (!decidido) {
      if (Math.abs(ddx) < TRAVA && Math.abs(ddy) < TRAVA) return;
      decidido = true;
      // engata só quando o movimento é claramente horizontal e para a esquerda
      engatado = Math.abs(ddx) > Math.abs(ddy) * 1.3 && ddx < 0;
      if (engatado) alvo.classList.add('is-swiping');
      else { alvo = null; return; }
    }
    if (!engatado) return;

    // resistência elástica depois do limiar
    dx = ddx < 0 ? ddx : ddx * 0.25;
    var passou = Math.abs(dx) > LIMIAR;
    var mostrado = passou ? -(LIMIAR + (Math.abs(dx) - LIMIAR) * 0.35) : dx;
    alvo.style.transform = 'translateX(' + mostrado.toFixed(1) + 'px)';
    alvo.classList.toggle('is-armed', passou);
  }

  function fim() {
    if (!alvo) return;
    var linha = alvo, passou = Math.abs(dx) > LIMIAR;
    soltar(linha);
    if (passou && excluir) {
      U.buzz(18);
      excluir(linha.dataset.id);
    }
    alvo = null;
  }

  function cancelar() {
    if (alvo) soltar(alvo);
    alvo = null;
  }

  function soltar(linha) {
    linha.classList.remove('is-swiping', 'is-armed');
    linha.style.transform = '';
  }

  return { mount: mount, LIMIAR: LIMIAR };
})();
