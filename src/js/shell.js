/* ============ shell: tema, instalação do PWA e service worker ============ */
window.App = window.App || {};

App.shell = (function () {
  'use strict';

  var U = App.utils;
  var eventoInstalar = null;

  /* ---------- tema ----------
     O app é noturno e ponto: é diário de barco, usado no sol forte do convés e
     no escuro da cabine, e o tema escuro com o dourado é a identidade dele.
     Fica fixo no <html>; aqui só garantimos depois de um import de backup. */

  function aplicarTema() {
    document.documentElement.dataset.theme = 'dark';
    if (App.sea && App.sea.lerCores) App.sea.lerCores();
  }

  /* ---------- instalação ---------- */

  function ouvirInstalacao() {
    window.addEventListener('beforeinstallprompt', function (ev) {
      ev.preventDefault();
      eventoInstalar = ev;
      U.$('[data-action="install"]').hidden = false;
    });
    window.addEventListener('appinstalled', function () {
      eventoInstalar = null;
      U.$('[data-action="install"]').hidden = true;
    });
    // iOS não dispara o evento acima: mostra o botão para explicar o caminho manual
    if (navigator.standalone === false) U.$('[data-action="install"]').hidden = false;
  }

  function instalar() {
    if (eventoInstalar) {
      eventoInstalar.prompt();
      eventoInstalar = null;
      U.$('[data-action="install"]').hidden = true;
      return;
    }
    App.ui.toast('No iPhone: toque em Compartilhar → “Adicionar à Tela de Início”.', { icon: '📱' });
  }

  /* ---------- botão flutuante ---------- */

  /** Recolhe o + enquanto a pessoa desce a lista, para não cobrir os valores. */
  function recolherFab() {
    var fab = U.$('.fab'), antes = window.scrollY;
    window.addEventListener('scroll', function () {
      var y = Math.max(0, window.scrollY);
      if (Math.abs(y - antes) < 8) return;
      fab.classList.toggle('is-descendo', y > antes && y > 80);
      antes = y;
    }, { passive: true });
  }

  /* ---------- service worker ---------- */

  /** Recarregar agora perderia algo? Campo em uso, despesa pela metade, ajustes ou "desfazer". */
  function ocupado() {
    var f = document.querySelector('[data-form]'), el = document.activeElement;
    return !!(el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) ||
      !!f.elements.desc.value || !!f.elements.amount.value || f.classList.contains('is-editing') ||
      !document.querySelector('[data-photo-preview]').hidden ||
      !document.querySelector('[data-modal]').hidden ||
      !!document.querySelector('.toast');
  }

  function registrarSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    var sw = navigator.serviceWorker;
    // na primeira visita o SW também assume a página, mas não há versão velha na tela
    var jaTinha = !!sw.controller, esperando = null;

    sw.addEventListener('controllerchange', function () {
      if (!jaTinha) { jaTinha = true; return; }
      if (esperando) return;
      esperando = setInterval(function () {
        if (ocupado()) return;
        clearInterval(esperando);
        location.reload();
      }, 1000);
    });

    // pede ao aparelho para não apagar os dados quando faltar espaço
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

    sw.register('sw.js').then(function (reg) {
      // app instalado volta do segundo plano sem recarregar: pergunta de novo aí
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) reg.update().catch(function () { /* sem internet */ });
      });
    }).catch(function (err) {
      console.warn('Service worker não registrado:', err);
    });
  }

  return {
    aplicarTema: aplicarTema,
    ouvirInstalacao: ouvirInstalacao, instalar: instalar, recolherFab: recolherFab, registrarSW: registrarSW
  };
})();
