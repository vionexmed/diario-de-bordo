/* ============ banco: o diário salvo no Supabase ============
   Não é opcional e não tem botão de ligar: todo lançamento é gravado aqui e no
   aparelho, sempre. O barco tem um código, e o sócio que abre o app com esse
   código passa a ver e lançar no mesmo diário — sem login.

   Sem internet o app continua inteiro: grava no aparelho e sobe quando voltar.
   Conversa direto com a API REST do Supabase por fetch, sem biblioteca, para
   não quebrar o funcionamento offline. */
window.App = window.App || {};

App.banco = (function () {
  'use strict';

  var S = App.store;

  /* Projeto "Diario de Bordo". A chave é publicável de propósito: sozinha ela
     não abre nada — só as três funções de scripts/supabase.sql, e toda função
     exige o código do barco. A tabela em si está fechada por RLS. */
  var URL_BASE = 'https://ckvtxdtjmwhzdnrhdceq.supabase.co';
  var CHAVE = 'sb_publishable_BeQcFDpseOWftgfUaGRhiQ_xWLVky8-';

  var GUARDA = 'diario-de-bordo:barco';
  var elo = carregarElo();           // { codigo, versao }
  var estado = 'iniciando';          // iniciando | salvando | ok | erro | offline
  var ouvintes = [];
  var rodando = null;
  var refazer = false;

  /* ---------- qual barco é o deste aparelho ---------- */

  function carregarElo() {
    try {
      // aceita a chave antiga para quem já tinha o app aberto
      var raw = localStorage.getItem(GUARDA) || localStorage.getItem('diario-de-bordo:nuvem');
      var o = raw ? JSON.parse(raw) : null;
      if (o && o.codigo) return { codigo: String(o.codigo), versao: Number(o.versao) || 0 };
    } catch (e) { /* aparelho sem localStorage: segue só local */ }
    return { codigo: '', versao: 0 };
  }

  function guardarElo() {
    try { localStorage.setItem(GUARDA, JSON.stringify(elo)); } catch (e) { /* ignora */ }
  }

  function codigo() { return elo.codigo; }
  function ligado() { return !!elo.codigo; }

  /* ---------- chamadas ---------- */

  function chamar(funcao, corpo) {
    if (!navigator.onLine) return Promise.reject(new Error('offline'));
    return fetch(URL_BASE + '/rest/v1/rpc/' + funcao, {
      method: 'POST',
      headers: {
        'apikey': CHAVE,
        'Authorization': 'Bearer ' + CHAVE,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(corpo || {})
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) {
          throw new Error('supabase ' + res.status + ': ' + t.slice(0, 180));
        });
      }
      return res.json();
    }).then(function (linhas) {
      return Array.isArray(linhas) ? linhas[0] : linhas;
    });
  }

  /* ---------- abrir e trocar de barco ---------- */

  /** Primeira abertura: cria o barco no banco já com o que houver no aparelho. */
  function criar() {
    return chamar('barco_criar', { p_dados: instantaneo() }).then(function (r) {
      if (!r || !r.codigo) throw new Error('o banco não devolveu o código');
      elo = { codigo: r.codigo, versao: Number(r.versao) || 1 };
      guardarElo();
      anunciar('ok');
      return elo.codigo;
    }).catch(function (e) { anunciar(falha(e)); throw e; });
  }

  /**
   * Passa a usar o barco do sócio. `juntar` mistura o que já havia aqui; sem
   * ele, o diário deste aparelho é substituído pelo do barco.
   */
  function entrar(cod, juntar) {
    var limpo = normalizarCodigo(cod);
    if (limpo.length < 6) return Promise.reject(new Error('código curto demais'));
    return chamar('barco_ler', { p_codigo: limpo }).then(function (r) {
      if (!r) throw new Error('código não encontrado');
      elo = { codigo: limpo, versao: Number(r.versao) || 0 };
      guardarElo();
      if (juntar) S.mesclar(r.dados); else S.adotar(r.dados);
      S.emit();
      anunciar('ok');
      return salvarAgora(true).then(function () { return S.get().entries.length; });
    }).catch(function (e) { anunciar(falha(e)); throw e; });
  }

  function normalizarCodigo(cod) {
    return String(cod || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  /* ---------- comprovantes ----------
     Ficam fora do diário: ele é lido e regravado a cada sincronização, e levar
     as imagens junto faria o app rebaixar tudo toda vez. Cada foto é buscada
     uma vez e fica guardada no aparelho. */

  var foto = {
    salvar: function (entryId, base64, mime) {
      if (!ligado()) return Promise.resolve(false);
      return chamar('comprovante_salvar', {
        p_codigo: elo.codigo, p_entry: entryId, p_imagem: base64, p_mime: mime
      }).then(function (r) { return !!(r && r.ok); });
    },

    ler: function (entryId) {
      if (!ligado()) return Promise.resolve(null);
      return chamar('comprovante_ler', { p_codigo: elo.codigo, p_entry: entryId })
        .then(function (r) { return r && r.imagem ? r : null; });
    },

    apagar: function (entryId) {
      if (!ligado()) return Promise.resolve(false);
      return chamar('comprovante_apagar', { p_codigo: elo.codigo, p_entry: entryId })
        .then(function () { return true; }).catch(function () { return false; });
    }
  };

  /* ---------- gravar e reler ---------- */

  /** O que vai para o banco: o diário sem nada que só faça sentido aqui. */
  function instantaneo() {
    var st = S.get();
    return {
      version: st.version, boat: st.boat, names: st.names,
      entries: st.entries, rules: st.rules,
      apagados: st.apagados, metaEm: st.metaEm
    };
  }

  /**
   * Lê o banco, mistura com o que há aqui e devolve o resultado para os dois
   * lados. Chamadas simultâneas viram uma só, com repique no fim.
   */
  function salvarAgora(forcar) {
    if (!ligado()) return abrirBarco();
    if (rodando) { refazer = refazer || !!forcar; return rodando; }

    anunciar('salvando');
    rodando = ciclo(2).then(function (r) {
      App.fotos.subirPendentes();   // fotos que ficaram para trás sem internet
      anunciar('ok');
      return r;
    }).catch(function (e) {
      anunciar(falha(e));
      return falha(e);
    }).then(function (r) {
      rodando = null;
      if (refazer) { refazer = false; return salvarAgora(); }
      return r;
    });
    return rodando;
  }

  /** Um ciclo: ler → mesclar → gravar. `tentativas` cobre a corrida de versão. */
  function ciclo(tentativas) {
    return chamar('barco_ler', { p_codigo: elo.codigo }).then(function (r) {
      if (!r) throw new Error('barco não encontrado — confira o código');
      var versaoLida = Number(r.versao) || 0;
      if (S.mesclar(r.dados)) S.emit();

      var meu = JSON.stringify(instantaneo());
      if (meu === JSON.stringify(r.dados || {}) && versaoLida === elo.versao) return 'igual';

      return chamar('barco_salvar', {
        p_codigo: elo.codigo, p_dados: JSON.parse(meu), p_versao: versaoLida
      }).then(function (g) {
        if (g && g.ok) {
          elo.versao = Number(g.versao) || versaoLida + 1;
          guardarElo();
          return 'gravado';
        }
        // o sócio salvou entre a leitura e a gravação: relê e refaz a mistura
        if (tentativas > 1) return ciclo(tentativas - 1);
        throw new Error('o outro aparelho salvou ao mesmo tempo');
      });
    });
  }

  /** Sem barco ainda (primeira abertura, ou estava sem internet na hora). */
  function abrirBarco() {
    if (ligado()) return salvarAgora(true);
    if (!navigator.onLine) { anunciar('offline'); return Promise.resolve('offline'); }
    anunciar('salvando');
    return criar().then(function () { pintar(); return 'criado'; })
      .catch(function (e) { return falha(e); });
  }

  function falha(e) {
    var msg = e && e.message ? e.message : '';
    return (!navigator.onLine || msg === 'offline' || /Failed to fetch|NetworkError/i.test(msg))
      ? 'offline' : 'erro';
  }

  /* ---------- avisos ---------- */

  function anunciar(novo) {
    estado = novo;
    ouvintes.forEach(function (fn) { fn(estado); });
  }

  function aoMudar(fn) { ouvintes.push(fn); if (estado) fn(estado); }
  function situacao() { return { estado: estado, codigo: elo.codigo }; }

  /* ================= painel dos ajustes =================
     O banco cuida da própria tela, como o comprovante cuida do campo de foto.
     `recarregar` é o que o app faz quando o diário inteiro troca. */

  var $ = App.utils.$;
  var recarregar = function () {};
  var relogio = null;

  function montar(aoTrocarDiario) {
    recarregar = aoTrocarDiario || recarregar;
    aoMudar(pintar);
    pintar();

    if (!pelaURL()) abrirBarco().then(pintar);

    // o lançamento do sócio chega sozinho: relê de tempos em tempos
    clearInterval(relogio);
    relogio = setInterval(function () { if (!document.hidden) salvarAgora(); }, 60000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) salvarAgora();
    });
    window.addEventListener('online', function () { abrirBarco().then(pintar); });
  }

  function pintar() {
    var caixa = $('[data-banco-caixa]');
    if (!caixa) return;
    caixa.hidden = !ligado();
    if (ligado()) $('[data-banco-codigo]').textContent = formatar(elo.codigo);

    var txt = {
      iniciando: 'Conectando ao banco de dados…',
      salvando: 'Salvando no banco de dados…',
      ok: ligado() ? 'Salvo no banco. O sócio vê os mesmos gastos.' : 'Salvo no banco.',
      erro: 'O banco não respondeu — o lançamento está salvo aqui e sobe sozinho.',
      offline: 'Sem internet. Fica salvo no aparelho e sobe quando a conexão voltar.'
    }[estado] || 'Salvo no banco de dados.';

    $('[data-banco-estado]').textContent = txt;
    var nota = $('[data-sync-nota]');
    nota.hidden = false;
    nota.textContent = txt;
    nota.classList.toggle('is-bad', estado === 'erro');

    $('[data-action="banco-convidar"]').disabled = !ligado();
  }

  /** X8MT4S9S3VWQ vira X8MT-4S9S-3VWQ: cabe no olho e dá para ditar. */
  function formatar(cod) {
    return String(cod || '').replace(/(.{4})(?=.)/g, '$1-');
  }

  function aviso(msg, opt) { App.ui.toast(msg, opt); }

  function explicar(e) {
    var msg = e && e.message ? e.message : '';
    if (/offline|Failed to fetch|NetworkError/i.test(msg)) return 'Sem internet agora.';
    if (/não encontrado|curto demais/i.test(msg)) return 'Código não confere. Confira com o sócio.';
    if (/supabase 4|supabase 5/.test(msg)) return 'O banco recusou a conexão.';
    return 'Não deu para falar com o banco agora.';
  }

  function depoisDeTrocar(n) {
    recarregar();
    pintar();
    aviso('Você está no diário do ' + S.get().boat + ' — ' + n +
      (n === 1 ? ' lançamento.' : ' lançamentos.'), { icon: '⚓', classe: 'toast--ok' });
  }

  var acoes = {
    convidar: function () {
      if (!ligado()) return aviso('Ainda conectando ao banco. Tente daqui a pouco.', { icon: '⏳' });
      var texto = 'Entra no diário de bordo do ' + S.get().boat + ':\n\n' +
        location.origin + location.pathname + '#barco=' + elo.codigo + '\n\n' +
        'Ou abra o app, vá em Ajustes > Usar o código do sócio e digite: ' + formatar(elo.codigo);
      if (navigator.share) {
        navigator.share({ title: S.get().boat, text: texto }).catch(function () { /* cancelou */ });
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(texto).then(function () {
          aviso('Convite copiado — cole no WhatsApp.', { icon: '📋' });
        });
      } else {
        window.prompt('Mande isto para o sócio:', texto);
      }
    },

    entrar: function () {
      var cod = window.prompt('Código do barco que o sócio te passou:');
      if (!cod) return;
      var juntar = !S.get().entries.length ? false : window.confirm(
        'Você já tem lançamentos neste aparelho.\n\n' +
        'OK: juntar os seus com os do barco do sócio.\n' +
        'Cancelar: descartar os daqui e usar só os dele.');
      entrar(cod, juntar)
        .then(depoisDeTrocar)
        .catch(function (e) { aviso(explicar(e), { icon: '⚠️' }); });
    },

    agora: function () {
      aviso('Salvando…', { icon: '💾' });
      salvarAgora(true);
    }
  };

  /**
   * Link de convite (#barco=CODIGO): abrir já entra no diário, sem perguntar
   * nada — é o caminho do sócio recebendo o link no WhatsApp.
   *
   * A única vez que pergunta é quando já existe diário no aparelho: aí entrar
   * calado ou apagaria os lançamentos dele, ou misturaria dois barcos sem
   * ninguém mandar. Perder lançamento de dinheiro em silêncio, não.
   */
  function pelaURL() {
    var m = /(?:^|[#&])barco=([A-Za-z0-9-]+)/.exec(location.hash || '');
    if (!m) return false;
    history.replaceState(null, '', location.pathname + location.search);
    var cod = normalizarCodigo(m[1]);
    if (ligado() && elo.codigo === cod) return false;   // já é este barco

    var meus = S.get().entries.length;
    var juntar = false;
    if (meus) {
      if (!window.confirm(
        'Este link abre o diário do barco ' + formatar(cod) + '.\n\n' +
        'Você já tem ' + meus + (meus === 1 ? ' lançamento' : ' lançamentos') + ' neste aparelho.\n\n' +
        'OK: juntar os seus com os desse barco.\n' +
        'Cancelar: ficar só com os seus.')) return false;
      juntar = true;
    }

    anunciar('salvando');
    entrar(cod, juntar)
      .then(depoisDeTrocar)
      .catch(function (e) { aviso(explicar(e), { icon: '⚠️' }); });
    return true;
  }

  return {
    codigo: codigo, ligado: ligado, situacao: situacao, aoMudar: aoMudar,
    entrar: entrar, salvarAgora: salvarAgora, normalizarCodigo: normalizarCodigo,
    montar: montar, pintar: pintar, acoes: acoes, foto: foto
  };
})();
