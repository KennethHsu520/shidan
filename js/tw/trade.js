const SLM = { auto: '依波動', p1: '3%', p2: '5%', p3: '8%', off: '不設' };
const SLP = { p1: 0.03, p2: 0.05, p3: 0.08 };
const TPM = { r15: '1.5R', r2: '2R', r3: '3R', off: '不設' };
const PTABS = { pos: '持股', ord: '委託', book: '五檔', hist: '紀錄' };
const DISC = { 1: '沒折扣', 0.6: '6 折', 0.5: '5 折', 0.28: '2.8 折' };
const ICON = {
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>',
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16.5h12l-1.4-2V10a4.6 4.6 0 0 0-9.2 0v4.5z"/><path d="M10 19a2 2 0 0 0 4 0"/></svg>'
};
const WIDE = window.matchMedia ? window.matchMedia('(min-width: 1024px)') : { matches: false, addEventListener() {} };
const XL = window.matchMedia ? window.matchMedia('(min-width: 1680px)') : { matches: false, addEventListener() {} };

function chartWords() {
  return { long: '買進', short: '放空', hint: WIDE.matches ? '滾輪縮放　拖曳看紀錄　點圖鎖定價格　拖線改停損停利　快捷鍵 B 買進、S 賣出' : '點圖看價格　左右滑看紀錄　兩指縮放　按住線可拖' };
}
function shortFund(o) { return o.mode === 'short' ? '資金不夠放空一張' : o.mode === 'margin' ? '自備款不夠一張，可以改用現股買零股' : o.unit > 1 ? '資金不夠一張，可以改成零股' : '可用資金不夠買 1 股'; }
function orderPlan(side) {
  const st = state.settings;
  const sym = st.sym;
  const mode = side === 'short' ? 'short' : st.mode === 'short' ? 'short' : st.mode;
  const eq = E.equity(state, S.prices);
  const cur = S.prices[sym];
  const limit = st.ordType === 'limit' && S.limitPx > 0;
  const ref = limit ? S.limitPx : fillPx(sym, mode !== 'short');
  if (!(ref > 0)) return null;
  const disc = E.discOf(state);
  const unit = mode !== 'cash' || st.unit === 'lot' ? R.LOT : 1;
  const max = E.maxQty(state.cash, ref, mode, disc, sym);
  let qty;
  if (S.qty > 0 && S.qtySym === sym) qty = Math.floor(S.qty / unit) * unit;
  else {
    const budget = eq * st.amtPct;
    const one = E.costOf({ sym, mode, qty: unit === 1 ? 1000 : R.LOT, price: ref }, disc) / (unit === 1 ? 1000 : 1);
    qty = Math.floor(budget / one) * unit;
    if (qty < unit && budget >= 0) qty = unit;
    qty = Math.min(qty, Math.floor(max / unit) * unit);
  }
  const br = bracketPrices(mode === 'short' ? 'short' : 'long', ref, sym);
  const c = qty > 0 ? E.costParts({ sym, mode, qty, price: ref }, disc) : null;
  return { sym, mode, side: E.sideOf(mode), ref, cur, limit, qty, max, unit, eq, sl: br.sl, tp: br.tp, cost: c, disc };
}
function curSL(ref, sym) {
  const m = state.settings.slMode;
  if (m === 'off') return null;
  return m === 'auto' ? atrDist(sym, ref) : ref * SLP[m];
}
function bracketPrices(side, ref, sym) {
  const long = side === 'long';
  const etf = R.isEtf(sym);
  const d = curSL(ref, sym);
  const dt = d || atrDist(sym, ref);
  const k = { r15: 1.5, r2: 2, r3: 3 }[state.settings.tpMode];
  return { sl: d ? R.roundTick(long ? ref - d : ref + d, etf) : null, tp: k ? R.roundTick(long ? ref + dt * k : Math.max(0.01, ref - dt * k), etf) : null };
}
function estBlock() {
  const o = orderPlan();
  if (!o) return '<div class="sub">目前沒有報價</div>';
  if (!(o.qty > 0)) return '<div class="calc tk"><div><span>' + (o.mode === 'short' ? '可放空' : '可買') + '</span><b class="accent">' + shortFund(o) + '</b></div></div>';
  const x = o.cost;
  const px = o.ref;
  const sellCost = R.fee(o.qty * px, o.qty, o.disc) + (o.side === 'long' ? R.tax(o.sym, o.qty * px, false) : 0);
  const pct = (v) => (o.eq > 0 ? '（總資產 ' + ((v / o.eq) * 100).toFixed(2) + '%）' : '');
  const loss = o.sl != null ? Math.abs(px - o.sl) * o.qty + x.fee + x.tax + x.bfee + sellCost : null;
  const gain = o.tp != null ? Math.abs(o.tp - px) * o.qty - x.fee - x.tax - x.bfee - sellCost : null;
  const liq = E.liqPrice({ sym: o.sym, mode: o.mode, qty: o.qty, entry: px, margin: x.margin, loan: x.loan });
  return '<div class="calc tk"><div><span>數量</span><b>' + fLot(o.qty) + '　市值 ' + fU(x.value) + ' 元</b></div>' +
    '<div><span>要付的錢（含手續費' + (o.mode === 'short' ? '和稅' : '') + '）</span><b>' + fU(x.total) + ' 元</b></div>' +
    (o.mode === 'margin' ? '<div><span>跟券商借</span><b>' + fU(x.loan) + ' 元，年息 ' + (R.FIN_RATE * 100).toFixed(2) + '%</b></div>' : '') +
    '<div><span>進出成本合計</span><b>' + fU(x.fee + x.tax + x.bfee + sellCost) + ' 元（' + (((x.fee + x.tax + x.bfee + sellCost) / x.value) * 100).toFixed(2) + '%）</b></div>' +
    (liq > 0 ? '<div><span>斷頭價（維持率 ' + Math.round(R.CALL * 100) + '%）</span><b>' + fP(liq) + '</b></div>' : '') +
    '<div><span>停損</span><b class="down">' + (o.sl != null ? fP(o.sl) + '　最多約賠 ' + fU(loss) + pct(loss) : '不設：沒有最多賠多少的上限') + '</b></div>' +
    '<div><span>停利</span><b class="up">' + (o.tp != null ? fP(o.tp) + '　可賺約 ' + fU(gain) : '不設') + '</b></div></div>';
}
function openTicket() {
  const st = state.settings;
  const sym = st.sym;
  const eq = E.equity(state, S.prices);
  const cur = S.prices[sym];
  const se = sess();
  if (st.ordType === 'limit' && !(S.limitPx > 0) && cur > 0) S.limitPx = roundP(cur);
  const o = orderPlan();
  const L0 = refOf(sym) ? R.limits(se.live || S.mode === 'sim' ? refOf(sym) : cur, sym) : null;
  const html = '<h2>下單設定　' + esc(sym) + ' ' + esc(nm(sym)) + '</h2><div class="sub">' + (se.live ? '設定好之後，按交易頁的按鈕都會照這裡下單。' : '現在沒有開盤，送出後會變成預約單，在 ' + fDayW(se.next) + ' 開盤成交。') + '</div>' +
    '<div class="field"><label><span>交易方式</span><span>' + ({ cash: '用自己的錢買', margin: '自備 4 成、借 6 成，只能整張', short: '先借股票賣掉，跌了才賺，只能整張' })[st.mode] + '</span></label>' + seg('mode', { cash: '現股', margin: '融資', short: '融券放空' }, st.mode) + '</div>' +
    '<div class="field"><label><span>類型</span><span>' + (st.ordType === 'limit' ? '到價才成交，當天有效' : se.live ? '馬上用現價成交' : '開盤第一筆價格成交') + '</span></label>' + seg('otype', { market: '市價', limit: '限價' }, st.ordType) + '</div>' +
    (st.ordType === 'limit' ? '<div class="field"><label><span>限價</span><span>現價 ' + fP(cur) + (L0 ? '　漲停 ' + fP(L0.up) + '　跌停 ' + fP(L0.dn) : '') + '</span></label><div class="stepr"><button data-act="ltick" data-id="-1" aria-label="降一檔">−</button><input class="inp" id="limPx" type="text" inputmode="decimal" autocomplete="off" maxlength="10" value="' + (S.limitPx > 0 ? S.limitPx : '') + '" aria-label="限價"><button data-act="ltick" data-id="1" aria-label="加一檔">＋</button></div><div class="sub" style="margin-top:6px">按加減一次跳一檔（' + (S.limitPx > 0 ? R.tick(S.limitPx, R.isEtf(sym)) : '—') + ' 元）；也可以點五檔的價格直接帶入。</div></div>' : '') +
    (st.mode === 'cash' ? '<div class="field"><label><span>單位</span><span>一張是 1,000 股</span></label>' + seg('unit', { odd: '零股（1 股起）', lot: '整張' }, st.unit) + '</div>' : '') +
    '<div class="field"><label><span>數量（股）</span><span>最多 ' + (o ? fLot(Math.floor(o.max / o.unit) * o.unit) : '—') + '</span></label><div class="stepr"><button data-act="qstep" data-id="-1" aria-label="減少">−</button><input class="inp" id="qtyIn" type="text" inputmode="numeric" autocomplete="off" maxlength="9" value="' + (o ? o.qty : '') + '" aria-label="股數"><button data-act="qstep" data-id="1" aria-label="增加">＋</button></div>' +
    '<div class="quick big" style="margin-top:10px">' + [0.05, 0.1, 0.25, 0.5, 1].map((p) => '<button data-act="pct" data-id="' + p + '" class="' + (!(S.qty > 0) && st.amtPct === p ? 'on' : '') + '">' + p * 100 + '%<small>' + fU(eq * p) + '</small></button>').join('') + '</div></div>' +
    '<div class="field"><label><span>停損</span><span>離進場價多遠</span></label>' + seg('slm', SLM, st.slMode) + '</div>' +
    '<div class="field"><label><span>停利</span><span>停損距離的幾倍</span></label>' + seg('tpm', TPM, st.tpMode) + '</div>' +
    '<div class="field"><label><span>預估</span><span>手續費 ' + DISC[st.disc] + '</span></label>' + estBlock() + '</div>' +
    '<div class="cta"><button class="btn quiet" data-act="x">完成</button><button class="btn solid" data-act="tbuy">' + buyLabel(st, se) + '</button></div>';
  if (S.sheetKind === 'ticket') { const b = $('#sheetBody'); const top = b.scrollTop; const f = document.activeElement && document.activeElement.id; patch(b, html); b.scrollTop = top; if (f === 'limPx' || f === 'qtyIn') { const el = $('#' + f); if (el) el.focus(); } }
  else openSheet('ticket', html);
}
function buyLabel(st, se) {
  const a = st.mode === 'short' ? '融券放空' : modeTxt(st.mode) + '買進';
  return se.live ? (st.ordType === 'limit' ? '限價' : '') + a : '預約' + a;
}
function refreshTicketEst() {
  if (S.sheetKind !== 'ticket') return;
  const box = $('#sheetBody .calc.tk');
  if (!box) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = estBlock();
  const nb = tmp.firstElementChild;
  if (nb && nb.classList.contains('tk')) patch(box, nb.innerHTML);
}
function onLimitInput(el) {
  const v = String(el.value || '').replace(/[^0-9.]/g, '');
  if (v !== el.value) el.value = v;
  const n = parseFloat(v);
  S.limitPx = n > 0 && n < 1e6 && isFinite(n) ? n : null;
  refreshTicketEst();
}
function onQtyInput(el) {
  const v = String(el.value || '').replace(/[^0-9]/g, '').slice(0, 9);
  if (v !== el.value) el.value = v;
  const n = parseInt(v, 10);
  S.qty = n > 0 ? n : null;
  S.qtySym = state.settings.sym;
  refreshTicketEst();
  renderBar();
}

