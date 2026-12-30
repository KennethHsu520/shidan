const E = Engine;
const R = TWR;
const TB = TwBrain;
const DEMO = /[?&]demo=1(&|$)/.test(location.search);
const NS = DEMO ? 'gaoqian.twdemo.' : 'gaoqian.tw.';
const KEY = NS + 'state';
const TKEY = NS + 'team';
const KKEY = NS + 'keys';
const NKEY = NS + 'nseen';
const SYNC_CFG = { key: NS + 'sync', tkey: TKEY, shkey: null, flag: NS + 'synced', desc: '搞錢 台股模擬交易同步資料', file: 'gaoqian-tw-sync.json', hbFile: 'gaoqian-tw-hb.json', vol: ['peak'] };
const RUNNER = /[?&]runner=1(&|$)/.test(location.search);
const IVS = { '1m': ['1分', 1], '5m': ['5分', 5], '15m': ['15分', 15], '1d': ['日', 1440], '1w': ['週', 10080], '1M': ['月', 43200] };
const WHY = { manual: '手動賣出', sl: '停損出場', tp: '停利出場', liq: '維持率不足斷頭', time: '時間到出場', plan: '團隊計畫出場', core: '核心調整', rot: '月輪動換股' };
const APP_VER = '台股 2026.12.28';
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rich = (s) => esc(s).replace(/\[\[(.+?)\]\]/g, (m, t) => (GLOSSARY[t] ? '<span class="term" role="button" tabindex="0" data-act="term" data-t="' + t + '">' + t + '</span>' : t));
const pDec = (p) => (p >= 500 && Math.abs(p - Math.round(p)) < 1e-6 ? 0 : p >= 100 && Math.abs(p * 2 - Math.round(p * 2)) < 1e-6 ? 1 : 2);
const fP = (p) => (p > 0 && isFinite(p) ? p.toLocaleString('en-US', { minimumFractionDigits: pDec(p), maximumFractionDigits: pDec(p) }) : '—');
const fU = (x) => (isFinite(x) ? Math.round(x).toLocaleString('en-US').replace('-0', '0') : '—');
const sgn = (x, d) => (Math.abs(x) < 0.5 * Math.pow(10, -d) || x >= 0 ? '+' : '−');
const fS = (x) => (isFinite(x) ? sgn(x, 0) + fU(Math.abs(x)) : '—');
const fPct = (x, d) => { const n = d == null ? 2 : d; return isFinite(x) ? sgn(x * 100, n) + (Math.abs(x) * 100).toFixed(n) + '%' : '—'; };
const fR = (r) => (r == null || !isFinite(r) ? '' : sgn(r, 1) + Math.abs(r).toFixed(1) + 'R');
const fLot = (q) => (q >= R.LOT ? Math.floor(q / R.LOT).toLocaleString('en-US') + ' 張' + (q % R.LOT ? ' ' + (q % R.LOT) + ' 股' : '') : q + ' 股');
const z2 = (n) => String(n).padStart(2, '0');
const twd = (t) => new Date(t + R.TZ);
const fT = (t) => { const d = twd(t); return d.getUTCMonth() + 1 + '/' + d.getUTCDate() + ' ' + z2(d.getUTCHours()) + ':' + z2(d.getUTCMinutes()); };
const fHM = (t) => { const d = twd(t); return z2(d.getUTCHours()) + ':' + z2(d.getUTCMinutes()); };
const fMD = (t) => { const d = twd(t); return d.getUTCMonth() + 1 + '/' + d.getUTCDate(); };
const fDay = (k) => (k ? Number(k.slice(5, 7)) + '/' + Number(k.slice(8, 10)) : '—');
const fDayW = (k) => fDay(k) + '（' + '日一二三四五六'[R.wday(k)] + '）';
const fBig = (v) => (Math.abs(v) >= 1e8 ? (v / 1e8).toFixed(Math.abs(v) >= 1e10 ? 0 : 1) + ' 億' : Math.abs(v) >= 1e4 ? (v / 1e4).toFixed(Math.abs(v) >= 1e6 ? 0 : 1) + ' 萬' : fU(v));
const cls = (x) => (x > 0.000001 ? 'up' : x < -0.000001 ? 'down' : '');
const roundP = (p) => R.roundTick(p, R.isEtf(state.settings.sym));
const nm = (sym) => R.name(sym);
const modeTxt = (m) => E.MODE_NAME[m] || '現股';
const sideTxt = (p) => (p.side === 'short' ? '融券放空' : modeTxt(p.mode) + '買進');
const now0 = () => Date.now() + (S.shift || 0);
const DAY = 86400000;

function morph(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.replaceWith(b.cloneNode(true)); return; }
  if (a.nodeType === 3) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  if (a.nodeType !== 1) return;
  for (const at of Array.from(b.attributes)) if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
  for (const at of Array.from(a.attributes)) if (!b.hasAttribute(at.name)) a.removeAttribute(at.name);
  const ac = a.childNodes, bc = b.childNodes;
  if (ac.length !== bc.length) { a.innerHTML = b.innerHTML; return; }
  for (let i = 0; i < bc.length; i++) morph(ac[i], bc[i]);
}
function patch(el, html) {
  if (!el) return;
  const tmp = document.createElement(el.tagName);
  tmp.innerHTML = html;
  if (el.childNodes.length !== tmp.childNodes.length) { el.innerHTML = html; return; }
  for (let i = 0; i < tmp.childNodes.length; i++) morph(el.childNodes[i], tmp.childNodes[i]);
}

