/* ============ sea: mar em canvas, com o barco flutuando na onda ============ */
window.App = window.App || {};

App.sea = (function () {
  'use strict';

  var U = App.utils, A = App.anim;

  /* Três camadas de onda. A da frente é a que o barco navega. */
  var CAMADAS = [
    { amp: 6.0, comp: 340, vel: 0.00042, fase: 0.0, alpha: 0.20, dy: 16 },
    { amp: 4.5, comp: 215, vel: -0.00062, fase: 1.7, alpha: 0.26, dy: 7 },
    { amp: 3.4, comp: 145, vel: 0.00085, fase: 3.1, alpha: 0.40, dy: 0 }
  ];
  var FRENTE = CAMADAS[CAMADAS.length - 1];
  var PASSO = 6;          // amostragem horizontal, em px
  var MARGEM = 34;        // folga lateral para o barco não encostar na borda

  var cv, ctx, barco, regua, wrap;
  var w = 0, h = 0, dpr = 1;
  var raf = 0, rodando = false, frames = 0;
  var nivel = { atual: 0.3, alvo: 0.3 };
  var deriva = { atual: 0.5, alvo: 0.5 };
  var agito = 0;                 // sacudida temporária (lançamento)
  var calma = 0;                 // 0..1, quanto o mar está espelhado (acerto)
  var calmaAlvo = 0;
  var aneis = [];                // ondulações na água
  var proxRastro = 0;
  var cor = { agua: '#3d7f8c', crista: '#8fd0cf', brilho: '#c39a3a' };

  /* ---------- montagem ---------- */

  function mount(canvas, boatEl, gaugeEl) {
    cv = canvas; barco = boatEl; regua = gaugeEl;
    wrap = cv.parentNode;
    ctx = cv.getContext('2d');
    lerCores();
    redimensionar();

    // o cartão muda de altura sem a janela mudar (o gráfico aparece, a tela troca)
    if ('ResizeObserver' in window) new ResizeObserver(redimensionar).observe(wrap);
    else window.addEventListener('resize', U.debounce(redimensionar, 150));
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) parar(); else talvezRodar();
    });
    cv.addEventListener('pointerdown', function (ev) {
      var box = cv.getBoundingClientRect();
      ondular(ev.clientX - box.left, 1);
    });

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visivel = entries[0].isIntersecting;
        if (visivel) talvezRodar(); else parar();
      }, { threshold: 0.05 }).observe(wrap);
    }
    talvezRodar();
  }

  var visivel = true;

  function lerCores() {
    var css = getComputedStyle(document.documentElement);
    var pega = function (nome, padrao) {
      var v = css.getPropertyValue(nome).trim();
      return v || padrao;
    };
    cor.agua = pega('--sea-water', '#3d7f8c');
    cor.crista = pega('--sea-crest', '#8fd0cf');
    cor.brilho = pega('--sea-glint', '#c39a3a');
  }

  function redimensionar() {
    if (!cv) return;
    var box = wrap.getBoundingClientRect();
    if (!box.width) return;                       // tela escondida: mede quando voltar
    w = Math.max(120, Math.round(box.width));
    h = Math.max(80, Math.round(box.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    desenhar(performance.now());                  // mudar o tamanho apaga o canvas
  }

  /* ---------- estado vindo dos dados ---------- */

  /** nivel: 0..1 (fração da altura tomada pela água). deriva: 0..1 (posição do barco). */
  function update(estado) {
    if (estado.nivel != null) nivel.alvo = U.clamp(estado.nivel, 0.12, 0.84);
    if (estado.deriva != null) deriva.alvo = U.clamp(estado.deriva, 0, 1);
    if (A.calm) { nivel.atual = nivel.alvo; deriva.atual = deriva.alvo; }
    talvezRodar();
    if (!rodando) desenhar(performance.now());
  }

  /** Lançamento novo: sacode o mar e joga uma ondulação sob o barco. */
  function splash() {
    if (A.calm) return;
    agito = 1;
    ondular(pontoDoBarco(), 1.25);
    talvezRodar();
  }

  /** Acerto: o mar amansa até virar espelho e volta devagar. */
  function settle() {
    if (A.calm) return;
    calmaAlvo = 1;
    ondular(pontoDoBarco(), 1.6);
    setTimeout(function () { calmaAlvo = 0; }, 2600);
    talvezRodar();
  }

  function pontoDoBarco() { return MARGEM + deriva.atual * (w - MARGEM * 2); }

  function ondular(x, forca) {
    aneis.push({ x: x, r: 4, max: 46 * (forca || 1), vida: 1 });
    if (aneis.length > 14) aneis.shift();
  }

  /* ---------- laço ---------- */

  function talvezRodar() {
    if (A.calm || rodando || document.hidden || !visivel) return;
    rodando = true;
    raf = requestAnimationFrame(passo);
  }

  function parar() {
    rodando = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function passo(agora) {
    if (!rodando) return;
    desenhar(agora);
    raf = requestAnimationFrame(passo);
  }

  /* ---------- geometria da onda ---------- */

  function base() { return h - h * nivel.atual; }

  function superficie(x, t, c, mult) {
    var k = 6.28318 / c.comp;
    return base() - c.dy
      + c.amp * mult * Math.sin(x * k + t * c.vel + c.fase)
      + c.amp * 0.45 * mult * Math.sin(x * k * 2.3 - t * c.vel * 1.7 + c.fase * 2);
  }

  /* ---------- desenho ---------- */

  function desenhar(agora) {
    frames++;
    var t = agora;

    // aproximações suaves
    nivel.atual += (nivel.alvo - nivel.atual) * 0.055;
    var antes = deriva.atual;
    deriva.atual += (deriva.alvo - deriva.atual) * 0.035;
    calma += (calmaAlvo - calma) * 0.04;
    agito *= 0.955;

    var mult = (1 + agito * 1.5) * (1 - calma * 0.86);

    ctx.clearRect(0, 0, w, h);
    brilhoDoHorizonte();

    for (var i = 0; i < CAMADAS.length; i++) camada(CAMADAS[i], t, mult, i === CAMADAS.length - 1);

    // rastro atrás do barco enquanto ele navega
    if (Math.abs(deriva.atual - antes) > 0.0006 && agora > proxRastro) {
      proxRastro = agora + 150;
      ondular(pontoDoBarco() - (deriva.alvo > antes ? 16 : -16), 0.5);
    }
    desenharAneis();
    posicionarBarco(t, mult);
    posicionarRegua();

    if (!A.calm && agito < 0.01 && Math.abs(nivel.alvo - nivel.atual) < 0.001) { /* segue rodando: o mar é vivo */ }
  }

  function brilhoDoHorizonte() {
    var y = base();
    var g = ctx.createLinearGradient(0, y - 40, 0, y + 8);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, hexAlpha(cor.crista, 0.10));
    ctx.fillStyle = g;
    ctx.fillRect(0, Math.max(0, y - 40), w, 48);
  }

  function camada(c, t, mult, frente) {
    ctx.beginPath();
    ctx.moveTo(0, superficie(0, t, c, mult));
    for (var x = PASSO; x <= w; x += PASSO) ctx.lineTo(x, superficie(x, t, c, mult));
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();

    var topo = base() - c.dy - c.amp;
    var g = ctx.createLinearGradient(0, topo, 0, h);
    g.addColorStop(0, hexAlpha(cor.agua, c.alpha + 0.18));
    g.addColorStop(1, hexAlpha(cor.agua, c.alpha * 0.5));
    ctx.fillStyle = g;
    ctx.fill();

    if (!frente) return;
    ctx.beginPath();
    ctx.moveTo(0, superficie(0, t, c, mult));
    for (var x2 = PASSO; x2 <= w; x2 += PASSO) ctx.lineTo(x2, superficie(x2, t, c, mult));
    ctx.strokeStyle = hexAlpha(cor.crista, 0.42 + calma * 0.2);
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  function desenharAneis() {
    for (var i = aneis.length - 1; i >= 0; i--) {
      var a = aneis[i];
      a.r += 1.15;
      a.vida -= 0.022;
      if (a.vida <= 0 || a.r > a.max) { aneis.splice(i, 1); continue; }
      ctx.beginPath();
      ctx.ellipse(a.x, superficie(a.x, performance.now(), FRENTE, 1) + 2, a.r, a.r * 0.30, 0, 0, 6.28318);
      ctx.strokeStyle = hexAlpha(cor.crista, 0.5 * a.vida);
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  function posicionarBarco(t, mult) {
    if (!barco) return;
    var x = pontoDoBarco();
    var y = superficie(x, t, FRENTE, mult);
    var d = (superficie(x + 5, t, FRENTE, mult) - superficie(x - 5, t, FRENTE, mult)) / 10;
    var giro = Math.atan(d) * 57.3 * 0.9;
    var alt = barco.offsetHeight || 30;
    var larg = barco.offsetWidth || 46;
    barco.style.transform = 'translate3d(' + (x - larg / 2).toFixed(1) + 'px,' +
      (y - alt * 0.82).toFixed(1) + 'px,0) rotate(' + giro.toFixed(2) + 'deg)';
  }

  function posicionarRegua() {
    if (!regua) return;
    regua.style.setProperty('--nivel', (nivel.atual * 100).toFixed(2) + '%');
  }

  /* ---------- utilidades ---------- */

  /** Aceita #rgb, #rrggbb ou rgb()/qualquer cor CSS já com alfa. */
  function hexAlpha(c, a) {
    c = String(c).trim();
    if (c.charAt(0) !== '#') return c;
    if (c.length === 4) c = '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
    var n = parseInt(c.slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  return {
    mount: mount, update: update, splash: splash, settle: settle,
    lerCores: lerCores, parar: parar,
    debug: function () {
      return { rodando: rodando, frames: frames, nivel: nivel.atual, deriva: deriva.atual, aneis: aneis.length };
    }
  };
})();
