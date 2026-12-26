/* ============ ui: renderização da tela ============ */
window.App = window.App || {};

App.ui = (function () {
  'use strict';

  var U = App.utils, S = App.store, A = App.anim;
  var $ = U.$;

  var r = {};   // referências de DOM

  function cache() {
    r.boatName = $('[data-boat-name]');
    r.total = $('[data-total]');
    r.balLabel = $('[data-balance-label]');
    r.balAmount = $('[data-balance-amount]');
    r.balHint = $('[data-balance-hint]');
    r.settle = $('[data-action="settle"]');
    r.canvas = $('[data-sea]');
    r.boat = $('[data-boat]');
    r.gauge = $('[data-gauge]');
    r.gaugeTxt = $('[data-gauge-txt]');
    r.tideBlock = $('[data-tide-block]');
    r.tide = $('[data-tide]');
    r.scopeNote = $('[data-scope-note]');
    r.nameA = $('[data-name-a]');
    r.nameB = $('[data-name-b]');
    r.paidA = $('[data-paid-a]');
    r.paidB = $('[data-paid-b]');
    r.hero = $('.card--hero');
    r.statMonth = $('[data-stat-month]');
    r.statAvg = $('[data-stat-avg]');
    r.statCount = $('[data-stat-count]');
    r.catList = $('[data-cat-list]');
    r.catEmpty = $('[data-cat-empty]');
    r.entries = $('[data-entries]');
    r.entriesEmpty = $('[data-entries-empty]');
    r.ledgerFoot = $('[data-ledger-foot]');
    r.chips = $('[data-categories]');
    r.monthFilter = $('[data-filter-month]');
    r.payerFilter = $('[data-filter-payer]');
    r.toasts = $('[data-toasts]');
    return r;
  }

  /* ---------- chips de categoria ---------- */

  function buildChips(selected) {
    r.chips.innerHTML = '';
    S.CATEGORIES.forEach(function (c) {
      var b = U.el('button', 'chip' + (c.id === selected ? ' is-on' : ''));
      b.type = 'button';
      b.dataset.cat = c.id;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', c.id === selected ? 'true' : 'false');
      b.innerHTML = '<span class="chip__ico" aria-hidden="true">' + c.icon + '</span>' + U.esc(c.label);
      r.chips.appendChild(b);
    });
  }

  function setChip(id) {
    U.$$('.chip', r.chips).forEach(function (b) {
      var on = b.dataset.cat === id;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }

  /* ---------- cabeçalho e nomes ---------- */

  function renderMeta() {
    var st = S.get();
    r.boatName.textContent = st.boat;
    r.nameA.textContent = st.names.a;
    r.nameB.textContent = st.names.b;
    U.$$('[data-payer-val="a"]').forEach(function (n) { n.textContent = st.names.a; });
    U.$$('[data-payer-val="b"]').forEach(function (n) { n.textContent = st.names.b; });
    if (r.payerFilter) {
      r.payerFilter.options[1].textContent = st.names.a;
      r.payerFilter.options[2].textContent = st.names.b;
    }
    document.title = st.boat + ' — Diário de Bordo';
  }

  /* ---------- acerto entre sócios ---------- */

  /** mesFoco: chave 'YYYY-MM' que a água representa (mês do filtro ou o corrente). */
  function renderHero(mesFoco) {
    var st = S.get();
    var s = S.summary();
    var abs = Math.abs(s.balance);
    var mudou = r.balAmount.__val !== undefined && r.balAmount.__val !== abs;

    A.countMoney(r.total, s.total);
    A.countMoney(r.paidA, s.paid.a);
    A.countMoney(r.paidB, s.paid.b);
    A.countMoney(r.balAmount, abs);
    if (mudou && !A.calm) {
      r.balAmount.classList.remove('is-bumped');
      void r.balAmount.offsetWidth;
      r.balAmount.classList.add('is-bumped');
    }

    r.balAmount.classList.toggle('is-owed', abs > 0);
    r.balAmount.classList.toggle('is-clear', abs === 0 && s.total > 0);

    if (!s.count) {
      r.balLabel.textContent = 'Nenhum lançamento';
      r.balHint.textContent = 'Lance a primeira despesa para começar o diário.';
    } else if (abs === 0) {
      r.balLabel.textContent = 'Tudo acertado';
      r.balHint.textContent = 'As contas entre ' + st.names.a + ' e ' + st.names.b + ' estão em dia.';
    } else {
      var devedor = s.debtor === 'a' ? st.names.a : st.names.b;
      var credor = s.creditor === 'a' ? st.names.a : st.names.b;
      r.balLabel.textContent = devedor + ' deve a ' + credor;
      // "metade" seria mentira quando a divisão não é 50/50
      r.balHint.textContent = s.owed.a === s.owed.b ? 'Metade de cada um: ' + U.money(s.owed.a) : 'Cabe a ' + st.names.a + ' ' + U.money(s.owed.a) +
        ' · a ' + st.names.b + ' ' + U.money(s.owed.b);
    }

    r.settle.hidden = abs === 0;
    if (abs > 0) $('[data-settle-text]', r.settle).textContent = 'Registrar acerto de ' + U.money(abs);

    // barco navega para o lado de quem pagou mais; a água mostra o gasto do mês
    var ratio = s.total ? U.clamp(s.balance / (s.total / 2), -1, 1) : 0;
    var media = S.monthlyAverage();
    var maior = S.biggestMonth();
    var doMes = S.monthTotal(mesFoco);

    App.sea.update({
      nivel: nivelPara(doMes, maior),
      deriva: U.clamp(0.5 - ratio * 0.34, 0, 1)
    });

    // mês zerado não tem o que mostrar na régua
    r.gauge.hidden = !s.total || !doMes;
    r.gauge.style.setProperty('--media', (nivelPara(media, maior) * 100).toFixed(2) + '%');
    r.gaugeTxt.textContent = mesCurto(mesFoco) + ' · ' + U.money(doMes);
  }

  /** Escala linear da água: o maior mês do diário fica em 38% da cena, o zero em 12%.
      O casco do barco flutua uns 30px acima da linha d'água, então o teto de 38%
      garante que ele navegue na faixa livre entre o texto do acerto e a legenda —
      sempre à vista, nunca atrás do botão. */
  function nivelPara(valor, maior) {
    if (!maior) return 0.12;
    return U.clamp(0.12 + 0.26 * (valor / maior), 0.12, 0.38);
  }

  /** "julho" no ano corrente, "julho 25" fora dele. */
  function mesCurto(key) {
    var nome = U.monthLabel(key).split(' de ');
    var ano = nome[1] || '';
    return ano === String(new Date().getFullYear()) ? nome[0] : nome[0] + ' ' + ano.slice(2);
  }

  function celebrate() {
    if (A.calm) return;
    r.hero.classList.remove('is-settled');
    void r.hero.offsetWidth;
    r.hero.classList.add('is-settled');
    setTimeout(function () { r.hero.classList.remove('is-settled'); }, 1300);
  }

  /* ---------- estatísticas e categorias ---------- */

  function renderStats(visible, mesSel) {
    A.countMoney(r.statMonth, S.monthTotal(U.monthKey(U.today())));
    A.countMoney(r.statAvg, S.monthlyAverage());
    A.countInt(r.statCount, S.expenses().length);

    var rows = S.byCategory(visible);
    var top = rows.length ? rows[0].total : 0;
    var sum = rows.reduce(function (acc, x) { return acc + x.total; }, 0);

    r.catEmpty.hidden = rows.length > 0;
    r.catList.innerHTML = '';

    rows.forEach(function (row, i) {
      var pct = sum ? Math.round(row.total / sum * 100) : 0;
      var li = U.el('li', 'cat');
      li.innerHTML =
        '<div class="cat__top">' +
          '<span class="cat__name"><span aria-hidden="true">' + row.cat.icon + '</span>' + U.esc(row.cat.label) + '</span>' +
          '<span class="cat__pct">' + pct + '%</span>' +
          '<span class="cat__val">' + U.money(row.total) + '</span>' +
        '</div>' +
        '<div class="cat__bar"><span class="cat__fill"></span></div>';
      r.catList.appendChild(li);

      var fill = $('.cat__fill', li);
      var width = top ? Math.max(4, Math.round(row.total / top * 100)) : 0;
      if (A.calm) { fill.style.width = width + '%'; return; }
      setTimeout(function () {
        fill.style.width = width + '%';
        li.classList.add('is-grown');
      }, 60 + i * 70);
    });

    renderTide(mesSel);
  }

  /** Maré dos gastos. Com menos de dois meses um gráfico não diz nada: a faixa
      de estatísticas já mostra o número, então o cartão fica fora. */
  function renderTide(mesSel) {
    var meses = S.monthTotals();
    r.tideBlock.hidden = meses.length < 2;
    if (meses.length < 2) return;
    App.chart.render(meses, {
      selecionado: mesSel && mesSel !== 'all' ? mesSel : null,
      media: S.monthlyAverage(),
      aoEscolher: aoEscolherMes
    });
  }

  var aoEscolherMes = null;

  function mountChart(handler) {
    aoEscolherMes = handler;
    App.chart.mount(r.tide);
  }

  /* ---------- registro ---------- */

  function renderEntries(list, filtros) {
    var st = S.get();
    r.scopeNote.textContent = descreverFiltro(filtros, st);
    r.entries.innerHTML = '';
    r.entriesEmpty.hidden = list.length > 0;
    r.ledgerFoot.hidden = list.length === 0;

    var lastMonth = '';
    list.forEach(function (e, i) {
      var mk = U.monthKey(e.date);
      if (mk !== lastMonth) {
        lastMonth = mk;
        var sep = U.el('li', 'month-sep');
        sep.innerHTML = U.esc(U.monthLabel(mk)) + '<span>' + U.money(sumOf(list, mk)) + '</span>';
        r.entries.appendChild(sep);
      }
      r.entries.appendChild(entryNode(e, i, st));
    });

    var shown = list.reduce(function (acc, e) {
      return e.type === 'expense' ? acc + e.amount : acc;
    }, 0);
    r.ledgerFoot.textContent = list.length + (list.length === 1 ? ' lançamento · ' : ' lançamentos · ') + U.money(shown);
  }

  /** Deixa o estado do filtro visível, para nada ficar escondido. */
  function descreverFiltro(f, st) {
    if (!f) return '';
    var partes = [];
    if (f.month && f.month !== 'all') partes.push(U.monthLabel(f.month));
    if (f.payer && f.payer !== 'all') partes.push(f.payer === 'a' ? st.names.a : st.names.b);
    if (f.q && f.q.trim()) partes.push('“' + f.q.trim() + '”');
    return partes.length ? 'mostrando ' + partes.join(' · ') : '';
  }

  function sumOf(list, mk) {
    return list.reduce(function (acc, e) {
      return (e.type === 'expense' && U.monthKey(e.date) === mk) ? acc + e.amount : acc;
    }, 0);
  }

  function entryNode(e, i, st) {
    var isSettle = e.type === 'settlement';
    var cat = S.category(e.category);
    var who = e.payer === 'a' ? st.names.a : st.names.b;
    var other = e.payer === 'a' ? st.names.b : st.names.a;

    var li = U.el('li', 'entry' + (isSettle ? ' entry--settle' : ''));
    li.dataset.id = e.id;
    if (!A.calm) li.style.animationDelay = Math.min(i, 12) * 32 + 'ms';

    // no celular a categoria sai da linha: o emoji do selo já diz qual é
    var meta = isSettle
      ? '<b>' + U.esc(who) + '</b> pagou <b>' + U.esc(other) + '</b><span class="dot"></span>' + U.esc(U.fmtDateCurta(e.date))
      : '<span class="meta-cat">' + U.esc(cat.label) + '<span class="dot"></span></span><span class="meta-por">pago por </span><b>' + U.esc(who) + '</b><span class="dot"></span>' +
        U.esc(U.fmtDateCurta(e.date)) + (e.split !== 50 ? '<span class="dot"></span>' + e.split + '/' + (100 - e.split) : '') +
        (e.rule ? '<span class="dot"></span><span class="entry__rep" title="Lançado pela repetição mensal">🔁</span>' : '');

    li.innerHTML =
      '<span class="entry__badge" aria-hidden="true">' + (isSettle ? '🤝' : cat.icon) + '</span>' +
      '<span class="entry__mid">' +
        '<span class="entry__desc">' + U.esc(e.desc) + '</span>' +
        '<span class="entry__meta">' + meta + '</span>' +
      '</span>' +
      (e.foto ? '<button class="entry__shot" data-photo-view="' + U.esc(e.id) + '" title="Ver comprovante" aria-label="Ver comprovante de ' + U.esc(e.desc) + '">' +
        '<svg viewBox="0 0 24 24"><path d="M4 8h3l1.6-2.4h6.8L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.4"/></svg></button>' : '') +
      '<span class="entry__val">' + U.money(e.amount) + '</span>' +
      '<span class="entry__acts">' +
        '<button class="entry__act" data-edit="' + U.esc(e.id) + '" title="Editar" aria-label="Editar ' + U.esc(e.desc) + '">' +
          '<svg viewBox="0 0 24 24"><path d="M4 20h4l10-10-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg></button>' +
        '<button class="entry__act entry__act--del" data-del="' + U.esc(e.id) + '" title="Excluir" aria-label="Excluir ' + U.esc(e.desc) + '">' +
          '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13"/></svg></button>' +
      '</span>' +
      '<button class="entry__abrir" aria-expanded="false" aria-label="Opções de ' + U.esc(e.desc) + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>';
    return li;
  }

  /* ---------- repetições mensais (nos ajustes) ---------- */

  function renderRules() {
    var regras = S.rules();
    var caixa = $('[data-rules]');
    var lista = $('[data-rules-list]');
    if (!caixa) return;
    caixa.hidden = regras.length === 0;
    lista.innerHTML = '';
    regras.forEach(function (r) {
      var li = U.el('li', 'rules__item');
      li.innerHTML =
        '<span aria-hidden="true">' + S.category(r.category).icon + '</span>' +
        '<b>' + U.esc(r.desc) + '</b>' +
        '<span>' + U.money(r.amount) + ' · dia ' + r.day + '</span>' +
        '<button class="rules__off" data-rule-off="' + U.esc(r.id) + '" title="Parar repetição" ' +
        'aria-label="Parar a repetição de ' + U.esc(r.desc) + '">×</button>';
      lista.appendChild(li);
    });
  }

  /* ---------- filtro de meses ---------- */

  function renderMonthOptions(current) {
    var keys = S.months();
    var value = keys.indexOf(current) >= 0 ? current : 'all';
    r.monthFilter.innerHTML = '<option value="all">Todos os meses</option>';
    keys.forEach(function (k) {
      var o = U.el('option', null, U.monthLabel(k));
      o.value = k;
      r.monthFilter.appendChild(o);
    });
    r.monthFilter.value = value;
    return value;
  }

  /* ---------- toast ---------- */

  function toast(message, opts) {
    opts = opts || {};
    var node = U.el('div', 'toast' + (opts.classe ? ' ' + opts.classe : ''));
    node.innerHTML = '<span class="toast__ico" aria-hidden="true">' + (opts.icon || '⚓') + '</span>' +
      '<span>' + U.esc(message) + '</span>';

    if (opts.undo) {
      var btn = U.el('button', 'toast__undo', 'Desfazer');
      btn.type = 'button';
      btn.addEventListener('click', function () { opts.undo(); close(); });
      node.appendChild(btn);
    }

    var timer = setTimeout(close, opts.undo ? 6500 : 3400);
    function close() {
      clearTimeout(timer);
      node.classList.add('is-out');
      setTimeout(function () { node.remove(); }, 320);
    }

    r.toasts.appendChild(node);
    return node;
  }

  return {
    cache: cache, refs: r,
    buildChips: buildChips, setChip: setChip, mountChart: mountChart,
    renderMeta: renderMeta, renderHero: renderHero, celebrate: celebrate,
    renderStats: renderStats, renderEntries: renderEntries, renderRules: renderRules,
    renderMonthOptions: renderMonthOptions, toast: toast
  };
})();
