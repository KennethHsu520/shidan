const CLOUD = 'https://raw.githubusercontent.com/kennethhsu520/shidan/tw-data/';
const HIST_FROM = '2021-12-29';
const DT = { raw: {}, h: {}, ix: null, rev: {}, B: null, busy: false, done: 0, of: 0, wait: 0, err: null, cloud: null, last: null, src: null, fund: {}, ex: [], qErr: 0, qOk: 0, tx: null, news: [] };

const IDB = {
  db: null,
  open() {
    if (IDB.db) return Promise.resolve(IDB.db);
    return new Promise((ok, no) => {
      const r = indexedDB.open('gaoqian-tw', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => { IDB.db = r.result; ok(IDB.db); };
      r.onerror = () => no(new Error('idb'));
    });
  },
  async all() {
    const db = await IDB.open();
    return new Promise((ok, no) => {
      const out = {};
      const q = db.transaction('kv').objectStore('kv').openCursor();
      q.onsuccess = () => { const c = q.result; if (!c) return ok(out); out[c.key] = c.value; c.continue(); };
      q.onerror = () => no(new Error('idb'));
    });
  },
  async get(k) {
    const db = await IDB.open();
    return new Promise((ok, no) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => no(new Error('idb')); });
  },
  async set(k, v) {
    try {
      const db = await IDB.open();
      await new Promise((ok, no) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = ok; t.onerror = () => no(new Error('idb')); });
    } catch (e) { DT.noStore = true; }
  },
  async clear() {
    try { const db = await IDB.open(); await new Promise((ok) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').clear(); t.oncomplete = ok; t.onerror = ok; }); } catch (e) { DT.noStore = true; }
  }
};

const FUGRE = /^[A-Za-z0-9+/=_-]{20,200}$/;
const FMRE = /^[A-Za-z0-9._-]{20,600}$/;
function keys() {
  try { const k = JSON.parse(localStorage.getItem(KKEY)); return k && typeof k === 'object' ? { fugle: FUGRE.test(k.fugle || '') ? k.fugle : '', fm: FMRE.test(k.fm || '') ? k.fm : '' } : { fugle: '', fm: '' }; } catch (e) { return { fugle: '', fm: '' }; }
}
function setKey(name, v) {
  const k = keys();
  k[name] = v;
  try { localStorage.setItem(KKEY, JSON.stringify(k)); } catch (e) { return false; }
  return true;
}
async function getJSON(url, opt, ms) {
  const c = new AbortController();
  const tm = setTimeout(() => c.abort(), ms || 12000);
  try {
    const r = await fetch(url, Object.assign({ signal: c.signal, cache: 'no-store' }, opt || {}));
    if (!r.ok) { const e = new Error('http ' + r.status); e.status = r.status; throw e; }
    return await r.json();
  } finally { clearTimeout(tm); }
}

const FMQ = { key: 'gaoqian.tw.fmq' };
function fmBudget(use) {
  const h = Math.floor(Date.now() / 3600000);
  let b = null;
  try { b = JSON.parse(localStorage.getItem(FMQ.key)); } catch (e) { b = null; }
  if (!b || b.h !== h) b = { h, n: 0 };
  const max = keys().fm ? 560 : 280;
  if (use) { b.n += use; try { localStorage.setItem(FMQ.key, JSON.stringify(b)); } catch (e) { FMQ.mem = b; } }
  return max - b.n;
}
async function finmind(dataset, id, start) {
  if (DT.wait > Date.now()) throw new Error('wait');
  if (fmBudget(0) <= 0) { DT.wait = (Math.floor(Date.now() / 3600000) + 1) * 3600000 + 5000; throw new Error('wait'); }
  fmBudget(1);
  const k = keys().fm;
  const u = 'https://api.finmindtrade.com/api/v4/data?dataset=' + dataset + (id ? '&data_id=' + encodeURIComponent(id) : '') + '&start_date=' + start;
  try {
    const d = await getJSON(u, k ? { headers: { Authorization: 'Bearer ' + k } } : null, 25000);
    if (!d || d.status !== 200 || !Array.isArray(d.data)) throw new Error('bad');
    DT.fmBad = 0;
    return d.data;
  } catch (e) {
    if (!e.status && e.message !== 'bad' && navigator.onLine !== false) { DT.fmBad = (DT.fmBad || 0) + 1; if (DT.fmBad >= 5) { DT.fmBad = 0; DT.wait = (Math.floor(Date.now() / 3600000) + 1) * 3600000 + 5000; } }
    if (e.status === 402 || e.status === 403 || e.status === 429) DT.wait = Date.now() + (e.status === 403 ? 1900000 : (3600000 - (Date.now() % 3600000)) + 5000);
    throw e;
  }
}
const okN = (x) => typeof x === 'number' && isFinite(x);
const P_PX = (a) => a.filter((r) => r && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && +r.close > 0).map((r) => { const c = +r.close, o = +r.open > 0 ? +r.open : c; return [r.date, o, Math.max(+r.max || c, o, c), Math.min(+r.min > 0 ? +r.min : c, o, c), c, Math.max(0, +r.Trading_Volume || 0)]; });
function P_INST(a) {
  const m = {};
  for (const r of a) {
    if (!r || !r.date) continue;
    const x = m[r.date] || (m[r.date] = [r.date, 0, 0, 0]);
    const n = (+r.buy || 0) - (+r.sell || 0);
    const k = String(r.name || '');
    if (/^Foreign/i.test(k)) x[1] += n; else if (/Trust/i.test(k)) x[2] += n; else if (/Dealer/i.test(k)) x[3] += n;
  }
  return Object.values(m).sort((p, q) => (p[0] < q[0] ? -1 : 1));
}
const P_MG = (a) => a.filter((r) => r && r.date).map((r) => [r.date, +r.MarginPurchaseTodayBalance || 0, +r.ShortSaleTodayBalance || 0]);
function P_REV(a, sym) {
  const L = a.filter((r) => r && +r.revenue > 0 && r.revenue_year && r.revenue_month).map((r) => ({ m: r.revenue_year + '-' + z2(r.revenue_month), v: +r.revenue, c: /^\d{4}-\d{2}-\d{2}$/.test(r.create_time) ? r.create_time : '' })).sort((p, q) => (p.m < q.m ? -1 : 1));
  const by = {};
  for (const x of L) by[x.m] = x.v;
  const lag = R.sector(sym) === 'fin' ? '15' : '10';
  return L.map((x) => {
    const y = +x.m.slice(0, 4), mo = +x.m.slice(5);
    const prev = by[y - 1 + '-' + z2(mo)];
    const ny = mo === 12 ? y + 1 : y, nm2 = mo === 12 ? 1 : mo + 1;
    const ym = ny + '-' + z2(nm2);
    return { m: x.m, v: x.v, yoy: prev > 0 ? x.v / prev - 1 : null, at: x.c.slice(0, 7) === ym ? x.c : ym + '-' + lag };
  });
}
const P_DV = (a) => a.filter((r) => r && r.date && +r.before_price > 0 && +(r.after_price || r.reference_price) > 0).map((r) => [r.date, +(r.after_price || r.reference_price) / +r.before_price, +r.before_price, +(r.after_price || r.reference_price)]).filter((r) => r[1] > 0.05 && r[1] < 20 && Math.abs(r[1] - 1) > 0.0005);

const DSETS = {
  px: { ds: 'TaiwanStockPrice', parse: P_PX, daily: true, who: () => true },
  dv: { ds: 'TaiwanStockDividendResult', parse: P_DV, days: 7, who: () => true },
  sp: { ds: 'TaiwanStockSplitPrice', parse: P_DV, days: 30, who: (s) => R.isEtf(s) },
  rv: { ds: 'TaiwanStockMonthRevenue', parse: P_REV, days: 5, who: (s) => !R.isEtf(s) },
  in: { ds: 'TaiwanStockInstitutionalInvestorsBuySell', parse: P_INST, daily: true, who: (s) => !R.isEtf(s) },
  mg: { ds: 'TaiwanStockMarginPurchaseShortSale', parse: P_MG, daily: true, who: (s) => !R.isEtf(s) }
};
const RK = (k, sym) => k + ':' + sym;
function mergeRows(old, add) {
  if (!old || !old.length) return add;
  if (!add.length) return old;
  const first = add[0][0];
  return old.filter((r) => r[0] < first).concat(add);
}
async function pull(kind, sym) {
  const D = DSETS[kind];
  const k = RK(kind, sym);
  const cur = DT.raw[k];
  const inc = cur && cur.rows.length && (kind === 'px' || kind === 'in' || kind === 'mg');
  const from = inc ? R.addDays(cur.rows[cur.rows.length - 1][0], 1) : kind === 'rv' ? '2020-06-01' : HIST_FROM;
  let rows = null;
  if (kind === 'px' && !(DT.cdBad >= 4 && Date.now() - DT.cdT < 600000)) {
    try { rows = await cnDaily(sym, from); DT.cdBad = 0; } catch (e) { DT.cdBad = (DT.cdBad || 0) + 1; DT.cdT = Date.now(); }
  }
  if (!rows) rows = D.parse(await finmind(D.ds, sym === 'IX' ? 'TAIEX' : sym, from), sym);
  DT.raw[k] = { rows: inc ? mergeRows(cur.rows, rows) : rows, chk: Date.now() };
  await IDB.set(k, DT.raw[k]);
  return rows.length;
}
function needs() {
  const out = [];
  const now = now0();
  const day = R.lastClosedDay(now);
  const after = R.minuteOf(now);
  const held = new Set(state.positions.map((p) => p.sym).concat([state.settings.sym]));
  const order = R.LIST.slice().sort((a, b) => (held.has(b) ? 1 : 0) - (held.has(a) ? 1 : 0));
  for (const kind of ['px', 'sp', 'dv', 'in', 'rv', 'mg']) {
    const D = DSETS[kind];
    const list = kind === 'px' ? ['IX'].concat(order) : order;
    for (const s of list) {
      if (s !== 'IX' && !D.who(s)) continue;
      const c = DT.raw[RK(kind, s)];
      if (!c) { out.push([kind, s]); continue; }
      const age = Date.now() - c.chk;
      if (D.daily) {
        const last = c.rows.length ? c.rows[c.rows.length - 1][0] : '';
        const today = day === R.dayKey(now);
        const ready = !today || after >= (kind === 'px' ? 13 * 60 + 40 : kind === 'in' ? 16 * 60 + 30 : 21 * 60 + 15);
        if (last < day && age > (ready ? (kind === 'px' ? 300000 : 1800000) : 6 * 3600000) && (ready || last < R.prevDay(day))) out.push([kind, s]);
      } else if (age > D.days * 86400000) out.push([kind, s]);
    }
  }
  return out;
}
async function loadHistory() {
  if (DT.busy || DEMO) return;
  const Q = needs();
  DT.of = Q.length;
  DT.done = 0;
  if (!Q.length) { DT.err = null; return; }
  DT.busy = true;
  DT.err = null;
  const base = (k) => k === 'px' || k === 'sp' || k === 'dv';
  DT.core = Q.filter((x) => base(x[0])).length;
  let got = 0, bad = 0;
  const work = async () => {
    while (Q.length && (DT.wait < Date.now() || Q[0][0] === 'px')) {
      const [k, s] = Q.shift();
      try { got += (await pull(k, s)) ? 1 : 0; bad = 0; } catch (e) { if (e.message === 'wait') { Q.unshift([k, s]); return; } bad++; if (bad >= 8) { DT.err = '歷史資料來源暫時連不上，稍後再試'; return; } }
      DT.done++;
      const first = base(k) && --DT.core === 0;
      if (k === 'px' && s === state.settings.sym) { rebuildSym(s); loadChart(); }
      if (first || DT.done % 40 === 0) rebuildAll();
      S.dirty = true;
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  DT.busy = false;
  if (got || !DT.B) rebuildAll();
  S.dirty = true;
}

function adjRows(sym) {
  const c = DT.raw[RK('px', sym)];
  if (!c || !c.rows.length) return null;
  let rows = c.rows;
  const q = S.q[sym];
  const cd = DT.cloud && DT.cloud.px && DT.cloud.px[sym];
  let last = rows[rows.length - 1][0];
  if (cd && DT.cloud.day > last && R.nextDay(last) === DT.cloud.day) { rows = rows.concat([[DT.cloud.day].concat(cd.slice(0, 5))]); last = DT.cloud.day; }
  const day = R.lastClosedDay(now0());
  if (q && q.day === day && day > last && R.nextDay(last) === day && q.o > 0 && q.h > 0 && q.l > 0) rows = rows.concat([[day, q.o, q.h, q.l, q.p, q.v || 0]]);
  const ev = [];
  for (const k of ['dv', 'sp']) { const d = DT.raw[RK(k, sym)]; if (d) ev.push(...d.rows); }
  const lim = R.isLevEtf(sym) ? 0.32 : 0.22;
  for (let i = 1; i < rows.length; i++) { const x = rows[i][1] / rows[i - 1][4]; if ((x < 1 - lim || x > 1 + lim) && !ev.some((e) => e[0] === rows[i][0])) ev.push([rows[i][0], x]); }
  if (!ev.length) return rows;
  ev.sort((a, b) => (a[0] < b[0] ? 1 : -1));
  const out = new Array(rows.length);
  let f = 1, e = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    out[i] = f === 1 ? r : [r[0], r[1] * f, r[2] * f, r[3] * f, r[4] * f, r[5] / (f < 0.6 || f > 1.6 ? f : 1)];
    while (e < ev.length && ev[e][0] > r[0]) e++;
    while (e < ev.length && ev[e][0] === r[0]) { f *= ev[e][1]; e++; }
  }
  return out;
}
function align(days, rows) {
  const n = days.length;
  const h = { o: new Array(n).fill(NaN), h: new Array(n).fill(NaN), l: new Array(n).fill(NaN), c: new Array(n).fill(NaN), v: new Array(n).fill(0) };
  let j = 0, last = NaN;
  for (let i = 0; i < n; i++) {
    while (j < rows.length && rows[j][0] < days[i]) { last = rows[j][4]; j++; }
    if (j < rows.length && rows[j][0] === days[i]) { const r = rows[j]; h.o[i] = r[1]; h.h[i] = r[2]; h.l[i] = r[3]; h.c[i] = r[4]; h.v[i] = r[5]; last = r[4]; j++; }
    else if (last > 0) { h.o[i] = h.h[i] = h.l[i] = h.c[i] = last; }
  }
  return h;
}
function alignK(days, rows, k) {
  if (!rows || !rows.length) return null;
  const m = new Map(rows.map((r) => [r[0], r[k]]));
  return days.map((d) => (m.has(d) ? m.get(d) : NaN));
}
function ixRows() {
  const c = DT.raw[RK('px', 'IX')];
  if (!c || c.rows.length < 80) return null;
  let rows = c.rows;
  const last = rows[rows.length - 1][0];
  const day = R.lastClosedDay(now0());
  const q = S.q.IX;
  if (DT.cloud && DT.cloud.ix && DT.cloud.day > last && R.nextDay(last) === DT.cloud.day && DT.cloud.ix > 0) rows = rows.concat([[DT.cloud.day, 0, 0, 0, DT.cloud.ix, 0]]);
  else if (q && q.day === day && day > last && R.nextDay(last) === day) rows = rows.concat([[day, 0, 0, 0, q.p, 0]]);
  return rows;
}
function rebuildSym(sym) {
  const rows = adjRows(sym);
  if (!rows) return null;
  const days = rows.map((r) => r[0]);
  const h = { d: days, o: rows.map((r) => r[1]), h: rows.map((r) => r[2]), l: rows.map((r) => r[3]), c: rows.map((r) => r[4]), v: rows.map((r) => r[5]) };
  DT.h[sym] = h;
  return h;
}
function rebuildAll() {
  const ir = ixRows();
  for (const s of R.LIST) rebuildSym(s);
  if (!ir) return false;
  const days = ir.map((r) => r[0]);
  const gap = {};
  for (let i = 1; i < days.length; i++) for (let k = R.nextDay(days[i - 1]), n = 0; k < days[i] && n < 15; k = R.nextDay(k), n++) gap[k] = '休市';
  R.setHolidays(gap);
  const data = { ix: { d: days, c: ir.map((r) => r[4]) }, h: {}, rev: {} };
  for (const s of R.LIST) {
    const rows = adjRows(s);
    if (!rows || rows.length < 60) continue;
    const h = align(days, rows);
    const a = DT.raw[RK('in', s)], m = DT.raw[RK('mg', s)], rv = DT.raw[RK('rv', s)];
    if (a) { h.f = alignK(days, a.rows, 1); h.i = alignK(days, a.rows, 2); }
    if (m) { h.m = alignK(days, m.rows, 1); h.s = alignK(days, m.rows, 2); }
    data.h[s] = h;
    if (rv) data.rev[s] = rv.rows;
  }
  if (Object.keys(data.h).length < 8 || !data.h['0050']) return false;
  if (DT.cloud && DT.cloud.rev) for (const s of Object.keys(DT.cloud.rev)) { const x = DT.cloud.rev[s]; const L0 = data.rev[s]; if (L0 && L0.length && x && /^\d{4}-\d{2}$/.test(x.m) && L0[L0.length - 1].m < x.m && x.v > 0) data.rev[s] = L0.concat([{ m: x.m, v: x.v, yoy: okN(x.yoy) ? x.yoy : null, at: x.at || DT.cloud.day }]); }
  DT.ix = data.ix;
  DT.rev = data.rev;
  const t = performance.now();
  DT.B = TB.makeBook(data);
  DT.last = days[days.length - 1];
  DT.ver = (DT.ver || 0) + 1;
  DT.ms = performance.now() - t;
  if (typeof onBook === 'function') onBook();
  return true;
}

async function loadCloud() {
  if (DEMO) return;
  try {
    const d = await getJSON(CLOUD + 'day.json?t=' + Math.floor(Date.now() / 300000), null, 12000);
    if (!d || d.v !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(d.day)) return;
    DT.cloud = d;
    if (d.hol && typeof d.hol === 'object') R.setHolidays(d.hol);
    DT.fund = d.val && typeof d.val === 'object' ? d.val : {};
    DT.ex = Array.isArray(d.ex) ? d.ex.filter((x) => x && R.has(x.sym) && /^\d{4}-\d{2}-\d{2}$/.test(x.d)).slice(0, 80) : [];
    DT.notice = Array.isArray(d.news) ? d.news.filter((x) => x && typeof x.title === 'string').slice(0, 60) : [];
    DT.warn = d.warn && typeof d.warn === 'object' ? d.warn : {};
    for (const s of Object.keys(d.px || {})) if (R.has(s) && !(S.q[s] && S.q[s].p > 0)) { const x = d.px[s]; if (x[3] > 0) applyQuote(s, { p: x[3], ref: x[3] - (x[5] || 0), o: x[0], h: x[1], l: x[2], v: x[4], day: d.day, t: R.dayT(d.day) + R.CLOSE_M * 60000, at: 0, eod: true }); }
    if (DT.src == null) DT.src = 'cloud';
    S.dirty = true;
  } catch (e) { DT.cloudErr = true; }
}

function applyQuote(sym, q) {
  if (!(q.p > 0) || !isFinite(q.p)) return;
  const old = S.q[sym];
  if (old && old.t > q.t) return;
  if (q.ref > 0 && sym !== 'IX' && sym !== 'TX' && Math.abs(q.p / q.ref - 1) > 0.32) return;
  S.q[sym] = Object.assign({ sym }, old || {}, q);
  if (sym === 'IX') { S.ix = q.p; S.ixc = q.ref > 0 ? q.p / q.ref - 1 : null; S.dirty = true; return; }
  if (sym === 'TX') { DT.tx = { p: q.p, chg: q.ref > 0 ? q.p / q.ref - 1 : null, t: q.t }; S.dirty = true; return; }
  S.prices[sym] = q.p;
  if (q.ref > 0) S.chg[sym] = q.p / q.ref - 1;
  if (q.h > 0) S.hi[sym] = q.h;
  if (q.l > 0) S.lo[sym] = q.l;
  if (q.v >= 0) S.vol[sym] = q.v;
  S.dirty = true;
  if (!q.eod) onTick(sym);
}
function exCheck(sym, key) {
  const P = state.positions.filter((p) => p.sym === sym && R.dayKey(p.t0) < key && !(p.ca >= key));
  if (!P.length) return;
  const q = S.q[sym];
  const px = DT.raw[RK('px', sym)];
  if (!q || !(q.ref > 0) || q.day !== key || !px || !px.rows.length) return;
  const last = px.rows[px.rows.length - 1];
  const prev = last[0] === key ? px.rows[px.rows.length - 2] : last;
  if (!prev || prev[0] !== R.prevDay(key)) return;
  const r = E.corpAction(state, sym, prev[4], q.ref, now0(), key);
  for (const p of P) p.ca = key;
  if (r) { feed('資料查核員', nm(sym) + ' 今天除權息，' + (r.cash >= 0 ? '入帳 ' : '付出 ') + fU(Math.abs(r.cash)) + ' 元，停損停利一起調整'); save(); }
}
function onTick(sym) {
  const q = S.q[sym];
  const px = S.prices[sym];
  checkAlerts(sym, px);
  if (S.catching) return;
  const se = sess();
  if (S.mode !== 'sim') { if (!se.live || q.day !== se.key || now0() - q.t > 600000) return; exCheck(sym, se.key); }
  if (!state.positions.some((p) => p.sym === sym) && !state.orders.some((o) => o.sym === sym)) return;
  const before = state.orders.length + state.positions.length;
  const ev = E.onPrice(state, sym, px, now0(), S.prices, q);
  handleEvents(ev);
  if (ev.length || before !== state.orders.length + state.positions.length) save();
}
function handleEvents(ev, quiet) {
  for (const e of ev) {
    const team = (e.trade || e.pos || e.order).owner === 'team';
    if (e.type === 'fill') { if (team) teamFilled(e); else if (!quiet) toast('委託成交：' + nm(e.pos.sym) + ' ' + fLot(e.pos.qty) + ' @ ' + fP(e.pos.entry)); }
    else if (e.type === 'reject' || e.type === 'skip') { const why = e.type === 'skip' ? '開盤跳到 ' + fP(e.px) + '，超過不追價的上限' : e.err; if (team) teamRejected(e, why); else S.queue.push({ kind: 'info', title: nm(e.order.sym) + ' 沒有成交', lines: [why, '保留的資金已經退回。'] }); }
    else if (e.trade) { if (team) teamClosed(e.trade); else if (!quiet) S.queue.push({ kind: 'review', trade: e.trade }); }
  }
  if (ev.length) { markChart(); S.dirty = true; if (!quiet) flushQueue(); }
}

const cnSym = (s) => (s === 'IX' ? 'TWS:TSE01:INDEX' : s === 'TX' ? 'TWF:TXF:FUTURES' : 'TWS:' + s + ':STOCK');
function cnParse(x) {
  if (!x || typeof x !== 'object') return null;
  const id = String(x['0'] || '');
  const sym = id.includes('TSE01') ? 'IX' : id.startsWith('TWF:') ? 'TX' : (id.split(':')[1] || '');
  const p = +x['6'], ref = +x['21'] > 0 ? +x['21'] : p - (+x['11'] || 0), t = (+x['200007'] || 0) * 1000;
  if (!sym || !(p > 0) || !(t > 0)) return null;
  const lv = (pk, vk) => [0, 1, 2, 3, 4].map((i) => [+x[pk + i], +x[vk + i]]).filter((r) => r[0] > 0 && r[1] > 0);
  const b = lv(436, 200014), a = lv(441, 200019);
  return [sym, { p, ref: ref > 0 ? ref : null, o: +x['19'] || 0, h: +x['12'] || 0, l: +x['13'] || 0, v: Math.round((+x['200013'] || 0) * 1000), t, day: R.dayKey(t), at: now0(), bid: b.length ? b[0][0] : null, ask: a.length ? a[0][0] : null, bk: b.length || a.length ? { b, a } : null }];
}
async function cnQuotes(list) {
  const d = await getJSON('https://ws.api.cnyes.com/ws/api/v1/quote/quotes/' + list.map(cnSym).join(',') + '?column=B,G,K&_=' + Date.now(), null, 9000);
  if (!d || !Array.isArray(d.data)) throw new Error('bad');
  let n = 0;
  for (const x of d.data) { const r = cnParse(x); if (r) { applyQuote(r[0], r[1]); n++; } }
  if (!n) throw new Error('empty');
  return n;
}
async function cnChart(sym, res, days, from) {
  const now = Math.floor(now0() / 1000);
  const d = await getJSON('https://ws.api.cnyes.com/ws/api/v1/charting/history?resolution=' + res + '&symbol=' + cnSym(sym) + '&from=' + now + '&to=' + (from || now - days * 86400) + '&quote=0', null, 15000);
  const x = d && d.data;
  if (!x || !Array.isArray(x.t)) throw new Error('bad');
  return x.t.map((t, i) => ({ t: t * 1000, o: +x.o[i], h: +x.h[i], l: +x.l[i], c: +x.c[i], v: sym === 'IX' ? 0 : Math.round((+x.v[i] || 0) * 1000) })).filter((k) => k.c > 0).map((k) => { const o = k.o > 0 ? k.o : k.c; return { t: k.t, o, h: Math.max(k.h || 0, o, k.c), l: Math.min(k.l > 0 ? k.l : k.c, o, k.c), c: k.c, v: k.v }; }).sort((a, b) => a.t - b.t);
}
async function cnDaily(sym, from) {
  const top = R.lastClosedDay(now0());
  if (from > top) return [];
  const K = await cnChart(sym, 'D', 0, Math.floor(R.dayT(from) / 1000));
  return K.map((k) => [R.dayKey(k.t), k.o, k.h, k.l, k.c, k.v]).filter((r) => r[0] >= from && r[0] <= top);
}
async function cnBars(sym, m) {
  const K = await cnChart(sym, m === 1 ? '1' : '5', 3);
  if (m === 1) return K;
  const k = 'm5:' + sym;
  let old = null;
  try { old = await IDB.get(k); } catch (e) { old = null; }
  const o5 = old && Array.isArray(old.b) ? old.b : [];
  const f = K.length ? K[0].t : Infinity;
  const all = o5.filter((x) => x && x.t < f).concat(K).slice(-54 * 20);
  if (K.length) IDB.set(k, { b: all });
  return m === 5 ? all : pack(all, m);
}
function pack(K, m) {
  const span = m * 60000;
  const out = [];
  for (const k of K) {
    const t0 = R.dayT(R.dayKey(k.t)) + R.OPEN_M * 60000;
    const t = t0 + Math.floor((Math.min(k.t, t0 + 269 * 60000) - t0) / span) * span;
    const x = out[out.length - 1];
    if (!x || x.t !== t) out.push({ t, o: k.o, h: k.h, l: k.l, c: k.c, v: k.v });
    else { x.h = Math.max(x.h, k.h); x.l = Math.min(x.l, k.l); x.c = k.c; x.v += k.v; }
  }
  return out;
}
const FG = { ws: null, subs: [], ok: false, rr: 0, used: [] };
const fgHead = () => ({ headers: { 'X-API-KEY': keys().fugle } });
function fgParse(d) {
  if (!d || !d.symbol) return null;
  const t = Math.floor((+d.lastUpdated || +(d.lastTrade && d.lastTrade.time) || 0) / 1000);
  const p = +(d.lastPrice || d.closePrice || d.previousClose);
  if (!(p > 0)) return null;
  const lv = (a) => (Array.isArray(a) ? a.map((x) => [+x.price, +x.size]).filter((x) => x[0] > 0 && x[1] > 0).slice(0, 5) : []);
  const b = lv(d.bids), a = lv(d.asks);
  const t2 = t > 0 ? t : now0();
  return [d.symbol, { p, ref: +(d.referencePrice || d.previousClose) || null, o: +d.openPrice || 0, h: +d.highPrice || 0, l: +d.lowPrice || 0, v: Math.round((d.total && +d.total.tradeVolume || 0) * 1000), t: t2, day: d.date || R.dayKey(t2), at: now0(), bid: b.length ? b[0][0] : 0, ask: a.length ? a[0][0] : 0, bk: { b, a } }];
}
async function fgQuote(sym) {
  FG.used = FG.used.filter((t) => Date.now() - t < 60000);
  if (FG.used.length >= 55) return false;
  FG.used.push(Date.now());
  const d = await getJSON('https://api.fugle.tw/marketdata/v1.0/stock/intraday/quote/' + sym, fgHead(), 9000);
  const r = fgParse(d);
  if (r) applyQuote(r[0], r[1]);
  FG.ok = true;
  return true;
}
function fgWant(n) {
  const out = [state.settings.sym];
  for (const p of state.positions.concat(state.orders)) if (!out.includes(p.sym)) out.push(p.sym);
  return out.slice(0, n || 5);
}
function fgSocket() {
  if (!keys().fugle || DEMO || (FG.ws && FG.ws.readyState <= 1) || !R.session(now0()).trading) return;
  if (FG.next > Date.now()) return;
  FG.next = Date.now() + 15000;
  let ws;
  try { ws = new WebSocket('wss://api.fugle.tw/marketdata/v1.0/stock/streaming'); } catch (e) { return; }
  FG.ws = ws; FG.subs = [];
  ws.onopen = () => ws.send(JSON.stringify({ event: 'auth', data: { apikey: keys().fugle } }));
  ws.onmessage = (m) => {
    let d;
    try { d = JSON.parse(m.data); } catch (e) { return; }
    if (d.event === 'authenticated') { FG.auth = true; fgSync(); }
    else if ((d.event === 'data' || d.event === 'snapshot') && d.data) { const x = d.data; if (d.channel === 'aggregates' || x.lastPrice || x.closePrice) { const r = fgParse(x); if (r) { FG.ok = true; applyQuote(r[0], r[1]); } } }
    else if (d.event === 'subscribed' && d.data) for (const x of Array.isArray(d.data) ? d.data : [d.data]) if (x && x.id) { FG.ids = FG.ids || {}; FG.ids[x.symbol] = x.id; }
    else if (d.event === 'error') FG.err = String((d.data && d.data.message) || '').slice(0, 80);
  };
  ws.onclose = () => { FG.auth = false; FG.ws = null; FG.subs = []; FG.ids = {}; };
}
function fgSync() {
  const ws = FG.ws;
  if (!ws || ws.readyState !== 1 || !FG.auth) return;
  const want = fgWant();
  for (const s of FG.subs.slice()) if (!want.includes(s) && FG.ids && FG.ids[s]) { ws.send(JSON.stringify({ event: 'unsubscribe', data: { id: FG.ids[s] } })); FG.subs.splice(FG.subs.indexOf(s), 1); delete FG.ids[s]; }
  const add = want.filter((s) => !FG.subs.includes(s));
  if (add.length && FG.subs.length + add.length <= 5) { ws.send(JSON.stringify({ event: 'subscribe', data: { channel: 'aggregates', symbols: add } })); FG.subs.push(...add); }
}
const FAST = 3000;
async function quoteLoop() {
  if (S.qBusy || DEMO) return;
  const se = R.session(now0());
  const hot = se.live || se.ph === 'pre';
  const gap = hot ? (document.hidden && !RUNNER ? 20000 : FAST) : DT.qOk ? 180000 : 15000;
  if (Date.now() - (S.qLast || 0) < gap) return;
  S.qBusy = true;
  S.qLast = Date.now();
  const wide = !hot || Date.now() - (S.qWide || 0) >= 12000 || !DT.cnOk;
  const all = ['IX', 'TX'].concat(wide ? watchList() : fgWant(12));
  let ok = 0;
  try {
    if (keys().fugle) {
      if (hot) { fgSocket(); fgSync(); }
      const L0 = watchList();
      const first = fgWant();
      for (const s of first) if (!FG.subs.includes(s) || !hot) { try { if (await fgQuote(s)) ok++; } catch (e) { if (e.status === 401 || e.status === 403) { DT.keyErr = '富果金鑰無效或權限不足'; break; } } }
      if (!DT.cnOk) for (let i = 0; i < (hot ? 4 : 12) && ok; i++) { const s = L0[FG.rr++ % L0.length]; try { await fgQuote(s); } catch (e) { break; } }
    }
    if (DT.cnBad == null || DT.cnBad < 6 || Date.now() - DT.cnT > 300000) {
      const parts = [];
      for (let i = 0; i < all.length; i += 30) parts.push(all.slice(i, i + 30));
      const rs = await Promise.allSettled(parts.map(cnQuotes));
      const good = rs.filter((r) => r.status === 'fulfilled').length;
      DT.cnT = Date.now();
      if (good) { DT.cnBad = 0; DT.cnOk = true; ok += good; if (wide) S.qWide = Date.now(); } else { DT.cnBad = (DT.cnBad || 0) + 1; DT.cnOk = false; }
    }
  } finally { S.qBusy = false; }
  if (ok) { DT.qOk = Date.now(); DT.src = FG.ok && !DT.keyErr ? 'fugle' : 'cnyes'; setMode('live', false); S.everLive = true; }
  else if (DT.qOk && Date.now() - DT.qOk > 40000 && hot) setMode('live', true);
  else if (!DT.qOk) setMode(DT.cloud || Object.keys(DT.h).length ? 'eod' : 'down', false);
}
const srcTxt = () => (S.mode === 'sim' ? '練習行情（系統模擬）' : DT.src === 'fugle' ? '富果即時行情' : DT.src === 'cnyes' ? '鉅亨網行情' : DT.src === 'cloud' ? '證交所收盤資料' : '尚未連上');
function feedState() {
  if (S.mode === 'connecting') return ['connecting', '連線中'];
  if (S.mode === 'sim') return ['sim', '練習盤'];
  const se = R.session(now0());
  if (S.mode === 'live' && S.stale) return ['down', '重新連線'];
  if (S.mode === 'live') return se.live ? ['live', se.ph === 'auction' ? '收盤競價' : '交易中'] : ['rest', se.ph === 'pre' ? '盤前' : se.ph === 'holiday' ? '休市' : se.ph === 'before' ? '未開盤' : '已收盤'];
  if (S.mode === 'eod') return ['rest', '收盤資料'];
  return ['down', '連不上'];
}
function setMode(m, stale) {
  S.mode = m;
  S.stale = !!stale;
  const f = $('#feed');
  if (!f) return;
  const [k, t] = feedState();
  f.dataset.m = k;
  $('#feedTxt').textContent = t;
}

function todayBar(sym) {
  const q = S.q[sym];
  if (!q || !(q.o > 0)) return null;
  return { t: R.dayT(q.day), o: q.o, h: Math.max(q.h, q.p), l: Math.min(q.l > 0 ? q.l : q.p, q.p), c: q.p, v: q.v || 0, d: q.day };
}
function dailyBars(sym) {
  const h = DT.h[sym];
  if (!h) return [];
  const out = h.d.map((d, i) => ({ t: R.dayT(d), o: h.o[i], h: h.h[i], l: h.l[i], c: h.c[i], v: h.v[i] }));
  const t = todayBar(sym);
  if (t && out.length) { const last = out[out.length - 1]; if (t.t > last.t) out.push(t); else if (t.t === last.t) out[out.length - 1] = t; }
  return out;
}
function group(K, key) {
  const out = [];
  let last = null;
  for (const k of K) {
    const w = key(k.t);
    if (w !== last) { last = w; out.push({ t: k.t, o: k.o, h: k.h, l: k.l, c: k.c, v: k.v }); }
    else { const x = out[out.length - 1]; x.h = Math.max(x.h, k.h); x.l = Math.min(x.l, k.l); x.c = k.c; x.v += k.v; }
  }
  return out;
}
const weekly = (K) => group(K, (t) => Math.floor((t + R.TZ - 4 * 86400000) / (7 * 86400000)));
const monthly = (K) => group(K, (t) => R.dayKey(t).slice(0, 7));
async function loadChart() {
  const sym = state.settings.sym, iv = state.settings.interval;
  const id = sym + iv;
  S.chartId = id;
  S.chartErr = false;
  if (iv === '1d' || iv === '1w' || iv === '1M') {
    if (!DT.h[sym]) rebuildSym(sym);
    const K = dailyBars(sym);
    S.candles = iv === '1w' ? weekly(K) : iv === '1M' ? monthly(K) : K;
    if (!K.length) S.chartErr = !DT.busy;
    return markChart();
  }
  S.candles = [];
  markChart();
  try {
    let K;
    if (DEMO) K = Demo.intra(sym, IVS[iv][1]);
    else if (keys().fugle && !DT.keyErr && !DT.cnOk) K = await fgBars(sym, IVS[iv][1]);
    else K = await cnBars(sym, IVS[iv][1]);
    if (S.chartId !== id) return;
    S.candles = K.slice(-1000);
    if (!K.length) S.chartErr = true;
  } catch (e) { if (S.chartId === id) S.chartErr = true; }
  markChart();
}
async function fgBars(sym, m) {
  const to = R.dayKey(now0());
  const d = await getJSON('https://api.fugle.tw/marketdata/v1.0/stock/historical/candles/' + sym + '?timeframe=' + m + '&from=' + R.addDays(to, m >= 15 ? -25 : m >= 5 ? -8 : -2) + '&to=' + to + '&sort=asc', fgHead(), 12000);
  return (d && Array.isArray(d.data) ? d.data : []).map((x) => ({ t: Date.parse(x.date), o: +x.open, h: +x.high, l: +x.low, c: +x.close, v: +x.volume || 0 })).filter((k) => k.c > 0 && k.t > 0);
}
function tickChart() {
  const K = S.candles;
  if (!K.length) return;
  const sym = state.settings.sym, iv = state.settings.interval;
  const p = S.prices[sym];
  const q = S.q[sym];
  if (!(p > 0) || !q) return;
  const last = K[K.length - 1];
  if (iv === '1d') { const t = todayBar(sym); if (t) { if (t.t > last.t) K.push(t); else if (t.t === last.t) K[K.length - 1] = t; } }
  else if (iv === '1w' || iv === '1M') { last.c = p; last.h = Math.max(last.h, p); last.l = Math.min(last.l, p); }
  else if (sess().live) {
    const span = IVS[iv][1] * 60000;
    const t0 = R.dayT(R.dayKey(q.t)) + R.OPEN_M * 60000;
    const t = t0 + Math.floor((Math.min(q.t, t0 + 269 * 60000) - t0) / span) * span;
    if (t > last.t) K.push({ t, o: p, h: p, l: p, c: p, v: 0 });
    else { last.c = p; last.h = Math.max(last.h, p); last.l = Math.min(last.l, p); }
  }
  markChart();
}

function catchUp() {
  if (S.mode === 'sim') return;
  const syms = Array.from(new Set(state.positions.concat(state.orders).map((p) => p.sym)));
  if (!syms.length || !(bootSeen > 0)) return;
  const from = Math.max(state.caught || 0, bootSeen);
  const k0 = R.dayKey(from);
  const m0 = R.minuteOf(from);
  let done = true;
  let days = 0;
  for (const s of syms) {
    const px = DT.raw[RK('px', s)];
    if (!px) { done = false; continue; }
    const rows = px.rows.filter((r) => r[0] > k0 || (r[0] === k0 && m0 < R.CLOSE_M));
    const need = R.lastClosedDay(now0());
    if (need > k0 && (!px.rows.length || px.rows[px.rows.length - 1][0] < need) && !(S.q[s] && S.q[s].day === need)) done = false;
    for (const r of rows) {
      if (state.positions.every((p) => p.sym !== s) && state.orders.every((o) => o.sym !== s)) break;
      if (S.caughtBy && S.caughtBy[s] >= r[0]) continue;
      const i = px.rows.indexOf(r);
      const dv = DT.raw[RK('dv', s)], sp = DT.raw[RK('sp', s)];
      const ex = [].concat(dv ? dv.rows : [], sp ? sp.rows : []).find((x) => x[0] === r[0]);
      if (ex && i > 0) { const c = E.corpAction(state, s, px.rows[i - 1][4], px.rows[i - 1][4] * ex[1], R.dayT(r[0]) + R.OPEN_M * 60000, r[0]); if (c) feed('資料查核員', nm(s) + ' ' + fDay(r[0]) + ' 除權息，' + (c.cash >= 0 ? '入帳 ' : '付出 ') + fU(Math.abs(c.cash)) + ' 元'); }
      const c = r[0] === k0 && state.lastPrices[s] > 0 ? { o: state.lastPrices[s], h: Math.max(state.lastPrices[s], r[4]), l: Math.min(state.lastPrices[s], r[4]), c: r[4] } : { o: r[1], h: r[2], l: r[3], c: r[4] };
      c.t = R.dayT(r[0]) + (r[0] === k0 ? R.CLOSE_M : R.OPEN_M + 1) * 60000;
      handleEvents(E.onCandle(state, s, c, S.prices, null), true);
      S.caughtBy = S.caughtBy || {};
      S.caughtBy[s] = r[0];
      days++;
    }
  }
  if (done) { state.caught = now0(); bootSeen = now0(); }
  if (days) { save(); S.dirty = true; }
}

const Demo = {
  rnd: null, base: {},
  start() {
    let seed = 20261228;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const g = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.283 * rnd());
    Demo.rnd = rnd; Demo.g = g;
    const N = 760;
    const days = [];
    let k = R.lastClosedDay(now0());
    while (days.length < N) { days.unshift(k); k = R.prevDay(k); }
    const mk = days.map((_, i) => 0.0006 + 0.0095 * g() + (i > 380 && i < 460 ? -0.0035 : 0));
    let x = 21000;
    DT.raw['px:IX'] = { chk: Date.now(), rows: days.map((d, i) => { x *= 1 + mk[i]; return [d, x, x, x, x, 0]; }) };
    for (const s of R.LIST) {
      const inv = s === '00632R' ? -1 : s === '00631L' ? 2 : 1;
      const etf = R.isEtf(s);
      let c = Demo.base[s] || (etf ? 30 + rnd() * 60 : 30 + Math.pow(rnd(), 3) * 1400);
      const beta = etf ? inv : 0.7 + rnd() * 0.8, vol = etf ? 0.002 : 0.011 + rnd() * 0.006;
      let run = 0;
      const px = [], ins = [], mg = [], rv = [];
      let m = 3000 + rnd() * 9000;
      for (let i = 0; i < N; i++) {
        if (!etf && rnd() < 0.012) run = 24;
        const up = run-- > 0;
        const o = c * (1 + 0.004 * g());
        const n = Math.max(5, Math.min(c * 1.099, Math.max(c * 0.901, c * (1 + beta * mk[i] + vol * g() + (up ? 0.0035 : -0.0002)))));
        px.push([days[i], R.roundTick(o, etf), R.roundTick(Math.max(o, n) * (1 + 0.005 * rnd()), etf), R.roundTick(Math.min(o, n) * (1 - 0.005 * rnd()), etf), R.roundTick(n, etf), Math.round(4e6 * (0.5 + rnd()) * (up ? 1.9 : 1))]);
        if (!etf) { ins.push([days[i], (rnd() - 0.5) * 1.6e6 + (up ? 4e5 : 0), up ? 2.6e5 * rnd() : (rnd() - 0.5) * 1.5e5, (rnd() - 0.5) * 2e5]); m = Math.max(200, m * (1 + 0.012 * g())); mg.push([days[i], Math.round(m), Math.round(m * 0.05)]); }
        c = n;
      }
      DT.raw[RK('px', s)] = { chk: Date.now(), rows: px };
      if (!etf) {
        DT.raw[RK('in', s)] = { chk: Date.now(), rows: ins };
        DT.raw[RK('mg', s)] = { chk: Date.now(), rows: mg };
        let v = 1e9 * (1 + rnd() * 50);
        const y0 = +days[0].slice(0, 4) - 1;
        for (let j = 0; j < 60; j++) { v *= 1 + 0.012 + 0.05 * g(); const y = y0 + Math.floor(j / 12), mo = (j % 12) + 1; rv.push({ revenue: v, revenue_year: y, revenue_month: mo }); }
        DT.raw[RK('rv', s)] = { chk: Date.now(), rows: P_REV(rv, s).filter((q) => q.at <= days[N - 1]) };
      }
    }
    setMode('sim', false);
    const day = R.dayKey(now0());
    for (const s of R.LIST) { const r = DT.raw[RK('px', s)].rows; const c = r[r.length - 1][4]; applyQuote(s, Demo.quote(s, c, c, day, null)); }
    const ir = DT.raw['px:IX'].rows;
    applyQuote('IX', { p: ir[ir.length - 1][4], ref: ir[ir.length - 2][4], t: now0(), day, at: now0() });
    DT.src = 'sim';
    rebuildAll();
  },
  quote(s, p, ref, day, old) {
    const etf = R.isEtf(s);
    const L = R.limits(ref, s);
    p = Math.max(L.dn, Math.min(L.up, R.roundTick(p, etf)));
    const b = [], a = [];
    let x = p, y = R.stepTick(p, etf, 1);
    for (let i = 0; i < 5; i++) { b.push([x, 5 + Math.floor(Math.random() * 300)]); a.push([y, 5 + Math.floor(Math.random() * 300)]); x = R.stepTick(x, etf, -1); y = R.stepTick(y, etf, 1); }
    const o = old && old.o > 0 ? old.o : p;
    return { p, ref, o, h: Math.max(p, old ? old.h : p), l: Math.min(p, old && old.l > 0 ? old.l : p), v: (old ? old.v || 0 : 0) + Math.floor(Math.random() * 90000), t: now0(), day, at: now0(), bid: b[0][0], ask: a[0][0], bk: { b, a } };
  },
  tick() {
    const day = R.dayKey(now0());
    const m = 0.0004 * (Math.random() - 0.49);
    if (S.ix > 0) applyQuote('IX', Object.assign({}, S.q.IX, { p: S.ix * (1 + m), t: now0(), at: now0() }));
    for (const s of R.LIST) { if (Math.random() < 0.35) continue; const q = S.q[s]; if (!q) continue; applyQuote(s, Demo.quote(s, q.p * (1 + m + (Math.random() - 0.5) * 0.0016), q.ref, day, q)); }
  },
  intra(sym, m) {
    const K = [];
    let p = S.prices[sym];
    const now = now0();
    const span = m * 60000;
    for (let i = 0; i < 240; i++) { const o = p * (1 + (Math.random() - 0.5) * 0.003); K.unshift({ t: Math.floor(now / span) * span - i * span, o: roundP(o), h: roundP(Math.max(o, p) * 1.0008), l: roundP(Math.min(o, p) * 0.9992), c: roundP(p), v: Math.round(Math.random() * 80000) }); p = o; }
    return K;
  }
};
