/* ============ pdf: gerador mínimo de PDF, sem dependências ============ */
/* O app é offline-first e não carrega nada de CDN, então o PDF é montado à mão
   com as fontes padrão do formato (Helvetica). Só o que o relatório precisa:
   texto, retângulos (com canto arredondado), linhas e páginas. */
window.App = window.App || {};

App.pdf = (function () {
  'use strict';

  /* ---------- larguras da Helvetica (milésimos de em, códigos 32–126) ---------- */

  var REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,
    556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,
    667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,
    278,278,278,469,556,333,
    556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,
    334,260,334,584];

  var BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,
    556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,
    722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,
    333,278,333,584,556,333,
    556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,
    389,280,389,584];

  /* Acentuadas herdam a largura da letra-base: o erro é nulo para as letras e
     zero para dígitos, que é o que precisa fechar na coluna de valores. */
  var BASE = {};
  (function () {
    function faixa(de, ate, letra) {
      for (var c = de; c <= ate; c++) BASE[c] = letra.charCodeAt(0);
    }
    faixa(0xC0, 0xC5, 'A'); BASE[0xC7] = 67; faixa(0xC8, 0xCB, 'E');
    faixa(0xCC, 0xCF, 'I'); BASE[0xD1] = 78; faixa(0xD2, 0xD6, 'O'); BASE[0xD8] = 79;
    faixa(0xD9, 0xDC, 'U'); BASE[0xDD] = 89;
    faixa(0xE0, 0xE5, 'a'); BASE[0xE7] = 99; faixa(0xE8, 0xEB, 'e');
    faixa(0xEC, 0xEF, 'i'); BASE[0xF1] = 110; faixa(0xF2, 0xF6, 'o'); BASE[0xF8] = 111;
    faixa(0xF9, 0xFC, 'u'); BASE[0xFD] = 121; BASE[0xFF] = 121;
    BASE[0xA0] = 32; BASE[0x91] = 39; BASE[0x92] = 39; BASE[0x93] = 34; BASE[0x94] = 34;
    BASE[0x95] = 45; BASE[0x96] = 45; BASE[0x97] = 45; BASE[0x85] = 46;
    BASE[0xAA] = 111; BASE[0xBA] = 111; BASE[0xB0] = 111;
  })();

  function larguraChar(code, negrito) {
    var t = negrito ? BOLD : REG;
    if (code >= 32 && code <= 126) return t[code - 32];
    var b = BASE[code];
    if (b) return t[b - 32];
    return t[111 - 32];              // desconhecido: usa a largura do 'o'
  }

  /* ---------- texto: Unicode -> WinAnsi ---------- */

  var UNI = { 0x2013: 0x96, 0x2014: 0x97, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93,
    0x201D: 0x94, 0x2022: 0x95, 0x2026: 0x85, 0x20AC: 0x80, 0x2122: 0x99, 0xA0: 0x20 };
  var ACENTOS = /[̀-ͯ]/g;   // marcas de acento soltas, depois do NFD

  /**
   * Devolve uma string em que todo caractere cabe em um byte WinAnsi.
   * Acento vira letra acentuada de verdade; emoji some (a Helvetica não tem).
   */
  function winansi(txt) {
    var s = String(txt == null ? '' : txt);
    if (s.normalize) s = s.normalize('NFC');
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var cp = s.codePointAt(i);
      if (cp > 0xFFFF) { i++; continue; }                    // fora do plano básico: emoji
      if (cp === 10 || cp === 13) { out += ' '; continue; }
      if (cp >= 32 && cp < 127) { out += s[i]; continue; }
      if (UNI[cp] != null) { out += String.fromCharCode(UNI[cp]); continue; }
      if (cp >= 0xA0 && cp <= 0xFF) { out += s[i]; continue; }
      if (cp >= 0x7F && cp <= 0x9F) continue;                 // controles
      // resto: tenta a letra sem acento; não dando, o caractere some
      var puro = s[i].normalize ? s[i].normalize('NFD').replace(ACENTOS, '') : '';
      if (puro && puro.charCodeAt(0) < 256) out += puro[0];
    }
    return out;
  }

  function escapar(txt) {
    return txt.replace(/([\\()])/g, '\\$1');
  }

  /* ---------- documento ---------- */

  function doc(opts) {
    opts = opts || {};
    var W = opts.width || 595.28;        // A4 retrato, em pontos
    var H = opts.height || 841.89;
    var paginas = [];
    var atual = null;

    function pagina() {
      atual = [];
      paginas.push(atual);
      return paginas.length;
    }

    function op(str) { atual.push(str); }

    function num(n) {
      return (Math.round(n * 100) / 100).toString();
    }

    function cor(c, traco) {
      return num(c[0]) + ' ' + num(c[1]) + ' ' + num(c[2]) + (traco ? ' RG' : ' rg');
    }

    /** Largura do texto em pontos, para alinhar à direita e cortar o que não cabe. */
    function medir(txt, size, negrito) {
      var s = winansi(txt), soma = 0;
      for (var i = 0; i < s.length; i++) soma += larguraChar(s.charCodeAt(i), negrito);
      return soma * size / 1000;
    }

    /** Corta com reticências no limite de largura. */
    function cortar(txt, size, negrito, max) {
      if (medir(txt, size, negrito) <= max) return txt;
      var s = String(txt);
      while (s.length > 1 && medir(s + '…', size, negrito) > max) s = s.slice(0, -1);
      return s.replace(/[\s.,;:-]+$/, '') + '…';
    }

    /**
     * y é a linha de base contada do TOPO da página (mais intuitivo para o
     * relatório, que é escrito de cima para baixo).
     */
    function texto(txt, x, y, o) {
      o = o || {};
      var size = o.size || 10;
      var negrito = !!o.bold;
      var t = o.max ? cortar(txt, size, negrito, o.max) : txt;
      var largura = medir(t, size, negrito) + (o.track ? (winansi(t).length - 1) * o.track : 0);
      var px = x;
      if (o.align === 'right') px = x - largura;
      if (o.align === 'center') px = x - largura / 2;
      op('BT');
      op('/' + (negrito ? 'F2' : 'F1') + ' ' + num(size) + ' Tf');
      if (o.track) op(num(o.track) + ' Tc');
      op(cor(o.color || [0, 0, 0]));
      op(num(px) + ' ' + num(H - y) + ' Td');
      op('(' + escapar(winansi(t)) + ') Tj');
      if (o.track) op('0 Tc');
      op('ET');
      return largura;
    }

    function retangulo(x, y, w, h, o) {
      o = o || {};
      var raio = Math.min(o.radius || 0, w / 2, h / 2);
      var yb = H - y - h;                     // canto inferior esquerdo, no eixo do PDF
      if (o.fill) op(cor(o.fill));
      if (o.stroke) { op(cor(o.stroke, true)); op(num(o.width || 0.8) + ' w'); }
      if (!raio) {
        op(num(x) + ' ' + num(yb) + ' ' + num(w) + ' ' + num(h) + ' re');
      } else {
        var k = raio * 0.5523;
        op(num(x + raio) + ' ' + num(yb) + ' m');
        op(num(x + w - raio) + ' ' + num(yb) + ' l');
        op(num(x + w - raio + k) + ' ' + num(yb) + ' ' + num(x + w) + ' ' + num(yb + raio - k) + ' ' + num(x + w) + ' ' + num(yb + raio) + ' c');
        op(num(x + w) + ' ' + num(yb + h - raio) + ' l');
        op(num(x + w) + ' ' + num(yb + h - raio + k) + ' ' + num(x + w - raio + k) + ' ' + num(yb + h) + ' ' + num(x + w - raio) + ' ' + num(yb + h) + ' c');
        op(num(x + raio) + ' ' + num(yb + h) + ' l');
        op(num(x + raio - k) + ' ' + num(yb + h) + ' ' + num(x) + ' ' + num(yb + h - raio + k) + ' ' + num(x) + ' ' + num(yb + h - raio) + ' c');
        op(num(x) + ' ' + num(yb + raio) + ' l');
        op(num(x) + ' ' + num(yb + raio - k) + ' ' + num(x + raio - k) + ' ' + num(yb) + ' ' + num(x + raio) + ' ' + num(yb) + ' c');
        op('h');
      }
      op(o.fill && o.stroke ? 'B' : (o.fill ? 'f' : 'S'));
    }

    /**
     * Caminho livre, em coordenadas de topo:
     * [['m',x,y], ['l',x,y], ['c',x1,y1,x2,y2,x,y], ['h']]
     */
    function caminho(passos, o) {
      o = o || {};
      if (o.fill) op(cor(o.fill));
      if (o.stroke) { op(cor(o.stroke, true)); op(num(o.width || 1) + ' w'); op('1 J'); op('1 j'); }
      passos.forEach(function (p) {
        var v = [];
        for (var i = 1; i < p.length; i++) v.push(num(i % 2 ? p[i] : H - p[i]));
        op((v.length ? v.join(' ') + ' ' : '') + p[0]);
      });
      op(o.fill && o.stroke ? 'B' : (o.fill ? 'f' : 'S'));
    }

    function circulo(cx, cy, r, o) {
      var k = r * 0.5523;
      caminho([
        ['m', cx, cy - r],
        ['c', cx + k, cy - r, cx + r, cy - k, cx + r, cy],
        ['c', cx + r, cy + k, cx + k, cy + r, cx, cy + r],
        ['c', cx - k, cy + r, cx - r, cy + k, cx - r, cy],
        ['c', cx - r, cy - k, cx - k, cy - r, cx, cy - r],
        ['h']
      ], o);
    }

    function linha(x1, y1, x2, y2, o) {
      o = o || {};
      op(cor(o.color || [0, 0, 0], true));
      op(num(o.width || 0.7) + ' w');
      if (o.dash) op('[' + o.dash + '] 0 d');
      op(num(x1) + ' ' + num(H - y1) + ' m ' + num(x2) + ' ' + num(H - y2) + ' l S');
      if (o.dash) op('[] 0 d');
    }

    /* ---------- serialização ---------- */

    function bytesDe(str) {
      var a = new Uint8Array(str.length);
      for (var i = 0; i < str.length; i++) a[i] = str.charCodeAt(i) & 0xFF;
      return a;
    }

    function dataPDF() {
      var d = new Date();
      function p(n) { return String(n).padStart(2, '0'); }
      return 'D:' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) +
        p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
    }

    function blob(meta) {
      meta = meta || {};
      var n = paginas.length;
      var objs = [];    // 1-indexado: objs[0] é o objeto 1

      objs.push('<< /Type /Catalog /Pages 2 0 R >>');
      var kids = [];
      for (var i = 0; i < n; i++) kids.push((5 + i) + ' 0 R');
      objs.push('<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>');
      objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

      for (i = 0; i < n; i++) {
        objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + num(W) + ' ' + num(H) + ']' +
          ' /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + (5 + n + i) + ' 0 R >>');
      }
      for (i = 0; i < n; i++) {
        var fluxo = paginas[i].join('\n');
        objs.push('<< /Length ' + fluxo.length + ' >>\nstream\n' + fluxo + '\nendstream');
      }
      objs.push('<< /Title (' + escapar(winansi(meta.title || 'Relatório')) + ')' +
        ' /Author (' + escapar(winansi(meta.author || '')) + ')' +
        ' /Creator (Diário de Bordo) /Producer (Diário de Bordo)' +
        ' /CreationDate (' + dataPDF() + ') >>');
      var infoRef = objs.length;

      var corpo = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
      var offsets = [];
      for (i = 0; i < objs.length; i++) {
        offsets.push(corpo.length);
        corpo += (i + 1) + ' 0 obj\n' + objs[i] + '\nendobj\n';
      }

      var inicioXref = corpo.length;
      var xref = 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
      for (i = 0; i < offsets.length; i++) {
        xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
      }
      corpo += xref + 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R /Info ' +
        infoRef + ' 0 R >>\nstartxref\n' + inicioXref + '\n%%EOF\n';

      return new Blob([bytesDe(corpo)], { type: 'application/pdf' });
    }

    return {
      width: W, height: H,
      pagina: pagina, paginas: function () { return paginas.length; },
      naPagina: function (i) { atual = paginas[i]; },
      texto: texto, retangulo: retangulo, linha: linha,
      caminho: caminho, circulo: circulo,
      medir: medir, cortar: cortar, blob: blob
    };
  }

  return { doc: doc, winansi: winansi };
})();
