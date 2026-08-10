/* ============ relatorio: o PDF do acerto, montado página a página ============ */
window.App = window.App || {};

App.relatorio = (function () {
  'use strict';

  var U = App.utils, S = App.store;

  /* Paleta do app, em 0–1 (é assim que o PDF fala de cor). */
  function c(hex) {
    return [parseInt(hex.slice(1, 3), 16) / 255,
            parseInt(hex.slice(3, 5), 16) / 255,
            parseInt(hex.slice(5, 7), 16) / 255];
  }
  var NAVY = c('#16293a'), NAVY_3 = c('#24405a'), GOLD = c('#c39a3a'), GOLD_2 = c('#dcb455'),
      PAPER = c('#fcf9f2'), SAND = c('#f5eee1'), LINE = c('#e2d7c0'),
      INK = c('#16293a'), SOFT = c('#43566a'), MUTED = c('#8f9aa6'),
      TEAL = c('#2c6e6a'), DANGER = c('#b3452f');

  var M = 46;                      // margem
  var TOPO_CONT = 92;              // altura do cabeçalho das páginas seguintes

  /**
   * Monta o PDF. `mes` é 'YYYY-MM' ou 'all'.
   * Devolve { blob, nome }.
   */
  function gerar(mes) {
    var st = S.get();
    var resumo = S.summary();
    var doMes = mes && mes !== 'all';
    var lancamentos = S.sorted().filter(function (e) {
      return !doMes || U.monthKey(e.date) === mes;
    });
    var despesas = lancamentos.filter(function (e) { return e.type === 'expense'; });
    var total = despesas.reduce(function (soma, e) { return soma + e.amount; }, 0);
    var periodo = doMes ? maiuscula(U.monthLabel(mes)) : 'Diário completo';

    var d = App.pdf.doc({});
    var L = d.width - M;             // limite direito do conteúdo
    var largura = L - M;

    d.pagina();
    var y = capa(d, st, periodo, despesas.length, total);
    y = cartaoAcerto(d, st, resumo, total, despesas.length, y);
    y = quemPagou(d, st, resumo, y, doMes);
    y = categorias(d, despesas, y);
    y = registro(d, st, lancamentos, y, periodo);
    rodapes(d, st);

    var nome = 'diario-' + apelido(st.boat) + '-' +
      (doMes ? mes : U.today()) + '.pdf';
    return {
      blob: d.blob({ title: st.boat + ' — ' + periodo, author: st.names.a + ' e ' + st.names.b }),
      nome: nome
    };

    /* ---------- helpers que precisam de L/largura ---------- */

    function capa(doc, st2, periodo2, n, tot) {
      doc.retangulo(0, 0, doc.width, 148, { fill: NAVY });
      doc.retangulo(0, 145, doc.width, 3, { fill: GOLD });

      doc.texto('DIÁRIO DE BORDO', M, 52, { size: 8, bold: true, color: GOLD_2, track: 2.6 });
      doc.texto(st2.boat, M, 84, { size: 27, bold: true, color: PAPER, max: largura - 150 });
      doc.texto(periodo2, M, 108, { size: 11.5, color: [0.72, 0.78, 0.84], max: largura - 150 });

      doc.texto('gerado em ' + U.fmtDate(U.today()), L, 52, { size: 8.5, color: [0.6, 0.68, 0.75], align: 'right' });
      doc.texto(U.money(tot), L, 84, { size: 20, bold: true, color: GOLD_2, align: 'right' });
      doc.texto(n + (n === 1 ? ' lançamento' : ' lançamentos'), L, 106, { size: 9.5, color: [0.6, 0.68, 0.75], align: 'right' });

      ancora(doc, L - 26, 122, 15);
      return 190;
    }
  }

  /* ---------- cartão do acerto ---------- */

  function cartaoAcerto(d, st, s, total, n, y) {
    var L = d.width - M, largura = L - M;
    var alt = 96;
    var abs = Math.abs(s.balance);
    d.retangulo(M, y, largura, alt, { fill: SAND, stroke: LINE, radius: 14 });

    var titulo, valor, corValor, sub;
    if (!s.count) {
      titulo = 'Nenhum lançamento'; valor = U.money(0); corValor = MUTED;
      sub = 'O diário ainda está limpo.';
    } else if (!abs) {
      titulo = 'Contas acertadas'; valor = U.money(0); corValor = TEAL;
      sub = 'Nada pendente entre ' + st.names.a + ' e ' + st.names.b + '.';
    } else {
      var devedor = s.debtor === 'a' ? st.names.a : st.names.b;
      var credor = s.creditor === 'a' ? st.names.a : st.names.b;
      titulo = devedor + ' deve a ' + credor;
      valor = U.money(abs); corValor = DANGER;
      sub = 'Cabe a ' + st.names.a + ' ' + U.money(s.owed.a) + '  ·  a ' + st.names.b + ' ' + U.money(s.owed.b);
    }

    d.texto('ACERTO ENTRE SÓCIOS', M + 20, y + 26, { size: 7.5, bold: true, color: GOLD, track: 1.8 });
    d.texto(titulo, M + 20, y + 46, { size: 12, color: SOFT, max: largura - 210 });
    d.texto(valor, M + 20, y + 76, { size: 26, bold: true, color: corValor });
    d.texto(sub, M + 20, y + 90, { size: 8.5, color: MUTED, max: largura - 40 });

    // coluna da direita: o total do recorte
    d.linha(L - 168, y + 20, L - 168, y + alt - 20, { color: LINE, width: 0.8 });
    d.texto('TOTAL DO PERÍODO', L - 20, y + 30, { size: 7.5, bold: true, color: MUTED, track: 1.4, align: 'right' });
    d.texto(U.money(total), L - 20, y + 54, { size: 15, bold: true, color: INK, align: 'right' });
    d.texto(n + (n === 1 ? ' despesa' : ' despesas'), L - 20, y + 72, { size: 9, color: MUTED, align: 'right' });

    return y + alt + 26;
  }

  /* ---------- quanto cada sócio pagou ---------- */

  /* O acerto é sempre do diário inteiro — não se acerta "só julho". Filtrado por
     mês, o rótulo diz isso, para o número não ser lido como gasto do mês. */
  function quemPagou(d, st, s, y, doMes) {
    var L = d.width - M, largura = L - M;
    var gap = 14, w = (largura - gap) / 2, alt = 62;
    var rotulo = doMes ? 'PAGO NO DIÁRIO INTEIRO' : 'PAGO POR';

    [['a', st.names.a], ['b', st.names.b]].forEach(function (par, i) {
      var x = M + i * (w + gap);
      d.retangulo(x, y, w, alt, { fill: PAPER, stroke: LINE, radius: 12 });
      d.retangulo(x, y, 3.5, alt, { fill: i ? NAVY_3 : GOLD });
      d.texto(rotulo, x + 16, y + 20, { size: 7, bold: true, color: MUTED, track: 1.4 });
      d.texto(par[1], x + 16, y + 36, { size: 11.5, bold: true, color: INK, max: w - 120 });
      d.texto(U.money(s.paid[par[0]]), x + w - 16, y + 38, { size: 15, bold: true, color: INK, align: 'right' });
      d.texto('cabe ' + U.money(s.owed[par[0]]), x + w - 16, y + 53, { size: 8, color: MUTED, align: 'right' });
    });

    return y + alt + 30;
  }

  /* ---------- totais por categoria ---------- */

  function categorias(d, despesas, y) {
    var L = d.width - M, largura = L - M;
    var linhas = S.byCategory(despesas);
    if (!linhas.length) return y;

    y = titulo(d, 'Totais por categoria', y);

    var soma = linhas.reduce(function (a, r) { return a + r.total; }, 0);
    var maior = linhas[0].total;
    var xBar = M + 168, wBar = largura - 168 - 118;

    linhas.forEach(function (row) {
      d.texto(row.cat.label, M, y + 9, { size: 10, color: INK, max: 158 });
      d.retangulo(xBar, y + 2, wBar, 9, { fill: SAND, radius: 4.5 });
      var w = Math.max(5, wBar * (row.total / maior));
      d.retangulo(xBar, y + 2, w, 9, { fill: NAVY_3, radius: 4.5 });
      var pct = soma ? Math.round(row.total / soma * 100) : 0;
      d.texto(pct + '%', L - 82, y + 9, { size: 8.5, color: MUTED, align: 'right' });
      d.texto(U.money(row.total), L, y + 9, { size: 10, bold: true, color: INK, align: 'right' });
      y += 21;
    });

    return y + 16;
  }

  /* ---------- registro de despesas ---------- */

  function registro(d, st, lista, y, periodo) {
    var L = d.width - M, largura = L - M;
    if (!lista.length) return y;

    y = titulo(d, 'Registro de despesas', y);
    y = cabecalhoTabela(d, y);

    var limite = d.height - 66;
    var mesAtual = '';

    lista.forEach(function (e, i) {
      var mk = U.monthKey(e.date);
      var precisa = (mk !== mesAtual ? 26 : 0) + 22;

      if (y + precisa > limite) {
        d.pagina();
        y = continuacao(d, st, periodo);
        y = cabecalhoTabela(d, y);
        mesAtual = '';
      }

      if (mk !== mesAtual) {
        mesAtual = mk;
        d.retangulo(M, y, largura, 20, { fill: SAND, radius: 5 });
        d.texto(maiuscula(U.monthLabel(mk)), M + 10, y + 14, { size: 8.5, bold: true, color: SOFT, track: 0.6 });
        d.texto(U.money(somaDoMes(lista, mk)), L - 10, y + 14, { size: 8.5, bold: true, color: SOFT, align: 'right' });
        y += 26;
      }

      linhaDespesa(d, st, e, y, i);
      y += 22;
    });

    // fecho do bloco
    d.linha(M, y + 2, L, y + 2, { color: LINE, width: 0.8 });
    var gasto = lista.reduce(function (a, e) { return e.type === 'expense' ? a + e.amount : a; }, 0);
    d.texto(lista.length + (lista.length === 1 ? ' lançamento' : ' lançamentos'), M, y + 18, { size: 9, color: MUTED });
    d.texto(U.money(gasto), L, y + 18, { size: 11, bold: true, color: INK, align: 'right' });
    return y + 26;
  }

  /* Colunas: data | descrição | categoria | pago por | divisão | valor.
     A categoria tem faixa própria à direita da descrição — sem isso um nome
     comprido de despesa passa por cima dela. */
  function colunas(d) {
    var L = d.width - M;
    return { data: M, desc: M + 46, catFim: L - 219, catLarg: 72, pagou: L - 207, div: L - 97, val: L };
  }

  function larguraDesc(col) {
    return col.catFim - col.catLarg - col.desc - 10;
  }

  function cabecalhoTabela(d, y) {
    var L = d.width - M, col = colunas(d);
    d.texto('DATA', col.data, y + 8, { size: 7, bold: true, color: MUTED, track: 1.2 });
    d.texto('DESCRIÇÃO', col.desc, y + 8, { size: 7, bold: true, color: MUTED, track: 1.2 });
    d.texto('CATEGORIA', col.catFim, y + 8, { size: 7, bold: true, color: MUTED, track: 1.2, align: 'right' });
    d.texto('PAGO POR', col.pagou, y + 8, { size: 7, bold: true, color: MUTED, track: 1.2 });
    d.texto('DIV.', col.div, y + 8, { size: 7, bold: true, color: MUTED, track: 1.2 });
    d.texto('VALOR', col.val, y + 8, { size: 7, bold: true, color: MUTED, track: 1.2, align: 'right' });
    d.linha(M, y + 13, L, y + 13, { color: LINE, width: 0.8 });
    return y + 20;
  }

  function linhaDespesa(d, st, e, y, i) {
    var L = d.width - M, largura = L - M, col = colunas(d);
    var acerto = e.type === 'settlement';
    if (i % 2) d.retangulo(M - 6, y - 4, largura + 12, 20, { fill: [0.985, 0.975, 0.955] });

    var quem = e.payer === 'a' ? st.names.a : st.names.b;
    var outro = e.payer === 'a' ? st.names.b : st.names.a;
    var cat = acerto ? 'Acerto' : S.category(e.category).label;

    d.texto(U.fmtDate(e.date).slice(0, 5), col.data, y + 10, { size: 9, color: MUTED });
    d.texto(e.desc, col.desc, y + 10, { size: 9.5, color: acerto ? TEAL : INK, bold: acerto, max: larguraDesc(col) });
    d.texto(cat, col.catFim, y + 10, { size: 8, color: MUTED, align: 'right', max: col.catLarg });
    d.texto(acerto ? quem + ' → ' + outro : quem, col.pagou, y + 10, { size: 9, color: SOFT, max: col.div - col.pagou - 8 });
    d.texto(acerto ? '—' : e.split + '/' + (100 - e.split), col.div, y + 10, { size: 8.5, color: MUTED });
    d.texto(U.money(e.amount), col.val, y + 10,
      { size: 9.5, bold: true, color: acerto ? TEAL : INK, align: 'right' });
  }

  function somaDoMes(lista, mk) {
    return lista.reduce(function (a, e) {
      return (e.type === 'expense' && U.monthKey(e.date) === mk) ? a + e.amount : a;
    }, 0);
  }

  /* ---------- peças repetidas ---------- */

  function titulo(d, txt, y) {
    var L = d.width - M;
    d.texto(txt.toUpperCase(), M, y + 10, { size: 8.5, bold: true, color: GOLD, track: 2 });
    d.linha(M, y + 17, L, y + 17, { color: LINE, width: 1 });
    return y + 30;
  }

  function continuacao(d, st, periodo) {
    d.retangulo(0, 0, d.width, TOPO_CONT - 30, { fill: NAVY });
    d.retangulo(0, TOPO_CONT - 33, d.width, 2.5, { fill: GOLD });
    d.texto(st.boat, M, 32, { size: 14, bold: true, color: PAPER, max: 300 });
    d.texto(periodo + '  ·  continuação', d.width - M, 32, { size: 9, color: [0.62, 0.7, 0.78], align: 'right' });
    return TOPO_CONT;
  }

  /** O número da página só existe depois que todas foram montadas. */
  function rodapes(d, st) {
    var total = d.paginas();
    for (var i = 0; i < total; i++) {
      d.naPagina(i);
      var y = d.height - 42;
      d.linha(M, y, d.width - M, y, { color: LINE, width: 0.7 });
      d.texto('Diário de Bordo · ' + st.boat, M, y + 14, { size: 8, color: MUTED, max: 320 });
      d.texto('Página ' + (i + 1) + ' de ' + total, d.width - M, y + 14, { size: 8, color: MUTED, align: 'right' });
    }
  }

  /** Âncora a traço na quina do cabeçalho, para não ficar só tipografia. */
  function ancora(d, x, y, r) {
    var traco = { stroke: [0.34, 0.41, 0.49], width: 1.5 };
    d.circulo(x, y - r * 0.78, r * 0.26, traco);               // arganéu
    d.caminho([['m', x, y - r * 0.52], ['l', x, y + r]], traco);          // haste
    d.caminho([['m', x - r * 0.6, y - r * 0.3],
               ['l', x + r * 0.6, y - r * 0.3]], traco);       // cepo
    d.caminho([                                                // braços e unhas
      ['m', x - r * 0.85, y + r * 0.24],
      ['c', x - r * 0.85, y + r * 0.82, x - r * 0.4, y + r * 1.02, x, y + r * 1.02],
      ['c', x + r * 0.4, y + r * 1.02, x + r * 0.85, y + r * 0.82, x + r * 0.85, y + r * 0.24]
    ], traco);
  }

  function maiuscula(txt) { return String(txt).charAt(0).toUpperCase() + String(txt).slice(1); }

  function apelido(nome) {
    var s = String(nome || '');
    if (s.normalize) s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
    return s.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'barco';
  }

  return { gerar: gerar };
})();
