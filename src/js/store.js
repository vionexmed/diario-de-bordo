/* ============ store: estado, persistência e cálculos ============ */
window.App = window.App || {};

App.store = (function () {
  'use strict';

  var U = App.utils;
  var KEY = 'diario-de-bordo:v1';

  /* Sem cor por categoria: o ícone e o rótulo já dizem qual é, e o tamanho da
     barra já diz quanto é. Pintar cada barra de uma cor repetiria em cor o que
     o comprimento informa. Tudo usa o tom único de dado (--viz-1). */
  var CATEGORIES = [
    { id: 'combustivel', label: 'Combustível',       icon: '⛽' },
    { id: 'manutencao',  label: 'Manutenção',        icon: '🔧' },
    { id: 'marina',      label: 'Marina',            icon: '⚓' },
    { id: 'iscas',       label: 'Iscas & petrechos', icon: '🎣' },
    { id: 'marinheiro',  label: 'Marinheiro',        icon: '🧑‍✈️' },
    { id: 'seguro',      label: 'Seguro & docs',     icon: '🛡️' },
    { id: 'outros',      label: 'Outros',            icon: '📦' }
  ];

  /* Categorias renomeadas: o dado antigo continua caindo na categoria certa
     em vez de virar "Outros" silenciosamente. */
  var CAT_ALIAS = { rancho: 'marinheiro' };

  var CAT_MAP = {};
  CATEGORIES.forEach(function (c) { CAT_MAP[c.id] = c; });

  function category(id) {
    return CAT_MAP[CAT_ALIAS[id] || id] || { id: 'outros', label: 'Outros', icon: '📦' };
  }

  function blank() {
    return {
      version: 1,
      boat: 'Nome do Barco',
      names: { a: 'Você', b: 'Sócio' },
      entries: [],
      rules: [],       // repetições mensais: ver runRules()
      apagados: [],    // lápides: sem elas, o que um apaga volta do outro celular
      metaEm: 0        // quando nome do barco / sócios mudaram pela última vez
    };
  }

  var state = blank();
  var listeners = [];

  /* ---------- persistência ---------- */

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) state = normalize(JSON.parse(raw));
    } catch (e) {
      console.warn('Não foi possível ler os dados salvos:', e);
      state = blank();
    }
    return state;
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Não foi possível salvar:', e);
      return false;
    }
    return true;
  }

  function normalize(data) {
    var base = blank();
    if (!data || typeof data !== 'object') return base;
    base.boat = typeof data.boat === 'string' && data.boat.trim() ? data.boat.trim().slice(0, 28) : base.boat;
    if (data.names) {
      if (data.names.a) base.names.a = String(data.names.a).trim().slice(0, 18) || 'Você';
      if (data.names.b) base.names.b = String(data.names.b).trim().slice(0, 18) || 'Sócio';
    }
    base.entries = (Array.isArray(data.entries) ? data.entries : [])
      .map(sanitize).filter(Boolean);
    base.rules = (Array.isArray(data.rules) ? data.rules : [])
      .map(sanitizeRule).filter(Boolean);
    base.apagados = (Array.isArray(data.apagados) ? data.apagados : [])
      .map(function (t) {
        if (!t || !t.id) return null;
        return { id: String(t.id), em: Number(t.em) || 0 };
      }).filter(Boolean).slice(-500);
    base.metaEm = Number(data.metaEm) || 0;
    return base;
  }

  function sanitizeRule(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var amount = Math.round(Number(raw.amount));
    if (!isFinite(amount) || amount <= 0) return null;
    if (!/^\d{4}-\d{2}$/.test(raw.from)) return null;
    var split = Number(raw.split);
    if (!isFinite(split) || split < 0 || split > 100) split = 50;
    var day = Math.round(Number(raw.day));
    return {
      id: raw.id ? String(raw.id) : U.uid(),
      desc: String(raw.desc == null ? '' : raw.desc).trim().slice(0, 70) || 'Despesa mensal',
      amount: amount,
      payer: raw.payer === 'b' ? 'b' : 'a',
      split: split,
      category: category(raw.category).id,
      day: isFinite(day) ? U.clamp(day, 1, 31) : 1,
      from: raw.from,
      last: /^\d{4}-\d{2}$/.test(raw.last) ? raw.last : ''
    };
  }

  function sanitize(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var amount = Math.round(Number(raw.amount));
    if (!isFinite(amount) || amount <= 0) return null;
    var date = /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : U.today();
    var payer = raw.payer === 'b' ? 'b' : 'a';
    var type = raw.type === 'settlement' ? 'settlement' : 'expense';
    var split = Number(raw.split);
    if (!isFinite(split) || split < 0 || split > 100) split = 50;
    return {
      id: raw.id ? String(raw.id) : U.uid(),
      type: type,
      desc: String(raw.desc == null ? '' : raw.desc).trim().slice(0, 70) || (type === 'settlement' ? 'Acerto de contas' : 'Despesa'),
      amount: amount,
      date: date,
      payer: payer,
      split: type === 'settlement' ? 50 : split,
      category: type === 'settlement' ? 'acerto' : category(raw.category).id,
      createdAt: Number(raw.createdAt) || 0,
      mexidoEm: Number(raw.mexidoEm) || 0,      // desempate na sincronização
      rule: raw.rule ? String(raw.rule) : '',   // veio de uma repetição
      foto: raw.foto === true                   // tem comprovante no IndexedDB
    };
  }

  /* ---------- assinatura de mudanças ---------- */

  function onChange(fn) { listeners.push(fn); }

  function emit() {
    save();
    listeners.forEach(function (fn) { fn(state); });
  }

  /* ---------- CRUD ---------- */

  function add(entry, stamp) {
    var clean = sanitize(entry);
    if (!clean) return null;
    clean.createdAt = stamp || 0;
    clean.mexidoEm = agora();
    state.entries.push(clean);
    emit();
    return clean;
  }

  function update(id, patch) {
    var idx = indexOf(id);
    if (idx < 0) return null;
    var merged = sanitize(Object.assign({}, state.entries[idx], patch));
    if (!merged) return null;
    merged.id = id;
    merged.mexidoEm = agora();
    state.entries[idx] = merged;
    emit();
    return merged;
  }

  function remove(id) {
    var idx = indexOf(id);
    if (idx < 0) return null;
    var gone = state.entries.splice(idx, 1)[0];
    marcarApagado(id);
    emit();
    return gone;
  }

  /** Reinsere um item removido na mesma posição (desfazer). */
  function restore(entry, index) {
    desmarcarApagado(entry.id);
    entry.mexidoEm = agora();
    state.entries.splice(U.clamp(index, 0, state.entries.length), 0, entry);
    emit();
  }

  function agora() { return Date.now(); }

  function marcarApagado(id) {
    desmarcarApagado(id);
    state.apagados.push({ id: String(id), em: agora() });
    if (state.apagados.length > 500) state.apagados = state.apagados.slice(-500);
  }

  function desmarcarApagado(id) {
    state.apagados = state.apagados.filter(function (t) { return t.id !== String(id); });
  }

  function indexOf(id) {
    for (var i = 0; i < state.entries.length; i++) {
      if (state.entries[i].id === id) return i;
    }
    return -1;
  }

  function find(id) {
    var i = indexOf(id);
    return i < 0 ? null : state.entries[i];
  }

  function setMeta(patch) {
    if (patch.boat != null) state.boat = String(patch.boat).trim().slice(0, 28) || 'Nome do Barco';
    if (patch.a != null) state.names.a = String(patch.a).trim().slice(0, 18) || 'Você';
    if (patch.b != null) state.names.b = String(patch.b).trim().slice(0, 18) || 'Sócio';
    state.metaEm = agora();
    emit();
  }

  /* ---------- repetições mensais ---------- */

  /** Cria a regra a partir de um lançamento já feito. O mês dele já conta como
      gerado (`last`), então a repetição começa no mês seguinte. */
  function addRule(base) {
    var r = sanitizeRule({
      desc: base.desc, amount: base.amount, payer: base.payer, split: base.split,
      category: base.category, day: Number(String(base.date).slice(8, 10)),
      from: U.monthKey(base.date), last: U.monthKey(base.date)
    });
    if (!r) return null;
    state.rules.push(r);
    emit();
    return r;
  }

  function removeRule(id) {
    for (var i = 0; i < state.rules.length; i++) {
      if (state.rules[i].id === id) {
        var fora = state.rules.splice(i, 1)[0];
        marcarApagado(id);   // sem a lápide, a sincronização traz a regra de volta
        emit();
        return fora;
      }
    }
    return null;
  }

  /**
   * Gera os lançamentos que faltam de cada repetição, do mês seguinte ao último
   * gerado até o mês corrente. Nunca cria mês futuro, e como `last` só avança,
   * apagar um lançamento gerado não faz ele voltar no próximo carregamento.
   *
   * O id sai da regra e do mês, não de sorteio: quando os dois celulares geram
   * o mesmo mês antes de sincronizar, a mesclagem vê um lançamento só.
   */
  function runRules(stamp) {
    var hoje = U.monthKey(U.today());
    var criados = [];
    state.rules.forEach(function (r) {
      var m = r.from, guarda = 0;
      while (m <= hoje && guarda++ < 240) {
        if (!r.last || m > r.last) {
          var e = jaGerado(r.id, m) ? null : sanitize({
            id: idGerado(r.id, m),
            type: 'expense', desc: r.desc, amount: r.amount, date: dataNoMes(m, r.day),
            payer: r.payer, split: r.split, category: r.category, rule: r.id,
            createdAt: (stamp || 0) + criados.length
          });
          if (e) { state.entries.push(e); criados.push(e); }
          r.last = m;
        }
        m = mesSeguinte(m);
      }
    });
    if (criados.length) emit();
    return criados;
  }

  function idGerado(regra, mes) { return 'rep-' + regra + '-' + mes; }

  /** O mês desta regra já existe (ou já foi apagado) por aqui? */
  function jaGerado(regra, mes) {
    var id = idGerado(regra, mes);
    return state.apagados.some(function (t) { return t.id === id; }) ||
      state.entries.some(function (e) {
        return e.id === id || (e.rule === regra && U.monthKey(e.date) === mes);
      });
  }

  function mesSeguinte(key) {
    var p = key.split('-'), ano = Number(p[0]), mes = Number(p[1]) + 1;
    if (mes > 12) { mes = 1; ano++; }
    return ano + '-' + String(mes).padStart(2, '0');
  }

  /** Ajusta o dia ao tamanho do mês: dia 31 em fevereiro cai no dia 28/29. */
  function dataNoMes(key, dia) {
    var p = key.split('-');
    var ultimo = new Date(Number(p[0]), Number(p[1]), 0).getDate();
    return key + '-' + String(U.clamp(dia, 1, ultimo)).padStart(2, '0');
  }

  /* ---------- cálculos ---------- */

  /** Ordena do mais recente para o mais antigo. */
  function sorted(list) {
    return (list || state.entries).slice().sort(function (x, y) {
      if (x.date !== y.date) return x.date < y.date ? 1 : -1;
      return (y.createdAt || 0) - (x.createdAt || 0);
    });
  }

  function expenses() {
    return state.entries.filter(function (e) { return e.type === 'expense'; });
  }

  /**
   * Resumo geral: quanto cada sócio pagou, quanto deveria ter pagado
   * (respeitando a divisão de cada despesa) e o saldo do acerto.
   */
  function summary() {
    var paid = { a: 0, b: 0 };      // somente despesas do barco
    var owed = { a: 0, b: 0 };      // parte que cabe a cada um
    var moved = { a: 0, b: 0 };     // acertos já transferidos
    var total = 0;

    state.entries.forEach(function (e) {
      if (e.type === 'settlement') {
        moved[e.payer] += e.amount;
        return;
      }
      total += e.amount;
      paid[e.payer] += e.amount;
      var shareA = Math.round(e.amount * e.split / 100);
      owed.a += shareA;
      owed.b += e.amount - shareA;
    });

    // Quem transferiu dinheiro quitou parte da própria dívida; quem recebeu, o contrário.
    var contribA = paid.a + moved.a - moved.b;
    // balance > 0: o sócio B deve para A. balance < 0: A deve para B.
    var balance = contribA - owed.a;

    return {
      total: total,
      paid: paid,
      owed: owed,
      moved: moved,
      balance: balance,
      creditor: balance > 0 ? 'a' : (balance < 0 ? 'b' : null),
      debtor: balance > 0 ? 'b' : (balance < 0 ? 'a' : null),
      count: state.entries.length
    };
  }

  function byCategory(list) {
    var src = (list || state.entries).filter(function (e) { return e.type === 'expense'; });
    var acc = {};
    src.forEach(function (e) { acc[e.category] = (acc[e.category] || 0) + e.amount; });
    return CATEGORIES
      .map(function (c) { return { cat: c, total: acc[c.id] || 0 }; })
      .filter(function (r) { return r.total > 0; })
      .sort(function (x, y) { return y.total - x.total; });
  }

  function months() {
    var set = {};
    state.entries.forEach(function (e) { set[U.monthKey(e.date)] = true; });
    return Object.keys(set).sort().reverse();
  }

  function monthTotal(key) {
    return expenses().reduce(function (sum, e) {
      return U.monthKey(e.date) === key ? sum + e.amount : sum;
    }, 0);
  }

  /** [{ key, total }] em ordem crescente, sem furos entre o primeiro e o último mês. */
  function monthTotals() {
    var chaves = months();
    if (!chaves.length) return [];
    var acc = {};
    expenses().forEach(function (e) {
      var k = U.monthKey(e.date);
      acc[k] = (acc[k] || 0) + e.amount;
    });
    var ini = chaves[chaves.length - 1].split('-');
    var fim = chaves[0].split('-');
    var lista = [];
    var ano = Number(ini[0]), mes = Number(ini[1]);
    var anoFim = Number(fim[0]), mesFim = Number(fim[1]);
    while (ano < anoFim || (ano === anoFim && mes <= mesFim)) {
      var k2 = ano + '-' + String(mes).padStart(2, '0');
      lista.push({ key: k2, total: acc[k2] || 0 });
      if (++mes > 12) { mes = 1; ano++; }
      if (lista.length > 240) break;   // trava de segurança
    }
    return lista;
  }

  function biggestMonth() {
    return monthTotals().reduce(function (max, m) { return Math.max(max, m.total); }, 0);
  }

  /** Média mensal considerando só os meses que tiveram lançamentos. */
  function monthlyAverage() {
    var keys = {};
    var total = 0;
    expenses().forEach(function (e) {
      keys[U.monthKey(e.date)] = true;
      total += e.amount;
    });
    var n = Object.keys(keys).length;
    return n ? Math.round(total / n) : 0;
  }

  /* ---------- sincronização entre aparelhos ---------- */

  /**
   * Junta o diário que veio do banco com o daqui. Não é "quem salvou por último
   * ganha": cada lançamento é comparado sozinho, e o que foi apagado num
   * aparelho não ressuscita pelo outro (é o que as lápides guardam).
   * Devolve true quando algo mudou por aqui.
   */
  function mesclar(remoto) {
    if (!remoto || typeof remoto !== 'object') return false;
    var deLa = normalize(remoto);
    var antes = JSON.stringify(state);

    // lápides primeiro: elas mandam em quem fica de fora
    var mortos = {};
    state.apagados.concat(deLa.apagados).forEach(function (t) {
      if (!mortos[t.id] || t.em > mortos[t.id]) mortos[t.id] = t.em;
    });

    state.entries = juntar(state.entries, deLa.entries, mortos, 'mexidoEm');
    var geradoAte = {};       // o mês mais adiantado dos dois lados
    state.rules.concat(deLa.rules).forEach(function (r) {
      if (r.last > (geradoAte[r.id] || '')) geradoAte[r.id] = r.last;
    });
    state.rules = juntar(state.rules, deLa.rules, mortos, null);
    state.rules.forEach(function (r) { r.last = geradoAte[r.id] || r.last; });
    state.apagados = Object.keys(mortos).map(function (id) {
      return { id: id, em: mortos[id] };
    }).sort(function (x, y) { return x.em - y.em; }).slice(-500);

    // nome do barco e dos sócios: vale o mais recente dos dois
    if (deLa.metaEm > (state.metaEm || 0)) {
      state.boat = deLa.boat;
      state.names = deLa.names;
      state.metaEm = deLa.metaEm;
    }

    return JSON.stringify(state) !== antes;
  }

  /** União por id: com os dois lados, fica o que foi mexido por último. */
  function juntar(aqui, la, mortos, campoData) {
    var mapa = {};
    aqui.concat(la).forEach(function (item) {
      var atual = mapa[item.id];
      if (!atual) { mapa[item.id] = item; return; }
      if (!campoData) return;                       // sem carimbo, o primeiro basta
      if ((item[campoData] || 0) > (atual[campoData] || 0)) mapa[item.id] = item;
    });
    return Object.keys(mapa)
      .filter(function (id) {
        var item = mapa[id];
        var morteEm = mortos[id];
        if (morteEm == null) return true;
        // ressuscita só se foi editado DEPOIS de apagado no outro aparelho
        return campoData ? (item[campoData] || 0) > morteEm : false;
      })
      .map(function (id) { return mapa[id]; });
  }

  /** Substitui o estado inteiro pelo do banco (usado ao entrar num barco). */
  function adotar(remoto) {
    state = normalize(remoto);
    emit();
    return state.entries.length;
  }

  /* ---------- import / export ---------- */

  function toJSON() {
    return JSON.stringify(state, null, 2);
  }

  function fromJSON(text) {
    var data = JSON.parse(text);
    state = normalize(data);
    emit();
    return state.entries.length;
  }

  function toCSV() {
    var rows = [['data', 'descricao', 'categoria', 'pago_por', 'valor', 'divisao_voce', 'tipo']];
    sorted().forEach(function (e) {
      rows.push([
        e.date,
        e.desc,
        e.type === 'settlement' ? 'Acerto' : category(e.category).label,
        e.payer === 'a' ? state.names.a : state.names.b,
        (e.amount / 100).toFixed(2).replace('.', ','),
        e.type === 'settlement' ? '' : e.split + '%',
        e.type === 'settlement' ? 'acerto' : 'despesa'
      ]);
    });
    return rows.map(function (r) {
      return r.map(function (cell) { return '"' + String(cell).replace(/"/g, '""') + '"'; }).join(';');
    }).join('\r\n');
  }

  return {
    CATEGORIES: CATEGORIES, category: category,
    get: function () { return state; },
    load: load, onChange: onChange, emit: emit,
    add: add, update: update, remove: remove, restore: restore,
    find: find, indexOf: indexOf, setMeta: setMeta,
    addRule: addRule, removeRule: removeRule, runRules: runRules,
    rules: function () { return state.rules; },
    sorted: sorted, expenses: expenses, summary: summary, byCategory: byCategory,
    months: months, monthTotal: monthTotal, monthTotals: monthTotals,
    biggestMonth: biggestMonth, monthlyAverage: monthlyAverage,
    mesclar: mesclar, adotar: adotar,
    toJSON: toJSON, fromJSON: fromJSON, toCSV: toCSV
  };
})();
