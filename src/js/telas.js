/* ============ telas: a cápsula de navegação do celular ============
   A página é uma só; no celular cada item da cápsula mostra um pedaço dela
   (data-telas no HTML, regra em celular.css). No computador nada muda. */
window.App = window.App || {};

App.telas = (function () {
  'use strict';

  var U = App.utils;
  var atual = 'inicio';
  var alturas = {};       // onde cada tela estava rolada

  function noCelular() { return window.matchMedia('(max-width: 899px)').matches; }

  function ir(tela) {
    if (tela === atual) return;
    if (noCelular()) alturas[atual] = window.scrollY;
    atual = tela;
    document.body.dataset.tela = tela;
    marcar(tela);
    if (noCelular()) {
      window.scrollTo({ top: tela === 'lancar' ? 0 : alturas[tela] || 0, behavior: 'instant' });
      window.dispatchEvent(new Event('resize'));   // o mar mede o cartão de novo
    }
  }

  function marcar(tela) {
    U.$$('[data-ir]').forEach(function (b) {
      if (b.dataset.ir === tela) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
  }

  /** No celular, tocar no gasto mostra Editar e Excluir; um aberto por vez. */
  function abrirGasto(ev) {
    var linha = ev.target.closest('.entry');
    if (!linha || !noCelular() || ev.target.closest('.entry__act, .entry__shot')) return;
    var abrir = !linha.classList.contains('is-aberto');
    U.$$('.entry').forEach(function (n) {
      var on = n === linha && abrir;
      n.classList.toggle('is-aberto', on);
      U.$('.entry__abrir', n).setAttribute('aria-expanded', String(on));
    });
  }

  function montar() {
    var modal = U.$('[data-modal]');
    var fechar = U.$('button[data-close-modal]');

    U.$('.capsula').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-ir]');
      if (!b) return;
      if (b.dataset.ir === 'ajustes') {
        if (modal.hidden) U.$('.topbar [data-action="settings"]').click();
        return;
      }
      if (!modal.hidden) fechar.click();
      if (b.dataset.ir === atual) window.scrollTo({ top: 0, behavior: 'smooth' });
      ir(b.dataset.ir);
      U.buzz(8);
    });

    // Ajustes é uma janela: ao fechar, a marca volta para a tela que estava aberta
    new MutationObserver(function () { marcar(modal.hidden ? atual : 'ajustes'); })
      .observe(modal, { attributes: true, attributeFilter: ['hidden'] });

    U.$('[data-entries]').addEventListener('click', abrirGasto);

    U.$('[data-cancel-edit]').addEventListener('click', function () { ir('gastos'); });
    if (location.hash === '#lancar') ir('lancar');   // atalho do ícone instalado
  }

  return { montar: montar, ir: ir };
})();
