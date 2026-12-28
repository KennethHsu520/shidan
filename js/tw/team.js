const TS = { v: 1, auto: true, journal: [], feed: [], sigs: [], plan: null, weeks: [], nav: [], watch: [], scan: '', gate: 0.05, halt: null, peak: 0, monAt: '', mom: null, lastRun: 0, news: [], start: null };
const BR = { ver: 0, busy: false, S: null, kb: null, rules: [], health: {}, walk: null, rg: null, byId: {}, ms: 0 };
const SL = TB.SLEEVE;
const RISK = { trade: 0.005, cap: 0.1, open: 0.03, pos: 5, sec: 2, week: 0.05, halt: 0.1, dd: 0.2, probe: 0.4 };
const HELD = { core: 1, mom: 1 };
const strOk = (s, n) => typeof s === 'string' && s.length <= (n || 400);
function loadTeam() {
  let r = null;
  try { r = JSON.parse(localStorage.getItem(TKEY)); } catch (e) { r = null; }
  if (!r || r.v !== 1) return;
  TS.auto = r.auto !== false;
  const day = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
  TS.journal = (Array.isArray(r.journal) ? r.journal : []).filter((j) => j && E.SYM.test(j.sym) && (TB.TYPES[j.type] || j.type === 'hand' || j.type === 'mom') && okN(j.t0)).slice(-600);
  TS.feed = (Array.isArray(r.feed) ? r.feed : []).filter((f) => f && okN(f.t) && strOk(f.who, 20) && strOk(f.text)).slice(-200);
  TS.sigs = (Array.isArray(r.sigs) ? r.sigs : []).filter((s) => s && strOk(s.id, 60) && E.SYM.test(s.sym) && TB.TYPES[s.type] && day(s.day)).slice(-800);
  TS.plan = r.plan && day(r.plan.day) && Array.isArray(r.plan.list) ? r.plan : null;
  TS.weeks = (Array.isArray(r.weeks) ? r.weeks : []).filter((w) => w && day(w.w)).slice(-60);
  TS.nav = (Array.isArray(r.nav) ? r.nav : []).filter((n) => n && day(n.d) && okN(n.v) && okN(n.b)).slice(-600);
  TS.watch = (Array.isArray(r.watch) ? r.watch : []).filter((w) => w && E.SYM.test(w.sym) && day(w.until)).slice(-20);
  TS.scan = strOk(r.scan, 40) ? r.scan : '';
  TS.gate = okN(r.gate) ? Math.max(0, Math.min(0.12, r.gate)) : 0.05;
  TS.halt = r.halt && day(r.halt.until) ? { until: r.halt.until, why: String(r.halt.why || '').slice(0, 80) } : null;
  TS.peak = okN(r.peak) ? r.peak : 0;
  TS.monAt = /^\d{4}-\d{2}$/.test(r.monAt || '') ? r.monAt : '';
  const symOk = (x) => x && E.SYM.test(x.sym);
  TS.mom = r.mom && day(r.mom.day) && Array.isArray(r.mom.list) && okN(r.mom.core) ? { day: r.mom.day, core: Math.max(0, Math.floor(r.mom.core)), list: r.mom.list.filter((x) => symOk(x) && okN(x.want) && x.want >= 0 && okN(x.rank)).slice(0, TB.MOM.k).map((x) => ({ sym: x.sym, want: Math.floor(x.want), rank: x.rank, g: (Array.isArray(x.g) ? x.g : []).filter(okN).slice(0, 3) })), out: (Array.isArray(r.mom.out) ? r.mom.out : []).filter((x) => E.SYM.test(x)).slice(0, 20) } : null;
  TS.lastRun = okN(r.lastRun) ? r.lastRun : 0;
  TS.start = day(r.start) ? r.start : null;
  TS.hello = !!r.hello;
  TS.bench = {};
  if (r.bench && typeof r.bench === 'object') for (const k of TB.KEYS) if (r.bench[k] === 0 || r.bench[k] === 1) TS.bench[k] = r.bench[k];
}
function saveTeam() {
  if (SY.applying) return;
  const o = { v: 1 };
  for (const k of ['auto', 'journal', 'feed', 'sigs', 'plan', 'weeks', 'nav', 'watch', 'scan', 'gate', 'halt', 'peak', 'monAt', 'mom', 'lastRun', 'start', 'bench', 'hello']) o[k] = TS[k];
  o.journal = TS.journal.slice(-600); o.feed = TS.feed.slice(-200); o.sigs = TS.sigs.slice(-800);
  try { localStorage.setItem(TKEY, JSON.stringify(o)); } catch (e) { o.sigs = TS.sigs.slice(-200); o.feed = TS.feed.slice(-60); try { localStorage.setItem(TKEY, JSON.stringify(o)); } catch (e2) { S.noStore = true; } }
}
function feed(who, text) {
  const last = TS.feed[TS.feed.length - 1];
  if (last && last.who === who && last.text === text && now0() - last.t < 3600000) return;
  TS.feed.push({ t: now0(), who, text: String(text).slice(0, 300) });
  if (TS.feed.length > 200) TS.feed.splice(0, TS.feed.length - 200);
  S.dirty = true;
}
const teamOn = () => TS.auto && state.settings.teamPct > 0;
const teamPos = () => state.positions.filter((p) => p.owner === 'team');
const satPos = () => teamPos().filter((p) => !HELD[p.src]);
const momPos = () => teamPos().filter((p) => p.src === 'mom');
const corePos = () => state.positions.filter((p) => p.owner === 'team' && p.src === 'core');
const closedTeam = () => TS.journal.filter((j) => j.t1 && okN(j.r));
const typeName = (t) => (TB.TYPES[t] ? TB.TYPES[t].name : t === 'hand' ? '你交給團隊' : t === 'core' ? '核心' : t === 'mom' ? '動能' : t);
function weekStart(key) { return R.addDays(key, -((R.wday(key) + 6) % 7)); }
function budget() {
  const eq = E.equity(state, S.prices);
  const A = eq * state.settings.teamPct;
  let used = 0, risk = 0, sig = 0;
  for (const p of teamPos()) {
    const px = S.prices[p.sym] || p.entry;
    used += E.posValue(p, px);
    if (!HELD[p.src]) sig += E.posValue(p, px);
    if (!HELD[p.src] && p.sl != null) risk += Math.max(0, (p.side === 'long' ? px - p.sl : p.sl - px) * p.qty);
  }
  let ord = 0;
  for (const o of state.orders) if (o.owner === 'team') { ord += o.reserve; if (!HELD[o.src]) sig += o.reserve; }
  const free = Math.max(0, Math.min(A - used - ord, state.cash));
  return { eq, A, used, ord, risk, free, sig, sigFree: Math.max(0, Math.min(free, A * SL.sig - sig)) };
}
function teamPnl(only) {
  let v = 0;
  for (const t of state.trades) if (t.owner === 'team' && (!only || !HELD[t.src])) v += t.pnl;
  for (const p of teamPos()) if (!only || !HELD[p.src]) v += unreal(p);
  return v;
}
function guard() {
  const b = budget();
  const key = R.dayKey(now0());
  const w0 = weekStart(key);
  let wk = 0, td = 0;
  for (const t of state.trades) { if (t.owner !== 'team' || HELD[t.src]) continue; const d = R.dayKey(t.t1); if (d >= w0) wk += t.pnl; if (d === key) td += t.pnl; }
  const pnl = teamPnl(true);
  const base = Math.max(1, b.A * SL.sig);
  if (pnl > TS.peak) TS.peak = pnl;
  const dd = (TS.peak - pnl) / base;
  const notes = [];
  let mult = 1, block = null;
  if (TS.halt && TS.halt.until > key) block = TS.halt.why + '，' + fDay(TS.halt.until) + ' 恢復';
  else if (TS.halt) TS.halt = null;
  if (!block && wk / base <= -RISK.halt) { TS.halt = { until: R.nextDay(R.addDays(w0, 6)), why: '短線這週虧損超過 ' + RISK.halt * 100 + '%' }; block = TS.halt.why; feed('風控長', TS.halt.why + '，短線停止新單到下週'); }
  if (!block && dd >= RISK.dd) { let u = key; for (let i = 0; i < 5; i++) u = R.nextDay(u); TS.halt = { until: u, why: '短線從最高點回落 ' + Math.round(dd * 100) + '%' }; TS.peak = pnl; block = TS.halt.why; feed('風控長', TS.halt.why + '，短線休息 5 個交易日'); }
  if (wk / base <= -RISK.week) { mult *= 0.5; notes.push('短線這週賠了 ' + ((-wk / base) * 100).toFixed(1) + '%，單量減半'); }
  if (dd >= RISK.dd / 2) { mult *= 0.7; notes.push('短線從高點回落 ' + Math.round(dd * 100) + '%，單量打七折'); }
  const rg = BR.rg;
  if (rg && rg.st === 'bear') { mult *= 0.5; notes.push('大盤空頭，短線單量減半'); }
  const nx = R.nextDay(key);
  if (Math.round((R.dayT(R.nextDay(nx)) - R.dayT(nx)) / DAY) >= 5 || Math.round((R.dayT(nx) - R.dayT(key)) / DAY) >= 5) { mult *= 0.6; notes.push('長假前不抱太多，短線單量打六折'); }
  const N = TS.nav, last = N[N.length - 1];
  const n0 = N.filter((x) => x.d < w0).slice(-1)[0];
  const all = teamPnl();
  const A = Math.max(1, b.A);
  return { b, block, mult, notes, wk: wk / base, td: td / base, dd, sig: pnl, pnl: all, wkAll: N.length ? (all - (n0 ? n0.v : 0)) / A : 0, tdAll: last && last.d < key ? (all - last.v) / A : 0, ddAll: Math.max(0, N.reduce((m, x) => Math.max(m, x.v), 0) - all) / A, openRisk: b.risk / A };
}

