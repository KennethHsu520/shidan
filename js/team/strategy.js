const STRAT = { win: 20, benchN: 8, benchR: -0.25, benchT: -1.5, cutN: 5, boostN: 8, boostR: 0.3, reviveN: 10, reviveR: 0.1, reviveDays: 14, dayN: 16, dayBold: 40 };
const dayMax = () => (isBold() ? STRAT.dayBold : STRAT.dayN);
const ST_NAME = { new: '觀察中', normal: '正常', boost: '加權', cut: '降權', bench: '淘汰', probe: '回歸試用' };
const ST_W = { new: 1, normal: 1, boost: 1.3, cut: 0.5, bench: 0, probe: 0.5 };
const ST_CLS = { new: 'vo', normal: 'vo', boost: 'vy', cut: 'vn', bench: 'vn', probe: 'vo' };
const ST_ORDER = { boost: 0, normal: 1, new: 2, probe: 3, cut: 4, bench: 5 };
function stratName(key) { const [t, s] = key.split(':'); return (Team.TYPES[t] ? Team.TYPES[t].name : t) + SIDE[s]; }
function stratLive(key, since) {
  return TS.journal.filter((j) => !j.cancel && j.src !== 'deleg' && j.r != null && j.type + ':' + j.side === key && (j.t0 || 0) >= (since || 0)).slice(-STRAT.win);
}
function stratShadow(key, since) {
  const from = Math.max(since || 0, Date.now() - STRAT.reviveDays * DAY);
  return (TS.shadows || []).filter((x) => x.r != null && x.type + ':' + x.side === key && x.barT >= from);
}
const avgOf = (A, f) => (A.length ? A.reduce((a, x) => a + f(x), 0) / A.length : null);
function stratEval(key) {
  const m = (TS.strat && TS.strat[key]) || { st: 'new', since: 0 };
  const live = stratLive(key, m.since);
  const n = live.length, avg = avgOf(live, (j) => j.r);
  const sd = n > 1 ? Math.sqrt(live.reduce((a, j) => a + (j.r - avg) * (j.r - avg), 0) / (n - 1)) : 0;
  const t = n > 1 ? (sd > 0 ? avg / (sd / Math.sqrt(n)) : avg < 0 ? -Infinity : Infinity) : 0;
  const sh = stratShadow(key, m.since);
  const shN = sh.length, shAvg = avgOf(sh, (x) => x.r);
  let st;
  if (m.st === 'bench') st = shN >= STRAT.reviveN && shAvg >= STRAT.reviveR ? 'probe' : 'bench';
  else if (n >= STRAT.benchN && avg <= STRAT.benchR && t <= STRAT.benchT) st = 'bench';
  else if (m.st === 'probe' && n < STRAT.cutN) st = 'probe';
  else if (n >= STRAT.cutN && avg < 0) st = 'cut';
  else if (n >= STRAT.boostN && avg >= STRAT.boostR) st = 'boost';
  else st = n >= STRAT.cutN ? 'normal' : 'new';
  return { key, st, prev: m.st, n, avg, t, shN, shAvg, since: m.since || 0, w: ST_W[st] };
}
function stratWhy(e) {
  if (e.st === 'bench') return e.prev === 'bench' ? '影子單 ' + e.shN + ' 筆' + (e.shN ? '、平均 ' + L.fmtR(e.shAvg) : '') + '，要 ' + STRAT.reviveN + ' 筆以上且平均 ' + L.fmtR(STRAT.reviveR) + ' 以上才回歸' : '最近 ' + e.n + ' 筆實戰平均 ' + L.fmtR(e.avg) + '，低於 ' + L.fmtR(STRAT.benchR);
  if (e.st === 'probe') return '影子單證明恢復，先用一半風險再做 ' + STRAT.cutN + ' 筆看看';
  if (e.st === 'cut') return '最近 ' + e.n + ' 筆實戰平均 ' + L.fmtR(e.avg) + '，風險減半';
  if (e.st === 'boost') return '最近 ' + e.n + ' 筆實戰平均 ' + L.fmtR(e.avg) + '，風險 ×1.3';
  if (e.st === 'new') return '實戰 ' + e.n + ' 筆，滿 ' + STRAT.cutN + ' 筆才評分';
  return '最近 ' + e.n + ' 筆實戰平均 ' + L.fmtR(e.avg);
}
function stratRun(force) {
  if (!force && TS.stratT && Date.now() - TS.stratT < 60000) return false;
  TS.stratT = Date.now();
  TS.strat = TS.strat || {};
  let changed = false;
  for (const key of Team.KEYS) {
    const e = stratEval(key);
    const m = TS.strat[key] || { st: 'new', since: 0 };
    if (e.st === m.st) continue;
    const reset = e.st === 'bench' || e.st === 'probe';
    TS.strat[key] = { st: e.st, since: reset ? Date.now() : m.since || 0, at: Date.now() };
    changed = true;
    if (CLK != null) continue;
    const txt = e.st === 'bench' ? '淘汰「' + stratName(key) + '」：' + stratWhy(e) + '，先停用，影子單繼續追蹤' : e.st === 'probe' ? '「' + stratName(key) + '」回歸試用：' + stratWhy(e) : e.st === 'boost' ? '「' + stratName(key) + '」加權：' + stratWhy(e) : e.st === 'cut' ? '「' + stratName(key) + '」降權：' + stratWhy(e) : m.st === 'new' && e.st === 'normal' ? null : '「' + stratName(key) + '」回到正常：' + stratWhy(e);
    if (txt) teamLog(txt, '策略評審');
  }
  if (changed) saveTeam();
  return changed;
}
const stratOf = (key) => (TS.strat && TS.strat[key] ? TS.strat[key].st : 'new');
function stratAll() { return Team.KEYS.map((k) => stratEval(k)).map((e) => Object.assign(e, { all: stratLive(e.key, 0), res: TS.results ? TS.results[e.key] : null })); }
function dayTrades() {
  const from = nowT() - DAY;
  return TS.journal.filter((j) => !j.cancel && j.src !== 'deleg' && j.t0 >= from).length;
}
function stratHTML() {
  const rows = stratAll().sort((a, b) => ST_ORDER[a.st] - ST_ORDER[b.st] || (b.all.length ? avgOf(b.all, (j) => j.r) : -9) - (a.all.length ? avgOf(a.all, (j) => j.r) : -9));
  const liveTxt = (e) => { const A = e.all; if (!A.length) return '實戰還沒有'; const w = A.filter((j) => j.r > 0).length; return '實戰 ' + A.length + ' 筆　勝率 ' + Math.round((w / A.length) * 100) + '%　平均 ' + L.fmtR(avgOf(A, (j) => j.r)); };
  const btTxt = (e) => (e.res && e.res.st.n ? '回測 ' + e.res.grade + ' 級 ' + fR(e.res.st.avgR) : '回測讀取中');
  const nB = rows.filter((e) => e.st === 'bench').length, nC = rows.filter((e) => e.st === 'cut').length, nU = rows.filter((e) => e.st === 'boost').length;
  return '<section><h3>策略淘汰制</h3><div class="verdict" style="font-size:20px">' + (nB || nC || nU ? [nU ? nU + ' 個加權' : '', nC ? nC + ' 個降權' : '', nB ? nB + ' 個淘汰' : ''].filter(Boolean).join('・') : '全部策略正常運作') + '</div><div class="list" style="margin-top:10px">' +
    rows.map((e) => '<div class="row"><div class="row-main"><div><span class="vd ' + ST_CLS[e.st] + '">' + ST_NAME[e.st] + '</span><b>' + esc(stratName(e.key)) + '</b><div class="sub">' + esc(liveTxt(e)) + '　' + esc(btTxt(e)) + '</div><div class="sub">' + esc(stratWhy(e)) + '</div></div><div class="right"><b>×' + e.w.toFixed(e.w % 1 ? 1 : 0) + '</b><div class="sub">風險倍數</div></div></div></div>').join('') +
    '</div><p class="say">每種訊號（突破、拉回、反彈、0.618 回檔、聖杯、收斂突破、力竭錘子，買漲買跌分開）都看最近 ' + STRAT.win + ' 筆團隊自己的實戰：滿 ' + STRAT.cutN + ' 筆、平均賠錢就風險減半；滿 ' + STRAT.boostN + ' 筆、平均 ' + L.fmtR(STRAT.boostR) + ' 以上就 ×1.3；滿 ' + STRAT.benchN + ' 筆、平均低於 ' + L.fmtR(STRAT.benchR) + ' 而且統計上確定不是運氣（t 值 ≤ ' + STRAT.benchT + '）才淘汰停用。淘汰的策略照樣記影子單，' + STRAT.reviveDays + ' 天內影子單滿 ' + STRAT.reviveN + ' 筆、平均 ' + L.fmtR(STRAT.reviveR) + ' 以上就回歸試用（一半風險）。你委託指定方向的單不受影響。另外團隊 24 小時內最多開 ' + dayMax() + ' 筆，避免過度交易（今天已開 ' + dayTrades() + ' 筆）。</p></section>';
}
function planOf(sig, px, th, tracked) {
  const { stop, target } = sig.plan;
  const risk = Math.abs(px - stop);
  const rr = risk > 0 ? Math.abs(target - px) / risk : null;
  const inv = ['價格碰到 ' + fP(stop) + '（停損，最多賠 1R）'];
  if (tracked && th && th.length) inv.push('進場理由有 2 項翻轉：' + th.map((k) => TH_TXT[k]).join('、'));
  if (tracked) inv.push('出現駭客、下架、停止提款等重大壞消息');
  inv.push('抱滿 4 小時還沒到停利就出場');
  return { e: px, sl: stop, tp: target, rr: rr != null && isFinite(rr) ? +rr.toFixed(2) : null, why: Team.TYPES[sig.type].desc, inv };
}
function cleanPlan(p) {
  if (!p || typeof p !== 'object') return null;
  const n = (x) => (typeof x === 'number' && isFinite(x) ? x : null);
  return { e: n(p.e), sl: n(p.sl), tp: n(p.tp), rr: n(p.rr), why: typeof p.why === 'string' ? p.why.slice(0, 160) : '', inv: Array.isArray(p.inv) ? p.inv.filter((x) => typeof x === 'string').map((x) => x.slice(0, 120)).slice(0, 5) : [] };
}
function planLine(j) {
  if (!j || !j.plan) return '';
  const p = j.plan;
  return '<p class="jw">交易計畫：進場 ' + fP(p.e) + '・停損 ' + fP(p.sl) + '・停利 ' + fP(p.tp) + (p.rr ? '・風險報酬比 1 : ' + p.rr.toFixed(1) : '') + '</p><p class="jw">進場理由：' + esc(p.why) + '</p><p class="jw">計畫失效：' + esc(p.inv.join('；')) + '</p>';
}
function weekCalc(J) {
  const A = J.slice().sort((a, b) => (a.t1 || 0) - (b.t1 || 0));
  const n = A.length;
  let eq = 0, pk = 0, dd = 0, eqp = 0, pkp = 0, ddp = 0;
  const al = teamBudget().alloc;
  for (const j of A) {
    eq += j.r; if (eq > pk) pk = eq; if (pk - eq > dd) dd = pk - eq;
    const tr = L.teamRet(j, al);
    eqp += isFinite(tr) ? tr : 0; if (eqp > pkp) pkp = eqp; if (pkp - eqp > ddp) ddp = pkp - eqp;
  }
  const by = {};
  for (const j of A) { const k = j.type + ':' + j.side; const b = by[k] || (by[k] = { k, n: 0, s: 0, w: 0 }); b.n++; b.s += j.r; if (j.r > 0) b.w++; }
  const strat = Object.values(by).map((b) => ({ k: b.k, n: b.n, avg: +(b.s / b.n).toFixed(3), wr: +(b.w / b.n).toFixed(3) })).sort((a, b) => b.avg - a.avg);
  const pnl = A.reduce((a, j) => a + (j.pnl || 0), 0);
  return { n, exp: n ? eq / n : null, ev: n ? pnl / n : null, dd, ddp, strat };
}
