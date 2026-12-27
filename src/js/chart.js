/* ============ chart: maré dos gastos (área mês a mês) ============ */
window.App = window.App || {};

App.chart = (function () {
  'use strict';

  var U = App.utils, A = App.anim;
  var NS = 'http://www.w3.org/2000/svg';
  var ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  var PAD = { esq: 16, dir: 16, topo: 22, base: 22 };   // a faixa de rótulos entra na altura
  var ALTURA = 150;

  var caixa, svg, dica, dados = [], opcoes = {}, foco = -1, desenhado = false;

  function mount(container) {
    caixa = container;
    svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('tabindex', '0');
    svg.classList.add('tide__svg');
    dica = U.el('div', 'tide__tip');
    dica.hidden = true;
    caixa.appendChild(svg);
    caixa.appendChild(dica);

    svg.addEventListener('pointermove', aoMover);
    svg.addEventListener('pointerleave', limparFoco);
    svg.addEventListener('click', aoClicar);   // não no encostar: rolar a tela escolhia um mês
    svg.addEventListener('keydown', aoTeclar);
    svg.addEventListener('blur', limparFoco);

    if ('ResizeObserver' in window) {
      new ResizeObserver(U.debounce(function () { pintar(); }, 120)).observe(caixa);
    } else {
      window.addEventListener('resize', U.debounce(function () { pintar(); }, 150));
    }
  }

  /** meses: [{ key:'2026-07', total: 343600 }] em ordem crescente. */
  function render(meses, cfg) {
    dados = meses || [];
    opcoes = cfg || {};
    pintar();
  }

  /* ---------- escalas ---------- */

  function escala() {
    var larg = Math.max(200, caixa.clientWidth);
    var util = larg - PAD.esq - PAD.dir;
    var plot = ALTURA - PAD.topo - PAD.base;
    var teto = Math.max.apply(null, dados.map(function (d) { return d.total; }).concat([opcoes.media || 0, 1])) * 1.14;
    var n = dados.length;
    return {
      larg: larg, plot: plot, teto: teto,
      x: function (i) { return n === 1 ? PAD.esq + util / 2 : PAD.esq + (i / (n - 1)) * util; },
      y: function (v) { return PAD.topo + plot * (1 - v / teto); }
    };
  }

  /* ---------- interpolação monotônica (Fritsch–Carlson) ----------
     Curva suave que NUNCA inventa pico entre dois meses — o desenho
     continua honesto com os valores. */
  function tangentes(xs, ys) {
    var n = xs.length, d = [], m = [], i;
    if (n < 2) return [0];
    for (i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
    m[0] = d[0];
    for (i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    m[n - 1] = d[n - 2];
    for (i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
      var a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
      if (s > 9) { var tau = 3 / Math.sqrt(s); m[i] = tau * a * d[i]; m[i + 1] = tau * b * d[i]; }
    }
    return m;
  }

  function caminho(xs, ys) {
    if (xs.length === 1) return 'M' + xs[0] + ' ' + ys[0];
    var m = tangentes(xs, ys), p = 'M' + xs[0] + ' ' + ys[0];
    for (var i = 0; i < xs.length - 1; i++) {
      var dx = (xs[i + 1] - xs[i]) / 3;
      p += ' C' + (xs[i] + dx).toFixed(1) + ' ' + (ys[i] + m[i] * dx).toFixed(1) +
           ' ' + (xs[i + 1] - dx).toFixed(1) + ' ' + (ys[i + 1] - m[i + 1] * dx).toFixed(1) +
           ' ' + xs[i + 1].toFixed(1) + ' ' + ys[i + 1].toFixed(1);
    }
    return p;
  }

  /* ---------- pintura ---------- */

  function pintar() {
    if (!svg || !dados.length) return;
    var e = escala();
    var xs = dados.map(function (_, i) { return e.x(i); });
    var ys = dados.map(function (d) { return e.y(d.total); });
    var linhaBase = e.y(0);
    var iMax = maiorIndice();
    var iSel = opcoes.selecionado ? indiceDe(opcoes.selecionado) : -1;
    var destacando = iSel >= 0;

    svg.setAttribute('viewBox', '0 0 ' + e.larg + ' ' + ALTURA);
    svg.setAttribute('width', e.larg);
    svg.setAttribute('height', ALTURA);
    svg.setAttribute('aria-label', resumoTexto());
    svg.innerHTML = '';

    // gradiente da área. stop-color precisa vir por style: var() não vale em atributo de apresentação.
    var def = criar('defs');
    var grad = criar('linearGradient', { id: 'tideFill', x1: '0', y1: '0', x2: '0', y2: '1' });
    var s1 = criar('stop', { offset: '0' });
    s1.style.stopColor = 'var(--viz-1)';
    s1.style.stopOpacity = destacando ? '0.14' : '0.3';
    var s2 = criar('stop', { offset: '1' });
    s2.style.stopColor = 'var(--viz-1)';
    s2.style.stopOpacity = '0.02';
    grad.appendChild(s1);
    grad.appendChild(s2);
    def.appendChild(grad);
    svg.appendChild(def);

    // faixa do mês selecionado (fica atrás de tudo)
    if (destacando) {
      var faixa = coluna(xs, iSel, e.larg);
      svg.appendChild(criar('rect', {
        x: faixa.x, y: PAD.topo - 8, width: faixa.w,
        height: e.plot + 8, class: 'tide__band', rx: 6
      }));
    }

    // área + linha
    var d = caminho(xs, ys);
    svg.appendChild(criar('path', {
      d: d + ' L' + xs[xs.length - 1].toFixed(1) + ' ' + linhaBase + ' L' + xs[0].toFixed(1) + ' ' + linhaBase + ' Z',
      fill: 'url(#tideFill)', stroke: 'none'
    }));
    svg.appendChild(criar('path', {
      d: d, class: 'tide__line' + (destacando ? ' is-muted' : ''), fill: 'none'
    }));

    // média: limiar de verdade, então tracejado é adequado
    if (opcoes.media > 0) {
      var ym = e.y(opcoes.media);
      svg.appendChild(criar('line', { x1: PAD.esq, y1: ym, x2: e.larg - PAD.dir, y2: ym, class: 'tide__avg' }));
      svg.appendChild(texto(e.larg - PAD.dir, ym - 5, 'média', 'tide__avgLabel', 'end'));
    }

    // linha de base sólida (fio de cabelo)
    svg.appendChild(criar('line', { x1: PAD.esq, y1: linhaBase, x2: e.larg - PAD.dir, y2: linhaBase, class: 'tide__base' }));

    // rótulos de mês, sem colidir e sem vazar nas pontas
    var passo = Math.max(1, Math.ceil(dados.length * 34 / Math.max(1, e.larg - PAD.esq - PAD.dir)));
    dados.forEach(function (m, i) {
      var ultimo = i === dados.length - 1;
      if (!ultimo && i % passo !== 0 && i !== iSel) return;
      var p = ancorar(xs[i], e.larg, 22);
      svg.appendChild(texto(p.x, ALTURA - 7, rotuloMes(m.key, i), 'tide__x' + (i === iSel ? ' is-on' : ''), p.anchor));
    });

    // marcadores só onde importam: máximo e mês selecionado
    [iMax, iSel].forEach(function (i, ordem) {
      if (i < 0 || (ordem === 1 && i === iMax)) return;
      svg.appendChild(criar('circle', { cx: xs[i], cy: ys[i], r: 4.5, class: 'tide__dot' + (i === iSel ? ' is-on' : '') }));
      var p = ancorar(xs[i], e.larg, 48);
      svg.appendChild(texto(p.x, Math.max(13, ys[i] - 11),
        U.money(dados[i].total), 'tide__val' + (i === iSel ? ' is-on' : ''), p.anchor));
    });

    // alvos de toque generosos, um por mês
    dados.forEach(function (m, i) {
      var col = coluna(xs, i, e.larg);
      svg.appendChild(criar('rect', {
        x: col.x, y: 0, width: col.w, height: ALTURA,
        fill: 'transparent', 'data-i': i, class: 'tide__hit'
      }));
    });

    if (foco >= 0) marcarFoco(xs, ys);
    if (!desenhado && !A.calm) { caixa.classList.add('is-drawn'); desenhado = true; }
  }

  /**
   * Coluna de um mês (faixa e alvo de toque), presa às bordas do gráfico.
   * O svg é `overflow: visible` por causa dos rótulos, então uma coluna que
   * passasse da largura empurraria a página inteira para o lado no celular.
   */
  function coluna(xs, i, larg) {
    var meia = xs.length > 1 ? (xs[1] - xs[0]) / 2 : 40;
    var ini = U.clamp(xs[i] - meia, 0, larg);
    var fim = U.clamp(xs[i] + meia, 0, larg);
    return { x: ini.toFixed(1), w: Math.max(0, fim - ini).toFixed(1) };
  }

  /* ---------- foco (hover / teclado) ---------- */

  function aoMover(ev) {
    var alvo = ev.target.getAttribute && ev.target.getAttribute('data-i');
    if (alvo == null) return;
    foco = Number(alvo);
    pintar();
  }

  function limparFoco() {
    if (foco < 0) return;
    foco = -1;
    dica.hidden = true;
    pintar();
  }

  function marcarFoco(xs, ys) {
    var m = dados[foco];
    if (!m) return;
    svg.appendChild(criar('line', { x1: xs[foco], y1: PAD.topo - 8, x2: xs[foco], y2: ALTURA - PAD.base, class: 'tide__cross' }));
    svg.appendChild(criar('circle', { cx: xs[foco], cy: ys[foco], r: 5, class: 'tide__dot is-hover' }));
    dica.hidden = false;
    dica.innerHTML = '<b>' + U.esc(U.monthLabel(m.key)) + '</b>' + U.money(m.total);
    var larg = dica.offsetWidth || 120;
    dica.style.left = U.clamp(xs[foco] - larg / 2, 4, Math.max(4, caixa.clientWidth - larg - 4)) + 'px';
    dica.style.top = Math.max(0, ys[foco] - 46) + 'px';
  }

  function aoClicar(ev) {
    var alvo = ev.target.getAttribute && ev.target.getAttribute('data-i');
    if (alvo == null || !opcoes.aoEscolher) return;
    var m = dados[Number(alvo)];
    opcoes.aoEscolher(m.key === opcoes.selecionado ? 'all' : m.key);
  }

  function aoTeclar(ev) {
    if (['ArrowLeft', 'ArrowRight', 'Enter', ' '].indexOf(ev.key) < 0) return;
    ev.preventDefault();
    if (ev.key === 'Enter' || ev.key === ' ') {
      if (foco >= 0 && opcoes.aoEscolher) {
        opcoes.aoEscolher(dados[foco].key === opcoes.selecionado ? 'all' : dados[foco].key);
      }
      return;
    }
    var passo = ev.key === 'ArrowRight' ? 1 : -1;
    foco = U.clamp((foco < 0 ? dados.length - 1 : foco) + passo, 0, dados.length - 1);
    pintar();
  }

  /* ---------- auxiliares ---------- */

  function maiorIndice() {
    var i = -1, max = -1;
    dados.forEach(function (d, k) { if (d.total > max) { max = d.total; i = k; } });
    return i;
  }

  function indiceDe(key) {
    for (var i = 0; i < dados.length; i++) if (dados[i].key === key) return i;
    return -1;
  }

  function rotuloMes(key, i) {
    var p = key.split('-');
    var mes = ABREV[Number(p[1]) - 1] || '';
    var anoMuda = i === 0 || dados[i - 1].key.slice(0, 4) !== p[0];
    return anoMuda ? mes + ' ' + p[0].slice(2) : mes;
  }

  function resumoTexto() {
    return 'Gasto mês a mês: ' + dados.map(function (d) {
      return U.monthLabel(d.key) + ', ' + U.money(d.total);
    }).join('; ') + '.';
  }

  /** Perto da borda o rótulo troca de ancoragem em vez de vazar do cartão. */
  function ancorar(x, larg, meiaLargura) {
    if (x - meiaLargura < PAD.esq) return { x: PAD.esq, anchor: 'start' };
    if (x + meiaLargura > larg - PAD.dir) return { x: larg - PAD.dir, anchor: 'end' };
    return { x: x, anchor: 'middle' };
  }

  function criar(tag, attrs) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) n.setAttribute(k, attrs[k]);
    return n;
  }

  function texto(x, y, conteudo, classe, anchor) {
    var n = criar('text', { x: x, y: y, class: classe, 'text-anchor': anchor || 'start' });
    n.textContent = conteudo;
    return n;
  }

  return { mount: mount, render: render };
})();
