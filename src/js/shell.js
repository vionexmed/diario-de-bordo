/* ============ shell: tema, instalação do PWA e service worker ============ */
window.App = window.App || {};

App.shell = (function () {
  'use strict';

  var U = App.utils, S = App.store;
  var mql = window.matchMedia('(prefers-color-scheme: dark)');
  var eventoInstalar = null;

  /* ---------- tema ---------- */

  function aplicarTema() {
    var pref = S.get().theme;
    var escuro = pref === 'dark' || (pref === 'auto' && mql.matches);
    document.documentElement.dataset.theme = escuro ? 'dark' : 'light';
    if (App.sea && App.sea.lerCores) App.sea.lerCores();
    U.$$('meta[name="theme-color"]').forEach(function (m) { m.remove(); });
    var meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = escuro ? '#0c1720' : '#f3ebdd';
    document.head.appendChild(meta);
  }

  function alternarTema() {
    var ordem = ['auto', 'light', 'dark'];
    var proximo = ordem[(ordem.indexOf(S.get().theme) + 1) % 3];
    S.setMeta({ theme: proximo });
    aplicarTema();
    App.ui.toast('Tema: ' + ({ auto: 'automático', light: 'claro', dark: 'noturno' })[proximo],
      { icon: proximo === 'dark' ? '🌙' : '☀️' });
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

    mql.addEventListener('change', function () {
      if (S.get().theme === 'auto') aplicarTema();
    });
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
    aplicarTema: aplicarTema, alternarTema: alternarTema,
    ouvirInstalacao: ouvirInstalacao, instalar: instalar, registrarSW: registrarSW
  };
})();
