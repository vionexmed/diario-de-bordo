/* ============ app: eventos, filtros e PWA ============ */
(function () {
  'use strict';

  var U = App.utils, S = App.store, A = App.anim, UI = App.ui, B = App.banco;
  var $ = U.$, r, syncTimer = null;

  var form, editingId = null, category = 'combustivel', payer = 'a';
  var filters = { q: '', month: 'all', payer: 'all' };
  var monthSig = '';

  /* ================= boot ================= */

  function init() {
    S.load();
    r = UI.cache();
    form = $('[data-form]');

    App.shell.aplicarTema();
    UI.buildChips(category);
    form.elements.date.value = U.today();

    App.sea.mount(r.canvas, r.boat, r.gauge);
    UI.mountChart(escolherMes);
    App.swipe.mount(r.entries, removeEntry);
    App.comprovante.mount();

    // repetições mensais: lança o que ficou para trás desde a última abertura
    var geradas = S.runRules(Date.now());
    if (geradas.length) {
      UI.toast(geradas.length === 1 ? 'Uma despesa mensal foi lançada.' :
        geradas.length + ' despesas mensais foram lançadas.', { icon: '🔁' });
    }
    // Comprovantes de lançamentos que já não existem. Só depois da primeira
    // sincronização: antes dela o lançamento do sócio ainda não chegou e a
    // foto dele pareceria órfã.
    if (App.fotos.suportado()) {
      var jaLimpou = false;
      B.aoMudar(function (estado) {
        if (jaLimpou || estado !== 'ok') return;
        jaLimpou = true;
        App.fotos.limparOrfas(S.get().entries.map(function (e) { return e.id; }));
      });
    }

    S.onChange(render);
    S.onChange(agendarSync);
    bindForm();
    bindFilters();
    bindActions();
    bindKeyboard();

    render();
    A.enableRipple();
    A.watchReveals();
    App.shell.registrarSW();
    B.montar(recarregarTudo);
  }

  /** Mês escolhido no gráfico: vira filtro, e a água do cartão acompanha. */
  function escolherMes(key) {
    filters.month = key;
    r.monthFilter.value = key;
    render();
    U.buzz(10);
  }

  /* ================= render ================= */

  function visibleEntries() {
    var q = filters.q.trim().toLowerCase();
    return S.sorted().filter(function (e) {
      if (filters.month !== 'all' && U.monthKey(e.date) !== filters.month) return false;
      if (filters.payer !== 'all' && e.payer !== filters.payer) return false;
      if (q) {
        var hay = (e.desc + ' ' + S.category(e.category).label).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function render() {
    UI.renderMeta();

    var sig = S.months().join('|');
    if (sig !== monthSig) {
      monthSig = sig;
      filters.month = UI.renderMonthOptions(filters.month);
    }

    // a água representa o mês em foco: o do filtro ou, sem filtro, o corrente
    UI.renderHero(filters.month === 'all' ? U.monthKey(U.today()) : filters.month);

    var list = visibleEntries();
    UI.renderStats(list, filters.month);
    UI.renderEntries(list, filters);
    $('.fab').classList.toggle('is-hinting', S.get().entries.length === 0);
    A.watchReveals();
  }

  /* ================= formulário ================= */

  function bindForm() {
    var money = form.elements.amount;
    money.addEventListener('input', function () {
      var digits = money.value.replace(/\D/g, '');
      money.value = digits ? U.maskMoney(digits) : '';
      money.classList.remove('is-bad');
    });

    form.elements.desc.addEventListener('input', function () {
      form.elements.desc.classList.remove('is-bad');
    });

    $('[data-payer]').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-payer-val]');
      if (!btn) return;
      payer = btn.dataset.payerVal;
      U.$$('[data-payer-val]').forEach(function (b) {
        b.classList.toggle('is-on', b === btn);
      });
      U.buzz(8);
    });

    r.chips.addEventListener('click', function (ev) {
      var chip = ev.target.closest('.chip');
      if (!chip) return;
      category = chip.dataset.cat;
      UI.setChip(category);
      U.buzz(8);
    });

    var range = form.elements.split;
    range.addEventListener('input', function () { updateSplitHint(); });
    updateSplitHint();

    form.addEventListener('submit', onSubmit);
    $('[data-cancel-edit]').addEventListener('click', stopEditing);
  }

  function updateSplitHint() {
    var st = S.get();
    var v = Number(form.elements.split.value);
    $('[data-split-hint]').textContent = v + '% ' + st.names.a + ' · ' + (100 - v) + '% ' + st.names.b;
  }

  function onSubmit(ev) {
    ev.preventDefault();
    var f = form.elements;
    var desc = f.desc.value.trim();
    var cents = U.toCents(f.amount.value);
    var bad = false;

    if (!desc) { f.desc.classList.add('is-bad'); bad = true; }
    if (cents <= 0) { f.amount.classList.add('is-bad'); bad = true; }
    if (bad) {
      UI.toast('Preencha a descrição e o valor.', { icon: '⚠️' });
      U.buzz([12, 40, 12]);
      return;
    }

    var payload = {
      type: 'expense',
      desc: desc,
      amount: cents,
      date: f.date.value || U.today(),
      payer: payer,
      split: Number(f.split.value),
      category: category
    };

    var repetir = f.repeat.checked;
    var apagarFoto = App.comprovante.vaiApagar();

    if (editingId) {
      var id = editingId;
      stopEditing();
      if (apagarFoto) payload.foto = false;
      S.update(id, payload);
      UI.toast('Despesa atualizada.', { icon: '✏️' });
      App.comprovante.aplicar(id);
      highlight(id);
    } else {
      var saved = S.add(payload, Date.now());
      var st = S.get();
      UI.toast(S.category(category).label + ' · ' + U.money(cents) +
        ' · pago por ' + (payer === 'a' ? st.names.a : st.names.b),
        { icon: '✅', classe: 'toast--ok' });
      App.sea.splash();
      if (saved) {
        App.comprovante.aplicar(saved.id);
        if (repetir) {
          S.addRule(payload);
          UI.renderRules();
          UI.toast('Vai repetir todo dia ' + Number(payload.date.slice(8, 10)) + '.', { icon: '🔁' });
        }
        highlight(saved.id);
      }
    }

    f.desc.value = '';
    f.amount.value = '';
    f.repeat.checked = false;
    App.comprovante.limpar();
    // no celular, devolver o foco reabriria o teclado e taparia a confirmação
    if (!window.matchMedia('(hover: none)').matches) f.desc.focus();
    else f.desc.blur();
    U.buzz(14);
  }

  function highlight(id) {
    requestAnimationFrame(function () {
      A.flash($('[data-id="' + id + '"]'));
    });
  }

  function startEditing(entry) {
    editingId = entry.id;
    var f = form.elements;
    f.desc.value = entry.desc;
    f.amount.value = U.maskMoney(String(entry.amount));
    f.date.value = entry.date;
    f.split.value = entry.split;
    payer = entry.payer;
    category = entry.category;
    U.$$('[data-payer-val]').forEach(function (b) {
      b.classList.toggle('is-on', b.dataset.payerVal === payer);
    });
    UI.setChip(category);
    updateSplitHint();

    // a repetição é do lançamento original: editar um lançamento não mexe na regra
    f.repeat.checked = false;
    App.comprovante.limpar();
    if (entry.foto) App.comprovante.carregar(entry);

    form.classList.add('is-editing');
    $('[data-submit-text]').textContent = 'Salvar alterações';
    $('[data-cancel-edit]').hidden = false;
    $('#lancar').scrollIntoView({ behavior: A.calm ? 'auto' : 'smooth', block: 'center' });
    setTimeout(function () { f.desc.focus(); }, A.calm ? 0 : 380);
  }

  function stopEditing() {
    editingId = null;
    form.classList.remove('is-editing');
    $('[data-submit-text]').textContent = 'Registrar despesa';
    $('[data-cancel-edit]').hidden = true;
    form.elements.desc.value = '';
    form.elements.amount.value = '';
    form.elements.date.value = U.today();
    form.elements.repeat.checked = false;
    App.comprovante.limpar();
  }

  /* ================= filtros ================= */

  function bindFilters() {
    $('[data-search]').addEventListener('input', U.debounce(function (ev) {
      filters.q = ev.target.value;
      var list = visibleEntries();
      UI.renderStats(list, filters.month);
      UI.renderEntries(list, filters);
    }, 160));

    r.monthFilter.addEventListener('change', function (ev) {
      filters.month = ev.target.value;
      render();
    });

    r.payerFilter.addEventListener('change', function (ev) {
      filters.payer = ev.target.value;
      render();
    });
  }

  /* ================= ações ================= */

  function bindActions() {
    r.entries.addEventListener('click', function (ev) {
      var edit = ev.target.closest('[data-edit]');
      if (edit) {
        var entry = S.find(edit.dataset.edit);
        if (!entry) return;
        if (entry.type === 'settlement') {
          UI.toast('Acertos não são editáveis — exclua e registre de novo.', { icon: '🤝' });
          return;
        }
        startEditing(entry);
        return;
      }
      var del = ev.target.closest('[data-del]');
      if (del) return removeEntry(del.dataset.del);

      var ver = ev.target.closest('[data-photo-view]');
      if (ver) App.comprovante.ver(ver.dataset.photoView);
    });

    document.addEventListener('click', function (ev) {
      var off = ev.target.closest('[data-rule-off]');
      if (off) {
        var r2 = S.removeRule(off.dataset.ruleOff);
        UI.renderRules();
        if (r2) UI.toast('“' + r2.desc + '” não repete mais.', { icon: '🔁' });
        return;
      }
      var btn = ev.target.closest('[data-action]');
      if (!btn) return;
      var actions = {
        settle: settleUp,
        theme: App.shell.alternarTema,
        settings: function () { openModal(); },
        rename: function () { openModal(btn.dataset.who); },
        'new': focusForm,
        install: App.shell.instalar,
        share: compartilhar,
        photo: App.comprovante.escolher,
        'photo-drop': function () {
          App.comprovante.descartar(!!(editingId && S.find(editingId) && S.find(editingId).foto));
        },
        'export': App.backup.exportarJSON,
        csv: exportCSV,
        'import': function () { $('[data-import-file]').click(); },
        'banco-convidar': B.acoes.convidar,
        'banco-entrar': B.acoes.entrar,
        'banco-sync': B.acoes.agora
      };
      if (actions[btn.dataset.action]) actions[btn.dataset.action]();
    });

    $('[data-import-file]').addEventListener('change', importJSON);
    U.$$('[data-close-modal]').forEach(function (n) {
      n.addEventListener('click', closeModal);
    });
    bindModalInputs();

    // esconde o FAB quando o formulário está visível
    if ('IntersectionObserver' in window) {
      var fab = $('.fab');
      new IntersectionObserver(function (entries) {
        fab.classList.toggle('is-hidden', entries[0].isIntersecting);
      }, { threshold: 0.35 }).observe($('#lancar'));
    }

    App.shell.ouvirInstalacao();
  }

  function removeEntry(id) {
    var entry = S.find(id);
    if (!entry) return;
    var index = S.indexOf(id);
    var node = $('[data-id="' + id + '"]');
    if (node && !A.calm) node.classList.add('is-out');

    setTimeout(function () {
      S.remove(id);
      UI.toast('“' + entry.desc + '” excluído.', {
        icon: '🗑️',
        undo: function () {
          S.restore(entry, index);
          highlight(entry.id);
          UI.toast('Lançamento restaurado.', { icon: '↩️' });
        }
      });
    }, A.calm ? 0 : 300);
    U.buzz(10);
  }

  function settleUp() {
    var s = S.summary();
    if (!s.balance) return;
    var st = S.get();
    var amount = Math.abs(s.balance);
    var saved = S.add({
      type: 'settlement',
      desc: 'Acerto de contas',
      amount: amount,
      date: U.today(),
      payer: s.debtor
    }, Date.now());

    UI.celebrate();
    App.sea.settle();
    U.buzz([14, 50, 20]);
    UI.toast((s.debtor === 'a' ? st.names.a : st.names.b) + ' pagou ' + U.money(amount) + '. Contas zeradas!', {
      icon: '🤝',
      undo: saved ? function () { S.remove(saved.id); } : null
    });
  }

  function focusForm() {
    $('#lancar').scrollIntoView({ behavior: A.calm ? 'auto' : 'smooth', block: 'start' });
    setTimeout(function () { form.elements.desc.focus(); }, A.calm ? 0 : 420);
  }

  /* ================= ajustes ================= */

  function bindModalInputs() {
    var map = [['[data-set-boat]', 'boat'], ['[data-set-a]', 'a'], ['[data-set-b]', 'b']];
    map.forEach(function (pair) {
      var input = $(pair[0]);
      input.addEventListener('input', U.debounce(function () {
        var patch = {};
        patch[pair[1]] = input.value;
        S.setMeta(patch);
        updateSplitHint();
      }, 260));
    });
    bindModalValores();
  }

  /** Só recarrega os campos — sem reassinar os eventos. */
  function bindModalValores() {
    var st = S.get();
    $('[data-set-boat]').value = st.boat;
    $('[data-set-a]').value = st.names.a;
    $('[data-set-b]').value = st.names.b;
  }

  function openModal(who) {
    bindModalValores();
    UI.renderRules();
    B.pintar();
    $('[data-modal]').hidden = false;
    var target = who === 'a' ? '[data-set-a]' : (who === 'b' ? '[data-set-b]' : '[data-set-boat]');
    setTimeout(function () { $(target).select(); }, 120);
  }

  function closeModal() {
    $('[data-modal]').hidden = true;
  }

  /* ================= backup e compartilhar ================= */

  function exportCSV() {
    App.backup.exportarCSV();
    UI.toast('CSV pronto para a planilha.', { icon: '📊' });
  }

  function importJSON(ev) {
    var file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    App.backup.importar(file).then(function (n) {
      stopEditing();
      monthSig = '';
      filters.month = 'all';
      App.shell.aplicarTema();
      render();
      updateSplitHint();
      UI.renderRules();
      UI.toast(n + ' lançamentos importados.', { icon: '📥' });
    }).catch(function () {
      UI.toast('Arquivo inválido. Use um backup do próprio app.', { icon: '⚠️' });
    });
  }

  /** Gera o PDF do acerto e manda pelo compartilhamento do aparelho. */
  function compartilhar() {
    if (!S.get().entries.length) return UI.toast('Nada para resumir ainda.', { icon: '📄' });
    try {
      App.backup.compartilhar(filters.month).then(function (via) {
        if (via === 'download') UI.toast('PDF do resumo salvo no aparelho.', { icon: '📄' });
      });
    } catch (e) {
      console.warn('Falha ao montar o PDF:', e);
      UI.toast('Não deu para montar o PDF agora.', { icon: '⚠️' });
    }
  }

  /* ================= banco de dados ================= */

  /** Agrupa as mudanças: digitar um nome não dispara uma gravação por letra. */
  function agendarSync() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(function () { B.salvarAgora(); }, 1500);
  }

  /** Trocou o diário inteiro (entrou num barco): recomeça a tela do zero. */
  function recarregarTudo() {
    stopEditing();
    monthSig = '';
    filters.month = 'all';
    App.shell.aplicarTema();
    render();
    updateSplitHint();
    UI.renderRules();
    bindModalValores();
  }

  /* ================= teclado ================= */

  function bindKeyboard() {
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        if (App.comprovante.aberto()) return App.comprovante.fechar();
        if (!$('[data-modal]').hidden) return closeModal();
        if (editingId) return stopEditing();
      }
      var tag = (ev.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea' || ev.metaKey || ev.ctrlKey) return;
      if (ev.key === 'n') { ev.preventDefault(); focusForm(); }
      if (ev.key === '/') { ev.preventDefault(); $('[data-search]').focus(); }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
