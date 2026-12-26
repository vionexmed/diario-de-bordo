/* ============ utils: formatação, datas, helpers de DOM ============ */
window.App = window.App || {};

App.utils = (function () {
  'use strict';

  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  var dec = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  var MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  /* ---------- dinheiro (armazenado em centavos) ---------- */

  function money(cents) {
    return brl.format((Number(cents) || 0) / 100);
  }

  function moneyShort(cents) {
    var v = (Number(cents) || 0) / 100;
    if (Math.abs(v) >= 1000) return 'R$ ' + dec.format(v / 1000).replace(',00', '') + 'k';
    return brl.format(v);
  }

  /** Converte o texto digitado (mascarado) em centavos. */
  function toCents(text) {
    var digits = String(text == null ? '' : text).replace(/\D/g, '');
    if (!digits) return 0;
    return parseInt(digits, 10);
  }

  /** Máscara progressiva: "1234" -> "12,34" | "150000" -> "1.500,00" */
  function maskMoney(text) {
    var cents = toCents(text);
    return dec.format(cents / 100);
  }

  /* ---------- datas (ISO 'YYYY-MM-DD', sempre local) ---------- */

  function parseISO(iso) {
    var p = String(iso || '').split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2] || 1));
  }

  function toISO(date) {
    var m = String(date.getMonth() + 1).padStart(2, '0');
    var d = String(date.getDate()).padStart(2, '0');
    return date.getFullYear() + '-' + m + '-' + d;
  }

  function today() { return toISO(new Date()); }

  function monthKey(iso) { return String(iso || '').slice(0, 7); }

  function monthLabel(key) {
    var p = String(key || '').split('-');
    var name = MONTHS[Number(p[1]) - 1] || '';
    return name + ' de ' + p[0];
  }

  function fmtDate(iso) {
    var p = String(iso || '').split('-');
    return p[2] + '/' + p[1] + '/' + p[0];
  }

  /** "hoje", "ontem" ou "28/07/2026" */
  function fmtDateSmart(iso) {
    var t = parseISO(today()).getTime();
    var d = parseISO(iso).getTime();
    var days = Math.round((t - d) / 86400000);
    if (days === 0) return 'hoje';
    if (days === 1) return 'ontem';
    if (days === -1) return 'amanhã';
    if (days > 1 && days < 7) return 'há ' + days + ' dias';
    return fmtDate(iso);
  }

  /** Igual à anterior, com "5 dez" no lugar da data inteira: na lista, o ano já
      está no título do mês. */
  function fmtDateCurta(iso) {
    var txt = fmtDateSmart(iso);
    if (txt !== fmtDate(iso)) return txt;
    return Number(iso.slice(8, 10)) + ' ' + monthLabel(monthKey(iso)).slice(0, 3).toLowerCase();
  }

  /* ---------- DOM ---------- */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function el(tag, cls, html) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (html != null) node.innerHTML = html;
    return node;
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ---------- diversos ---------- */

  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function debounce(fn, ms) {
    var t;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms || 200);
    };
  }

  function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

  function download(filename, content, mime) {
    downloadBlob(filename, new Blob([content], { type: (mime || 'text/plain') + ';charset=utf-8' }));
  }

  function downloadBlob(filename, blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function buzz(ms) {
    if (navigator.vibrate) { try { navigator.vibrate(ms || 12); } catch (e) { /* ignora */ } }
  }

  return {
    money: money, moneyShort: moneyShort, toCents: toCents, maskMoney: maskMoney,
    parseISO: parseISO, toISO: toISO, today: today, monthKey: monthKey,
    monthLabel: monthLabel, fmtDate: fmtDate, fmtDateSmart: fmtDateSmart, fmtDateCurta: fmtDateCurta,
    $: $, $$: $$, el: el, esc: esc,
    uid: uid, debounce: debounce, clamp: clamp,
    download: download, downloadBlob: downloadBlob, buzz: buzz
  };
})();