function liveRows() {
  return closedTeam().filter((j) => TB.TYPES[j.type] && j.f).map((j) => ({ type: j.type, f: j.f, day: j.day, sym: j.sym, w: 4, i: 0, res: { st: 'done', r: j.r, xr: okN(j.xr) ? j.xr : j.r, i1: 0 } }));
}
async function learn() {
  if (BR.busy || !DT.B || BR.ver === DT.ver) return;
  BR.busy = true;
  const ver = DT.ver;
  const t = performance.now();
  try {
    await sleep(30);
    const S0 = TB.samples(DT.B);
    await sleep(10);
    const live = liveRows();
    const kb = TB.build(S0.concat(live));
    const rl = TB.rules(kb);
    const hl = {};
    for (const k of TB.KEYS) hl[k] = TB.health(S0, k, null, live);
    BR.S = S0; BR.kb = kb; BR.rules = rl; BR.health = hl;
    BR.rg = TB.regime(DT.B);
    BR.byId = {};
    for (const s of S0) BR.byId[s.id] = s;
    BR.ver = ver;
    BR.ms = performance.now() - t;
    markStrat();
    tuneGate();
    S.dirty = true;
    if (!DT.busy) await replay();
    if (!TS.hello) { TS.hello = true; feed('團隊大腦', '讀完 ' + S0.length.toLocaleString('en-US') + ' 個歷史訊號，學到 ' + rl.length + ' 條守則'); }
  } catch (e) { BR.err = String(e && e.message || e).slice(0, 120); } finally { BR.busy = false; }
  S.dirty = true;
}
async function replay() {
  const ver = BR.ver, S0 = BR.S;
  if (!S0 || BR.walkVer === ver) return;
  BR.walkVer = ver;
  await sleep(30);
  BR.walk = TB.walk(DT.B, S0);
  S.dirty = true;
  const rob = {};
  for (const k of TB.KEYS) { await sleep(5); rob[k] = TB.robust(DT.B, S0, k); }
  BR.rob = rob;
}
function onBook() { learn(); }
function markStrat() {
  TS.bench = TS.bench || {};
  for (const k of TB.KEYS) {
    const st = BR.health[k].st;
    if (st === 'bench' && TS.bench[k] === 0) feed('策略評審', '「' + typeName(k) + '」最近 ' + BR.health[k].n + ' 筆平均 ' + TB.fmtR(BR.health[k].m) + '，淘汰，改成只觀察');
    if (st !== 'bench' && TS.bench[k] === 1) feed('策略評審', '「' + typeName(k) + '」成績回穩，重新上場');
    TS.bench[k] = st === 'bench' ? 1 : 0;
  }
}
function tuneGate() {
  const D = TS.sigs.filter((s) => s.act === 'probe' && s.vk === 'est').map((s) => BR.byId[s.id]).filter((s) => s && s.res.st === 'done').slice(-60);
  if (D.length < 20) return;
  const m = TB.mean(D.map((s) => s.res.r));
  const g0 = TS.gate;
  if (m > 0.12) TS.gate = Math.max(0, TS.gate - 0.01);
  else if (m < -0.1) TS.gate = Math.min(0.12, TS.gate + 0.01);
  if (Math.abs(g0 - TS.gate) > 0.001) feed('影子單', '放掉的單平均 ' + TB.fmtR(m) + '，進場門檻調到 ' + TB.fmtR(TS.gate));
}

