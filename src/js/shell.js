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

  /* ---------- service worker ---------- */

  function registrarSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    navigator.serviceWorker.register('sw.js').catch(function (err) {
      console.warn('Service worker não registrado:', err);
    });
  }

  return {
    aplicarTema: aplicarTema,
    ouvirInstalacao: ouvirInstalacao, instalar: instalar, registrarSW: registrarSW
  };
})();