function tradeBuy(confirmed, side) {
  const st = state.settings;
  const sym = st.sym;
  if (st.judge === 'team' && !side) return askTeam();
  const se = sess();
  if (!(S.prices[sym] > 0)) return toast('還沒有報價，請稍等');
  if (se.live && !canTrade(sym)) return toast(S.mode === 'connecting' ? '行情連線中，請稍等' : '行情中斷，暫時不能下單');
  const o = orderPlan(side);
  if (!o || !(o.qty > 0)) return toast(o ? shortFund(o) : '可用資金不夠');
  if (o.limit) o.ref = R.roundTick(o.ref, R.isEtf(sym));
  const q = S.q[sym];
  if (DT.warn && DT.warn[sym] && !confirmed) { S.pendingBuy = side || ''; return confirmBox([nm(sym) + ' 目前是' + DT.warn[sym] + '，交易會受限制，波動也特別大。']); }
  const ctx = ctxNow();
  if (!confirmed) {
    const w = E.warnings(state, { sym, mode: o.mode, qty: o.qty, ref: o.ref, sl: o.sl, tp: o.tp, ctx, dayChg: S.chg[sym] }, S.prices, now0());
    const heavy = o.cost.total / o.eq > 0.5;
    if (heavy || o.mode !== 'cash' || w.some((x) => /剛賠一筆|超過|槓桿或反向|不划算/.test(x))) { S.pendingBuy = side || ''; return confirmBox(w); }
  }
  const base = { sym, mode: o.mode, qty: o.qty, sl: o.sl, tp: o.tp, reason: null, now: now0(), ctx };
  if (!se.live) {
    const ref = S.prices[sym];
    const r = E.createOrder(state, Object.assign(base, { kind: o.limit ? 'limit' : 'open', limit: o.ref, cur: ref, ref, pre: true, day: se.next }));
    if (!r.ok) return toast(r.err);
    save(); render();
    return toast('預約單已送出：' + fDayW(se.next) + ' ' + (o.limit ? '到 ' + fP(o.ref) + ' 才成交' : '開盤成交'));
  }
  const buy = o.side === 'long';
  if (E.locked(Object.assign({ sym }, q), buy ? 'buy' : 'sell')) return toast(buy ? '漲停鎖住，沒有人賣，買不到' : '跌停鎖住，沒有人買，賣不掉');
  if (o.limit) {
    const r = E.createOrder(state, Object.assign(base, { kind: 'limit', limit: o.ref, cur: S.prices[sym], ref: refOf(sym), day: se.key }));
    if (!r.ok) return toast(r.err);
    save(); S.cross = null; render();
    return toast('限價單 ' + fLot(o.qty) + ' @ ' + fP(o.ref) + '，今天有效');
  }
  const r = E.openPosition(state, Object.assign(base, { price: fillPx(sym, buy), ref: refOf(sym) }), S.prices);
  if (!r.ok) return toast(r.err);
  save(); S.cross = null; S.qty = null; render();
  toast((buy ? modeTxt(o.mode) + '買進 ' : '融券放空 ') + nm(sym) + ' ' + fLot(r.pos.qty) + ' @ ' + fP(r.pos.entry) + (r.pos.sl != null ? '　停損 ' + fP(r.pos.sl) : '　沒有停損'));
}
function confirmBox(w) {
  openSheet('info', '<h2>下單前確認</h2><div class="warns">' + w.map((x) => '<p>' + esc(x) + '</p>').join('') + '</div><div class="cta"><button class="btn quiet" data-act="x">先不要</button><button class="btn solid" data-act="confirmBuy">我知道風險，下單</button></div>');
}
function sellPos(p, qty) {
  const se = sess();
  const verb = p.side === 'long' ? '賣出' : '回補';
  const want = qty > 0 && qty < p.qty ? qty : p.qty;
  const later = (day, why) => {
    const x = E.setExit(state, p.id, day, 'manual', qty);
    if (!x.ok) return toast(x.err);
    save();
    if (S.sheetKind) { S.sheetKind = null; $('#sheet').hidden = true; }
    render();
    return toast(why + '已預約 ' + fDayW(day) + ' 開盤' + verb + ' ' + fLot(want));
  };
  if (!se.live) return later(se.next, '');
  if (want > E.sellable(p, now0())) return later(R.nextDay(se.key), '今天買的零股不能當天賣，');
  if (!canTrade(p.sym)) return toast('行情中斷，暫時不能交易');
  const long = p.side === 'long';
  if (E.locked(Object.assign({ sym: p.sym }, S.q[p.sym]), long ? 'sell' : 'buy')) return toast(long ? '跌停鎖住，沒有人買，賣不掉' : '漲停鎖住，沒有人賣，補不回來');
  const team = p.owner === 'team';
  const r = E.closePosition(state, p.id, fillPx(p.sym, !long), now0(), 'manual', S.prices, qty);
  if (!r.ok) return toast(r.err);
  if (team) teamClosed(r.trade);
  save();
  if (S.sheetKind) { S.sheetKind = null; $('#sheet').hidden = true; }
  render();
  showReview(r.trade, true);
}
function openSell(id) {
  const p = state.positions.find((x) => x.id === id);
  if (!p) return;
  const lots = p.mode !== 'cash';
  const px = S.prices[p.sym] || p.entry;
  const f = [0.25, 0.5, 1].map((x) => [x, x === 1 ? p.qty : lots ? Math.floor((p.qty * x) / R.LOT) * R.LOT : Math.floor(p.qty * x)]).filter((x, i, a) => x[1] > 0 && a.findIndex((y) => y[1] === x[1]) === i);
  if (f.length === 1) return sellPos(p);
  openSheet('sell', '<h2>' + (p.side === 'long' ? '賣出 ' : '回補 ') + esc(p.sym) + ' ' + esc(nm(p.sym)) + '</h2><div class="sub">持有 ' + fLot(p.qty) + '　成本 ' + fP(p.entry) + '　現價 ' + fP(px) + '</div><div class="field"><label><span>要' + (p.side === 'long' ? '賣' : '補') + '多少</span></label><div class="quick big">' + f.map((x) => '<button data-act="sellQ" data-id="' + p.id + ':' + x[1] + '">' + (x[0] === 1 ? '全部' : x[0] * 100 + '%') + '<small>' + fLot(x[1]) + '</small></button>').join('') + '</div></div><div class="cta"><button class="btn quiet" data-act="x">取消</button></div>');
}
function crossAct(act) {
  const sym = state.settings.sym;
  const price = S.cross && S.cross.price;
  const cur = S.prices[sym];
  if (!price || !cur) return;
  if (act === 'xalert') { hideCross(); return addAlert(price); }
  if (act === 'xlimit') { state.settings.ordType = 'limit'; S.limitPx = roundP(price); save(); hideCross(); return openTicket(); }
  const p = curPos()[0];
  if (!p) return;
  const r = E.setStops(state, p.id, act === 'xsl' ? price : p.sl, act === 'xtp' ? price : p.tp, cur);
  if (!r.ok) return toast(r.err);
  save(); hideCross(); tickUI();
  toast((act === 'xsl' ? '停損' : '停利') + '設在 ' + fP(act === 'xsl' ? p.sl : p.tp));
}