function review3(sig) {
  const B = DT.B;
  const x = B.book[sig.sym].x, i = sig.i;
  const f = sig.f;
  const pro = [], con = [];
  const add = (c, a, t) => { if (c) (a ? pro : con).push(t); };
  const sec = R.SECTORS[R.sector(sig.sym)] || '';
  add(f.mkt === 'up2' || f.mkt === 'up1', true, '大盤在年線上');
  add(f.mkt === 'down2' || f.mkt === 'down1', false, '大盤在年線下');
  add(f.trust === 'b', true, '投信買超'); add(f.trust === 's', false, '投信賣超');
  add(f.forg === 'b', true, '外資買超'); add(f.forg === 's', false, '外資賣超');
  add(f.rev === 'hot', true, '營收創高'); add(f.rev === 'weak', false, '營收轉弱');
  add(f.rmom === 's', true, '比大盤強'); add(f.rmom === 'w', false, '比大盤弱');
  add(f.sec === 's', true, sec + '類股強'); add(f.sec === 'w', false, sec + '類股弱');
  add(f.mg === 'u', false, '融資暴增，散戶太多'); add(f.ext === 'far', false, '離月線太遠，追高');
  add(x.r14[i] > 80, false, 'RSI ' + Math.round(x.r14[i]) + '，過熱');
  add(f.vola === 'h', false, '波動大');
  if (sig.side === 'short') return { pro: con, con: pro };
  return { pro, con };
}
function vetoes(sig, d, g, book) {
  if (g.block) return ['guard', g.block];
  if (DT.warn && DT.warn[sig.sym]) return ['warn', nm(sig.sym) + '是' + DT.warn[sig.sym]];
  if (d.act === 'probe') return [d.why.startsWith('這種策略') ? 'bench' : d.why.startsWith('碰到') ? 'rule' : 'est', d.why];
  const rv = sig.rv;
  if (rv.con.length >= 4 && rv.con.length > rv.pro.length) return ['con', '反方理由太多：' + rv.con.slice(0, 3).join('、')];
  if (book.has(sig.sym)) return ['dup', '手上或計畫裡已經有這檔'];
  const sec = R.sector(sig.sym);
  if (sec !== 'etf' && (book.sec[sec] || 0) >= RISK.sec) return ['sec', '同產業已經有 ' + RISK.sec + ' 檔'];
  if (book.n >= RISK.pos) return ['full', '持股已滿 ' + RISK.pos + ' 檔'];
  const ex = DT.ex.find((x) => x.sym === sig.sym);
  if (sig.side === 'short' && ex) return ['ex', fDay(ex.d) + ' 要除權息，融券會被強制回補'];
  return null;
}
function planDay() {
  const se = sess();
  return se.live || se.ph === 'pre' || se.ph === 'before' ? se.key : se.next;
}
function dataSig() {
  const B = DT.B;
  if (!B) return '';
  let k = 0;
  for (const s of ['2330', '2317', '2454']) { const b = B.book[s]; if (b && b.h.i && b.h.i[B.n - 1] === b.h.i[B.n - 1]) k++; }
  return DT.last + (k >= 2 ? '|i' : '|p');
}
function dataReady() {
  if (!DT.B || BR.ver !== DT.ver || !BR.kb) return false;
  if (S.mode === 'sim') return true;
  if (DT.busy && DT.core > 0) return false;
  return DT.last === R.prevDay(planDay());
}
function teamPlan(force) {
  if (TS.yield || !dataReady()) return false;
  const sig = dataSig();
  if (!force && TS.scan === sig) return false;
  const day = S.mode === 'sim' ? R.dayKey(now0()) : planDay();
  const again = TS.scan.slice(0, 10) === DT.last;
  TS.scan = sig;
  TS.lastRun = now0();
  if (!TS.start) TS.start = R.dayKey(now0());
  for (const o of state.orders.filter((x) => x.owner === 'team' && x.tag === 'plan')) E.cancelOrder(state, o.id);
  manageDaily(day);
  const g = guard();
  if (teamOn()) holdPlan(day, g);
  const B = DT.B, i = B.n - 1;
  const found = [];
  for (const sym of Object.keys(B.book)) for (const s of TB.detect(B, sym, i)) { s.id = sym + '|' + s.type + '|' + s.day; s.rv = review3(s); found.push(s); }
  const ctx = { kb: BR.kb, rules: BR.rules, health: BR.health, gate: TS.gate };
  for (const s of found) s.d = TB.decide(ctx, s);
  const W = new Set(TS.watch.filter((w) => w.until >= day).map((w) => w.sym));
  for (const s of found) if (W.has(s.sym) && s.d.act === 'probe' && s.d.est.r > -0.1) { s.d.act = 'small'; s.d.why = '你請團隊盯這檔'; }
  found.sort((a, b) => b.d.score - a.d.score);
  const book = { set: new Set(teamPos().filter((p) => p.src !== 'core').map((p) => p.sym).concat(TS.mom ? TS.mom.list.map((x) => x.sym) : [])), sec: {}, n: satPos().length, has(s) { return this.set.has(s); } };
  for (const p of satPos()) { const k = R.sector(p.sym); book.sec[k] = (book.sec[k] || 0) + 1; }
  const list = [];
  if (!teamOn()) { TS.plan = { day, made: now0(), on: false, list: found.map((s) => slim(s, 'off', '團隊沒有開自動交易')), found: found.length, rg: BR.rg.st }; saveTeam(); return true; }
  let risk = g.b.risk;
  for (const s of found) {
    const v = vetoes(s, s.d, g, book);
    if (v) { list.push(slim(s, v[0], v[1])); continue; }
    const conf = (s.d.act === 'full' ? Math.min(1.2, s.d.conf + 0.3) : RISK.probe) * g.mult;
    const short = s.side === 'short';
    const px = s.c;
    let q = TB.sizing(g.b.A, px, s.dist, conf, s.sym, E.discOf(state), { risk: RISK.trade, cap: RISK.cap });
    if (short) q = q >= R.LOT ? Math.floor(q / R.LOT) * R.LOT : 0;
    const left = budget().sigFree;
    const mode = short ? 'short' : 'cash';
    const maxPx = R.roundTick(px * (short ? 0.97 : 1.03), R.isEtf(s.sym), short ? 'down' : 'up');
    q = Math.min(q, E.maxQty(left, short ? px : maxPx, mode, E.discOf(state), s.sym));
    if (q < 1) { list.push(slim(s, 'money', short ? '融券要整張，額度不夠' : '短線額度用完了')); continue; }
    if (risk + s.dist * q > g.b.A * RISK.open) { list.push(slim(s, 'risk', '同時承擔的風險已到 ' + RISK.open * 100 + '% 上限')); continue; }
    const etf = R.isEtf(s.sym);
    const T = TB.TYPES[s.type];
    const sl = R.roundTick(short ? px + s.dist : px - s.dist, etf);
    const tp = T.tgt ? R.roundTick(short ? px - s.dist * T.tgt : px + s.dist * T.tgt, etf) : null;
    const r = E.createOrder(state, { kind: 'open', sym: s.sym, mode, qty: q, cur: px, ref: px, sl, tp, reason: { rev: 'revenue', trust: 'chips', brk: 'breakout', high: 'breakout', dip: 'dip' }[s.type] || 'trend', now: now0(), day, owner: 'team', src: s.type, tag: 'plan', maxPx, ctx: null });
    if (!r.ok) { list.push(slim(s, 'money', r.err)); continue; }
    risk += s.dist * q;
    book.set.add(s.sym); book.n++; book.sec[R.sector(s.sym)] = (book.sec[R.sector(s.sym)] || 0) + 1;
    const it = slim(s, '', s.d.why);
    it.act = s.d.act; it.qty = q; it.sl = sl; it.tp = tp; it.maxPx = maxPx; it.oid = r.order.id; it.f = s.f; it.dist = s.dist; it.atr = s.atr; it.hand = W.has(s.sym);
    list.push(it);
  }
  TS.plan = { day, made: now0(), on: true, list: list.slice(0, 60), found: found.length, rg: BR.rg.st, exits: satPos().filter((p) => p.exit).map((p) => ({ sym: p.sym, why: p.exit.note || '' })) };
  const known = new Set(TS.sigs.map((s) => s.id));
  for (const s of list) { const o = { id: s.id, sym: s.sym, type: s.type, day: s.day, act: s.qty ? s.act : 'probe', vk: s.vk || '', est: s.est }; if (known.has(s.id)) TS.sigs[TS.sigs.findIndex((x) => x.id === s.id)] = o; else TS.sigs.push(o); }
  if (TS.sigs.length > 800) TS.sigs.splice(0, TS.sigs.length - 800);
  const buys = list.filter((s) => s.qty);
  const hold = state.orders.filter((o) => o.owner === 'team' && HELD[o.src] && o.day === day).map((o) => nm(o.sym));
  if (!again || buys.length) feed('市場總監', fDay(day) + ' 計畫：大盤' + BR.rg.name + '，找到 ' + found.length + ' 個機會，' + (buys.length ? '短線買 ' + buys.map((s) => nm(s.sym)).join('、') : '短線沒有划算的，不勉強') + (hold.length ? '；長線買 ' + hold.join('、') : ''));
  if (!again) dailyClose();
  save(); saveTeam();
  S.dirty = true;
  return true;
}
function slim(s, vk, why) {
  return { id: s.id, sym: s.sym, type: s.type, day: s.day, side: s.side, c: s.c, est: s.d ? s.d.est.r : 0, x: s.d ? s.d.est.x : 0, act: s.d ? s.d.act : '', vk, why, pro: s.rv.pro, con: s.rv.con, good: s.d ? s.d.good.map((r) => r.text) : [], bad: s.d ? s.d.bad.map((r) => r.text) : [] };
}
function lastPx(sym) {
  const h = DT.h[sym];
  return S.prices[sym] || (h && h.c[h.c.length - 1]) || 0;
}
function rotate(day, A) {
  const B = DT.B, i = B.n - 1, k = TB.MOM.k;
  const each = (A * SL.mom) / k;
  const skip = {};
  const sat = new Set(satPos().map((p) => p.sym));
  for (const s of Object.keys(B.book)) if ((DT.warn && DT.warn[s]) || sat.has(s) || !(lastPx(s) > 0) || lastPx(s) > each * 1.5) skip[s] = 1;
  const L = TB.momRank(B, i);
  const held = momPos().map((p) => p.sym);
  const T = TB.momPick(L, held, skip);
  const list = T.map((sym) => { const o = L.find((x) => x.sym === sym); return { sym, want: Math.max(1, Math.floor(each / lastPx(sym))), rank: o.rank, g: o.g.map((x) => Math.round(x * 1e4) / 1e4) }; });
  const out = held.filter((x) => !T.includes(x));
  TS.mom = { day, list, out, core: Math.floor((A * (SL.core + (SL.mom * (k - T.length)) / k)) / Math.max(1, lastPx('0050'))) };
  TS.monAt = day.slice(0, 7);
  for (const p of momPos()) {
    const t = list.find((x) => x.sym === p.sym);
    if (!t) { E.setExit(state, p.id, day, 'rot'); continue; }
    const over = p.qty - t.want;
    if (over * lastPx(p.sym) > each * 0.35) E.setExit(state, p.id, day, 'rot', over);
    else if (-over * lastPx(p.sym) <= each * 0.35) t.want = p.qty;
  }
  const add = T.filter((x) => !held.includes(x));
  feed('動能選股員', Number(day.slice(5, 7)) + ' 月輪動：' + (add.length ? '買 ' + add.map(nm).join('、') : '') + (out.length ? (add.length ? '，' : '') + '賣 ' + out.map(nm).join('、') : '') + (!add.length && !out.length ? '名單不變' : '') + (T.length < k ? '。只有 ' + T.length + ' 檔站上季線，其餘放 0050' : ''));
}
function holdOrder(day, src, sym, q, b) {
  const px = lastPx(sym);
  const maxPx = R.roundTick(px * 1.03, R.isEtf(sym), 'up');
  const n = Math.min(q, E.maxQty(b.free, maxPx, 'cash', E.discOf(state), sym));
  if (n < 1) return false;
  return E.createOrder(state, { kind: 'open', sym, mode: 'cash', qty: n, cur: px, ref: px, now: now0(), day, owner: 'team', src, tag: 'plan', reason: 'trend', maxPx }).ok;
}
function holdPlan(day, g) {
  if (!BR.rg || !(lastPx('0050') > 0)) return;
  const A = g.b.A;
  if (TS.monAt !== day.slice(0, 7) || !TS.mom) rotate(day, A);
  const px = lastPx('0050');
  const C = corePos();
  const have = C.reduce((a, p) => a + p.qty, 0);
  const diff = TS.mom.core - have;
  if (Math.abs(diff) * px > A * 0.05 || (!have && diff > 0)) {
    if (diff > 0) holdOrder(day, 'core', '0050', diff, budget());
    else { let left = -diff; for (const p of C) { const q = Math.min(left, p.qty); if (q > 0) { E.setExit(state, p.id, day, 'core', q); left -= q; } } }
  }
  for (const t of TS.mom.list) {
    if (DT.warn && DT.warn[t.sym]) continue;
    const p = momPos().find((x) => x.sym === t.sym);
    const n = t.want - (p ? p.qty : 0);
    if (n < 1 || (p && n * lastPx(t.sym) < ((A * SL.mom) / TB.MOM.k) * 0.3)) continue;
    holdOrder(day, 'mom', t.sym, n, budget());
  }
}
function manageDaily(day) {
  const B = DT.B, i = B.n - 1;
  for (const p of satPos()) {
    const b = B.book[p.sym];
    if (!b || !p.meta) continue;
    const c = b.h.c[i], atr = b.x.atr[i];
    if (!(c > 0) || !(atr > 0)) continue;
    const s = p.side === 'long' ? 1 : -1;
    const d0 = R.dayKey(p.t0);
    if (d0 > DT.last) continue;
    const from = Math.max(0, B.d.findIndex((d) => d >= d0));
    let best = p.entry;
    const div = p.divs ? p.divs / p.qty : 0;
    for (let j = from; j <= i; j++) if (s * (b.h.c[j] - best) > 0) best = b.h.c[j];
    const dist = p.meta.dist || Math.abs(p.entry - (p.sl || p.entry * 0.93));
    const top = (s * (best - p.entry + s * div)) / dist;
    const cur = (s * (c - p.entry) + div) / dist;
    const etf = R.isEtf(p.sym);
    if (top >= TB.P0.trailAt) {
      const ns = R.roundTick(best - s * TB.P0.trail * atr, etf);
      if ((p.sl == null || s * (ns - p.sl) > 0) && s * (c - ns) > 0) { p.sl = ns; p.trail = true; if (s * (ns - p.entry) >= 0) p.be = true; feed('風控長', nm(p.sym) + ' 停損移到 ' + fP(ns) + (p.be ? '，這筆不會再賠本金' : '')); }
    }
    const H = TB.TYPES[p.meta.type] ? TB.holdOf(p.meta.type, TB.P0) : { min: 20, max: 60 };
    const held = i - from + 1;
    if (!p.exit && (held >= H.max || (held >= H.min && cur < 1))) { E.setExit(state, p.id, day, 'time'); p.exit.note = '抱了 ' + held + ' 天，' + (held >= H.max ? '到最長天數' : '還沒走出來'); feed('交易員', nm(p.sym) + ' ' + p.exit.note + '，' + fDay(day) + ' 開盤出場'); }
  }
}
function dailyClose() {
  const d = DT.last;
  const v = teamPnl();
  const bm = DT.h['0050'];
  const b = bm ? bm.c[bm.c.length - 1] : 0;
  if (TS.nav.length && TS.nav[TS.nav.length - 1].d === d) TS.nav.pop();
  if (b > 0) TS.nav.push({ d, v: Math.round(v), b, a: Math.round(budget().A) });
  if (TS.nav.length > 600) TS.nav.splice(0, TS.nav.length - 600);
  const T = state.trades.filter((t) => t.owner === 'team' && R.dayKey(t.t1) === d);
  if (T.length) feed('策略評審', fDay(d) + ' 檢討：結束 ' + T.length + ' 筆，合計 ' + fS(T.reduce((a, t) => a + t.pnl, 0)) + ' 元');
  const w = weekStart(d), pw = R.addDays(w, -7);
  if (!TS.weeks.some((x) => x.w === pw) && TS.start && TS.start < w) {
    const C = state.trades.filter((t) => t.owner === 'team' && R.dayKey(t.t1) >= pw && R.dayKey(t.t1) < w);
    const n0 = TS.nav.filter((x) => x.d < pw).slice(-1)[0], n1 = TS.nav.filter((x) => x.d < w).slice(-1)[0];
    const r = C.filter((t) => t.r != null && !HELD[t.src]);
    TS.weeks.unshift({ w: pw, n: r.length, win: r.filter((t) => t.pnl > 0).length, R: r.reduce((a, t) => a + t.r, 0), pnl: Math.round(C.reduce((a, t) => a + t.pnl, 0)), nav: n0 && n1 ? (n1.v - n0.v) / Math.max(1, n1.a) : null, bench: n0 && n1 ? n1.b / n0.b - 1 : null });
    TS.weeks = TS.weeks.slice(0, 60);
    feed('週報', '上週結束 ' + r.length + ' 筆，' + (r.length ? '合計 ' + TB.fmtR(TS.weeks[0].R) : '沒有結束的單') + (TS.weeks[0].bench != null ? '，同期 0050 ' + fPct(TS.weeks[0].bench) : ''));
  }
}
function momWhy(m) {
  return '整體漲勢排第 ' + m.rank + ' 名：近 20 天 ' + fPct(m.g[0], 0) + '、近 60 天 ' + fPct(m.g[1], 0) + '、近 120 天 ' + fPct(m.g[2], 0);
}
function planItem(o) { return TS.plan && TS.plan.list.find((x) => x.oid === o.id) || null; }
function teamFilled(e) {
  const p = e.pos, o = e.order;
  if (HELD[p.src]) {
    const old = teamPos().find((x) => x.id !== p.id && x.src === p.src && x.sym === p.sym);
    if (old) { const q = old.qty + p.qty; old.entry = (old.entry * old.qty + p.entry * p.qty) / q; old.margin += p.margin; old.feeOpen += p.feeOpen; old.qty = q; state.positions.splice(state.positions.indexOf(p), 1); }
    else { p.sl = null; p.tp = null; }
    const m = p.src === 'mom' && TS.mom ? TS.mom.list.find((x) => x.sym === p.sym) : null;
    if (p.src === 'mom') {
      const j = old && TS.journal.find((x) => x.id === old.id);
      if (j) { j.qty = old.qty; j.px = old.entry; }
      else TS.journal.push({ id: p.id, sym: p.sym, type: 'mom', side: 'long', day: DT.last, t0: p.t0, px: p.entry, qty: p.qty, sl: null, sl0: null, tp: null, act: 'full', est: 0, why: m ? momWhy(m) : '這個月漲勢最強的股票之一', pro: [], con: [], f: null });
    }
    feed('交易員', (p.src === 'core' ? '核心 0050' : '動能 ' + nm(p.sym)) + ' 買進 ' + fLot(p.qty) + ' @ ' + fP(p.entry));
    saveTeam();
    return;
  }
  const it = planItem(o) || {};
  p.meta = { type: p.src, dist: it.dist || Math.abs(p.entry - (p.sl || p.entry)), day: it.day || DT.last };
  p.hand = !!it.hand;
  TS.journal.push({ id: p.id, sym: p.sym, type: p.src, side: p.side, day: p.meta.day, t0: p.t0, px: p.entry, qty: p.qty, sl: p.sl, sl0: p.sl, tp: p.tp, act: it.act || 'small', est: it.est || 0, why: it.why || '', pro: it.pro || [], con: it.con || [], f: it.f || null });
  feed('交易員', (p.side === 'long' ? '買進 ' : '融券放空 ') + nm(p.sym) + ' ' + fLot(p.qty) + ' @ ' + fP(p.entry) + '（' + typeName(p.src) + '），停損 ' + fP(p.sl));
  saveTeam();
}
function teamRejected(e, why) {
  feed('交易員', nm(e.order.sym) + ' 沒有進場：' + why);
  const s = TS.sigs.find((x) => x.sym === e.order.sym && x.type === e.order.src && x.act !== 'probe');
  if (s) { s.act = 'probe'; s.vk = 'gap'; }
  saveTeam();
}
function teamClosed(t) {
  if (HELD[t.src]) {
    feed('交易員', (t.src === 'core' ? '核心 0050' : '動能 ' + nm(t.sym)) + ' 賣出 ' + fLot(t.qty) + ' @ ' + fP(t.exit) + '，' + fS(t.pnl) + ' 元');
    const j = t.src === 'mom' && !momPos().some((p) => p.sym === t.sym) ? TS.journal.filter((x) => x.type === 'mom' && x.sym === t.sym && !x.t1).slice(-1)[0] : null;
    if (j) { j.t1 = t.t1; j.exit = t.exit; j.r = null; j.pnl = t.pnl; j.pct = t.pct; j.out = t.why; }
    saveTeam();
    return;
  }
  const j = TS.journal.find((x) => x.id === t.id) || TS.journal.filter((x) => x.sym === t.sym && !x.t1).slice(-1)[0];
  let xr = null;
  const bm = DT.h['0050'];
  if (bm && t.r != null && t.r0 !== 0) { const a = bm.d.findIndex((d) => d >= R.dayKey(t.t0)); const now = S.prices['0050'] || bm.c[bm.c.length - 1]; const p0 = a >= 0 ? bm.o[a] : bm.c[bm.c.length - 1]; const rp = Math.abs(t.pnl / (t.r || 1)) / t.margin; if (rp > 0) xr = (t.pnl / t.margin - (now / p0 - 1)) / rp; }
  if (j) { j.t1 = t.t1; j.exit = t.exit; j.r = t.r == null ? 0 : t.r; j.xr = xr; j.pnl = t.pnl; j.pct = t.pct; j.out = t.why; }
  feed('交易員', nm(t.sym) + ' ' + (WHY[t.why] || '出場') + ' @ ' + fP(t.exit) + '，' + fS(t.pnl) + ' 元' + (t.r != null ? '（' + fR(t.r) + '）' : ''));
  saveTeam();
}
function takeover(id) {
  const p = state.positions.find((x) => x.id === id && x.owner === 'team');
  if (!p) return;
  p.owner = 'me';
  delete p.exit;
  const j = TS.journal.find((x) => x.id === id);
  if (j) TS.journal.splice(TS.journal.indexOf(j), 1);
  feed('交易員', '你把 ' + nm(p.sym) + ' 收回去自己管');
  save(); saveTeam(); render();
  toast(nm(p.sym) + ' 改由你自己管，停損停利照舊');
}
function handover(id) {
  const p = state.positions.find((x) => x.id === id && x.owner !== 'team');
  if (!p) return;
  const px = S.prices[p.sym] || p.entry;
  p.owner = 'team'; p.hand = true; p.src = 'hand';
  const d = atrDist(p.sym, px);
  if (p.sl == null) { const r = E.setStops(state, p.id, p.side === 'long' ? px - d : px + d, p.tp, px, true); if (!r.ok) p.sl = null; }
  p.meta = { type: 'hand', dist: p.sl != null && Math.abs(p.entry - p.sl) > 0 ? Math.abs(p.entry - p.sl) : d, day: DT.last };
  TS.journal.push({ id: p.id, sym: p.sym, type: 'hand', side: p.side, day: R.dayKey(p.t0), t0: p.t0, px: p.entry, qty: p.qty, sl: p.sl, sl0: p.sl, tp: p.tp, act: 'full', est: 0, why: '你交給團隊', pro: [], con: [], f: null });
  feed('交易員', '你把 ' + nm(p.sym) + ' 交給團隊管，停損 ' + fP(p.sl));
  save(); saveTeam(); render();
  toast('已交給團隊：每天收盤後會幫你調停損、決定何時出場');
}

