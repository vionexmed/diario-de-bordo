/* ============ fotos: comprovantes ============
   A imagem é reduzida no canvas (~80–150KB), guardada no aparelho e mandada
   para o banco, onde o sócio alcança. O IndexedDB aqui é cache, não o dono do
   dado: o localStorage guarda texto e estoura em ~5MB, duas fotos de celular já
   passam disso. Quem abre uma foto que não tem, baixa do banco e guarda. */
window.App = window.App || {};

App.fotos = (function () {
  'use strict';

  var BANCO = 'diario-de-bordo';
  var LOJA = 'comprovantes';
  var LADO = 1280;        // maior lado da imagem salva
  var QUALIDADE = 0.72;

  var db = null;
  var urls = {};          // cache de object URLs, para não vazar memória

  function abrir() {
    if (db) return Promise.resolve(db);
    return new Promise(function (ok, erro) {
      if (!window.indexedDB) return erro(new Error('IndexedDB indisponível'));
      var req = indexedDB.open(BANCO, 1);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains(LOJA)) req.result.createObjectStore(LOJA);
      };
      req.onsuccess = function () { db = req.result; ok(db); };
      req.onerror = function () { erro(req.error); };
    });
  }

  function transacao(modo) {
    return abrir().then(function (banco) {
      return banco.transaction(LOJA, modo).objectStore(LOJA);
    });
  }

  function pedido(req) {
    return new Promise(function (ok, erro) {
      req.onsuccess = function () { ok(req.result); };
      req.onerror = function () { erro(req.error); };
    });
  }

  /* ---------- compressão ---------- */

  /** Redimensiona e recodifica em JPEG. Devolve um Blob bem menor que o original. */
  function comprimir(file) {
    return new Promise(function (ok, erro) {
      var img = new Image();
      var src = URL.createObjectURL(file);
      img.onload = function () {
        URL.revokeObjectURL(src);
        var escala = Math.min(1, LADO / Math.max(img.width, img.height));
        var w = Math.max(1, Math.round(img.width * escala));
        var h = Math.max(1, Math.round(img.height * escala));
        var cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(img, 0, 0, w, h);
        cv.toBlob(function (blob) {
          ok(blob || file);
        }, 'image/jpeg', QUALIDADE);
      };
      img.onerror = function () { URL.revokeObjectURL(src); erro(new Error('imagem inválida')); };
      img.src = src;
    });
  }

  /* ---------- ponte com o banco ---------- */

  function blobParaBase64(blob) {
    return new Promise(function (ok, erro) {
      var fr = new FileReader();
      fr.onload = function () { ok(String(fr.result).split(',')[1] || ''); };
      fr.onerror = function () { erro(fr.error || new Error('falha ao ler')); };
      fr.readAsDataURL(blob);
    });
  }

  function base64ParaBlob(b64, mime) {
    var bruto = atob(b64);
    var bytes = new Uint8Array(bruto.length);
    for (var i = 0; i < bruto.length; i++) bytes[i] = bruto.charCodeAt(i);
    return new Blob([bytes], { type: mime || 'image/jpeg' });
  }

  /** Manda a foto para o banco. Entra na fila ANTES de enviar: se o app fechar
      no meio do caminho, ela ainda está lá na próxima abertura. */
  function subir(id, blob) {
    marcar(FILA_APAGAR, id, false);
    marcar(FILA, id, true);
    return naVez(id, FILA, function () {
      return blobParaBase64(blob).then(function (b64) {
        return App.banco.foto.salvar(id, b64, blob.type || 'image/jpeg');
      });
    });
  }

  /** Apaga do banco, com a mesma garantia: sem internet, tenta de novo depois. */
  function apagarDoBanco(id) {
    marcar(FILA, id, false);
    marcar(FILA_APAGAR, id, true);
    return naVez(id, FILA_APAGAR, function () { return App.banco.foto.apagar(id); });
  }

  /* Um pedido por vez para cada foto: enviar e apagar em seguida não podem
     chegar trocados ao banco. Só o último pedido tira a foto da fila. */
  var emCurso = {};

  function naVez(id, fila, pedir) {
    var p = (emCurso[id] || Promise.resolve()).then(function () {
      return App.banco ? pedir() : false;
    }).catch(function () { return false; }).then(function (ok) {
      if (emCurso[id] === p) {
        delete emCurso[id];
        if (ok) marcar(fila, id, false);
      }
      return ok;
    });
    emCurso[id] = p;
    return p;
  }

  /** Baixa do banco a foto que este aparelho não tem e guarda para a próxima. */
  function baixar(id) {
    if (!App.banco) return Promise.resolve(null);
    return App.banco.foto.ler(id).then(function (r) {
      if (!r || !r.imagem) return null;
      var blob = base64ParaBlob(r.imagem, r.mime);
      return guardar(id, blob).then(function () { return blob; });
    }).catch(function () { return null; });
  }

  /* O que ainda falta combinar com o banco: fotos a enviar e fotos a apagar. */
  var FILA = 'diario-de-bordo:fotos-pendentes';
  var FILA_APAGAR = 'diario-de-bordo:fotos-a-apagar';

  function lerFila(chave) {
    try { return JSON.parse(localStorage.getItem(chave) || '[]'); } catch (e) { return []; }
  }

  function pendentes() { return lerFila(FILA); }

  function marcar(chave, id, falta) {
    var fila = lerFila(chave).filter(function (x) { return x !== id; });
    if (falta) fila.push(id);
    try { localStorage.setItem(chave, JSON.stringify(fila.slice(-200))); } catch (e) { /* ignora */ }
  }

  /** Chamada a cada sincronização: envia e apaga o que ficou para trás. */
  function subirPendentes() {
    function parada(id) { return !emCurso[id]; }
    var apagar = lerFila(FILA_APAGAR).filter(parada).map(apagarDoBanco);
    var enviar = pendentes().filter(parada).map(function (id) {
      return lerLocal(id).then(function (blob) {
        if (emCurso[id] || pendentes().indexOf(id) < 0) return false;   // mudou enquanto lia
        if (!blob) { marcar(FILA, id, false); return false; }
        return subir(id, blob);
      }).catch(function () { return false; });   // o aparelho não leu agora: segue na fila
    });
    return Promise.all(enviar.concat(apagar))
      .then(function (rs) { return rs.filter(Boolean).length; });
  }

  /* ---------- API ---------- */

  function guardar(id, blob) {
    return transacao('readwrite').then(function (loja) {
      return pedido(loja.put(blob, id)).then(function () { soltar(id); return blob.size; });
    });
  }

  function salvar(id, file) {
    return comprimir(file).then(function (blob) {
      return guardar(id, blob).then(function (tamanho) {
        subir(id, blob);          // sobe em segundo plano: não trava a tela
        return tamanho;
      });
    });
  }

  function lerLocal(id) {
    return transacao('readonly').then(function (loja) { return pedido(loja.get(id)); });
  }

  function obterLocal(id) {
    return lerLocal(id).catch(function () { return null; });
  }

  /** Procura no aparelho; não achando, busca no banco. */
  function obter(id) {
    return obterLocal(id).then(function (blob) {
      return blob || baixar(id);
    });
  }

  /** URL para usar em <img>. Fica em cache até a foto mudar ou sair. */
  function url(id) {
    if (urls[id]) return Promise.resolve(urls[id]);
    return obter(id).then(function (blob) {
      if (!blob) return null;
      urls[id] = URL.createObjectURL(blob);
      return urls[id];
    });
  }

  function soltar(id) {
    if (!urls[id]) return;
    URL.revokeObjectURL(urls[id]);
    delete urls[id];
  }

  function remover(id) {
    soltar(id);
    apagarDoBanco(id);
    return transacao('readwrite')
      .then(function (loja) { return pedido(loja.delete(id)); })
      .catch(function () { return null; });
  }

  /** Apaga do aparelho as fotos cujo lançamento não existe mais em lugar nenhum.
      Roda depois da primeira sincronização — antes dela o lançamento do sócio
      ainda não chegou, e a foto dele pareceria órfã. Só limpa o cache local:
      quem manda apagar do banco é a exclusão do lançamento. */
  function limparOrfas(idsValidos) {
    var validos = {};
    (idsValidos || []).forEach(function (id) { validos[id] = true; });
    return transacao('readwrite').then(function (loja) {
      return pedido(loja.getAllKeys()).then(function (chaves) {
        var mortas = (chaves || []).filter(function (k) { return !validos[k]; });
        mortas.forEach(function (k) { loja.delete(k); soltar(k); });
        return mortas.length;
      });
    }).catch(function () { return 0; });
  }

  function suportado() { return !!window.indexedDB; }

  return {
    salvar: salvar, obter: obter, url: url, remover: remover,
    limparOrfas: limparOrfas, suportado: suportado, comprimir: comprimir,
    subirPendentes: subirPendentes, pendentes: pendentes
  };
})();
