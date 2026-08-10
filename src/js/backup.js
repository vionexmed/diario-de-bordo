/* ============ backup: exportar, importar e compartilhar o acerto ============ */
window.App = window.App || {};

App.backup = (function () {
  'use strict';

  var U = App.utils, S = App.store;

  /* ---------- arquivos ---------- */

  function exportarJSON() {
    var nome = S.get().boat.replace(/[^\w\-]+/g, '-').toLowerCase();
    U.download('diario-' + nome + '-' + U.today() + '.json', S.toJSON(), 'application/json');
  }

  function exportarCSV() {
    // BOM na frente para o Excel abrir os acentos certos
    U.download('despesas-' + U.today() + '.csv', '﻿' + S.toCSV(), 'text/csv');
  }

  /** Lê o arquivo e devolve quantos lançamentos entraram. Rejeita se for inválido. */
  function importar(file) {
    return new Promise(function (ok, erro) {
      var leitor = new FileReader();
      leitor.onload = function () {
        try { ok(S.fromJSON(String(leitor.result))); } catch (e) { erro(e); }
      };
      leitor.onerror = function () { erro(leitor.error || new Error('falha na leitura')); };
      leitor.readAsText(file);
    });
  }

  /* ---------- resumo para mandar no WhatsApp ---------- */

  /** mes: 'YYYY-MM' para um mês só, ou 'all' para o diário inteiro. */
  function textoResumo(mes) {
    var st = S.get();
    var s = S.summary();
    var doMes = mes && mes !== 'all';
    var lista = S.expenses().filter(function (e) {
      return !doMes || U.monthKey(e.date) === mes;
    });
    var total = lista.reduce(function (soma, e) { return soma + e.amount; }, 0);

    var linhas = [];
    linhas.push('⚓ ' + st.boat);
    linhas.push((doMes ? maiuscula(U.monthLabel(mes)) : 'Diário completo') +
      ' — ' + U.money(total) + ' em ' + lista.length +
      (lista.length === 1 ? ' lançamento' : ' lançamentos'));

    var cats = S.byCategory(lista);
    if (cats.length) {
      linhas.push('');
      cats.forEach(function (row) {
        linhas.push(row.cat.icon + ' ' + row.cat.label + ' — ' + U.money(row.total));
      });
    }

    linhas.push('');
    linhas.push('Pago até agora:');
    linhas.push(st.names.a + ' — ' + U.money(s.paid.a));
    linhas.push(st.names.b + ' — ' + U.money(s.paid.b));

    linhas.push('');
    if (!s.balance) {
      linhas.push('✅ Contas acertadas.');
    } else {
      var devedor = s.debtor === 'a' ? st.names.a : st.names.b;
      var credor = s.creditor === 'a' ? st.names.a : st.names.b;
      linhas.push('👉 ' + devedor + ' deve ' + U.money(Math.abs(s.balance)) + ' a ' + credor + '.');
    }
    return linhas.join('\n');
  }

  function maiuscula(txt) { return txt.charAt(0).toUpperCase() + txt.slice(1); }

  /**
   * Monta o PDF do acerto e manda pelo compartilhamento do aparelho (WhatsApp,
   * e-mail, o que houver). Sem suporte a enviar arquivo, o PDF é baixado.
   * Devolve como foi: 'share' | 'download' | 'cancelado'.
   */
  function compartilhar(mes) {
    var rel = App.relatorio.gerar(mes);
    var titulo = S.get().boat + ' — acerto';
    var arquivo = null;
    try {
      arquivo = new File([rel.blob], rel.nome, { type: 'application/pdf' });
    } catch (e) { arquivo = null; }

    var podeArquivo = !!(arquivo && navigator.share && navigator.canShare &&
      navigator.canShare({ files: [arquivo] }));

    if (podeArquivo) {
      return navigator.share({ files: [arquivo], title: titulo, text: textoResumo(mes) })
        .then(function () { return 'share'; })
        .catch(function (e) {
          // cancelar não é erro: nesse caso não baixa nada por conta própria
          if (e && e.name === 'AbortError') return 'cancelado';
          return baixarPDF(rel);
        });
    }
    return Promise.resolve(baixarPDF(rel));
  }

  function baixarPDF(rel) {
    U.downloadBlob(rel.nome, rel.blob);
    return 'download';
  }

  return {
    exportarJSON: exportarJSON, exportarCSV: exportarCSV, importar: importar,
    textoResumo: textoResumo, compartilhar: compartilhar
  };
})();