function judge(sym) {
  const B = DT.B;
  if (!B || !B.book[sym] || !BR.kb) return null;
  const n = B.n - 1;
  const b = B.book[sym];
  const x = b.x, c = b.h.c[n];
  let best = null;
  for (let k = 0; k < 4; k++) for (const s of TB.detect(B, sym, n - k)) {
    s.rv = review3(s); s.d = TB.decide({ kb: BR.kb, rules: BR.rules, health: BR.health, gate: TS.gate }, s); s.ago = k;
    if (s.side === 'long' && (!best || s.d.score > best.d.score)) best = s;
  }
  const f = TB.features(B, sym, n);
  const rv = review3({ sym, i: n, side: 'long', f });
  const px = S.prices[sym] || c;
  const chased = best && px > best.c * 1.03;
  const g = guard();
  const ok = best && (best.d.act === 'full' || best.d.act === 'small') && !chased && rv.con.length < 4 && !g.block;
  const wait = [];
  if (x.hh60[n] > px) wait.push('收盤站上 ' + fP(R.roundTick(x.hh60[n], R.isEtf(sym), 'up')) + '（60 日新高）而且量放大');
  if (x.m20[n] < px) wait.push('拉回到月線 ' + fP(R.roundTick(x.m20[n], R.isEtf(sym))) + ' 附近止跌');
  else wait.push('重新站回月線 ' + fP(R.roundTick(x.m20[n], R.isEtf(sym), 'up')));
  return { sym, best, ok, chased, f, rv, px, wait, g, dist: TB.clamp(x.atr[n] * TB.P0.atr, px * TB.P0.minStop, px * TB.P0.maxStop) };
}
function askTeam() {
  const sym = state.settings.sym;
  const v = judge(sym);
  if (!v) return showInfo('團隊還在準備', ['歷史資料還在下載，或這檔股票不在團隊的研究範圍。', DT.of ? '目前進度 ' + DT.done + ' / ' + DT.of + '。' : '等一下再試一次。']);
  const list = (t, a, c) => (a.length ? '<div class="calc"><div><span>' + t + '</span><b class="' + c + '">' + esc(a.join('、')) + '</b></div></div>' : '');
  const o = v.ok ? teamSize(v) : null;
  const title = v.ok && o ? '可以買' : v.chased ? '晚了一步，不追' : v.best ? '先不買' : '現在沒有進場點';
  const why = v.ok && o ? '出現「' + typeName(v.best.type) + '」訊號，歷史上這種情況平均 ' + TB.fmtR(v.best.d.est.r) + '。' : v.chased ? '訊號出現後已經漲超過 3%，追進去風險變大。' : v.best ? '有「' + typeName(v.best.type) + '」訊號，但' + (v.g.block ? v.g.block : v.rv.con.length >= 4 ? '反方理由太多' : v.best.d.why) + '。' : '10 種策略都沒有出現訊號。沒有優勢的時候，不做也是一種決定。';
  const w = TS.watch.some((x) => x.sym === sym);
  openSheet('ask', '<h2>' + esc(nm(sym)) + '：' + title + '</h2><p class="say">' + esc(why) + '</p>' + list('有利', v.rv.pro, '') + list('不利', v.rv.con, '') +
    (v.ok && o ? '<div class="calc"><div><span>建議買</span><b>' + fLot(o.q) + '　約 ' + fU(o.q * v.px) + ' 元</b></div><div><span>停損</span><b class="down">' + fP(o.sl) + '　最多約賠 ' + fU((v.px - o.sl) * o.q) + '</b></div><div><span>出場方式</span><b>賺 1.5R 後停損跟著往上移</b></div></div>' : '<h3 style="margin-top:20px">什麼時候可以買</h3><div class="lines" style="margin-top:0">' + v.wait.map((x) => '<p>' + esc(x) + '</p>').join('') + '</div>') +
    '<div class="cta">' + (v.ok && o ? '<button class="btn quiet" data-act="x">先不要</button><button class="btn solid" data-act="askGo">' + (sess().live ? '交給團隊買' : '預約開盤買') + '</button>' : '<button class="btn quiet" data-act="x">知道了</button><button class="btn solid" data-act="watch" data-id="' + esc(sym) + '">' + (w ? '取消盯盤' : '幫我盯 20 天') + '</button>') + '</div>');
  S.ask = v.ok && o ? { v, o } : null;
}
function teamSize(v) {
  const eq = E.equity(state, S.prices);
  const etf = R.isEtf(v.sym);
  let q = TB.sizing(eq * state.settings.amtPct * 5, v.px, v.dist, 1, v.sym, E.discOf(state), { risk: RISK.trade, cap: 0.2 });
  q = Math.min(Math.max(q, 1), E.maxQty(state.cash, v.px * 1.03, 'cash', E.discOf(state), v.sym));
  return q >= 1 ? { q, sl: R.roundTick(v.px - v.dist, etf) } : null;
}
function askGo() {
  const a = S.ask;
  S.ask = null;
  if (!a || a.v.sym !== state.settings.sym) return;
  const se = sess();
  const sym = a.v.sym;
  const T = a.v.best;
  const cur = S.prices[sym];
  const r = E.createOrder(state, { kind: 'open', sym, mode: 'cash', qty: a.o.q, cur, ref: cur, sl: a.o.sl, tp: null, reason: 'trend', now: now0(), day: se.live ? se.key : se.next, owner: 'team', src: T.type, tag: 'ask', maxPx: R.roundTick(cur * 1.03, R.isEtf(sym), 'up') });
  if (!r.ok) return toast(r.err);
  TS.plan = TS.plan || { day: se.next, made: now0(), on: true, list: [], found: 0, rg: BR.rg.st };
  const it = slim(T, '', '你請團隊判斷');
  Object.assign(it, { act: 'full', qty: a.o.q, sl: a.o.sl, oid: r.order.id, f: T.f, dist: a.v.dist, hand: true });
  TS.plan.list = TS.plan.list.filter((x) => !(x.sym === sym && x.qty)).concat([it]);
  closeSheet(); save(); saveTeam(); render();
  toast(se.live ? '已送出，馬上成交' : '已預約，' + fDayW(se.next) + ' 開盤買');
}
function toggleWatch(sym) {
  if (!E.SYM.test(sym)) return;
  const i = TS.watch.findIndex((w) => w.sym === sym);
  if (i >= 0) { TS.watch.splice(i, 1); toast('不再盯 ' + nm(sym)); }
  else { let u = R.dayKey(now0()); for (let k = 0; k < 20; k++) u = R.nextDay(u); TS.watch.push({ sym, until: u }); toast('團隊會盯 ' + nm(sym) + ' 到 ' + fDay(u) + '，有訊號就買'); feed('機會獵人', '你請團隊盯 ' + nm(sym) + '，到 ' + fDay(u)); }
  saveTeam(); closeSheet(); render();
}
function teamPulse() {
  if (TS.yield || S.catching) return;
  if (DT.B && BR.ver !== DT.ver) learn();
  else if (BR.S && !BR.busy && !DT.busy && BR.walkVer !== BR.ver) replay();
  if (BR.kb && !BR.busy) teamPlan(false);
}