let state;
let bootSeen = 0;
const S = { prices: {}, chg: {}, vol: {}, hi: {}, lo: {}, q: {}, mode: 'connecting', stale: false, candles: [], chartErr: false, view: 'home', sub: {}, lesson: null, catching: false, sheetKind: null, queue: [], vis: 60, off: 0, cross: null, hover: null, drag: null, barMode: 'trade', limitPx: null, qty: null, shift: 0 };

function load() {
  let r = null;
  try { r = JSON.parse(localStorage.getItem(KEY)); } catch (e) { r = null; }
  state = E.sanitize(r, now0());
  R.setCredit(state.settings.credit);
  bootSeen = r ? state.lastSeen : now0();
  for (const k of Object.keys(state.lastPrices)) S.prices[k] = state.lastPrices[k];
}
function watchList() {
  return Array.from(new Set(R.LIST.concat(state.positions.map((p) => p.sym), state.orders.map((o) => o.sym), state.favs, [state.settings.sym])));
}
function flushQueue() {
  if (S.sheetKind || S.lesson || !S.queue.length) return;
  const q = S.queue.shift();
  if (q.kind === 'review') showReview(q.trade, true);
  else showInfo(q.title, q.lines);
}
function afterClose() { return null; }
const sess = () => (S.mode === 'sim' ? { live: true, ph: 'open', key: R.dayKey(now0()), next: R.nextDay(R.dayKey(now0())) } : R.session(now0()));
const marketLive = () => sess().live;
const fresh = (sym) => { const q = S.q[sym]; return S.mode === 'sim' || (S.mode === 'live' && !S.stale && q && now0() - (q.at || 0) < 240000); };
const canTrade = (sym) => S.prices[sym] > 0 && marketLive() && fresh(sym) && !S.catching;
const curPos = () => state.positions.filter((p) => p.sym === state.settings.sym);
const lessonDone = (id) => !!(state.lessons[id] && state.lessons[id].done);
const isFav = (sym) => state.favs.includes(sym);
const refOf = (sym) => (S.q[sym] && S.q[sym].ref > 0 ? S.q[sym].ref : null);
function fillPx(sym, buy) {
  const q = S.q[sym];
  const p = S.prices[sym];
  if (!q) return p;
  const x = buy ? q.ask : q.bid;
  return x > 0 && Math.abs(x / p - 1) < 0.02 ? x : p;
}
function dayBars(sym) {
  const h = DT.h[sym];
  return h ? h : null;
}
function atrDist(sym, price) {
  const b = DT.B && DT.B.book[sym];
  let a = b ? b.x.atr[DT.B.n - 1] : NaN;
  if (!(a > 0)) {
    const h = dayBars(sym);
    if (h && h.c.length > 15) { a = 0; for (let i = h.c.length - 14; i < h.c.length; i++) a += h.h[i] - h.l[i]; a /= 14; }
  }
  if (!(a > 0)) a = price * 0.02;
  return Math.max(price * 0.04, Math.min(price * 0.1, a * 2));
}
function ctxNow() {
  const h = dayBars(state.settings.sym);
  const p = S.prices[state.settings.sym];
  if (!h || h.c.length < 22 || !(p > 0)) return null;
  const n = h.c.length;
  let sum = 0, vs = 0;
  for (let i = n - 20; i < n; i++) { sum += h.c[i]; vs += h.v[i]; }
  return { above: p > sum / 20, chg: p / h.c[n - 21] - 1, d1: S.chg[state.settings.sym] || 0, volR: vs > 0 ? h.v[n - 1] / (vs / 20) : null, ma: sum / 20 };
}
function posR(p, px) { return p.r0 > 0 ? E.posPnl(p, px) / p.r0 : null; }
function unreal(p) {
  const px = S.prices[p.sym] > 0 ? S.prices[p.sym] : p.entry;
  return E.posPnl(p, px) - p.feeOpen;
}

function openSheet(kind, html) {
  S.sheetKind = kind;
  $('#sheetBody').innerHTML = html;
  $('#sheet').hidden = false;
  $('#sheetBody').scrollTop = 0;
}
function closeSheet() {
  S.sheetKind = null;
  $('#sheet').hidden = true;
  $('#sheetBody').innerHTML = '';
  setTimeout(flushQueue, 50);
}
let toastT;
function toast(msg) {
  const t = $('#toast');
  t.innerHTML = '<span>' + esc(msg) + '</span>';
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.innerHTML = ''; }, 2800);
}
function showInfo(title, lines, btn) {
  openSheet('info', '<h2>' + esc(title) + '</h2><div class="lines">' + lines.map((l) => '<p>' + esc(l) + '</p>').join('') + '</div><div class="cta"><button class="btn solid" data-act="x">' + (btn || '知道了') + '</button></div>');
}
const row = (k, val) => '<div class="row"><div class="row-main"><span>' + k + '</span><span class="sub">' + val + '</span></div></div>';
const seg = (act, map, val) => '<div class="seg wide">' + Object.keys(map).map((k) => '<button data-act="' + act + '" data-id="' + k + '" class="' + (String(val) === k ? 'on' : '') + '">' + map[k] + '</button>').join('') + '</div>';
const grid = (parts) => '<div class="cols">' + parts.filter(Boolean).join('') + '</div>';
function pageHead(eyebrow, title, kpis) {
  return '<header class="phead"><div class="pht"><div class="eyebrow">' + esc(eyebrow) + '</div><h1>' + title + '</h1></div>' + (kpis && kpis.length ? '<div class="kpis">' + kpis.map((k) => '<div><label>' + esc(k[0]) + '</label><b class="' + (k[2] || '') + '">' + k[1] + '</b></div>').join('') + '</div>' : '') + '</header>';
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
