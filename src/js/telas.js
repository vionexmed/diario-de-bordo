/* ============ telas: a cápsula de navegação do celular ============
   A página é uma só; no celular cada item da cápsula mostra um pedaço dela
   (data-telas no HTML, regra em celular.css). No computador nada muda. */
window.App = window.App || {};

App.telas = (function () {
  'use strict';

  var U = App.utils;
  var atual = 'inicio';
  var alturas = {};       // onde cada tela estava rolada
  var TELAS = ['inicio', 'gastos', 'lancar', 'relatorio'];
  var modal, fechar;

  function noCelular() { return window.matchMedia('(max-width: 899px)').matches; }

  /* ---------- botão voltar do aparelho ----------
     O Início é o chão. Fora dele (ou com os Ajustes abertos) existe UM passo a
     mais no histórico: voltar leva ao Início, e voltar no Início sai do app. */
  function passo() { return !!(history.state && history.state.tela); }

  function anotar() {
    if (!noCelular()) return;
    var fora = atual !== 'inicio' || !modal.hidden;
    if (fora && passo()) history.replaceState({ tela: atual }, '');
    else if (fora) history.pushState({ tela: atual }, '');
    else if (passo()) history.back();
  }

  function voltou() {
    if (!noCelular() || passo()) return;
    if (!modal.hidden) { fechar.click(); return; }   // fechar chama anotar()
    ir('inicio');
  }

  function ir(tela) {
    if (tela === atual) return;
    if (noCelular()) alturas[atual] = window.scrollY;
    atual = tela;
    document.body.dataset.tela = tela;
    marcar(tela);
    anotar();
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

  /** Atalhos do ícone instalado: #lancar, #gastos, #relatorio. */
  function atalho() {
    var pedida = location.hash.slice(1);
    if (TELAS.indexOf(pedida) < 1 || !noCelular()) return false;
    history.replaceState(null, '', location.pathname);
    if (!modal.hidden) fechar.click();
    if (pedida === atual) anotar(); else ir(pedida);
    return true;
  }

  /* Só o ícone e o nome trocam de tela. A borda de cima da cápsula fica colada no
     conteúdo, e o iPhone ainda puxa para o botão mais perto o toque que cai fora;
     por isso vale onde o dedo encostou, não onde o clique chegou. */
  var dedo = null;

  function toqueValido(ev, b) {
    var d = dedo;
    dedo = null;
    if (!ev.detail) return true;                  // teclado ou leitor de tela
    if (!d) return false;                         // o dedo não encostou na cápsula
    var alvo = b.getBoundingClientRect(), topo = alvo.top;
    if (b.dataset.ir !== 'lancar') topo = U.$('svg', b).getBoundingClientRect().top;
    return d.y >= topo && d.x >= alvo.left && d.x <= alvo.right;
  }

  function montar() {
    modal = U.$('[data-modal]');
    fechar = U.$('button[data-close-modal]');

    document.addEventListener('pointerdown', function (ev) {
      dedo = ev.target.closest('.capsula') ? { x: ev.clientX, y: ev.clientY } : null;
    }, true);

    U.$('.capsula').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-ir]');
      if (!b || !toqueValido(ev, b)) return;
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
    new MutationObserver(function () { marcar(modal.hidden ? atual : 'ajustes'); anotar(); })
      .observe(modal, { attributes: true, attributeFilter: ['hidden'] });

    U.$('[data-entries]').addEventListener('click', abrirGasto);

    U.$('[data-cancel-edit]').addEventListener('click', function () { ir('gastos'); });

    history.scrollRestoration = 'manual';
    window.addEventListener('popstate', voltou);

    window.addEventListener('hashchange', atalho);   // atalho com o app já aberto

    var antes = passo() && history.state.tela;       // a tela de antes de recarregar
    if (atalho()) return;
    if (antes === 'inicio') anotar();
    else if (TELAS.indexOf(antes) > 0) ir(antes);
  }

  return { montar: montar, ir: ir };
})();
