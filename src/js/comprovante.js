/* ============ comprovante: o campo de foto do formulário ============
   Dono do arquivo escolhido antes de salvar, da miniatura e da tela cheia.
   O arquivo em si vai para o IndexedDB via App.fotos. */
window.App = window.App || {};

App.comprovante = (function () {
  'use strict';

  var U = App.utils, S = App.store;
  var $ = U.$;

  var pend = null;      // arquivo escolhido, ainda não gravado
  var apagar = false;   // no modo edição: remover o comprovante ao salvar
  var url = '';         // object URL temporário da pré-visualização

  function mount() {
    $('[data-photo-input]').addEventListener('change', function (ev) {
      var file = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!file) return;
      if (!/^image\//.test(file.type)) return App.ui.toast('Isso não é uma imagem.', { icon: '⚠️' });
      pend = file;
      apagar = false;
      mostrar(URL.createObjectURL(file), true);
    });
    U.$$('[data-close-lightbox]').forEach(function (n) {
      n.addEventListener('click', fechar);
    });
  }

  function escolher() { $('[data-photo-input]').click(); }

  function mostrar(src, temporaria) {
    if (url && url !== src) URL.revokeObjectURL(url);
    url = temporaria ? src : '';
    $('[data-photo-thumb]').src = src;
    $('[data-photo-preview]').hidden = false;
    $('[data-photo-label]').textContent = 'Trocar comprovante';
  }

  function limpar() {
    if (url) URL.revokeObjectURL(url);
    pend = null; apagar = false; url = '';
    $('[data-photo-preview]').hidden = true;
    $('[data-photo-thumb]').removeAttribute('src');
    $('[data-photo-label]').textContent = 'Anexar comprovante';
  }

  /** O × da miniatura. Só marca a remoção: apagar de verdade é ao salvar. */
  function descartar(tinhaFoto) {
    limpar();
    if (tinhaFoto) apagar = true;
  }

  function vaiApagar() { return apagar; }

  /** Mostra o comprovante que já está gravado, ao entrar no modo edição. */
  function carregar(entry) {
    App.fotos.url(entry.id).then(function (src) {
      if (src) mostrar(src, false);
    });
  }

  /** Depois de salvar o lançamento: grava a foto nova ou apaga a antiga. */
  function aplicar(id) {
    if (apagar) App.fotos.remover(id);
    if (!pend) return;
    var file = pend;
    pend = null;
    App.fotos.salvar(id, file).then(function (bytes) {
      S.update(id, { foto: true });
      App.ui.toast('Comprovante anexado (' + Math.round(bytes / 1024) + ' KB).', { icon: '📎' });
    }).catch(function () {
      App.ui.toast('Não foi possível guardar o comprovante.', { icon: '⚠️' });
    });
  }

  /* ---------- tela cheia ---------- */

  function ver(id) {
    var e = S.find(id);
    App.fotos.url(id).then(function (src) {
      if (!src) return App.ui.toast('Comprovante não encontrado neste aparelho.', { icon: '⚠️' });
      $('[data-lightbox-img]').src = src;
      $('[data-lightbox-cap]').textContent = e
        ? e.desc + ' · ' + U.money(e.amount) + ' · ' + U.fmtDate(e.date) : '';
      $('[data-lightbox]').hidden = false;
    });
  }

  function fechar() { $('[data-lightbox]').hidden = true; }
  function aberto() { return !$('[data-lightbox]').hidden; }

  return {
    mount: mount, escolher: escolher, limpar: limpar, descartar: descartar,
    vaiApagar: vaiApagar, carregar: carregar, aplicar: aplicar,
    ver: ver, fechar: fechar, aberto: aberto
  };
})();
