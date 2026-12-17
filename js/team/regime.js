const RG = { alt: {}, uni: [], hc: {}, rk: null, live: null, cb: null, dv: null, ok: { alt: null, cb: null, dv: null }, t: 0, busy: false, memo: {}, zone: null };
const RG_W = { trend: 25, breadth: 20, dom: 15, fund: 15, dd: 15, thrust: 10 };
const RG_NAME = { trend: '比特幣趨勢結構', breadth: '山寨幣參與度', dom: '比特幣市佔率', fund: '永續合約資金費率', dd: '回撤與波動位置', thrust: '30 天動能' };
const RG_ZONE = { on: '偏多（風險偏好）', neutral: '中性', off: '偏空（避險）' };
const RG_UNI = 20;
const RG_FUND = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'LINK'];
const HOUR = 3600000;
const rgIdx = (D, t) => (D && D.length ? lastAt(D, t - DAY) : -1);
const rgSma = (D, n, i) => (i >= n - 1 ? sma(D, n, i) : null);
function rgTrend(t) {
  const D = MD.btcD, i = rgIdx(D, t);
  if (i < 219) return null;
  const px = D[i].c, m50 = rgSma(D, 50, i), m200 = rgSma(D, 200, i), p200 = rgSma(D, 200, i - 20);
  let base, txt;
  if (px > m50 && m50 > m200) { base = 90; txt = '價格 > 50 日 > 200 日均線（多頭排列）'; }
  else if (m50 > m200 && px <= m50 && px > m200) { base = 65; txt = '多頭排列中拉回到 50 日均線下'; }
  else if (m50 > m200 && px <= m200) { base = 55; txt = '跌破兩條均線，但 50 日仍在 200 日之上'; }
  else if (px > m50 && m50 <= m200) { base = 45; txt = '站上 50 日均線，但 50 日還在 200 日之下（嘗試反轉）'; }
  else if (px < m50 && m50 < m200) { base = 15; txt = '價格 < 50 日 < 200 日均線（空頭排列）'; }
  else { base = 50; txt = '均線糾結'; }
  const sl = p200 > 0 ? m200 / p200 - 1 : 0;
  const mod = sl > 0.005 ? 10 : sl < -0.005 ? -10 : 0;
  return { score: Math.max(0, Math.min(100, base + mod)), sig: txt + '；200 日均線 20 天' + (mod > 0 ? '上升' : mod < 0 ? '下降' : '持平') };
}
function rgBreadth(t) {
  let n = 0, a200 = 0, a50 = 0;
  for (const s of RG.uni) {
    const D = RG.alt[s], i = rgIdx(D, t);
    if (i < 199) continue;
    n++;
    if (D[i].c > rgSma(D, 200, i)) a200++;
    if (D[i].c > rgSma(D, 50, i)) a50++;
  }
  if (n < 5) return null;
  const p2 = (a200 / n) * 100, p5 = (a50 / n) * 100;
  const base = p2 >= 80 ? 95 : p2 >= 65 ? 80 : p2 >= 50 ? 65 : p2 >= 35 ? 45 : p2 >= 20 ? 25 : 10;
  const mod = p5 - p2 >= 15 ? 5 : p2 - p5 >= 15 ? -5 : 0;
  return { score: Math.max(0, Math.min(100, base + mod)), sig: n + ' 個大型山寨幣中 ' + Math.round(p2) + '% 在 200 日均線上、' + Math.round(p5) + '% 在 50 日均線上' + (mod > 0 ? '（短線轉強）' : mod < 0 ? '（短線轉弱）' : ''), p200: p2, p50: p5, n };
}
function rgDom(t, trendOk) {
  const d = MD.dom;
  if (!d || !d.hist || Math.abs(Date.now() - t) > 2 * HOUR) return null;
  const h = d.hist;
  const ref = h.find((x) => x.t <= t - 30 * DAY && x.t >= t - 32 * DAY);
  if (!ref) return null;
  const ch = d.now - ref.v;
  const dir = ch > 0.5 ? 'up' : ch < -0.5 ? 'down' : 'flat';
  let score = trendOk ? { down: 90, flat: 75, up: 65 }[dir] : { up: 30, flat: 25, down: 10 }[dir];
  if (!trendOk && d.now >= 62) score += 5;
  if (trendOk && d.now <= 40) score -= 5;
  return { score, sig: '市佔率 ' + d.now.toFixed(1) + '%，30 天 ' + (ch >= 0 ? '+' : '') + ch.toFixed(1) + ' 個百分點' };
}
function rgFund(t) {
  const v = [];
  for (const c of RG_FUND) {
    const F = MD.fund[c];
    if (!F || !F.length) continue;
    const i = lastAt(F, t);
    if (i >= 0 && t - F[i].t < 12 * HOUR) v.push(F[i].v);
  }
  if (v.length < 2) return null;
  const a = v.reduce((x, y) => x + y, 0) / v.length;
  const score = a <= -0.0001 ? 80 : a <= 0 ? 65 : a <= 0.0001 ? 75 : a <= 0.0003 ? 55 : a <= 0.0006 ? 30 : 10;
  const txt = a <= -0.0001 ? '空方付費，槓桿被洗掉' : a <= 0 ? '偏保守' : a <= 0.0001 ? '正常' : a <= 0.0003 ? '多單槓桿增加' : a <= 0.0006 ? '多單擁擠' : '過熱，有連環爆倉風險';
  return { score, sig: v.length + ' 個主要幣平均資金費率 ' + (a * 100).toFixed(4) + '%（' + txt + '）', avg: a };
}
function rgVol(D, i) {
  if (i < 31) return null;
  let s = 0, q = 0;
  for (let j = i - 29; j <= i; j++) { const r = Math.log(D[j].c / D[j - 1].c); s += r; q += r * r; }
  const m = s / 30;
  return Math.sqrt(Math.max(0, q / 30 - m * m) * 365);
}
function rgDD(t) {
  const D = MD.btcD, i = rgIdx(D, t);
  if (i < 395) return null;
  let hi = 0;
  for (let j = i - 364; j <= i; j++) hi = Math.max(hi, D[j].c);
  const dd = 1 - D[i].c / hi;
  const base = dd <= 0.1 ? 90 : dd <= 0.2 ? 75 : dd <= 0.35 ? 55 : dd <= 0.5 ? 35 : dd <= 0.65 ? 20 : 10;
  const cur = rgVol(D, i);
  const xs = [];
  for (let j = i; j >= i - 364; j -= 7) { const v = rgVol(D, j); if (v != null) xs.push(v); }
  const pct = xs.length ? xs.filter((v) => v < cur).length / xs.length : 0.5;
  const mod = pct < 1 / 3 ? 10 : pct > 2 / 3 ? -10 : 0;
  let score = Math.max(0, Math.min(100, base + mod));
  if (dd > 0.65 && pct > 2 / 3) score = Math.max(score, 15);
  return { score, sig: '比特幣離一年高點 ' + (dd * 100).toFixed(1) + '%；30 天波動率 ' + Math.round(cur * 100) + '%（一年內' + (mod > 0 ? '偏低' : mod < 0 ? '偏高' : '中間') + '）', dd };
}
function rgThrust(t) {
  let n = 0, up = 0;
  for (const s of ['BTC'].concat(RG.uni)) {
    const D = s === 'BTC' ? MD.btcD : RG.alt[s], i = rgIdx(D, t);
    if (i < 30) continue;
    n++;
    if (D[i].c > D[i - 30].c) up++;
  }
  if (n < 5) return null;
  const p = (up / n) * 100;
  const score = p >= 85 ? 90 : p >= 65 ? 75 : p >= 45 ? 55 : p >= 25 ? 35 : p >= 10 ? 20 : 35;
  return { score, sig: n + ' 個大幣中 ' + Math.round(p) + '% 過去 30 天上漲' + (p < 10 ? '（全面殺盤，反向觀察）' : '') };
}
function rgAt(t) {
  const key = Math.floor(t / HOUR);
  const live = Math.abs(Date.now() - t) < 2 * HOUR;
  const mk = key + (live ? 'L' : '');
  if (RG.memo[mk] !== undefined) return RG.memo[mk];
  const tr = rgTrend(t);
  const C = { trend: tr, breadth: rgBreadth(t), dom: live ? rgDom(t, !!(tr && tr.score >= 60)) : null, fund: rgFund(t), dd: rgDD(t), thrust: rgThrust(t) };
  let w = 0, s = 0, n = 0;
  for (const k of Object.keys(RG_W)) if (C[k]) { w += RG_W[k]; s += RG_W[k] * C[k].score; n++; }
  const out = n >= 4 && w >= 65 ? { score: s / w, zone: s / w >= 80 ? 'on' : s / w >= 40 ? 'neutral' : 'off', C, w } : null;
  const ks = Object.keys(RG.memo);
  if (ks.length > 3000) RG.memo = {};
  RG.memo[mk] = out;
  return out;
}
function regimeAt(t) { const r = rgAt(t); return r ? r.score : null; }
function distAt(t) {
  const D = MD.btcD, i = rgIdx(D, t);
  if (i < 30) return null;
  const days = [];
  for (let j = i - 24; j <= i; j++) {
    if (!(D[j].c <= D[j - 1].c * 0.99 && D[j].v > D[j - 1].v)) continue;
    let mx = 0;
    for (let x = j + 1; x <= i; x++) mx = Math.max(mx, D[x].c);
    if (mx < D[j].c * 1.12) days.push(D[j].t);
  }
  return { n: days.length, days };
}
function ftdState() {
  const D = MD.btcD;
  if (!D || D.length < 140) return null;
  const i = D.length - 2;
  let hiI = i - 120;
  for (let j = i - 120; j <= i; j++) if (D[j].c > D[hiI].c) hiI = j;
  let loI = hiI;
  for (let j = hiI; j <= i; j++) if (D[j].c < D[loI].c) loI = j;
  const corr = 1 - D[loI].c / D[hiI].c;
  if (corr < 0.15) return { st: 'none', txt: '比特幣離 120 天高點回檔 ' + (corr * 100).toFixed(1) + '%，不算修正，不需要底部確認' };
  if (loI === i) return { st: 'down', txt: '修正 ' + (corr * 100).toFixed(1) + '%，今天還在創新低，等反彈第一天' };
  let start = -1;
  for (let j = loI + 1; j <= i; j++) if (D[j].c > D[j - 1].c) { start = j; break; }
  if (start < 0) return { st: 'down', txt: '修正 ' + (corr * 100).toFixed(1) + '%，還沒有出現反彈日' };
  for (let j = start + 3; j <= Math.min(i, start + 14); j++) {
    if (D[j].c >= D[j - 1].c * 1.03 && D[j].v > D[j - 1].v) return { st: 'ftd', t: D[j].t, txt: '修正 ' + (corr * 100).toFixed(1) + '% 後，反彈第 ' + (j - start + 1) + ' 天（' + fYMD(D[j].t) + '）漲 ' + ((D[j].c / D[j - 1].c - 1) * 100).toFixed(1) + '% 而且量放大，出現追蹤日（底部確認）' };
  }
  const day = i - start + 1;
  return { st: day > 15 ? 'fail' : 'try', txt: day > 15 ? '反彈超過 15 天都沒有追蹤日，底部還沒確認' : '修正 ' + (corr * 100).toFixed(1) + '% 後反彈第 ' + day + ' 天，等第 4～15 天出現漲 3% 以上且量放大的追蹤日' };
}
function rsBuild() {
  const rk = {};
  const hours = new Set();
  for (const s of Object.keys(RG.hc)) for (const h of RG.hc[s].keys()) hours.add(h);
  for (const h of hours) {
    const rets = [];
    for (const s of Object.keys(RG.hc)) {
      const m = RG.hc[s], a = m.get(h), b = m.get(h - 72 * HOUR);
      if (a > 0 && b > 0) rets.push([s, a / b - 1]);
    }
    if (rets.length < 10) continue;
    rets.sort((x, y) => x[1] - y[1]);
    const o = {};
    rets.forEach(([s], i) => { o[s] = i / (rets.length - 1); });
    rk[h] = o;
  }
  RG.rk = rk;
}
function rsHist(sym, k) {
  const m = new Map();
  for (const b of k) { const e = b.t + 5 * 60000; if (e % HOUR === 0) m.set(e, b.c); }
  RG.hc[sym] = m;
}
function rsLive() {
  const rets = [];
  let t = 0;
  for (const s of Object.keys(MD.h1c || {})) {
    const h = MD.h1c[s];
    if (!h || h.length < 74) continue;
    const n = h.length - 1;
    if (h[n].c > 0 && h[n - 72].c > 0) { rets.push([s, h[n].c / h[n - 72].c - 1]); t = Math.max(t, h[n].t); }
  }
  if (rets.length < 10) { RG.live = null; return; }
  rets.sort((x, y) => x[1] - y[1]);
  const o = {};
  rets.forEach(([s, r], i) => { o[s] = { p: i / (rets.length - 1), r }; });
  RG.live = { t, o, n: rets.length };
}
function rsAt(sym, t, live) {
  if (live && RG.live && Math.abs(t - RG.live.t) < 2 * HOUR) { const x = RG.live.o[sym]; return x ? x.p : null; }
  if (!RG.rk) return null;
  const h = Math.floor(t / HOUR) * HOUR;
  const o = RG.rk[h] || RG.rk[h - HOUR];
  return o && o[sym] != null ? o[sym] : null;
}
function rgSeriesAt(A, t, maxAge) {
  if (!A || !A.length) return null;
  const i = lastAt(A, t);
  return i >= 0 && t - A[i].t < maxAge ? i : null;
}
function cbpAt(t) {
  const i = rgSeriesAt(RG.cb, t, 2 * HOUR);
  return i == null ? null : RG.cb[i].v;
}
function ivolAt(t) {
  const A = RG.dv, i = rgSeriesAt(A, t, 2 * HOUR);
  if (i == null) return null;
  let s = 0, n = 0;
  for (let j = i; j >= 0 && A[j].t > A[i].t - 14 * DAY; j--) { s += A[j].v; n++; }
  if (n < 24 * 7) return null;
  return A[i].v / (s / n);
}
async function rgCoinbase() {
  const now = Date.now();
  const rows = [];
  for (let p = 0; p < 2; p++) {
    const end = Math.floor(now / HOUR) * HOUR - p * 300 * HOUR;
    const r = await getAbs('https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=3600&start=' + new Date(end - 300 * HOUR).toISOString() + '&end=' + new Date(end).toISOString(), 9000);
    if (!Array.isArray(r)) break;
    for (const x of r) if (Array.isArray(x) && isFinite(+x[0]) && +x[4] > 0) rows.push({ t: +x[0] * 1000 + HOUR, c: +x[4] });
  }
  const bn = await fetchKlines('BTC', '1h', '&limit=600');
  const bm = new Map(bn.filter((b) => b.t + HOUR <= now).map((b) => [b.t + HOUR, b.c]));
  const seen = new Set();
  const out = [];
  for (const x of rows) { const b = bm.get(x.t); if (b > 0 && !seen.has(x.t) && x.t <= now) { seen.add(x.t); out.push({ t: x.t, v: x.c / b - 1 }); } }
  out.sort((a, b) => a.t - b.t);
  return out.length >= 24 ? out : null;
}
async function rgDeribit() {
  const end = Date.now(), start = end - 20 * DAY;
  const r = await getAbs('https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=BTC&resolution=3600&start_timestamp=' + start + '&end_timestamp=' + end, 9000);
  const d = r && r.result && Array.isArray(r.result.data) ? r.result.data : [];
  const out = d.filter((x) => Array.isArray(x) && isFinite(+x[0]) && +x[4] > 0 && +x[4] < 500).map((x) => ({ t: +x[0] + HOUR, v: +x[4] })).filter((x) => x.t <= end).sort((a, b) => a.t - b.t);
  return out.length >= 48 ? out : null;
}
async function loadRegime(coins) {
  if (RG.busy || S.mode !== 'live') return;
  RG.busy = true;
  try {
    const uni = coins.filter((c) => c !== 'BTC').sort((a, b) => (S.vol[b] || 0) - (S.vol[a] || 0)).slice(0, RG_UNI);
    let ok = 0;
    await pool(uni, 6, async (c) => {
      try { const d = await fetchKlines(c, '1d', '&limit=260'); if (d.length >= 60) { RG.alt[c] = d; ok++; } } catch (e) { RG.alt[c] = RG.alt[c] || null; }
    });
    RG.uni = uni.filter((c) => RG.alt[c]);
    RG.ok.alt = ok >= 5;
    try { RG.cb = await rgCoinbase(); RG.ok.cb = !!RG.cb; } catch (e) { RG.ok.cb = false; }
    try { RG.dv = await rgDeribit(); RG.ok.dv = !!RG.dv; } catch (e) { RG.ok.dv = false; }
    RG.memo = {};
    rsLive();
    RG.t = Date.now();
    const r = rgAt(Date.now());
    if (r && RG.zone && r.zone !== RG.zone && typeof feed === 'function') feed('體質分析師', '市場體質從「' + RG_ZONE[RG.zone] + '」變成「' + RG_ZONE[r.zone] + '」，分數 ' + Math.round(r.score));
    if (r) RG.zone = r.zone;
  } finally { RG.busy = false; }
}
function rgExitStats() {
  const X = [];
  for (const j of TS.journal || []) if (j && j.r != null && isFinite(j.r) && j.src !== 'deleg' && Number.isFinite(j.mfe) && Number.isFinite(j.mae)) X.push({ r: j.r, mfe: j.mfe, mae: j.mae, src: 'live' });
  for (const x of TS.shadows || []) if (x && x.r != null && isFinite(x.r) && Number.isFinite(x.mfe) && Number.isFinite(x.mae)) X.push({ r: x.r, mfe: x.mfe, mae: x.mae, src: 'shadow' });
  for (const x of TS.samples || []) if (x && isFinite(x.r) && Number.isFinite(x.mfe) && Number.isFinite(x.mae)) X.push({ r: x.r, mfe: x.mfe, mae: x.mae, src: 'bt' });
  const L0 = X.filter((x) => x.r <= 0), W = X.filter((x) => x.r > 0);
  const avg = (a, f) => (a.length ? a.reduce((s, x) => s + f(x), 0) / a.length : null);
  return {
    n: X.length, nl: L0.length, nw: W.length,
    lossMfe: avg(L0, (x) => x.mfe), lossRun1: L0.length ? L0.filter((x) => x.mfe >= 1).length / L0.length : null,
    winMae: avg(W, (x) => x.mae), winDeep: W.length ? W.filter((x) => x.mae >= 0.7).length / W.length : null,
    winMfe: avg(W, (x) => x.mfe), winGive: avg(W, (x) => x.mfe - x.r),
    src: { live: X.filter((x) => x.src === 'live').length, shadow: X.filter((x) => x.src === 'shadow').length, bt: X.filter((x) => x.src === 'bt').length }
  };
}
function rgSlip(slip) {
  const out = {};
  for (const x of TS.samples || []) {
    if (!x || !isFinite(x.r) || !(x.d > 0)) continue;
    const a = out[x.key] || (out[x.key] = { n: 0, s: 0, s2: 0 });
    a.n++; a.s += x.r; a.s2 += x.r - (2 * slip) / x.d;
  }
  return out;
}
function regimeHTML() {
  if (S.mode !== 'live') return '<section><h3>市場體質</h3><div class="empty">練習行情是模擬的價格，市場體質只看真實行情。</div></section>';
  const r = rgAt(Date.now());
  const d = distAt(Date.now());
  const f = ftdState();
  const rows = r ? Object.keys(RG_W).map((k) => '<div class="row"><div class="row-main"><span>' + RG_NAME[k] + '　<small class="sub">權重 ' + RG_W[k] + '%</small><span class="sub" style="display:block">' + (r.C[k] ? esc(r.C[k].sig) : k === 'dom' ? '市佔率要累積 30 天紀錄才算（這台裝置每小時記一次），權重先分給其他項' : '資料不足，權重先分給其他項') + '</span></span><b>' + (r.C[k] ? Math.round(r.C[k].score) : '—') + '</b></div></div>').join('') : '';
  const rs = RG.live ? Object.keys(RG.live.o).sort((a, b) => RG.live.o[b].p - RG.live.o[a].p) : [];
  const ex = rgExitStats();
  const slip = rgSlip(0.0005);
  const sk = Object.keys(slip).filter((k) => slip[k].n >= 20).sort((a, b) => slip[b].s / slip[b].n - slip[a].s / slip[a].n);
  const p = (x) => (x == null ? '—' : Math.round(x * 100) + '%');
  const fr = (x) => (x == null ? '—' : L.fmtR(x));
  return '<section><h3>市場體質　0～100 分</h3>' +
    (r ? '<div class="verdict" style="font-size:20px">' + Math.round(r.score) + ' 分・' + RG_ZONE[r.zone] + '</div><div class="list" style="margin-top:10px">' + rows + '</div>' : '<div class="empty">' + (RG.busy || !RG.t ? '讀取中' : '資料不足，至少要 4 項、佔 65% 權重才算分數') + '</div>') +
    '<p class="say">照 claude-trading-skills 的 crypto-regime-analyzer 改寫：80 分以上偏多、40～79 中性、40 以下偏空。這是描述市場狀態，不直接擋單；團隊把它當學習條件，用實際成績決定要不要參考。</p>' +
    '<h4 class="rh">比特幣派發日與底部確認</h4><div class="list">' +
    '<div class="row"><div class="row-main"><span>派發日（25 天內）<span class="sub" style="display:block">' + (d ? '收盤跌 1% 以上而且量比前一天大，之後漲回 12% 以上就不算。5 天以上是頭部警訊。' + (d.days.length ? '最近：' + d.days.slice(-3).map(fYMD).join('、') : '') : '讀取中') + '</span></span><b class="' + (d && d.n >= 5 ? 'down' : '') + '">' + (d ? d.n + ' 天' : '—') + '</b></div></div>' +
    '<div class="row"><div class="row-main"><span>底部確認（追蹤日）<span class="sub" style="display:block">' + esc(f ? f.txt : '讀取中') + '</span></span></div></div></div>' +
    '<p class="say">照 IBD 派發日、O\'Neil 追蹤日的做法改成比特幣日線（門檻依比特幣波動放大約 3 倍）。派發日天數是學習條件；追蹤日只顯示。</p>' +
    '<h4 class="rh">相對強弱　過去 72 小時</h4>' +
    (rs.length ? '<div class="list"><div class="row"><div class="row-main"><span>最強<span class="sub" style="display:block">' + rs.slice(0, 5).map((s) => esc(s) + ' ' + fPct(RG.live.o[s].r)).join('、') + '</span></span></div></div><div class="row"><div class="row-main"><span>最弱<span class="sub" style="display:block">' + rs.slice(-5).reverse().map((s) => esc(s) + ' ' + fPct(RG.live.o[s].r)).join('、') + '</span></span></div></div></div>' : '<div class="empty">讀取中</div>') +
    '<p class="say">' + (RG.live ? RG.live.n : 0) + ' 個幣依 72 小時漲跌排名，前 30% 是強、後 30% 是弱。學術研究（Fieberg 等，JFQA 2025）發現加密貨幣強者恆強的效果在大幣也成立；團隊把「買強賣弱」當學習條件。</p>' +
    '<h4 class="rh">出場檢討　最大浮盈與浮虧</h4>' +
    (ex.n >= 30 ? '<div class="list">' +
      '<div class="row"><div class="row-main"><span>賠錢的單曾經賺多少<span class="sub" style="display:block">' + ex.nl + ' 筆賠錢單平均曾浮盈 ' + fr(ex.lossMfe) + '，其中 ' + p(ex.lossRun1) + ' 曾賺到 1R 以上（賺 1R 會移到打平，這些多半是打平出場前又回頭）</span></span></div></div>' +
      '<div class="row"><div class="row-main"><span>賺錢的單曾經賠多少<span class="sub" style="display:block">' + ex.nw + ' 筆賺錢單平均曾浮虧 ' + fr(-ex.winMae) + '，' + p(ex.winDeep) + ' 曾逼近停損 0.7R 以上' + (ex.winDeep != null && ex.winDeep > 0.3 ? '：停損可能偏緊' : '') + '</span></span></div></div>' +
      '<div class="row"><div class="row-main"><span>賺錢的單吐回多少<span class="sub" style="display:block">平均最多賺到 ' + fr(ex.winMfe) + '，出場時平均吐回 ' + fr(ex.winGive) + (ex.winGive != null && ex.winGive > 1 ? '：移動停損可能太鬆' : '') + '</span></span></div></div>' +
      '</div><p class="say">照 weekly-performance-digest、exit-manager 的 MAE／MFE 檢討。樣本：實戰 ' + ex.src.live + '、影子單 ' + ex.src.shadow + '、時光機 ' + ex.src.bt + ' 筆。只給你看，不會自動改出場規則。</p>' : '<div class="empty">樣本累積到 30 筆後顯示（目前 ' + ex.n + ' 筆）</div>') +
    '<h4 class="rh">回測壓力測試　每邊多算 0.05% 滑價</h4>' +
    (sk.length ? '<div class="list">' + sk.slice(0, 14).map((k) => { const a = slip[k]; const g = a.s / a.n, s2 = a.s2 / a.n; return '<div class="row"><div class="row-main"><span>' + esc(stratName(k)) + '<span class="sub" style="display:block">' + a.n + ' 次；原本每次 ' + fr(g) + '，加滑價後 ' + fr(s2) + (g > 0 && s2 <= 0 ? '：獲利會被滑價吃掉' : '') + '</span></span><b class="' + (s2 > 0 ? 'up' : 'down') + '">' + fr(s2) + '</b></div></div>'; }).join('') + '</div>' : '<div class="empty">等時光機讀完資料</div>') +
    '<p class="say">照 backtest-expert「把點子往死裡測」：時光機本來只算手續費，這裡再扣進出各 0.05% 滑價。加了還賺的策略才比較可靠。</p>' +
    '<h4 class="rh">影子觀察：Coinbase 溢價、隱含波動率</h4><div class="list">' +
    '<div class="row"><div class="row-main"><span>Coinbase 溢價<span class="sub" style="display:block">' + (RG.cb ? 'Coinbase 比特幣（美元）比幣安（USDT）' + (cbpAt(Date.now()) != null ? (cbpAt(Date.now()) >= 0 ? '高 ' : '低 ') + Math.abs(cbpAt(Date.now()) * 100).toFixed(3) + '%' : '：最新一小時還沒資料') + '。正的代表美國買盤較強。' : RG.ok.cb === false ? '暫時讀不到 Coinbase' : '讀取中') + '</span></span></div></div>' +
    '<div class="row"><div class="row-main"><span>比特幣隱含波動率 DVOL<span class="sub" style="display:block">' + (RG.dv ? 'Deribit 選擇權的 30 天隱含波動率 ' + RG.dv[RG.dv.length - 1].v.toFixed(1) + (ivolAt(Date.now()) != null ? '，是 14 天平均的 ' + ivolAt(Date.now()).toFixed(2) + ' 倍' : '') + '。突然升高代表市場在買保護。' : RG.ok.dv === false ? '暫時讀不到 Deribit' : '讀取中') + '</span></span></div></div></div>' +
    '<p class="say">這兩個是市面上常用的免費指標，但學術證據不夠，所以跟 Kronos 一樣先當影子條件：同一種情況累積 30 份樣本後，才依實際成績算進預估。</p></section>';
}
