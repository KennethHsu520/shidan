(() => {
  const B = Object.assign({}, Engine);
  const R = TWR;
  const SYM = /^\d{4,6}[A-Z]?$/;
  const MODES = ['cash', 'margin', 'short'];
  const MODE_NAME = { cash: '現股', margin: '融資', short: '融券' };
  const START = 100000;
  const RANKS = [
    null,
    { n: 1, name: '新手', cap: START },
    { n: 2, name: '學徒', cap: START },
    { n: 3, name: '交易員', cap: START },
    { n: 4, name: '進階', cap: START },
    { n: 5, name: '專業', cap: START }
  ];
  const REASONS = { trend: '順著趨勢', dip: '跌深反彈', breakout: '突破關鍵價', support: '支撐或壓力', revenue: '營收或財報', chips: '法人在買', news: '看到消息', gut: '憑感覺' };
  const AMT = [0.05, 0.1, 0.2, 0.25, 0.5, 1];
  const fin = (x) => typeof x === 'number' && isFinite(x);
  const pos = (x) => fin(x) && x > 0;
  const int = (x) => Number.isInteger(x) && x > 0;
  const money = (x) => Math.round(x).toLocaleString('en-US');
  const modeOf = (o) => (MODES.includes(o.mode) ? o.mode : 'cash');
  const sideOf = (mode) => (mode === 'short' ? 'short' : 'long');
  const isLev = (p) => modeOf(p) !== 'cash';

  function newState(now) {
    const s = B.newState(now);
    s.cash = START;
    s.peak = START;
    s.eqHist = [{ t: now, e: START }];
    s.divs = [];
    s.settings = { twColors: true, ma: true, sym: '2330', interval: '1d', amtPct: 0.1, mode: 'cash', unit: 'odd', disc: 1, credit: 'tmp', gestured: false, fib: false, teamPct: 0.5, judge: 'me', statsView: 'all', ordType: 'market', slMode: 'auto', tpMode: 'r2', ema: false, boll: false, kron: false, sub: 'none', ptab: 'pos', lev: 1 };
    s.favs = ['2330', '0050'];
    s.bench = null;
    return s;
  }
  const discOf = (s) => (s && s.settings && pos(s.settings.disc) && s.settings.disc <= 1 ? s.settings.disc : 1);

  function costParts(o, disc) {
    const mode = modeOf(o);
    const value = o.qty * o.price;
    const f = R.fee(value, o.qty, disc);
    if (mode === 'margin') {
      const loan = Math.floor((value * R.FIN_RATIO) / 1000) * 1000;
      return { value, fee: f, margin: value - loan, loan, tax: 0, bfee: 0, total: value - loan + f };
    }
    if (mode === 'short') {
      const tx = R.tax(o.sym, value, false);
      const bfee = Math.floor(value * R.SHORT_FEE);
      const dep = Math.ceil((value * R.SHORT_DEP) / 100) * 100;
      return { value, fee: f, margin: dep, loan: 0, tax: tx, bfee, total: dep + f + tx + bfee };
    }
    return { value, fee: f, margin: value, loan: 0, tax: 0, bfee: 0, total: value + f };
  }
  function costOf(o, disc) {
    return costParts(o, disc).total;
  }
  function maxQty(cash, price, mode, disc, sym) {
    if (!pos(price) || !(cash > 0)) return 0;
    const m = MODES.includes(mode) ? mode : 'cash';
    if (m === 'cash') {
      let q = Math.floor(cash / (price * (1 + R.FEE)));
      while (q > 0 && costOf({ sym, mode: m, qty: q, price }, disc) > cash) q--;
      let q2 = Math.floor(q / R.LOT) * R.LOT;
      while (q2 > 0 && costOf({ sym, mode: m, qty: q2, price }, disc) > cash) q2 -= R.LOT;
      return Math.max(q, q2);
    }
    const unit = m === 'margin' ? 1 - R.FIN_RATIO + 0.01 : R.SHORT_DEP + 0.006;
    let lots = Math.floor(cash / (price * R.LOT * unit)) + 1;
    while (lots > 0 && costOf({ sym, mode: m, qty: lots * R.LOT, price }, disc) > cash) lots--;
    return lots * R.LOT;
  }

  function liqPrice(p) {
    const mode = modeOf(p);
    if (mode === 'margin') return R.roundTick((p.loan * R.CALL) / p.qty, R.isEtf(p.sym), 'up');
    if (mode === 'short') return R.roundTick((p.entry * p.qty + p.margin) / (p.qty * R.CALL), R.isEtf(p.sym), 'down');
    return 0;
  }
  function keepRatio(p, price) {
    const mode = modeOf(p);
    if (mode === 'margin') return (p.qty * price) / p.loan;
    if (mode === 'short') return (p.entry * p.qty + p.margin) / (p.qty * price);
    return null;
  }
  function posPnl(p, price) {
    return (price - p.entry) * p.qty * (p.side === 'long' ? 1 : -1) + (p.divs || 0);
  }
  function exitCost(p, price, now, disc) {
    const value = p.qty * price;
    const f = R.fee(value, p.qty, disc);
    if (p.side === 'short') return { fee: f, tax: 0 };
    const same = p.t0 != null && now != null && R.dayKey(p.t0) === R.dayKey(now) && modeOf(p) === 'cash';
    return { fee: f, tax: R.tax(p.sym, value, same) };
  }
  function carry(p, now) {
    const mode = modeOf(p);
    if (mode === 'cash' || !(now > p.t0)) return 0;
    const days = Math.max(0, Math.round((R.dayT(R.dayKey(now)) - R.dayT(R.dayKey(p.t0))) / R.DAY));
    if (mode === 'margin') return Math.floor((p.loan * R.FIN_RATE * days) / 365);
    return -Math.floor(((p.entry * p.qty + p.margin) * R.SHORT_RATE * days) / 365);
  }
  function posValue(p, price) {
    return Math.max(0, p.margin + (price - p.entry) * p.qty * (p.side === 'long' ? 1 : -1));
  }
  function equity(s, prices) {
    let e = s.cash;
    for (const o of s.orders) e += o.reserve;
    for (const p of s.positions) e += posValue(p, pos(prices[p.sym]) ? prices[p.sym] : p.last || p.entry);
    return e;
  }
  function touchDD(s, prices) {
    const e = equity(s, prices);
    if (e > s.peak) s.peak = e;
    if (s.peak > 0) s.maxDD = Math.max(s.maxDD, (s.peak - e) / s.peak);
    return e;
  }

  function checkInput(o) {
    if (typeof o.sym !== 'string' || !SYM.test(o.sym)) return '股票代號不正確';
    if (!MODES.includes(o.mode)) return '交易方式不正確';
    if (!int(o.qty)) return '股數要是大於 0 的整數';
    if (o.qty > 1e9) return '股數太大';
    if (o.mode !== 'cash' && o.qty % R.LOT !== 0) return MODE_NAME[o.mode] + '只能用整張交易（一張 1,000 股），零股不能信用交易';
    if (o.reason != null && !REASONS[o.reason]) return '理由不正確';
    return null;
  }
  function validateStops(side, ref, sl, tp, liq) {
    const long = side === 'long';
    if (sl != null) {
      if (!pos(sl)) return '停損價要是大於 0 的數字';
      if (long && sl >= ref) return '停損價要低於進場價';
      if (!long && sl <= ref) return '融券的停損價要高於進場價';
      if (liq > 0 && (long ? sl <= liq : sl >= liq)) return '停損價比斷頭價還遠，等於沒設。請設得更靠近進場價';
    }
    if (tp != null) {
      if (!pos(tp)) return '停利價要是大於 0 的數字';
      if (long && tp <= ref) return '停利價要高於進場價';
      if (!long && tp >= ref) return '融券的停利價要低於進場價';
    }
    return null;
  }
  const floorErr = (f) => '主管機關目前禁止用低於前一天收盤價放空，這檔最低只能在 ' + f + ' 元融券賣出';
  function sellable(p, now) {
    if (modeOf(p) !== 'cash' || R.dayKey(p.t0) !== R.dayKey(now)) return p.qty;
    return Math.floor(p.qty / R.LOT) * R.LOT;
  }
  function reliq(s) {
    for (const p of s.positions) p.liq = liqPrice(p);
  }
  const lack = (cost) => '可用資金不夠（含手續費需要 ' + money(cost) + ' 元）';

  function openPosition(s, o, prices) {
    const q = Object.assign({}, o, { mode: modeOf(o) });
    const err = checkInput(q);
    if (err) return { ok: false, err };
    if (!pos(q.price)) return { ok: false, err: '目前沒有報價，請稍後再試' };
    const disc = discOf(s);
    const c = costParts(q, disc);
    const side = sideOf(q.mode);
    const floor = q.mode === 'short' ? R.shortFloor(q.sym, q.ref) : 0;
    if (floor && q.price < floor - 1e-9) return { ok: false, err: floorErr(floor) };
    const probe = { sym: q.sym, mode: q.mode, qty: q.qty, entry: q.price, margin: c.margin, loan: c.loan };
    const liq = liqPrice(probe);
    const sl = q.sl == null ? null : q.sl;
    const tp = q.tp == null ? null : q.tp;
    const e2 = validateStops(side, q.price, sl, tp, liq);
    if (e2) return { ok: false, err: e2 };
    if (c.total > s.cash + 1e-6) return { ok: false, err: lack(c.total) };
    const eq0 = equity(s, prices);
    s.cash -= c.total;
    const p = {
      id: s.nextId++, sym: q.sym, side, mode: q.mode, lev: q.mode === 'margin' ? 2.5 : 1, qty: q.qty, entry: q.price, margin: c.margin, loan: c.loan,
      feeOpen: c.fee + c.tax + c.bfee, sl, tp, reason: q.reason || null, t0: q.now, eq0, sizePct: c.total / eq0,
      riskPct: sl != null ? (Math.abs(q.price - sl) * q.qty) / eq0 : null, hadSL: sl != null, liq,
      r0: sl != null ? Math.abs(q.price - sl) * q.qty : null, ctx: q.ctx || null, owner: q.owner === 'team' ? 'team' : 'me',
      afterLoss: q.owner === 'team' ? null : recentLoss(s, q.now), divs: 0, last: q.price
    };
    if (q.src) p.src = String(q.src).slice(0, 12);
    s.positions.push(p);
    if (p.owner === 'me') flagOpen(s, p);
    return { ok: true, pos: p };
  }
  function recentLoss(s, now) {
    const M = B.mine(s);
    const t = M[M.length - 1];
    if (!t || t.pnl >= 0 || now - t.t1 > 30 * 60000) return null;
    return { sizePct: t.sizePct };
  }
  function flagOpen(s, p) {
    s.flags.opened = true;
    if (p.qty < R.LOT) s.flags.odd = true;
    if (p.mode !== 'cash') s.flags.credit = true;
    if (p.sl != null) s.flags.slSet = true;
    if (p.sl != null && p.tp != null && Math.abs(p.tp - p.entry) / Math.abs(p.entry - p.sl) >= 1.5 - 1e-9) s.flags.rr = true;
    if (p.riskPct != null && p.riskPct <= 0.02 + 1e-9) s.flags.risk2 = true;
  }

  function createOrder(s, o) {
    const q = Object.assign({}, o, { mode: modeOf(o) });
    const err = checkInput(q);
    if (err) return { ok: false, err };
    if (!pos(q.cur)) return { ok: false, err: '目前沒有報價，請稍後再試' };
    const kind = q.kind === 'open' ? 'open' : 'limit';
    const side = sideOf(q.mode);
    const etf = R.isEtf(q.sym);
    const lim = pos(q.ref) ? R.limits(q.ref, q.sym) : { up: Infinity, dn: 0 };
    if (kind === 'limit') {
      if (!pos(q.limit)) return { ok: false, err: '請輸入限價' };
      if (Math.abs(R.roundTick(q.limit, etf) - q.limit) > 1e-6) return { ok: false, err: '這個價位的升降單位是 ' + R.tick(q.limit, etf) + ' 元，請改成 ' + R.roundTick(q.limit, etf) };
      if (q.limit > lim.up + 1e-9 || q.limit < lim.dn - 1e-9) return { ok: false, err: '限價超出今天的漲跌停範圍（' + lim.dn + '～' + lim.up + '）' };
      if (!q.pre && side === 'long' && q.limit >= q.cur) return { ok: false, err: '買進的限價要低於現價。想馬上成交請用市價' };
      if (!q.pre && side === 'short' && q.limit <= q.cur) return { ok: false, err: '融券賣出的限價要高於現價。想馬上成交請用市價' };
    }
    const floor = side === 'short' ? R.shortFloor(q.sym, q.ref) : 0;
    if (floor && kind === 'limit' && q.limit < floor - 1e-9) return { ok: false, err: floorErr(floor) };
    const base = kind === 'limit' ? q.limit : q.cur;
    const cap = kind === 'limit' ? q.limit : R.roundTick(q.cur * 1.03, etf, 'up');
    const sl = q.sl == null ? null : q.sl;
    const tp = q.tp == null ? null : q.tp;
    const c0 = costParts(Object.assign({}, q, { price: base }), discOf(s));
    const e2 = validateStops(side, base, sl, tp, liqPrice({ sym: q.sym, mode: q.mode, qty: q.qty, entry: base, margin: c0.margin, loan: c0.loan }));
    if (e2) return { ok: false, err: e2 };
    let cost = costOf(Object.assign({}, q, { price: cap }), discOf(s));
    if (kind === 'open' && cost > s.cash) { const c1 = costOf(Object.assign({}, q, { price: q.cur }), discOf(s)); if (c1 <= s.cash + 1e-6) cost = s.cash; }
    if (cost > s.cash + 1e-6) return { ok: false, err: lack(cost) };
    s.cash -= cost;
    const ord = {
      id: s.nextId++, kind, sym: q.sym, side, mode: q.mode, lev: q.mode === 'margin' ? 2.5 : 1, qty: q.qty, amount: q.qty * base, limit: base, sl, tp, slDist: sl != null ? Math.abs(base - sl) : null, tpDist: tp != null ? Math.abs(tp - base) : null,
      reason: q.reason || null, t: q.now, day: q.day, reserve: cost, ctx: q.ctx || null, owner: q.owner === 'team' ? 'team' : 'me'
    };
    if (q.src) ord.src = String(q.src).slice(0, 12);
    if (q.tag) ord.tag = String(q.tag).slice(0, 40);
    if (pos(q.maxPx)) ord.maxPx = q.maxPx;
    s.orders.push(ord);
    if (kind === 'limit') s.flags.limitPlaced = true;
    return { ok: true, order: ord };
  }
  function modifyOrder(s, id, limit, cur) {
    const o = s.orders.find((x) => x.id === id);
    if (!o) return { ok: false, err: '找不到這張委託' };
    if (o.kind === 'open') return { ok: false, err: '開盤市價單沒有價格可以改。要改請先取消再重下' };
    const etf = R.isEtf(o.sym);
    const px = R.roundTick(limit, etf);
    if (!pos(px) || !pos(cur)) return { ok: false, err: '價格不正確' };
    if (o.side === 'long' && px >= cur) return { ok: false, err: '買進的限價要低於現價' };
    if (o.side === 'short' && px <= cur) return { ok: false, err: '融券賣出的限價要高於現價' };
    const e2 = validateStops(o.side, px, o.sl, o.tp, 0);
    if (e2) return { ok: false, err: e2 };
    const cost = costOf({ sym: o.sym, mode: o.mode, qty: o.qty, price: px }, discOf(s));
    if (cost > s.cash + o.reserve + 1e-6) return { ok: false, err: lack(cost) };
    s.cash += o.reserve - cost;
    o.reserve = cost;
    o.limit = px;
    o.amount = o.qty * px;
    return { ok: true };
  }
  function cancelOrder(s, id) {
    const i = s.orders.findIndex((x) => x.id === id);
    if (i < 0) return { ok: false, err: '找不到這張委託' };
    s.cash += s.orders[i].reserve;
    const [o] = s.orders.splice(i, 1);
    return { ok: true, order: o };
  }
  function expireOrders(s, now) {
    const out = [];
    const se = R.session(now);
    for (const o of s.orders.slice()) {
      if (!o.day) continue;
      if (o.day < se.key || (o.day === se.key && now >= se.closeT + 5 * 60000)) { cancelOrder(s, o.id); out.push(o); }
    }
    return out;
  }

  function setStops(s, id, sl, tp, price, auto) {
    const p = s.positions.find((x) => x.id === id);
    if (!p) return { ok: false, err: '找不到這筆持股' };
    if (!pos(price)) return { ok: false, err: '目前沒有報價，請稍後再試' };
    const etf = R.isEtf(p.sym);
    const long = p.side === 'long';
    if (sl != null) {
      if (!pos(sl)) return { ok: false, err: '停損價要是大於 0 的數字' };
      sl = R.roundTick(sl, etf);
      if (long ? sl >= price : sl <= price) return { ok: false, err: long ? '停損價要低於現價，不然會馬上觸發' : '停損價要高於現價，不然會馬上觸發' };
      if (p.liq > 0 && (long ? sl <= p.liq : sl >= p.liq)) return { ok: false, err: '停損價比斷頭價還遠，等於沒設' };
    }
    if (tp != null) {
      if (!pos(tp)) return { ok: false, err: '停利價要是大於 0 的數字' };
      tp = R.roundTick(tp, etf);
      if (long ? tp <= price : tp >= price) return { ok: false, err: long ? '停利價要高於現價，不然會馬上觸發' : '停利價要低於現價，不然會馬上觸發' };
    }
    p.sl = sl;
    p.tp = tp;
    if (sl != null) {
      if (p.r0 == null) p.r0 = Math.max(1, Math.abs(p.entry - sl) * p.qty);
      if (!auto) p.hadSL = true;
      if (p.riskPct == null || !auto) p.riskPct = Math.max(0, (long ? p.entry - sl : sl - p.entry) * p.qty) / p.eq0;
    }
    if (auto) p.autoSL = sl != null;
    else if (p.owner !== 'team') flagOpen(s, p);
    return { ok: true };
  }

  function closePosition(s, id, price, now, why, prices, qtyRaw) {
    const i = s.positions.findIndex((x) => x.id === id);
    if (i < 0) return { ok: false, err: '找不到這筆持股' };
    if (!pos(price)) return { ok: false, err: '目前沒有報價，請稍後再試' };
    let p = s.positions[i];
    const part = int(qtyRaw) && qtyRaw < p.qty ? qtyRaw : 0;
    const free = sellable(p, now);
    if ((part || p.qty) > free) return { ok: false, odd: true, err: free ? '今天買的零股不能當天賣，今天最多只能賣 ' + money(free) + ' 股' : '零股不能當沖：今天買的零股，下一個交易日才能賣' };
    if (part) {
      if (p.mode !== 'cash' && part % R.LOT !== 0) return { ok: false, err: MODE_NAME[p.mode] + '只能整張出場' };
      const f = part / p.qty;
      const cut = Object.assign({}, p, { qty: part, margin: p.margin * f, loan: (p.loan || 0) * f, feeOpen: p.feeOpen * f, divs: (p.divs || 0) * f, r0: p.r0 != null ? p.r0 * f : null, sizePct: p.sizePct * f, riskPct: p.riskPct != null ? p.riskPct * f : null, id: s.nextId++ });
      p.qty -= part; p.margin -= cut.margin; p.loan = (p.loan || 0) - cut.loan; p.feeOpen -= cut.feeOpen; p.divs = (p.divs || 0) - cut.divs;
      if (p.r0 != null) p.r0 -= cut.r0;
      p.sizePct -= cut.sizePct;
      if (p.riskPct != null) p.riskPct -= cut.riskPct;
      p = cut;
    }
    const x = exitCost(p, price, now, discOf(s));
    const move = (price - p.entry) * p.qty * (p.side === 'long' ? 1 : -1);
    const interest = carry(p, now);
    let payout = p.margin + move - x.fee - x.tax - interest;
    if (payout < 0) payout = 0;
    const divs = p.divs || 0;
    const pnl = payout + divs - p.margin - p.feeOpen;
    s.cash += payout;
    if (!part) s.positions.splice(i, 1);
    const t = {
      id: p.id, sym: p.sym, side: p.side, mode: p.mode, lev: p.lev, qty: p.qty, entry: p.entry, exit: price, margin: p.margin, gross: move + divs, fees: p.feeOpen + x.fee + x.tax, funding: interest, divs, pnl,
      ret: pnl / p.eq0, pct: pnl / p.margin, t0: p.t0, t1: now, why, reason: p.reason, hadSL: p.hadSL || !!p.autoSL, r: p.r0 > 0 ? pnl / p.r0 : null, sl: p.sl, tp: p.tp, sizePct: p.sizePct, riskPct: p.riskPct, ctx: p.ctx,
      afterLoss: p.afterLoss, rank: s.rank, owner: p.owner === 'team' ? 'team' : 'me', src: p.src || null
    };
    s.trades.push(t);
    if (s.trades.length > 2000) { const cut = s.trades.length - 2000; s.trades.splice(0, cut); s.rankAt = Math.max(0, s.rankAt - cut); }
    s.flags.closed = true;
    const e = touchDD(s, Object.assign({}, prices, { [p.sym]: price }));
    s.eqHist.push({ t: now, e });
    if (s.eqHist.length > 400) s.eqHist.splice(0, s.eqHist.length - 400);
    return { ok: true, trade: t, part: !!part };
  }

  function locked(q, side) {
    if (!q || !pos(q.p) || !pos(q.ref)) return false;
    const L = R.limits(q.ref, q.sym);
    if (side === 'sell') return q.p <= L.dn + 1e-9 && q.bid != null && !(q.bid > 0);
    return q.p >= L.up - 1e-9 && q.ask != null && !(q.ask > 0);
  }
  function fillOrder(s, o, price, now, prices, events) {
    s.orders.splice(s.orders.indexOf(o), 1);
    s.cash += o.reserve;
    const long = o.side === 'long';
    const etf = R.isEtf(o.sym);
    let sl = o.sl, tp = o.tp;
    if (o.kind === 'open') {
      if (o.slDist != null) sl = R.roundTick(long ? price - o.slDist : price + o.slDist, etf);
      if (o.tpDist != null) tp = R.roundTick(long ? price + o.tpDist : price - o.tpDist, etf);
    }
    let qty = o.qty;
    const disc = discOf(s);
    if (o.mode === 'cash' && costOf({ sym: o.sym, mode: 'cash', qty, price }, disc) > s.cash) qty = Math.min(qty, maxQty(s.cash, price, 'cash', disc, o.sym));
    const r = qty > 0 ? openPosition(s, { sym: o.sym, mode: o.mode, qty, price, sl, tp, reason: o.reason, now, ctx: o.ctx, owner: o.owner, src: o.src }, prices) : { ok: false, err: '開盤價跳太高，資金不夠買 1 股' };
    if (r.ok) { r.pos.fresh = true; r.pos.fromLimit = true; if (o.tag) r.pos.tag = o.tag; events.push({ type: 'fill', pos: r.pos, order: o }); }
    else events.push({ type: 'reject', order: o, err: r.err });
  }
  function process(s, sym, c, now, prices, q, exact) {
    const events = [];
    const key = R.dayKey(now);
    for (const o of s.orders.slice()) {
      if (o.sym !== sym || (o.day && o.day !== key)) continue;
      const long = o.side === 'long';
      if (locked(q, long ? 'buy' : 'sell')) continue;
      if (o.kind === 'open') {
        const px = c.o;
        const fl = !long && q ? R.shortFloor(o.sym, q.ref) : 0;
        if (fl && px < fl - 1e-9) { cancelOrder(s, o.id); events.push({ type: 'reject', order: o, err: floorErr(fl) }); continue; }
        if (pos(o.maxPx) && (long ? px > o.maxPx : px < o.maxPx)) { cancelOrder(s, o.id); events.push({ type: 'skip', order: o, px }); continue; }
        fillOrder(s, o, px, now, prices, events);
      } else if (long ? c.l <= o.limit : c.h >= o.limit) fillOrder(s, o, long ? Math.min(o.limit, c.o) : Math.max(o.limit, c.o), now, prices, events);
    }
    for (const p of s.positions.slice()) {
      if (p.sym !== sym) continue;
      p.last = c.c;
      const long = p.side === 'long';
      if (p.exit && p.exit.day <= key && !p.fresh) {
        if (locked(q, long ? 'sell' : 'buy')) { p.stuck = true; continue; }
        const x = p.exit;
        delete p.exit;
        const r = closePosition(s, p.id, c.o, now, x.why || 'manual', prices, x.qty);
        if (r.ok) events.push({ type: 'exit', trade: r.trade, part: r.part });
        if (!r.part) continue;
      }
      if (p.fresh) { delete p.fresh; if (!exact) continue; }
      if (locked(q, long ? 'sell' : 'buy')) { p.stuck = true; continue; }
      p.stuck = false;
      const slHit = p.sl != null && (long ? c.l <= p.sl : c.h >= p.sl);
      const liqHit = p.liq > 0 && (long ? c.l <= p.liq : c.h >= p.liq);
      const tpHit = p.tp != null && (long ? c.h >= p.tp : c.l <= p.tp);
      let why = null, px = null;
      if (slHit) { why = 'sl'; px = exact ? c.c : long ? Math.min(c.o, p.sl) : Math.max(c.o, p.sl); }
      else if (liqHit) { why = 'liq'; px = exact ? c.c : long ? Math.min(c.o, p.liq) : Math.max(c.o, p.liq); }
      else if (tpHit) { why = 'tp'; px = exact ? c.c : long ? Math.max(c.o, p.tp) : Math.min(c.o, p.tp); }
      if (!why) continue;
      const free = sellable(p, now);
      if (!free) { p.odd = R.dayKey(now); continue; }
      const r = closePosition(s, p.id, px, now, why, prices, free < p.qty ? free : null);
      if (r.ok) events.push({ type: why, trade: r.trade });
    }
    return events;
  }
  function onPrice(s, sym, price, now, prices, q) {
    if (!pos(price)) return [];
    return process(s, sym, { o: price, h: price, l: price, c: price }, now, prices, q || null, true);
  }
  function onCandle(s, sym, c, prices, q) {
    if (!c || !pos(c.o) || !pos(c.l) || !pos(c.h) || !pos(c.c) || c.h < c.l) return [];
    return process(s, sym, c, c.t, prices, q || null, false);
  }
  function setExit(s, id, day, why, qty) {
    const p = s.positions.find((x) => x.id === id);
    if (!p) return { ok: false, err: '找不到這筆持股' };
    if (!day) { delete p.exit; return { ok: true }; }
    if (int(qty) && qty < p.qty && p.mode !== 'cash' && qty % R.LOT !== 0) return { ok: false, err: MODE_NAME[p.mode] + '只能整張出場' };
    p.exit = { day, why: why || 'manual', qty: int(qty) && qty < p.qty ? qty : null };
    return { ok: true, pos: p };
  }
  function corpAction(s, sym, prev, ref, now, key) {
    const ex = key || R.dayKey(now);
    if (!pos(prev) || !pos(ref)) return null;
    const d = prev - ref;
    const etf = R.isEtf(sym);
    if (Math.abs(d) < R.tick(ref, etf) * 0.99 || Math.abs(d) / prev > 0.6) return null;
    const out = { sym, d, cash: 0, n: 0 };
    for (const p of s.positions) {
      if (p.sym !== sym || R.dayKey(p.t0) >= ex || (p.ca && p.ca >= ex)) continue;
      p.ca = ex;
      const amt = d * p.qty * (p.side === 'long' ? 1 : -1);
      p.divs = (p.divs || 0) + amt;
      s.cash += amt;
      out.cash += amt;
      out.n++;
      if (p.sl != null) p.sl = R.roundTick(Math.max(0.01, p.sl - d), etf);
      if (p.tp != null) p.tp = R.roundTick(Math.max(0.01, p.tp - d), etf);
      if (p.hi != null) p.hi -= d;
    }
    if (out.n) for (const o of s.orders) if (o.sym === sym && !o.slDist) { if (o.sl != null) o.sl = R.roundTick(o.sl - d, etf); if (o.tp != null) o.tp = R.roundTick(o.tp - d, etf); }
    if (!out.n) return null;
    s.divs.push({ t: now, sym, amt: out.cash });
    if (s.divs.length > 200) s.divs.splice(0, s.divs.length - 200);
    return out;
  }

  function adjustFunds(s, amt, now, prices) {
    if (!fin(amt) || Math.round(amt) === 0) return { ok: false, err: '請輸入要加或減的金額' };
    if (Math.abs(amt) > 1e9) return { ok: false, err: '一次最多調整 1,000,000,000 元' };
    amt = Math.round(amt);
    if (amt < 0 && s.cash + amt < -1e-6) return { ok: false, err: '最多只能減少可用資金 ' + money(Math.floor(s.cash)) + ' 元；持股和委託佔用的錢要先賣出或取消' };
    if (amt > 0 && s.cash + amt > 1e10) return { ok: false, err: '資金上限是 10,000,000,000 元' };
    s.cash = Math.max(0, s.cash + amt);
    const e = equity(s, prices);
    s.peak = Math.max(1, s.peak + amt, e);
    s.flows.push({ t: now, amt });
    if (s.flows.length > 200) s.flows.splice(0, s.flows.length - 200);
    s.eqHist.push({ t: now, e });
    return { ok: true, amt, cash: s.cash, equity: e };
  }

  function warnings(s, o, prices, now) {
    const w = [];
    const eq = equity(s, prices);
    const mode = modeOf(o);
    const side = sideOf(mode);
    const c = costParts({ sym: o.sym, mode, qty: o.qty, price: o.ref }, discOf(s));
    const size = c.total / eq;
    if (mode === 'cash' && size > 0.5) w.push('這筆押了總資產的 ' + Math.round(size * 100) + '%。一次押超過一半，看錯一次就很傷。');
    if (mode === 'margin') w.push('融資是借錢買股票：股價跌約 ' + Math.round((1 - R.FIN_RATIO * R.CALL) * 100) + '% 維持率就會低於 ' + Math.round(R.CALL * 100) + '%，會被強制賣出。利息每年約 ' + (R.FIN_RATE * 100).toFixed(2) + '%。');
    if (mode === 'short') w.push('融券是先借股票賣掉：股價上漲就會賠，而且漲多少沒有上限。遇到除權息和股東會要提前回補。');
    if (o.sl == null) w.push('這筆沒有設停損。沒有停損，就沒有「最多賠多少」的上限。');
    else {
      const risk = (Math.abs(o.ref - o.sl) * o.qty) / eq;
      const lim = s.rules ? s.rules.risk : 0.02;
      if (risk > lim + 1e-9) w.push('停損觸發時會賠掉總資產的 ' + (risk * 100).toFixed(1) + '%，超過' + (s.rules ? '你自己訂的' : '建議的') + ' ' + (lim * 100).toFixed(0) + '%。');
    }
    if (mode === 'cash' && o.qty < R.LOT && c.fee / c.value > 0.003) w.push('金額太小，手續費佔了 ' + ((c.fee / c.value) * 100).toFixed(1) + '%，不划算。');
    if (R.isLevEtf(o.sym)) w.push(R.name(o.sym) + ' 是槓桿或反向 ETF，每天重新計算，盤整時會慢慢耗損，不適合長抱。');
    if (o.dayChg != null && side === 'long' && o.dayChg > 0.05) w.push('今天已經漲了 ' + (o.dayChg * 100).toFixed(1) + '%，現在買可能是追高。');
    if (o.dayChg != null && side === 'short' && o.dayChg < -0.05) w.push('今天已經跌了 ' + (-o.dayChg * 100).toFixed(1) + '%，現在放空可能是追空。');
    const M = B.mine(s);
    const last = M[M.length - 1];
    if (last && last.pnl < 0 && now - last.t1 < 30 * 60000) w.push('你 30 分鐘內才剛賠一筆。先確認這筆不是為了把錢贏回來。');
    return w;
  }
  function review(t) {
    const L0 = [];
    const c = t.ctx;
    const long = t.side === 'long';
    const win = t.pnl > 0;
    if (!t.reason) L0.push('選一個進場理由，檢討會更具體。');
    else if (t.reason === 'trend' && c && c.above != null) { const ok = long ? c.above : !c.above; L0.push(ok ? '進場時股價在 20 日均線' + (long ? '上方' : '下方') + '，方向和「順著趨勢」一致。' : '你選了「順著趨勢」，但進場時股價在 20 日均線' + (long ? '下方' : '上方') + '，這其實是逆勢。'); }
    else if (t.reason === 'dip') L0.push(c && c.chg != null && c.chg <= -0.05 ? '進場前 20 天確實跌了 ' + (-c.chg * 100).toFixed(1) + '%。但跌深不代表會馬上反彈，台股歷史上跌深的股票接下來常常繼續弱。' : '進場前並沒有真的跌深，比較像是覺得便宜就買。');
    else if (t.reason === 'breakout') L0.push(c && c.volR != null ? '突破時成交量是平均的 ' + c.volR.toFixed(1) + ' 倍，' + (c.volR >= 1.5 ? '有量的突破比較可信。' : '沒有量的突破很容易是假突破。') : '突破要看成交量有沒有放大。');
    else if (t.reason === 'support') L0.push('你的理由是支撐或壓力。' + (t.hadSL ? '停損放在關鍵價的另一邊，是正確的做法。' : '這種單最需要停損：關鍵價被穿過，理由就不成立了。'));
    else if (t.reason === 'revenue') L0.push('營收公布後，價格通常隔天開盤就反應了。要賺的是後面幾週的延續，不是當天。');
    else if (t.reason === 'chips') L0.push('法人買超是收盤後才公布，你看到時已經是昨天的事。研究顯示投信買超要抱 6～15 天才蓋得過成本。');
    else if (t.reason === 'news') L0.push('你是看到消息才下單。消息傳到你這裡時，價格通常已經反應過了。');
    else if (t.reason === 'gut') L0.push('這筆是憑感覺下的。憑感覺的單沒辦法檢討，賺了也沒辦法重複。');
    if (t.why === 'sl') L0.push(win ? '停損價已經移到獲利區，被掃到也還是賺。' : '停損把這筆虧損擋在計畫之內。賠錢，但做法正確。');
    else if (t.why === 'tp') L0.push('照計畫在停利價出場。');
    else if (t.why === 'liq') L0.push('維持率不夠，被強制平倉。信用交易一定要在斷頭之前自己先停損。');
    else if (!win && !t.hadSL) L0.push('這筆沒有停損，賠多少全看你什麼時候受不了。');
    else if (win && t.tp != null) L0.push('還沒到停利價你就手動出場了。如果常常這樣，會變成賺少賠多。');
    if (t.sizePct > 0.5) L0.push('這筆押了總資產的 ' + Math.round(t.sizePct * 100) + '%，太重了。');
    if (t.riskPct != null && t.riskPct > 0.03) L0.push('這筆等於拿總資產的 ' + (t.riskPct * 100).toFixed(1) + '% 去賭，建議壓在 2% 以內。');
    if (t.afterLoss && t.sizePct > t.afterLoss.sizePct * 1.3) L0.push('這筆是在賠錢後半小時內加碼下的，很像想把錢贏回來。');
    if (t.why !== 'liq' && Math.abs(t.gross) < t.fees) L0.push('價差是 ' + money(t.gross) + ' 元，手續費加稅就花了 ' + money(t.fees) + ' 元。進出太快，光成本就會吃掉獲利。');
    if (R.dayKey(t.t0) === R.dayKey(t.t1) && t.why === 'manual') L0.push('這筆當天進出。當沖要連成本一起贏，長期平均是賠錢的。');
    return L0;
  }

  function setReason(s, id, reason) {
    if (!REASONS[reason]) return { ok: false, err: '理由不正確' };
    const t = s.trades.find((x) => x.id === id);
    if (!t) return { ok: false, err: '找不到這筆交易' };
    t.reason = reason;
    if (reason === 'trend' && t.ctx && t.ctx.above != null && (t.side === 'long') === !!t.ctx.above) s.flags.trendTrade = true;
    return { ok: true };
  }

  function sanitize(raw, now) {
    const base = newState(now);
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return base;
    const x = Object.assign({}, raw, { positions: [], orders: [], trades: [], favs: [], alerts: [], coinCache: null, settings: {}, lastPrices: {} });
    const s = Object.assign(B.sanitize(x, now), {});
    const num = (v, d) => (fin(v) ? v : d);
    s.cash = Math.max(0, num(raw.cash, START));
    s.peak = Math.max(1, num(raw.peak, s.cash));
    const okMode = (o) => MODES.includes(o.mode) && o.side === sideOf(o.mode) && SYM.test(o.sym);
    s.positions = (Array.isArray(raw.positions) ? raw.positions : []).filter((p) => p && okMode(p) && int(p.qty) && pos(p.entry) && pos(p.margin) && pos(p.eq0) && fin(p.t0) && Number.isInteger(p.id));
    for (const p of s.positions) { p.owner = p.owner === 'team' ? 'team' : 'me'; p.divs = num(p.divs, 0); p.loan = num(p.loan, 0); p.liq = num(p.liq, 0); p.feeOpen = num(p.feeOpen, 0); if (p.exit && !/^\d{4}-\d{2}-\d{2}$/.test(p.exit.day)) delete p.exit; }
    s.orders = (Array.isArray(raw.orders) ? raw.orders : []).filter((o) => o && okMode(o) && int(o.qty) && pos(o.limit) && pos(o.reserve) && Number.isInteger(o.id));
    for (const o of s.orders) { o.owner = o.owner === 'team' ? 'team' : 'me'; o.kind = o.kind === 'open' ? 'open' : 'limit'; }
    s.trades = (Array.isArray(raw.trades) ? raw.trades : []).filter((t) => t && SYM.test(t.sym) && fin(t.pnl) && fin(t.ret) && fin(t.t0) && fin(t.t1)).slice(-2000);
    for (const t of s.trades) t.owner = t.owner === 'team' ? 'team' : 'me';
    s.nextId = Number.isInteger(raw.nextId) && raw.nextId > 0 ? raw.nextId : 1;
    for (const p of s.positions.concat(s.orders)) if (p.id >= s.nextId) s.nextId = p.id + 1;
    s.divs = Array.isArray(raw.divs) ? raw.divs.filter((d) => d && fin(d.t) && fin(d.amt) && SYM.test(d.sym)).slice(-200) : [];
    s.caught = fin(raw.caught) ? raw.caught : 0;
    s.bench = raw.bench && fin(raw.bench.t) && pos(raw.bench.px) ? { t: raw.bench.t, px: raw.bench.px } : null;
    if (raw.lastPrices && typeof raw.lastPrices === 'object') for (const k of Object.keys(raw.lastPrices).slice(0, 200)) if (SYM.test(k) && pos(raw.lastPrices[k])) s.lastPrices[k] = raw.lastPrices[k];
    const st = raw.settings || {};
    const D = base.settings;
    const pick = (v, list, d) => (list.includes(v) ? v : d);
    s.settings = {
      twColors: st.twColors !== false, ma: st.ma !== false, sym: typeof st.sym === 'string' && SYM.test(st.sym) ? st.sym : D.sym, interval: pick(st.interval, ['1m', '5m', '15m', '1d', '1w', '1M'], '1d'),
      amtPct: pick(st.amtPct, AMT, D.amtPct), mode: pick(st.mode, MODES, 'cash'), unit: pick(st.unit, ['lot', 'odd'], 'odd'), disc: pick(st.disc, [1, 0.6, 0.5, 0.28], 1), credit: pick(st.credit, ['tmp', 'std'], 'tmp'), gestured: !!st.gestured, fib: !!st.fib,
      teamPct: pick(st.teamPct, [0, 0.25, 0.5, 0.75, 1], 0.5), judge: st.judge === 'team' ? 'team' : 'me', statsView: pick(st.statsView, ['all', 'me', 'team'], 'all'), ordType: pick(st.ordType, ['market', 'limit'], 'market'),
      slMode: pick(st.slMode, ['auto', 'p1', 'p2', 'p3', 'off'], 'auto'), tpMode: pick(st.tpMode, ['r15', 'r2', 'r3', 'off'], 'r2'), ema: !!st.ema, boll: !!st.boll, kron: false, sub: pick(st.sub, ['none', 'rsi', 'macd'], 'none'),
      ptab: pick(st.ptab, ['pos', 'ord', 'book', 'hist', ''], 'pos'), lev: 1
    };
    s.favs = Array.isArray(raw.favs) ? Array.from(new Set(raw.favs.filter((v) => typeof v === 'string' && SYM.test(v)))).slice(0, 60) : base.favs;
    s.alerts = Array.isArray(raw.alerts) ? raw.alerts.filter((a) => a && Number.isInteger(a.id) && SYM.test(a.sym) && pos(a.px) && (a.dir === 'up' || a.dir === 'down') && fin(a.t)).slice(0, 30).map((a) => ({ id: a.id, sym: a.sym, px: a.px, dir: a.dir, t: a.t })) : [];
    for (const a of s.alerts) if (a.id >= s.nextId) s.nextId = a.id + 1;
    return s;
  }

  function weaknesses(s) {
    const T = s.trades.map((t) => (t.ctx && t.ctx.chg != null ? Object.assign({}, t, { ctx: Object.assign({}, t.ctx, { chg: (t.ctx.d1 || 0) * 0.375 }) }) : t));
    return B.weaknesses(Object.assign({}, s, { trades: T })).map((w) => (w.key === 'revenge' ? Object.assign({}, w, { detail: w.detail.replace('5 分鐘內', '30 分鐘內') }) : w));
  }

  Object.assign(Engine, {
    SYM, MODES, MODE_NAME, START, RANKS, REASONS, AMT, MAX_LEV: 2.5, newState, discOf, costParts, costOf, maxQty, liqPrice, keepRatio, posPnl, exitCost, carry, posValue, equity, touchDD, isLev, openPosition, createOrder, modifyOrder, cancelOrder, expireOrders, setStops,
    closePosition, sellable, reliq, locked, onPrice, onCandle, corpAction, setExit, adjustFunds, warnings, review, weaknesses, setReason, sanitize, money, sideOf
  });
  Object.defineProperty(Engine, 'ALL', { get: () => R.LIST, configurable: true });
})();
