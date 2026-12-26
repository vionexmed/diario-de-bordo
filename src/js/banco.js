/* ============ banco: o diário salvo no Supabase ============
   É um diário só, da plataforma inteira: quem abre o app cai nele e vê tudo.
   Não tem código, convite nem login — a gravação é automática, todo lançamento
   vai para o banco e para o aparelho.

   Sem internet o app continua inteiro: grava no aparelho e sobe quando voltar.
   Conversa direto com a API REST do Supabase por fetch, sem biblioteca, para
   não quebrar o funcionamento offline. */
window.App = window.App || {};

App.banco = (function () {
  'use strict';

  var S = App.store;

  /* Projeto "Diario de Bordo". A chave é publicável de propósito: sozinha ela
     não abre nada — as tabelas estão fechadas por RLS, e o que ela alcança são
     só as funções de scripts/supabase.sql. */
  var URL_BASE = 'https://ckvtxdtjmwhzdnrhdceq.supabase.co';
  var CHAVE = 'sb_publishable_BeQcFDpseOWftgfUaGRhiQ_xWLVky8-';

  var GUARDA = 'diario-de-bordo:versao';
  var versao = carregarVersao();
  var estado = 'iniciando';          // iniciando | salvando | ok | erro | offline
  var ouvintes = [];
  var rodando = null;
  var refazer = false;

  function carregarVersao() {
    try { return Number(localStorage.getItem(GUARDA)) || 0; } catch (e) { return 0; }
  }

  function guardarVersao() {
    try { localStorage.setItem(GUARDA, String(versao)); } catch (e) { /* ignora */ }
  }

  /* ---------- chamadas ---------- */

  /* Sinal fraco deixa o pedido pendurado, sem resposta nem erro. Sem prazo, ele
     seguraria a fila inteira; a foto é maior e ganha mais tempo. */
  var PRAZO = 20000;
  var PRAZO_FOTO = 90000;

  function chamar(funcao, corpo, prazo) {
    if (!navigator.onLine) return Promise.reject(new Error('offline'));
    var corte = new AbortController();
    var alarme = setTimeout(function () { corte.abort(); }, prazo || PRAZO);
    return fetch(URL_BASE + '/rest/v1/rpc/' + funcao, {
      method: 'POST',
      signal: corte.signal,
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
      clearTimeout(alarme);
      return Array.isArray(linhas) ? linhas[0] : linhas;
    }).catch(function (e) {
      clearTimeout(alarme);
      throw corte.signal.aborted ? new Error('offline') : e;
    });
  }

  /* ---------- comprovantes ----------
     Ficam fora do diário: ele é lido e regravado a cada sincronização, e levar
     as imagens junto faria o app rebaixar tudo toda vez. Cada foto é buscada
     uma vez e fica guardada no aparelho. */

  var foto = {
    salvar: function (entryId, base64, mime) {
      return chamar('foto_salvar', { p_entry: entryId, p_imagem: base64, p_mime: mime }, PRAZO_FOTO)
        .then(function (r) { return !!(r && r.ok); });
    },
    ler: function (entryId) {
      return chamar('foto_ler', { p_entry: entryId }, PRAZO_FOTO)
        .then(function (r) { return r && r.imagem ? r : null; });
    },
    apagar: function (entryId) {
      return chamar('foto_apagar', { p_entry: entryId })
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
  function salvarAgora() {
    if (rodando) { refazer = true; return rodando; }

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
    return chamar('diario_ler', {}).then(function (r) {
      if (!r) throw new Error('o diário não existe no banco');
      var versaoLida = Number(r.versao) || 0;
      if (S.mesclar(r.dados)) S.emit();

      var meu = JSON.stringify(instantaneo());
      if (meu === JSON.stringify(r.dados || {}) && versaoLida === versao) return 'igual';

      return chamar('diario_salvar', { p_dados: JSON.parse(meu), p_versao: versaoLida })
        .then(function (g) {
          if (g && g.ok) {
            versao = Number(g.versao) || versaoLida + 1;
            guardarVersao();
            return 'gravado';
          }
          // alguém salvou entre a leitura e a gravação: relê e refaz a mistura
          if (tentativas > 1) return ciclo(tentativas - 1);
          throw new Error('outro aparelho salvou ao mesmo tempo');
        });
    });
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
  function situacao() { return { estado: estado }; }

  /* ================= tela ================= */

  var $ = App.utils.$;
  var relogio = null;

  function montar() {
    aoMudar(pintar);
    pintar();
    salvarAgora();

    // o lançamento do outro chega sozinho: relê de tempos em tempos
    clearInterval(relogio);
    relogio = setInterval(function () { if (!document.hidden) salvarAgora(); }, 60000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) salvarAgora();
    });
    window.addEventListener('online', function () { salvarAgora(); });
  }

  function pintar() {
    var txt = {
      iniciando: 'Conectando ao banco de dados…',
      salvando: 'Salvando…',
      ok: 'Salva sozinho. Quem abrir o app vê os mesmos gastos.',
      erro: 'O banco não respondeu — está salvo aqui e sobe sozinho.',
      offline: 'Sem internet. Fica salvo no aparelho e sobe sozinho quando voltar.'
    }[estado] || 'Salvo no banco de dados.';

    var alvo = $('[data-banco-estado]');
    if (alvo) alvo.textContent = txt;

    var nota = $('[data-sync-nota]');
    if (nota) {
      nota.hidden = false;
      nota.textContent = txt;
      nota.classList.toggle('is-bad', estado === 'erro');
    }
  }

  var acoes = {
    /** Chamar alguém para o diário é só mandar o endereço do app. */
    convidar: function () {
      var link = location.origin + location.pathname;
      var texto = 'Diário de bordo do ' + S.get().boat + ':\n' + link;
      if (navigator.share) {
        navigator.share({ title: S.get().boat, text: texto, url: link })
          .catch(function () { /* cancelou */ });
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(link).then(function () {
          App.ui.toast('Link copiado — cole no WhatsApp.', { icon: '📋' });
        });
      } else {
        window.prompt('Mande este endereço:', link);
      }
    }
  };

  return {
    situacao: situacao, aoMudar: aoMudar, salvarAgora: salvarAgora,
    montar: montar, pintar: pintar, acoes: acoes, foto: foto
  };
})();