function renderBar() {
  const bar = $('#bar');
  if (!bar) return;
  const st = state.settings;
  const sym = st.sym;
  if (S.cross) {
    S.barMode = 'cross';
    const pos = curPos()[0];
    const price = S.cross.price || 0;
    const btns = [];
    if (pos && pos.owner !== 'team') btns.push('<button class="act down-o" data-act="xsl">設為停損</button><button class="act up-o" data-act="xtp">設為停利</button>');
    btns.push('<button class="act solid" data-act="xlimit">用這個價掛單</button><button class="act" data-act="xalert">在此提醒</button>');
    bar.innerHTML = '<div class="crossbar"><span class="cp"><small>十字線</small><b id="crossPx">' + fP(price) + '</b></span>' + btns.join('') + '<button class="x" data-act="xclose" aria-label="關閉十字線">✕</button></div>';
    return;
  }
  S.barMode = 'trade';
  const se = sess();
  const o = orderPlan();
  const pos = curPos();
  const tj = st.judge === 'team';
  const judge = '<div class="seg wide judge"><button data-act="judge" data-id="me" class="' + (tj ? '' : 'on') + '">自己判斷</button><button data-act="judge" data-id="team" class="' + (tj ? 'on' : '') + '">交給團隊</button></div>';
  const amt = '<button class="amt" data-act="ticket" aria-label="下單設定"><small>' + (st.ordType === 'limit' ? '限價 ' : '') + modeTxt(st.mode) + '</small><b id="amtQty">' + (o && o.qty > 0 ? fLot(o.qty) : '—') + '</b><span id="amtUsd">' + (o && o.cost ? fU(o.cost.total) + ' 元' : '資金不夠') + '</span></button>';
  const p0 = pos[0];
  const sell = p0 ? '<button class="act flat" data-act="flat">' + (p0.side === 'long' ? '賣出' : '回補') + '<small>' + fLot(p0.qty) + '</small></button>' : '';
  if (tj) { bar.innerHTML = judge + '<div class="tradebar">' + amt + '<button class="act solid ask" data-act="askTeam">請團隊看 ' + esc(nm(sym)) + '<small>要不要買由團隊決定，不划算就不做</small></button>' + sell + '</div>'; return; }
  bar.innerHTML = judge + '<div class="tradebar">' + amt + '<button class="act ' + (st.mode === 'short' ? 'sell' : 'buy') + '" data-act="buy">' + buyLabel(st, se) + (st.ordType === 'limit' && S.limitPx > 0 ? '<small>' + fP(S.limitPx) + '</small>' : se.live ? '' : '<small>' + fDay(se.next) + ' 開盤</small>') + '</button>' + sell + '</div>';
}
function t24HTML() {
  const sym = state.settings.sym;
  const ref = refOf(sym);
  const L0 = ref ? R.limits(ref, sym) : null;
  return '<span class="t24s"><span>高 <b>' + fP(S.hi[sym]) + '</b></span><span>低 <b>' + fP(S.lo[sym]) + '</b></span>' + (S.vol[sym] ? '<span>量 <b>' + fBig(S.vol[sym] / 1000) + ' 張</b></span>' : '') + (L0 ? '<span class="lim">漲停 <b>' + fP(L0.up) + '</b></span><span class="lim">跌停 <b>' + fP(L0.dn) + '</b></span>' : '') + '</span>';
}
function bellHTML() {
  const na = state.alerts.filter((a) => a.sym === state.settings.sym).length;
  return '<button class="ib' + (na ? ' on' : '') + '" data-act="alerts" aria-label="價格提醒">' + ICON.bell + (na ? '<i>' + na + '</i>' : '') + '</button>';
}
function patchT24() { const el = $('#t24'); if (el) patch(el, t24HTML()); const b = $('#bellBox'); if (b) patch(b, bellHTML()); }
function viewTrade() {
  const st = state.settings;
  const sym = st.sym;
  const nInd = ['ma', 'ema', 'boll', 'fib'].filter((k) => st[k]).length + (st.sub !== 'none' ? 1 : 0);
  return '<div class="tv">' +
    '<div class="th"><div class="thc"><div class="thl"><button class="symbtn tws" data-act="coins"><b>' + esc(nm(sym)) + '</b><span>' + esc(sym) + '</span><i class="caret"></i></button><button class="ib favb' + (isFav(sym) ? ' on' : '') + '" data-act="fav" aria-label="自選">' + ICON.star + '</button><span id="bellBox">' + bellHTML() + '</span></div><div class="t24" id="t24">' + t24HTML() + '</div></div><div class="thp"><b id="px">' + fP(S.prices[sym]) + '</b><span id="chg"></span></div></div>' +
    '<div class="tools"><div class="seg ivs">' + Object.keys(IVS).map((k) => '<button data-act="iv" data-id="' + k + '" class="' + (k === st.interval ? 'on' : '') + '">' + IVS[k][0] + '</button>').join('') + '</div><button class="chip indb' + (nInd ? ' on' : '') + '" data-act="ind">指標' + (nInd ? ' ' + nInd : '') + '</button><button class="chip" data-act="stock">個股資料</button><span class="sp"></span></div>' +
    '<div class="chartwrap"><canvas id="chart" aria-label="' + esc(nm(sym)) + ' K 線圖"></canvas><div class="chartmsg" id="chartMsg">圖表載入中</div></div>' +
    '<div class="strip" id="strip"></div><div class="tbar" id="bar"></div>' + (WIDE.matches ? '<aside class="sidepane" id="side"></aside>' + (XL.matches ? '<aside class="coinpane" id="cpane"></aside>' : '') : '') + '</div>';
}
const coinsBox = () => '<div class="sidebox"><h3>股票　' + R.LIST.length + ' 檔</h3>' + coinSearch('coinQs') + '<div class="list side-coins">' + coinRows() + '</div></div>';
function sideHTML() {
  return '<div class="sidebox"><h3>帳戶</h3>' + fundsLine() + '<p class="sub">持股、委託、五檔和紀錄在圖表下方。</p></div>' + (XL.matches ? deskTeamBox() : coinsBox());
}
function deskTeamBox() {
  const F = (TS.feed || []).slice(-8).reverse();
  return '<div class="sidebox"><h3 class="hrow">團隊<button class="lnk" data-act="go" data-id="team">辦公室</button></h3><div class="sub">' + (teamOn() ? '自動交易中' : '只找訊號') + '・手上 ' + teamPos().length + ' 檔</div>' + (F.length ? '<ol class="stream">' + F.map((x) => '<li><time>' + fHM(x.t) + '</time><b>' + esc(x.who) + '</b><span>' + esc(x.text.length > 60 ? x.text.slice(0, 60) + '…' : x.text) + '</span></li>').join('') + '</ol>' : '<div class="empty">團隊開始工作後會出現在這裡。</div>') + '</div>';
}
function renderSide() {
  const el = $('#side');
  if (!el || !WIDE.matches) return;
  patch(el, sideHTML());
  const cp = $('#cpane');
  if (cp && XL.matches) patch(cp, coinsBox());
}
function paneHTML() {
  const tab = state.settings.ptab;
  const cnt = { pos: state.positions.length, ord: state.orders.length };
  const tabs = '<div class="ptabs" role="tablist">' + Object.keys(PTABS).map((k) => '<button role="tab" aria-selected="' + (tab === k) + '" data-act="ptab" data-id="' + k + '" class="' + (tab === k ? 'on' : '') + '">' + PTABS[k] + (cnt[k] ? '<i>' + cnt[k] + '</i>' : '') + '</button>').join('') + '</div>';
  if (!tab) return tabs;
  return tabs + '<div class="pbody">' + (tab === 'pos' ? panePos() : tab === 'ord' ? paneOrd() : tab === 'book' ? paneBook() : paneHist()) + '</div>';
}
function handBtn(p) {
  if (p.src === 'core') return '';
  return p.owner === 'team' ? '<button class="btn sm hand" data-act="takeover" data-id="' + p.id + '">改由我管</button>' : '<button class="btn sm hand" data-act="handover" data-id="' + p.id + '">交給團隊管</button>';
}
function posRow(p, sym) {
  const px = S.prices[p.sym] > 0 ? S.prices[p.sym] : p.entry;
  const v = unreal(p);
  const r = posR(p, px);
  const kr = E.keepRatio(p, px);
  return '<div class="prow"><button class="pm" data-act="' + (p.sym === sym ? 'book' : 'sym') + '" data-id="' + esc(p.sym) + '"><b>' + esc(nm(p.sym)) + '</b><span class="' + (p.side === 'long' ? '' : 'down') + '">' + (p.side === 'short' ? '融券' : modeTxt(p.mode)) + ' ' + fLot(p.qty) + '</span>' + (p.owner === 'team' ? '<span class="who">' + (p.src === 'core' ? '團隊核心' : p.hand ? '你交給團隊' : '團隊') + '</span>' : '') + '<small>成本 ' + fP(p.entry) + (p.sl != null ? '　停損 ' + fP(p.sl) : p.src === 'core' ? '　長抱' : '　未設停損') + (p.tp != null ? '　停利 ' + fP(p.tp) : '') + (kr ? '　維持率 ' + Math.round(kr * 100) + '%' : '') + (p.divs ? '　股利 ' + fU(p.divs) : '') + (p.exit ? '　<b>' + fDay(p.exit.day) + ' 開盤' + (p.side === 'long' ? '賣出' : '回補') + (p.exit.qty ? ' ' + fLot(p.exit.qty) : '') + '</b>' : '') + (p.stuck ? '　<b class="down">鎖住賣不掉</b>' : p.odd && p.odd === R.dayKey(now0()) ? '　<b class="down">到價了，零股明天才能賣</b>' : '') + '</small></button><span class="pv"><b class="' + cls(v) + '">' + fS(v) + '</b><small class="' + cls(v) + '">' + fPct(v / p.margin) + (r != null ? '　' + fR(r) : '') + '</small></span><span class="acts">' + handBtn(p) + '' + (p.exit ? '<button class="btn sm" data-act="unexit" data-id="' + p.id + '">取消預約</button>' : '') + '<button class="btn sm" data-act="closeId" data-id="' + p.id + '">' + (p.side === 'long' ? '賣出' : '回補') + '</button></span></div>';
}
function panePos() {
  const sym = state.settings.sym;
  const P = state.positions.slice().sort((a, b) => (b.sym === sym) - (a.sym === sym) || (a.owner === 'team') - (b.owner === 'team'));
  if (!P.length) { const ns = nextStep(); return '<div class="pempty"><span>還沒有持股。總資產 ' + fU(E.equity(state, S.prices)) + ' 元，可用 ' + fU(state.cash) + ' 元</span>' + (ns ? '<button class="lnk" data-act="' + (ns.lesson ? 'lesson' : 'go') + '" data-id="' + (ns.lesson || ns.go) + '">' + esc(ns.short || ns.text) + '</button>' : '') + '</div>'; }
  return P.map((p) => posRow(p, sym)).join('');
}
function paneOrd() {
  const O = state.orders;
  if (!O.length) return '<div class="pempty"><span>沒有委託。收盤後下的單會放在這裡，等開盤成交。</span></div>';
  return O.map((o) => '<div class="prow"><button class="pm" data-act="sym" data-id="' + esc(o.sym) + '"><b>' + esc(nm(o.sym)) + '</b><span>' + (o.side === 'short' ? '融券放空' : modeTxt(o.mode) + '買') + ' ' + fLot(o.qty) + '</span>' + (o.owner === 'team' ? '<span class="who">團隊</span>' : '') + '<small>' + fDay(o.day) + (o.kind === 'open' ? ' 開盤成交' + (o.maxPx ? '，高於 ' + fP(o.maxPx) + ' 不追' : '') : ' 到 ' + fP(o.limit) + ' 成交') + (o.sl != null ? '　停損約 ' + fP(o.sl) : '') + '　保留 ' + fU(o.reserve) + ' 元</small></button><span class="pv"><small>' + (o.kind === 'limit' && S.prices[o.sym] > 0 ? '差 ' + fPct(o.limit / S.prices[o.sym] - 1) : '') + '</small></span><button class="btn sm" data-act="cancel" data-id="' + o.id + '">取消</button></div>').join('');
}
function paneBook() {
  const q = S.q[state.settings.sym];
  const b = q && q.bk;
  if (!b || (!b.b.length && !b.a.length)) return '<div class="pempty"><span>' + (keys().fugle || S.mode === 'sim' ? '等待五檔資料，開盤時才會更新' : '五檔報價需要富果的免費金鑰。') + '</span>' + (keys().fugle || S.mode === 'sim' ? '' : '<button class="lnk" data-act="keys">設定即時行情</button>') + '</div>';
  const mx = Math.max(1, ...b.b.map((x) => x[1]), ...b.a.map((x) => x[1]));
  const r = (x, side) => '<button class="brow ' + side + '" data-act="bookpx" data-id="' + x[0] + '"><i style="width:' + Math.round((x[1] / mx) * 100) + '%"></i><span>' + fP(x[0]) + '</span><span>' + x[1].toLocaleString('en-US') + '</span></button>';
  const bs = b.b.reduce((a, x) => a + x[1], 0), as = b.a.reduce((a, x) => a + x[1], 0);
  return '<div class="bbook"><div class="bcol"><div class="bh"><span>買價</span><span>張數</span></div>' + b.b.map((x) => r(x, 'b')).join('') + '</div><div class="bcol"><div class="bh"><span>賣價</span><span>張數</span></div>' + b.a.map((x) => r(x, 'a')).join('') + '</div></div><div class="bfoot">五檔委買 ' + Math.round((bs / Math.max(1, bs + as)) * 100) + '%・委賣 ' + Math.round((as / Math.max(1, bs + as)) * 100) + '%　點價格可以直接掛單' + (S.mode === 'sim' ? '　（模擬資料）' : '') + '</div>';
}
function tradeRow(t, c) {
  return '<button class="' + c + '" data-act="trade" data-id="' + t.id + '"><span class="pm"><b>' + esc(nm(t.sym)) + '</b><span>' + (t.side === 'short' ? '融券' : modeTxt(t.mode)) + ' ' + fLot(t.qty) + '</span>' + (t.owner === 'team' ? '<span class="who">團隊</span>' : '') + '<small>' + fT(t.t1) + '　' + (WHY[t.why] || '') + '</small></span><span class="pv"><b class="' + cls(t.pnl) + '">' + fS(t.pnl) + '</b><small>' + (t.r != null ? fR(t.r) : fPct(t.pct)) + '</small></span></button>';
}
function paneHist() {
  const T = state.trades.slice(-12).reverse();
  if (!T.length) return '<div class="pempty"><span>還沒有結束的交易。</span><button class="lnk" data-act="go" data-id="stats">看成績</button></div>';
  const all = state.trades.slice(-50);
  const sum = all.reduce((a, t) => a + t.pnl, 0);
  return '<div class="bfoot top">最近 ' + all.length + ' 筆：勝率 ' + Math.round((all.filter((t) => t.pnl > 0).length / all.length) * 100) + '%　合計 <b class="' + cls(sum) + '">' + fS(sum) + '</b> 元<button class="lnk" data-act="go" data-id="stats">全部成績</button></div>' + T.map((t) => tradeRow(t, 'prow h')).join('');
}
function hdrEq() {
  const v = $('#eqVal');
  if (!v) return;
  const eq = E.equity(state, S.prices);
  let un = 0;
  for (const p of state.positions) un += unreal(p);
  v.textContent = fU(eq);
  const sub = $('#eqSub');
  const h = '可用 ' + fU(state.cash) + (state.positions.length ? '　<span class="' + cls(un) + '">未實現 ' + fS(un) + '</span>' : '');
  if (sub.dataset.h !== h) { sub.dataset.h = h; sub.innerHTML = h; sub.className = ''; }
  const tk = $('#hdTick');
  if (tk) { const th = S.ix > 0 ? '加權指數 <b>' + S.ix.toLocaleString('en-US', { maximumFractionDigits: 0 }) + '</b>' + (S.ixc != null ? ' <span class="' + cls(S.ixc) + '">' + fPct(S.ixc) + '</span>' : '') : ''; if (tk.dataset.h !== th) { tk.dataset.h = th; tk.innerHTML = th; } }
  sbarUpdate();
  noteBtnUpdate();
}
function sbarUpdate() {
  const el = $('#sbar');
  if (!el || !WIDE.matches) return;
  const now = Date.now();
  if (now - (S.sbarT || 0) < 1000) return;
  S.sbarT = now;
  const items = ['<span class="sd ' + ((S.mode === 'live' && !S.stale) || S.mode === 'sim' ? 'ok' : '') + '"></span>' + srcTxt(), S.mode === 'sim' ? '' : esc(R.phaseText(now0())), DT.busy ? '歷史資料 ' + DT.done + ' / ' + DT.of : DT.last ? '歷史資料到 ' + fDay(DT.last) : '', '團隊' + (teamOn() ? '自動交易中' : '只找訊號'), esc(cloudTeamTxt()), '同步：' + esc(syncStatus())].filter(Boolean);
  const h = '<span class="sl">' + items.join('</span><span class="sl">') + '</span><span class="sr">搞錢 ' + APP_VER + '　' + fHM(now0()) + '</span>';
  if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; }
}
function tickUI() {
  hdrEq();
  if (S.view === 'trade') renderSide();
  if (S.view === 'trade' && $('#px')) {
    const sym = state.settings.sym;
    $('#px').textContent = fP(S.prices[sym]);
    const c = S.chg[sym];
    const ce = $('#chg');
    ce.textContent = c == null ? '' : fPct(c);
    ce.className = c == null ? '' : cls(c);
    $('#px').className = c == null ? '' : cls(c);
    patch($('#strip'), paneHTML());
    patchT24();
    if (S.barMode === 'trade') {
      const o = orderPlan();
      const a = $('#amtUsd'), b = $('#amtQty');
      if (a) a.textContent = o && o.cost ? fU(o.cost.total) + ' 元' : '資金不夠';
      if (b) b.textContent = o && o.qty > 0 ? fLot(o.qty) : '—';
      const k = (curPos().length > 0) + '|' + sess().live;
      if (S.barKey !== k) { S.barKey = k; renderBar(); }
    }
  }
  if (S.sheetKind === 'book') renderBook(true);
  if (S.sheetKind === 'coins') renderCoins(true);
  if (S.sheetKind === 'ticket') refreshTicketEst();
}
function checkAlerts(sym, price) {
  if (!state.alerts.length) return;
  const hit = state.alerts.filter((a) => a.sym === sym && (a.dir === 'up' ? price >= a.px : price <= a.px));
  if (!hit.length) return;
  state.alerts = state.alerts.filter((a) => !hit.includes(a));
  for (const a of hit) {
    const m = nm(a.sym) + (a.dir === 'up' ? ' 漲到 ' : ' 跌到 ') + fP(a.px);
    toast('價格提醒：' + m);
    feed('價格提醒', m);
    try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch (e) { S.vib = false; }
  }
  save();
  if (S.sheetKind === 'alerts') openAlerts();
}
function openAlerts() {
  const sym = state.settings.sym;
  const cur = S.prices[sym];
  const A = state.alerts.slice().sort((a, b) => (a.sym === sym ? 0 : 1) - (b.sym === sym ? 0 : 1) || a.px - b.px);
  const html = '<h2>價格提醒</h2><div class="sub">網頁開著時，價格碰到就跳出提醒並震動。最多 30 個。</div>' +
    '<div class="field"><label><span>' + esc(nm(sym)) + ' 到這個價格提醒我</span><span>現價 ' + fP(cur) + '</span></label><div class="inrow"><input class="inp" id="alertPx" type="text" inputmode="decimal" autocomplete="off" maxlength="10" placeholder="輸入價格" aria-label="提醒價格"><button class="btn solid" data-act="alertAdd">新增</button></div><div class="quick" style="margin-top:10px">' + [-0.05, -0.02, 0.02, 0.05].map((x) => '<button data-act="alertQ" data-id="' + x + '">' + (x > 0 ? '+' : '−') + Math.abs(x * 100) + '%</button>').join('') + '</div></div>' +
    (A.length ? '<div class="list">' + A.map((a) => '<div class="row"><div class="row-main"><div><b>' + esc(nm(a.sym)) + '</b><span class="tag">' + (a.dir === 'up' ? '漲到' : '跌到') + '</span><div class="sub">' + fP(a.px) + (S.prices[a.sym] > 0 ? '　差 ' + fPct(a.px / S.prices[a.sym] - 1) : '') + '</div></div><div class="right"><button class="btn sm" data-act="alertDel" data-id="' + a.id + '">刪除</button></div></div></div>').join('') + '</div>' : '<div class="empty">還沒有提醒。</div>') +
    '<div class="cta"><button class="btn quiet" data-act="x">關閉</button></div>';
  if (S.sheetKind === 'alerts') patch($('#sheetBody'), html); else openSheet('alerts', html);
}
function addAlert(px) {
  const sym = state.settings.sym;
  const cur = S.prices[sym];
  if (!(px > 0) || !isFinite(px) || px > 1e6) return toast('請輸入正確的價格');
  if (!(cur > 0)) return toast('目前沒有報價');
  const p = roundP(px);
  if (p === roundP(cur)) return toast('跟現價太近了');
  if (state.alerts.length >= 30) return toast('最多 30 個提醒，先刪掉一些');
  state.alerts.push({ id: state.nextId++, sym, px: p, dir: p > cur ? 'up' : 'down', t: now0() });
  save();
  toast(nm(sym) + (p > cur ? ' 漲到 ' : ' 跌到 ') + fP(p) + ' 時提醒你');
  openAlerts();
}
function openInd() {
  const st = state.settings;
  const tg = (k, name, desc) => '<div class="row"><button class="toggle" role="switch" aria-checked="' + !!st[k] + '" data-act="indT" data-id="' + k + '"><span>' + name + '<span class="sub" style="display:block">' + desc + '</span></span><i class="sw"></i></button></div>';
  const html = '<h2>指標</h2><div class="list">' + tg('ma', 'MA20 月線', '最近 20 根的平均價，台股最多人看的短期方向') + tg('ema', 'EMA50', '比較重視最近價格的 50 根均線，接近季線') + tg('boll', '布林通道', '20 根均線上下 2 個標準差，價格碰到邊緣代表走得比較極端') + tg('fib', '黃金比例 0.618', '用畫面上這段走勢的最高點和最低點畫回檔位置') + '</div>' +
    '<div class="field"><label><span>下方副圖</span><span>成交量一直都在</span></label>' + seg('indSub', { none: '不顯示', rsi: 'RSI', macd: 'MACD' }, st.sub) + '<div class="sub" style="margin-top:8px">RSI：70 以上偏熱、30 以下偏冷。MACD：柱子由負轉正代表動能轉強。日線和週線是還原權息後的價格，除權息不會出現假跌。</div></div><div class="cta"><button class="btn solid" data-act="x">完成</button></div>';
  if (S.sheetKind === 'ind') patch($('#sheetBody'), html); else openSheet('ind', html);
}
function calcInd(all) {
  const c = all.map((k) => k.c);
  const out = {};
  const st = state.settings;
  if (st.ema && c.length >= 50) out.ema = Team.ema(c, 50).map((v, i) => (i >= 49 ? v : null));
  if (st.boll && c.length >= 20) {
    out.bu = []; out.bl = []; out.bm = [];
    for (let i = 0; i < c.length; i++) {
      if (i < 19) { out.bu.push(null); out.bl.push(null); out.bm.push(null); continue; }
      let s = 0; for (let j = i - 19; j <= i; j++) s += c[j];
      const m = s / 20;
      let v = 0; for (let j = i - 19; j <= i; j++) v += (c[j] - m) * (c[j] - m);
      const sd = Math.sqrt(v / 20);
      out.bm.push(m); out.bu.push(m + 2 * sd); out.bl.push(m - 2 * sd);
    }
  }
  if (st.sub === 'rsi' && c.length >= 15) out.rsi = Team.rsi(c, 14);
  if (st.sub === 'macd' && c.length >= 35) {
    const a = Team.ema(c, 12), b = Team.ema(c, 26);
    const macd = c.map((_, i) => (i >= 25 ? a[i] - b[i] : null));
    const sig = new Array(25).fill(null).concat(Team.ema(macd.slice(25), 9));
    out.macd = macd.map((v, i) => (i >= 33 ? v : null));
    out.sig = sig;
    out.hist = out.macd.map((v, i) => (v != null && sig[i] != null ? v - sig[i] : null));
  }
  return out;
}
function nextStep() {
  for (const l of LESSONS) {
    if (lessonDone(l.id)) continue;
    const st = state.lessons[l.id];
    if (st && st.read && l.task && !state.flags[l.task.flag]) return { small: '第 ' + l.id + ' 關任務', text: l.task.text, short: '看任務', lesson: l.id };
    return { small: '下一步', text: '第 ' + l.id + ' 關　' + l.title, short: '第 ' + l.id + ' 關 ' + l.title, lesson: l.id };
  }
  return null;
}
