/* ============ anim: contadores, reveal, ripple ============ */
window.App = window.App || {};

App.anim = (function () {
  'use strict';

  var U = App.utils;
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function ease(t) { return 1 - Math.pow(1 - t, 3); }

  /**
   * Anima o número de um elemento até o novo valor (em centavos).
   * Guarda o valor atual no próprio nó para animar a partir dele.
   */
  function countMoney(node, cents, duration) {
    if (!node) return;
    var to = Number(cents) || 0;
    var from = Number(node.__val || 0);
    node.__val = to;

    if (calm || from === to) {
      node.textContent = U.money(to);
      return;
    }

    var dur = duration || 700;
    var start = performance.now();
    cancelar(node);

    function step(now) {
      var t = U.clamp((now - start) / dur, 0, 1);
      var value = from + (to - from) * ease(t);
      node.textContent = U.money(t === 1 ? to : Math.round(value));
      if (t < 1) node.__raf = requestAnimationFrame(step);
    }
    node.__raf = requestAnimationFrame(step);
    garantirFim(node, function () { node.textContent = U.money(to); }, dur);
  }

  /**
   * requestAnimationFrame é suspenso em aba de segundo plano e em quadro fora da
   * tela: sem isso o número ficaria congelado no meio do caminho. O timer garante
   * que o valor final apareça de qualquer jeito.
   */
  function garantirFim(node, fechar, dur) {
    node.__snap = setTimeout(function () {
      node.__snap = 0;
      if (node.__raf) { cancelAnimationFrame(node.__raf); node.__raf = 0; }
      fechar();
    }, dur + 90);
  }

  function cancelar(node) {
    if (node.__raf) { cancelAnimationFrame(node.__raf); node.__raf = 0; }
    if (node.__snap) { clearTimeout(node.__snap); node.__snap = 0; }
  }

  function countInt(node, value) {
    if (!node) return;
    var to = Number(value) || 0;
    var from = Number(node.__val || 0);
    node.__val = to;
    if (calm || from === to) { node.textContent = String(to); return; }

    var start = performance.now();
    cancelar(node);
    function step(now) {
      var t = U.clamp((now - start) / 500, 0, 1);
      node.textContent = String(Math.round(from + (to - from) * ease(t)));
      if (t < 1) node.__raf = requestAnimationFrame(step);
    }
    node.__raf = requestAnimationFrame(step);
    garantirFim(node, function () { node.textContent = String(to); }, 500);
  }

  /* ---------- reveal ao rolar ---------- */

  var observer = null;

  function watchReveals() {
    var items = U.$$('.reveal:not(.is-in)');
    if (calm || !('IntersectionObserver' in window)) {
      items.forEach(function (n) { n.classList.add('is-in'); });
      return;
    }
    if (!observer) {
      observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-in');
          observer.unobserve(entry.target);
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
    }
    items.forEach(function (n) { observer.observe(n); });
  }

  /* ---------- ripple nos botões ---------- */

  function enableRipple() {
    if (calm) return;
    document.addEventListener('pointerdown', function (ev) {
      var btn = ev.target.closest ? ev.target.closest('.btn, .fab, .chip') : null;
      if (!btn) return;
      var box = btn.getBoundingClientRect();
      var size = Math.max(box.width, box.height) * 2.2;
      var dot = U.el('span', 'ripple');
      dot.style.width = dot.style.height = size + 'px';
      dot.style.left = (ev.clientX - box.left) + 'px';
      dot.style.top = (ev.clientY - box.top) + 'px';
      btn.appendChild(dot);
      setTimeout(function () { dot.remove(); }, 600);
    }, { passive: true });
  }

  /** Pequeno destaque em um elemento já existente. */
  function flash(node) {
    if (!node || calm) return;
    node.classList.remove('is-flash');
    void node.offsetWidth;
    node.classList.add('is-flash');
    setTimeout(function () { node.classList.remove('is-flash'); }, 1100);
  }

  return {
    calm: calm,
    countMoney: countMoney,
    countInt: countInt,
    watchReveals: watchReveals,
    enableRipple: enableRipple,
    flash: flash
  };
})();
