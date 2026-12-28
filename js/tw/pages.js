const VIEWS = ['home', 'trade', 'team', 'research', 'account'];
const SUBS = {
  team: [['office', '辦公室'], ['perf', '績效'], ['risk', '風控'], ['decide', '決策']],
  research: [['market', '市場'], ['sectors', '產業'], ['stock', '個股'], ['news', '行事曆']],
  account: [['assets', '資產'], ['perf', '成績'], ['learn', '學習'], ['settings', '設定']]
};
const VIEW_ALIAS = { learn: ['account', 'learn'], stats: ['account', 'perf'] };
function subOf(v) {
  const L0 = SUBS[v];
  if (!L0) return null;
  if (!L0.some((x) => x[0] === S.sub[v])) S.sub[v] = L0[0][0];
  return S.sub[v];
}
function parseRoute(h) {
  const [v0, s0] = String(h || '').replace(/^#/, '').split('/');
  let v = v0, s = s0;
  if (VIEW_ALIAS[v]) { s = s || VIEW_ALIAS[v][1]; v = VIEW_ALIAS[v][0]; }
  if (!VIEWS.includes(v)) return { v: 'home', s: null };
  return { v, s: SUBS[v] && SUBS[v].some((x) => x[0] === s) ? s : null };
}
function routeHash() { const s = subOf(S.view); return '#' + S.view + (s ? '/' + s : ''); }
function subNav(v) {
  const cur = subOf(v);
  return '<nav class="subnav" aria-label="子分頁">' + SUBS[v].map(([k, l]) => '<button data-act="sub" data-id="' + k + '" class="' + (k === cur ? 'on' : '') + '"' + (k === cur ? ' aria-current="page"' : '') + '>' + l + '</button>').join('') + '</nav>';
}
function render() {
  const v = $('#view');
  const top = v.scrollTop;
  v.classList.toggle('fixed', S.view === 'trade');
  v.innerHTML = viewHTML();
  v.scrollTop = S.view === 'trade' ? 0 : top;
  $$('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.v === S.view));
  hdrEq();
  document.documentElement.dataset.tw = state.settings.twColors ? '1' : '0';
  document.documentElement.classList.toggle('wide', !!WIDE.matches);
  setMode(S.mode, S.stale);
  if (S.view === 'trade') { bindChart(); renderBar(); tickUI(); drawChart(); }
  drawLines();
}
function viewHTML() {
  return S.view === 'home' ? viewHome() : S.view === 'trade' ? viewTrade() : S.view === 'team' ? viewTeam() : S.view === 'research' ? viewResearch() : viewAccount();
}
function softRender() {
  if (S.view === 'trade' || S.lesson) return;
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'SELECT') && $('#view').contains(a)) return;
  const h = viewHTML();
  if (S.lastHTML === h) return;
  S.lastHTML = h;
  patch($('#view'), h);
  drawLines();
}
function go(view, sub) {
  const r = parseRoute('#' + String(view || '') + (sub ? '/' + sub : ''));
  S.view = r.v;
  if (r.s) S.sub[r.v] = r.s;
  S.cross = null;
  render();
  $('#view').scrollTop = 0;
  try { const h = routeHash(); if (location.hash !== h) history.replaceState(null, '', h); } catch (e) { return; }
}

function regimeTxt() {
  const r = BR.rg;
  return r ? r.name : DT.busy ? '讀取中' : '—';
}
function nextEvents(n) {
  const k = R.dayKey(now0());
  return R.CALENDAR.filter((e) => e.d >= k).slice(0, n || 3);
}
function homeVerdict() {
  const se = sess();
  const g = guard();
  const why = [];
  if (!BR.rg) return { lvl: 'wait', title: DT.busy ? '正在讀歷史資料' : S.mode === 'connecting' ? '正在連上行情' : '還沒有歷史資料', why: [DT.of ? '第一次打開要下載 5 年的股價、營收和法人資料，約 30 秒。目前 ' + DT.done + ' / ' + DT.of + '。之後每天只補當天的。' : '資料來源暫時連不上，會自動重試。'].concat(DT.wait > Date.now() ? ['免費額度每小時有上限，' + fHM(DT.wait) + ' 會自動繼續，可以先關掉頁面。'] : []) };
  const rg = BR.rg;
  why.push('大盤' + rg.name + '：' + rg.L.filter((l) => l.v).map((l) => (l.k === '季線方向' ? '季線' + (l.v > 0 ? '往上' : '往下') : l.k === '市場寬度' ? Math.round(l.d * 100) + '% 的股票在季線上' : (l.v > 0 ? '站上' : '跌破') + l.k)).join('、'));
  const P = TS.plan;
  const buys = P ? P.list.filter((x) => x.qty) : [];
  if (S.mode === 'sim') why.push('目前是練習行情，不是真實價格');
  if (g.block) return { lvl: 'care', title: '今天先休息', why: [g.block].concat(why) };
  if (g.notes.length) why.push('風控長：' + g.notes.join('、'));
  const ev = nextEvents(1)[0];
  if (ev && ev.d <= R.nextDay(R.dayKey(now0()))) why.push(fDay(ev.d) + ' ' + ev.name);
  const hold = holdLeft();
  if (hold.length) why.push('團隊' + (sess().live ? '今天' : '下次開盤') + '要買長線部位（照月份買，不猜短期漲跌）：' + hold.map((o) => nm(o.sym)).join('、'));
  if (P && P.on) why.push(buys.length ? '短線找到 ' + P.found + ' 個機會，' + buys.length + ' 個划算：' + buys.map((x) => nm(x.sym)).join('、') : P.found ? '短線找到 ' + P.found + ' 個機會，扣掉成本後都不划算' : '今天沒有短線訊號');
  if (rg.st === 'bear') return { lvl: 'care', title: '大盤偏弱，短線少做', why };
  if (buys.length || hold.length) return { lvl: 'go', title: '可以照計畫買', why };
  if (se.ph === 'holiday' && S.mode !== 'sim') return { lvl: 'rest', title: '今天休市', why: ['下一個交易日是 ' + fDayW(se.next)].concat(why) };
  return { lvl: 'wait', title: '沒有好機會，不用勉強', why };
}
function holdLeft() {
  return state.orders.filter((o) => o.owner === 'team' && HELD[o.src]);
}
function planLeft() {
  const P = TS.plan;
  return P ? P.list.filter((x) => x.qty && x.oid && state.orders.some((o) => o.id === x.oid)) : [];
}
function planRows(n) {
  const H = holdLeft().map((o) => '<div class="row"><button class="row-main linkrow" data-act="sym" data-id="' + esc(o.sym) + '"><div><b>' + esc(nm(o.sym)) + '</b><span class="tag">' + esc(typeName(o.src)) + '</span><div class="sub">' + fLot(o.qty) + '　高於 ' + fP(o.maxPx) + ' 不追</div></div><div class="right"><b>' + fU(o.qty * lastPx(o.sym)) + '</b><div class="sub">約幾元</div></div></button></div>');
  const L0 = planLeft();
  return H.concat(L0.map((x) => '<div class="row"><button class="row-main linkrow" data-act="sym" data-id="' + esc(x.sym) + '"><div><b>' + esc(nm(x.sym)) + '</b><span class="tag">' + esc(typeName(x.type)) + '</span><div class="sub">' + fLot(x.qty) + '　停損 ' + fP(x.sl) + '　高於 ' + fP(x.maxPx) + ' 不追</div></div><div class="right"><b>' + TB.fmtR(x.est) + '</b><div class="sub">歷史平均</div></div></button></div>')).slice(0, n || 6).join('');
}
function holdRows(n) {
  return teamPos().slice(0, n || 6).map((p) => {
    const v = unreal(p);
    return '<div class="row"><button class="row-main linkrow" data-act="sym" data-id="' + esc(p.sym) + '"><div><b>' + esc(nm(p.sym)) + '</b><span class="tag">' + esc(typeName(p.src)) + '</span><div class="sub">' + fLot(p.qty) + '　成本 ' + fP(p.entry) + (p.sl != null ? '　停損 ' + fP(p.sl) : p.src === 'mom' ? '　每月檢查' : '　長抱') + '</div></div><div class="right"><b class="' + cls(v) + '">' + fS(v) + '</b><div class="sub">' + fPct(v / p.margin) + '</div></div></button></div>';
  }).join('');
}
function viewHome() {
  const now = now0();
  const v = homeVerdict();
  const key = R.dayKey(now);
  const se = sess();
  const on = teamOn();
  const eq = E.equity(state, S.prices);
  const g = guard();
  const tw = state.trades.filter((t) => t.owner === 'team');
  const un = teamPos().reduce((a, p) => a + unreal(p), 0);
  const mine = state.trades.filter((t) => t.owner !== 'team' && R.dayKey(t.t1) === key).reduce((a, t) => a + t.pnl, 0);
  const wk = TS.weeks[0];
  const hr = holdRows(12), pr = planRows(12);
  const ev = nextEvents(3);
  const ex = DT.ex.filter((x) => x.d >= key && state.positions.some((p) => p.sym === x.sym)).slice(0, 2);
  return '<div class="home">' +
    '<section class="today"><h3>' + (se.live ? '今天該不該買' : '下一個交易日的計畫') + '　' + fDayW(key) + '</h3><div class="verdict v-' + v.lvl + '">' + esc(v.title) + '</div>' + (v.why.length ? '<ul class="why">' + v.why.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') + '</section>' +
    '<section><h3>市場狀態</h3><div class="list">' + row('加權指數', S.ix > 0 ? S.ix.toLocaleString('en-US', { maximumFractionDigits: 0 }) + (S.ixc != null ? '　<span class="' + cls(S.ixc) + '">' + fPct(S.ixc) + '</span>' : '') : '—') + (DT.tx ? row('台指期', DT.tx.p.toLocaleString('en-US') + (DT.tx.chg != null ? '　<span class="' + cls(DT.tx.chg) + '">' + fPct(DT.tx.chg) + '</span>' : '')) : '') + row('大盤體質', esc(regimeTxt())) + row('交易時間', S.mode === 'sim' ? '練習行情隨時可以下單' : esc(R.phaseText(now))) + ev.map((e) => row(fDayW(e.d), esc(e.name))).join('') + ex.map((x) => row(fDayW(x.d), esc(nm(x.sym)) + ' 除權息')).join('') + '</div></section>' +
    '<section><h3>團隊</h3><div class="acc"><div><label>累計賺賠</label><b class="' + cls(g.pnl) + '">' + fS(g.pnl) + '</b><small>未實現 ' + fS(un) + '</small></div><div><label>手上的股票</label><b>' + teamPos().length + '</b><small>結束過 ' + tw.length + ' 筆</small></div><div><label>這週</label><b class="' + cls(g.wkAll) + '">' + (TS.nav.length ? fPct(g.wkAll) : '—') + '</b><small>佔團隊額度</small></div></div>' +
    (pr ? '<h4 class="rh">' + fDayW(TS.plan.day) + ' 開盤要買</h4><div class="list">' + pr + '</div>' : '') + (hr ? '<h4 class="rh">手上</h4><div class="list">' + hr + '</div>' : '') +
    '<div class="cta">' + (on ? '<button class="btn" data-act="hpause">暫停團隊</button><button class="btn solid" data-act="go" data-id="team">看團隊在做什麼</button>' : '<button class="btn solid" data-act="hgive">交給團隊</button>') + '</div>' +
    '<p class="say">' + (on ? '團隊用總資產的 ' + Math.round(state.settings.teamPct * 100) + '%（' + fU(eq * state.settings.teamPct) + ' 元）交易：四成長抱 0050、四成抱漲勢最強的 5 檔、兩成做短線。每天收盤後做功課，隔天開盤買。' : '按「交給團隊」後，團隊每天收盤後做功課、隔天開盤自動買賣，成績一律跟 0050 比。') + '</p></section>' +
    (wk ? '<section><h3>上週週報</h3><div class="list">' + row('結束', wk.n ? wk.n + ' 筆　勝率 ' + Math.round((wk.win / wk.n) * 100) + '%' : '沒有結束的單') + (wk.nav != null ? row('團隊', '<b class="' + cls(wk.nav) + '">' + fPct(wk.nav) + '</b>') : '') + (wk.bench != null ? row('同期 0050', '<span class="' + cls(wk.bench) + '">' + fPct(wk.bench) + '</span>') : '') + '</div></section>' : '') +
    '<section class="hnotes"><h3 class="hrow">通知<button class="lnk" data-act="notes">全部</button></h3>' + noteRows(notes().slice(0, 5)) + '</section>' +
    '<section class="hacct"><h3>我的帳戶</h3><div class="list">' + row('總資產', fU(eq) + ' 元') + row('今天自己的單', '<span class="' + cls(mine) + '">' + fS(mine) + ' 元</span>') + '</div><div class="cta"><button class="btn" data-act="go" data-id="trade">自己下單<small>看 K 線、五檔、法人和營收</small></button></div></section>' +
    '</div>';
}

const NOTE_WHO = ['週報', '策略評審', '價格提醒', '雲端團隊', '團隊大腦', '風控長', '資料查核員', '市場總監'];
function notes() {
  const F = TS.feed.filter((x) => NOTE_WHO.includes(x.who) && !/停損移到/.test(x.text));
  const out = F.slice(-40).reverse().map((x) => ({ t: x.t, who: x.who, text: x.text }));
  const now = now0();
  if (DT.keyErr) out.unshift({ t: now, who: '即時行情', text: DT.keyErr + '，請到 帳戶 → 設定 重新貼上', ev: true });
  const k = R.dayKey(now), n = R.nextDay(k);
  for (const e of R.CALENDAR.filter((x) => x.d === k || x.d === n).slice(0, 3)) out.unshift({ t: now, who: fDay(e.d), text: e.name, ev: true });
  for (const x of DT.ex.filter((y) => (y.d === k || y.d === n) && state.positions.some((p) => p.sym === y.sym))) out.unshift({ t: now, who: fDay(x.d), text: nm(x.sym) + ' 除權息，股利會自動入帳', ev: true });
  for (const x of R.SPLITS) if (state.positions.some((p) => p.sym === x.sym) && k >= R.addDays(x.from, -20) && k <= x.to) out.unshift({ t: now, who: nm(x.sym), text: x.note, ev: true });
  return out;
}
function noteSeen() { try { return Number(localStorage.getItem(NKEY)) || 0; } catch (e) { return 0; } }
function noteUnread() { const s = noteSeen(); return notes().filter((x) => !x.ev && x.t > s).length; }
function noteBtnUpdate() {
  const b = $('#noteBtn');
  if (!b) return;
  const n = noteUnread();
  const h = n ? '<i>' + (n > 99 ? '99+' : n) + '</i>' : '';
  if (b.dataset.h !== h || !b.firstChild) { b.dataset.h = h; b.innerHTML = ICON.bell + h; b.setAttribute('aria-label', n ? '通知，' + n + ' 則未讀' : '通知'); b.classList.toggle('on', !!n); }
}
function fWhen(t) { return R.dayKey(t) === R.dayKey(now0()) ? fHM(t) : fMD(t); }
function noteRows(list) {
  const s = noteSeen();
  return list.length ? '<ol class="stream notes">' + list.map((x) => '<li class="' + (!x.ev && x.t > s ? 'new' : '') + '"><time>' + (x.ev ? '注意' : fWhen(x.t)) + '</time><b>' + esc(x.who) + '</b><span>' + esc(x.text) + '</span></li>').join('') + '</ol>' : '<div class="empty">目前沒有通知。每日計畫、週報、風控、除權息和價格提醒都會出現在這裡。</div>';
}
function openNotes() {
  openSheet('notes', '<h2>通知</h2><p class="sub">每日計畫、週報、策略變動、風控、除權息、價格提醒和這兩天的大事。</p>' + noteRows(notes()) + '<div class="cta"><button class="btn quiet" data-act="x">關閉</button><button class="btn solid" data-act="nread">全部標為已讀</button></div>');
}

function showReview(t, fresh) {
  S.reviewId = t.id;
  S.reviewFresh = fresh;
  const lines = E.review(t);
  const pick = !t.reason;
  const dur = Math.max(0, R.tradingDaysBetween(R.dayKey(t.t0), R.dayKey(t.t1)));
  openSheet('review',
    '<div class="sub">' + esc(t.sym) + ' ' + esc(nm(t.sym)) + '　' + (t.side === 'short' ? '融券放空' : modeTxt(t.mode)) + ' ' + fLot(t.qty) + '　' + WHY[t.why] + '　' + fT(t.t1) + '</div><h2>' + (t.pnl >= 0 ? '這筆賺了 ' : '這筆賠了 ') + '<span class="' + cls(t.pnl) + '">' + fU(Math.abs(t.pnl)) + '</span> 元' + (t.r != null ? '<span class="rtag ' + cls(t.r) + '">' + fR(t.r) + '</span>' : '') + '</h2>' +
    (pick ? '<div class="field"><label><span>這筆你為什麼進場？</span><span>選了才會檢討</span></label><div class="quick">' + Object.keys(E.REASONS).map((k) => '<button data-act="reason" data-id="' + k + '">' + E.REASONS[k] + '</button>').join('') + '</div></div>' : '') +
    '<div class="calc"><div><span>進場 → 出場</span><b>' + fP(t.entry) + ' → ' + fP(t.exit) + '</b></div><div><span>投入金額的報酬</span><b class="' + cls(t.pct) + '">' + fPct(t.pct) + '</b></div><div><span>佔當時總資產</span><b class="' + cls(t.ret) + '">' + fPct(t.ret) + '</b></div><div><span>手續費和稅' + (t.funding ? '＋利息' : '') + '</span><b>' + fU(t.fees + t.funding) + ' 元</b></div>' + (t.divs ? '<div><span>股利</span><b>' + fS(t.divs) + ' 元</b></div>' : '') + '<div><span>持有</span><b>' + (dur ? dur + ' 個交易日' : '當天') + '</b></div>' + (t.reason ? '<div><span>進場理由</span><b>' + E.REASONS[t.reason] + '</b></div>' : '') + '</div>' +
    (lines.length && !pick ? '<h3 style="margin-top:22px">檢討</h3><div class="lines" style="margin-top:0">' + lines.map((l) => '<p>' + esc(l) + '</p>').join('') + '</div>' : '') +
    '<div class="cta"><button class="btn ' + (pick ? 'quiet' : 'solid') + '" data-act="x">' + (pick ? '先不選' : fresh ? '知道了' : '關閉') + '</button></div>');
}

function holdInfo(s) {
  const P = state.positions.filter((p) => p.sym === s);
  const O = state.orders.filter((o) => o.sym === s);
  if (!P.length && !O.length) return '';
  const parts = [];
  if (P.length) {
    const pnl = P.reduce((a, p) => a + unreal(p), 0);
    const qty = P.reduce((a, p) => a + p.qty, 0);
    parts.push((P.some((p) => p.owner === 'team') ? '<span class="who">團隊</span>' : '') + fLot(qty) + '　<b class="' + cls(pnl) + '">' + fS(pnl) + '</b>');
  }
  if (O.length) parts.push('委託 ' + O.length + ' 張');
  return '<span class="hold">' + parts.join('　') + '</span>';
}
const CACHE = { key: '', t: 0, html: '' };
const coinQ = () => (typeof S.coinQ === 'string' ? S.coinQ : '');
const SECF = () => S.secF || 'all';
function coinRows() {
  const held = Array.from(new Set(state.positions.map((p) => p.sym).concat(state.orders.map((o) => o.sym))));
  const q = coinQ();
  const f = SECF();
  const key = q + '|' + f + '|' + state.settings.sym + '|' + held.join(',') + '|' + state.favs.join(',');
  const now = Date.now();
  if (CACHE.key === key && now - CACHE.t < 1000) return CACHE.html;
  const list = Array.from(new Set(held.concat(state.favs, R.LIST)));
  const uq = q.toUpperCase();
  let shown = q ? list.filter((s) => s.startsWith(uq) || nm(s).toUpperCase().includes(uq)) : list;
  if (f !== 'all') shown = shown.filter((s) => R.sector(s) === f);
  CACHE.key = key; CACHE.t = now;
  CACHE.html = shown.length ? shown.map((s) => {
    const h = holdInfo(s);
    return '<button class="row coin' + (s === state.settings.sym ? ' on' : '') + (h ? ' held' : '') + '" data-act="sym" data-id="' + esc(s) + '"><span class="rk">' + esc(s) + '</span><span class="nm"><b>' + esc(nm(s)) + (isFav(s) ? '<i class="fv">' + ICON.star + '</i>' : '') + '</b><small>' + esc(R.SECTORS[R.sector(s)] || '') + (DT.warn && DT.warn[s] ? '　' + esc(DT.warn[s]) : '') + '</small>' + h + '</span><span class="pr"><b class="' + cls(S.chg[s] || 0) + '">' + fP(S.prices[s]) + '</b><small class="' + cls(S.chg[s] || 0) + '">' + (S.chg[s] != null ? fPct(S.chg[s]) : '') + '</small></span></button>';
  }).join('') : '<div class="empty">找不到「' + esc(q) + '」。目前收錄台灣 50 成分股、候補股和熱門 ETF，共 ' + R.LIST.length + ' 檔。</div>';
  return CACHE.html;
}
const coinSearch = (id) => '<div class="coinq"><input id="' + id + '" type="search" inputmode="search" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="12" placeholder="搜尋代號或名稱，例如 2330、台積電" value="' + esc(coinQ()) + '" aria-label="搜尋股票"></div>';
function coinsHead() {
  const held = new Set(state.positions.map((p) => p.sym));
  const pnl = state.positions.reduce((a, p) => a + unreal(p), 0);
  const secs = ['all'].concat(Object.keys(R.SECTORS).filter((k) => R.LIST.some((s) => R.sector(s) === k)));
  return (held.size || state.orders.length ? '<div class="hold-sum">持股 <b>' + held.size + '</b> 檔' + (state.orders.length ? '　委託 <b>' + state.orders.length + '</b> 張' : '') + (held.size ? '　未實現 <b class="' + cls(pnl) + '">' + fS(pnl) + '</b>' : '') + '</div>' : '') +
    '<div class="quick secf">' + secs.map((k) => '<button data-act="secf" data-id="' + k + '" class="' + (SECF() === k ? 'on' : '') + '">' + (k === 'all' ? '全部' : esc(R.SECTORS[k])) + '</button>').join('') + '</div>';
}
function renderCoins(soft) {
  if (soft) { const el = $('.coins-list'), h = coinRows(); if (el && el.__h !== h) { patch(el, h); el.__h = h; } patch($('#coinsHead'), coinsHead()); return; }
  openSheet('coins', '<h2>選擇股票</h2><div class="sub">台灣 50 成分股、候補股和熱門 ETF，共 ' + R.LIST.length + ' 檔</div>' + coinSearch('coinQ') + '<div id="coinsHead">' + coinsHead() + '</div><div class="list coins-list">' + coinRows() + '</div><div class="cta"><button class="btn quiet" data-act="x">關閉</button></div>');
}
function switchSym(sym) {
  if (!E.SYM.test(sym) || !(R.has(sym) || S.prices[sym] > 0)) return;
  state.settings.sym = sym;
  S.off = 0; S.cross = null; S.drag = null; S.candles = []; S.limitPx = null; S.qty = null; S.coinQ = '';
  save();
  if (typeof fgSync === 'function') fgSync();
  if (S.sheetKind) { S.sheetKind = null; $('#sheet').hidden = true; }
  go('trade');
  loadChart();
  S.qLast = 0;
}

function fundsLine() {
  return '<div class="fline"><div><span>總資產</span><b>' + fU(E.equity(state, S.prices)) + '</b></div><div><span>可用</span><b>' + fU(state.cash) + '</b></div><button class="btn sm" data-act="funds">調整資金</button></div>';
}
function openFunds(soft) {
  const eq = E.equity(state, S.prices);
  const F = state.flows || [];
  const team = state.settings.teamPct;
  const html = '<h2>調整資金</h2><div class="sub">模擬資金，想加多少、減多少都可以。加減的錢不算賺賠。跟加密貨幣的資金分開算。' + (team > 0 ? '團隊用總資產的 ' + team * 100 + '% 交易，額度會跟著變。' : '') + '</div>' +
    '<div class="calc"><div><span>總資產</span><b>' + fU(eq) + ' 元</b></div><div><span>可用（能減少的上限）</span><b>' + fU(state.cash) + ' 元</b></div></div>' +
    '<div class="field"><label><span>金額</span><span>元</span></label><input class="inp" id="fundIn" type="text" inputmode="numeric" autocomplete="off" maxlength="12" placeholder="例如 100000" aria-label="要調整的金額"><div class="quick">' + [10000, 100000, 1000000].map((v) => '<button data-act="fundQ" data-id="' + v + '">' + v / 10000 + ' 萬</button>').join('') + '<button data-act="fundQ" data-id="all">全部可用</button></div></div>' +
    '<div class="cta"><button class="btn" data-act="fundGo" data-id="-1">減少</button><button class="btn solid" data-act="fundGo" data-id="1">加入</button></div>' +
    (F.length ? '<h3 style="margin-top:22px">最近調整</h3><div class="list">' + F.slice(-6).reverse().map((f) => '<div class="row"><div class="row-main"><div><b>' + (f.amt > 0 ? '加入 ' : '減少 ') + fU(Math.abs(f.amt)) + ' 元</b><div class="sub">' + fT(f.t) + '</div></div></div></div>').join('') + '</div>' : '') +
    '<div class="cta"><button class="btn quiet" data-act="x">完成</button></div>';
  if (soft && S.sheetKind === 'funds') { patch($('#sheetBody'), html); return; }
  openSheet('funds', html);
}
function fundGo(sign) {
  const el = $('#fundIn');
  const v = el ? parseInt(String(el.value || '').replace(/[^0-9]/g, ''), 10) : NaN;
  if (!(v > 0)) return toast('先輸入金額');
  const r = E.adjustFunds(state, sign * v, now0(), S.prices);
  if (!r.ok) return toast(r.err);
  save();
  toast((r.amt > 0 ? '已加入 ' : '已減少 ') + fU(Math.abs(r.amt)) + ' 元');
  openFunds(true);
  tickUI();
  render();
}
function renderBook(soft) {
  const P = state.positions, O = state.orders;
  const html = '<h2>持股與委託</h2>' + fundsLine() +
    (P.length ? '<div class="list">' + P.map((p) => { const v = unreal(p); const px = S.prices[p.sym] || p.entry; const kr = E.keepRatio(p, px); return '<div class="row"><div class="row-main"><div><b>' + esc(nm(p.sym)) + '</b>' + (p.owner === 'team' ? '<span class="tag who-t">' + (p.src === 'core' ? '團隊核心' : p.src === 'mom' ? '團隊動能' : p.hand ? '你交給團隊' : '團隊管') + '</span>' : '') + '<span class="tag">' + (p.side === 'short' ? '融券' : modeTxt(p.mode)) + '</span><div class="sub">' + fLot(p.qty) + '　成本 ' + fP(p.entry) + '　現價 ' + fP(px) + '</div><div class="sub">' + (p.sl != null ? '停損 ' + fP(p.sl) : p.src === 'core' ? '長抱' : p.src === 'mom' ? '每月檢查' : '未設停損') + (p.tp != null ? '　停利 ' + fP(p.tp) : '') + (kr ? '　維持率 ' + Math.round(kr * 100) + '%' : '') + (p.exit ? '　' + fDay(p.exit.day) + ' 開盤賣' : '') + '</div></div><div class="right"><b class="' + cls(v) + '">' + fS(v) + '</b><div class="sub">' + fPct(v / p.margin) + '</div></div></div><div class="row-actions"><button class="btn sm" data-act="closeId" data-id="' + p.id + '">' + (p.side === 'long' ? '賣出' : '回補') + '</button>' + handBtn(p) + '<button class="btn sm" data-act="sym" data-id="' + esc(p.sym) + '">看圖</button></div></div>'; }).join('') + '</div>' : '<div class="empty">沒有持股。</div>') +
    '<h3 style="margin-top:22px">委託</h3>' + (O.length ? '<div class="list">' + O.map((o) => '<div class="row"><div class="row-main"><div><b>' + esc(nm(o.sym)) + '</b><span class="tag">' + (o.side === 'short' ? '融券放空' : modeTxt(o.mode) + '買') + '</span>' + (o.owner === 'team' ? '<span class="tag who-t">團隊</span>' : '') + '<div class="sub">' + fDay(o.day) + (o.kind === 'open' ? ' 開盤成交' : ' 到 ' + fP(o.limit) + ' 成交') + '　' + fLot(o.qty) + '</div></div><div class="right"><button class="btn sm" data-act="cancel" data-id="' + o.id + '">取消</button></div></div></div>').join('') + '</div>' : '<div class="empty">沒有委託。</div>') +
    '<div class="cta"><button class="btn solid" data-act="x">關閉</button></div>';
  if (soft) { patch($('#sheetBody'), html); return; }
  openSheet('book', html);
}

const lessonOpen = () => true;
function viewLearn() {
  const r = E.RANKS[state.rank];
  const req = E.requirements(state);
  const next = state.rank < 5 ? E.RANKS[state.rank + 1] : null;
  let ladder = '';
  for (let i = 1; i <= 5; i++) ladder += '<i class="' + (i < state.rank ? 'done' : i === state.rank ? 'now' : '') + '"></i>' + (i < 5 ? '<u class="' + (i < state.rank ? 'done' : '') + '"></u>' : '');
  const labels = [1, 2, 3, 4, 5].map((i) => '<span class="' + (i === state.rank ? 'now' : '') + '">' + E.RANKS[i].name + '</span>').join('');
  return '<section style="margin-top:14px"><h3>目前段位</h3><h2>段位 ' + state.rank + '　' + r.name + (state.graduated ? '　已結業' : '') + '</h2><div class="sub">所有功能一開始就能用。段位是你自己下單的成績單，跟團隊無關。</div><div class="ladder">' + ladder + '</div><div class="ladder-labels">' + labels + '</div></section>' +
    (state.graduated ? '<section><h3>結業</h3><p class="say">你完成了全部段位。你證明的是方法和紀律，不是未來的獲利。</p></section>' : '<section><h3>' + (next ? '升上段位 ' + next.n + ' ' + next.name + ' 的條件' : '結業條件') + '</h3><ul class="reqs">' + req.list.map((x) => '<li class="' + (x.done ? 'done' : '') + '">' + esc(x.label) + '<span>' + esc(x.prog) + '</span></li>').join('') + '</ul><div class="cta"><button class="btn solid" data-act="promote"' + (req.ready ? '' : ' disabled') + '>' + (next ? '升上段位 ' + next.n : '完成結業') + '</button></div></section>') +
    '<section><h3>課程</h3><div class="list">' + LESSONS.map((l) => { const done = lessonDone(l.id); return '<button class="row lesson" data-act="lesson" data-id="' + l.id + '"><span class="no">' + z2(l.id) + '</span><span class="body"><b>' + esc(l.title) + '</b><span class="sub">' + esc(l.sub) + '</span></span><span class="st' + (done ? '' : ' go') + '">' + (done ? '完成' : state.lessons[l.id] && state.lessons[l.id].read ? '繼續' : '開始') + '</span></button>'; }).join('') + '</div></section>' +
    '<section><div class="list"><button class="row lesson" data-act="gloss"><span class="body"><b>名詞小辭典</b><span class="sub">台股術語的白話解釋</span></span><i class="chev"></i></button></div></section>';
}
function mineVsHTML() {
  const T = state.trades;
  const f = (own) => { const L0 = T.filter((t) => (t.owner === 'team') === own); const P = state.positions.filter((p) => (p.owner === 'team') === own); return { n: L0.length, w: L0.filter((t) => t.pnl > 0).length, r: L0.reduce((a, t) => a + t.pnl, 0), u: P.reduce((a, p) => a + unreal(p), 0) }; };
  const a = f(false), b = f(true);
  const c = (t, x) => '<div><label>' + t + '</label><b class="' + cls(x.r + x.u) + '">' + fS(x.r + x.u) + '</b><small>已實現 ' + fS(x.r) + '　' + x.n + ' 筆' + (x.n ? '　勝率 ' + Math.round((x.w / x.n) * 100) + '%' : '') + '</small></div>';
  const p0 = state.bench && S.prices['0050'] > 0 ? S.prices['0050'] / state.bench.px - 1 : null;
  return '<section><h3>我和團隊</h3><div class="acc">' + c('我自己', a) + c('團隊', b) + '<div><label>同期 0050</label><b class="' + cls(p0 || 0) + '">' + (p0 == null ? '—' : fPct(p0)) + '</b><small>' + (state.bench ? fMD(state.bench.t) + ' 起，不含股利' : '開始後才計算') + '</small></div></div></section>';
}
function statsParts() {
  const sv = state.settings.statsView;
  const T = sv === 'me' ? E.mine(state) : sv === 'team' ? state.trades.filter((t) => t.owner === 'team') : state.trades;
  const st = E.statsFor(T);
  const recent = E.statsFor(E.mine(state).slice(-60));
  const who = sv === 'me' ? '你自己' : sv === 'team' ? '團隊' : '全部';
  const eq = E.equity(state, S.prices);
  const wk = E.weaknesses(state);
  const rs = T.filter((t) => t.r != null);
  const avgR = rs.length ? rs.reduce((a, t) => a + t.r, 0) / rs.length : null;
  let luck, w = 0;
  if (recent.n < 20) luck = '還要 ' + (20 - recent.n) + ' 筆交易才能判斷。筆數太少的時候，賺賠大多是運氣。';
  else {
    w = Math.min(99, Math.round(recent.conf * 100));
    luck = recent.exp <= 0 ? '最近 ' + recent.n + ' 筆平均每筆是賠的。先看下面「最該改的地方」。' : recent.conf >= 0.9 ? '照你最近 ' + recent.n + ' 筆的成績，有 ' + w + '% 的把握不是運氣。' : '最近 ' + recent.n + ' 筆是賺的，但只有 ' + w + '% 的把握不是運氣。要到 90% 才算穩定。';
  }
  const m = (label, val, c, term) => '<button class="metric" data-act="term" data-t="' + term + '"><label>' + label + '</label><b class="' + (c || '') + '">' + val + '</b></button>';
  const st0 = state.settings;
  const K = keys();
  const tgl = (act, on, name, desc) => '<div class="row"><button class="toggle" role="switch" aria-checked="' + on + '" data-act="' + act + '"><span>' + name + '<span class="sub" style="display:block">' + desc + '</span></span><i class="sw"></i></button></div>';
  return {
    assets: '<section style="margin-top:14px"><h3 class="hrow">資產變化<button class="lnk" data-act="funds">調整資金</button></h3><div class="big">' + fU(eq) + '<small>元</small></div><div class="sub">已實現損益合計 <span class="' + cls(st.pnl) + '">' + fS(E.statsFor(state.trades).pnl) + '</span>　累計股利 ' + fS(state.divs.reduce((a, d) => a + d.amt, 0)) + '</div><canvas class="spark" id="spark"></canvas></section>' + mineVsHTML(),
    perf: '<div class="seg wide sview" style="margin-top:22px">' + [['all', '全部'], ['me', '我'], ['team', '團隊']].map(([k, l]) => '<button data-act="sview" data-id="' + k + '" class="' + (sv === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div>' +
      '<section style="margin-top:18px"><h3>' + who + '的成績</h3><div class="grid">' +
      m('交易筆數', st.n, '', '勝率') + m('勝率', st.n ? Math.round(st.winRate * 100) + '%' : '—', '', '勝率') + m('平均每筆賺', st.wins ? fPct(st.avgWin) : '—', 'up', '盈虧比') + m('平均每筆賠', st.losses ? fPct(st.avgLoss) : '—', 'down', '盈虧比') +
      m('期望值（每筆）', st.n ? fPct(st.exp) : '—', st.n ? cls(st.exp) : '', '期望值') + m('平均 R', avgR == null ? '—' : fR(avgR), avgR == null ? '' : cls(avgR), '盈虧比') + m('最大回撤', (state.maxDD * 100).toFixed(1) + '%', '', '最大回撤') + m('有停損的比例', st.n ? Math.round(st.slRate * 100) + '%' : '—', '', '停損') +
      '</div><div class="sub" style="margin-top:8px">賺賠的百分比以當時的總資產計算。R 是賺賠除以停損距離。點任何一格看解釋。</div></section>' +
      '<section><h3>是實力還是運氣　只看你自己的單</h3><div class="meter"><i style="width:' + w + '%"></i><u></u></div><p class="say">' + luck + '</p></section>' +
      '<section><h3>你現在最該改的地方　只看你自己的單</h3>' + (wk.length ? '<div class="list">' + wk.map((x) => '<button class="row lesson" data-act="lesson" data-id="' + x.lesson + '"><span class="body"><b>' + esc(x.title) + '</b><span class="sub">' + esc(x.detail) + '　重看第 ' + x.lesson + ' 關</span></span><i class="chev"></i></button>').join('') + '</div>' : '<div class="empty">' + (T.length < 8 ? '交易滿 8 筆之後，這裡會指出你最常犯的錯。' : '最近 30 筆沒有發現明顯的壞習慣。') + '</div>') + '</section>' +
      '<section><h3>' + who + '的交易紀錄</h3>' + (T.length ? '<div class="list">' + T.slice(-40).reverse().map((t) => '<button class="row" data-act="trade" data-id="' + t.id + '"><div class="row-main"><div><b>' + esc(nm(t.sym)) + '</b>' + (t.owner === 'team' ? '<span class="tag who-t">團隊</span>' : '') + '<span class="tag">' + (t.side === 'short' ? '融券' : modeTxt(t.mode)) + '</span><div class="sub">' + fT(t.t1) + '　' + WHY[t.why] + '　' + fLot(t.qty) + '</div></div><div class="right"><b class="' + cls(t.pnl) + '">' + fS(t.pnl) + '</b><div class="sub">' + fPct(t.pct) + (t.r != null ? '　' + fR(t.r) : '') + '</div></div></div></button>').join('') + '</div>' : '<div class="empty">還沒有完成的交易。</div>') + '</section>',
    settings: '<section><h3>行情與同步</h3><div class="list"><button class="row" data-act="keys"><div class="row-main"><span>即時行情（富果，免費）</span><span class="sub">' + (DT.keyErr ? esc(DT.keyErr) : K.fugle ? '已設定' : '未設定') + '</span></div></button><button class="row" data-act="keys"><div class="row-main"><span>歷史資料加速（FinMind，免費）</span><span class="sub">' + (K.fm ? '已設定' : '未設定，可以不用') + '</span></div></button><button class="row" data-act="sync"><div class="row-main"><span>雲端同步（GitHub）</span><span class="sub">' + esc(syncStatus()) + '</span></div></button></div></section>' +
      '<section><h3>交易規則</h3><div class="field"><label><span>券商手續費折扣</span><span>牌告 0.1425%</span></label>' + seg('disc', DISC, st0.disc) + '</div><div class="field"><label><span>融資融券規則</span><span>維持率 ' + Math.round(R.CALL * 100) + '%、融券保證金 ' + Math.round(R.SHORT_DEP * 100) + '%</span></label>' + seg('credit', { tmp: '目前的暫行措施', std: '平常的規則' }, st0.credit) + '<div class="sub" style="margin-top:8px">2026 年 11 月起主管機關提高融券保證金，並禁止在前一天收盤價以下放空股票，還沒公布解除日期。解除後改選「平常的規則」。</div></div></section>' +
      '<section><h3>顯示</h3><div class="list">' + tgl('tw', st0.twColors, '紅漲綠跌', '台股的習慣。關掉就是綠漲紅跌。') + '</div></section>' +
      '<section><h3>關於</h3><div class="list">' + row('版本', '搞錢 ' + APP_VER) + row('行情來源', esc(srcTxt())) + row('歷史資料', DT.busy ? '下載中 ' + DT.done + ' / ' + DT.of : DT.last ? '到 ' + fDayW(DT.last) : '還沒有') + row('雲端團隊', esc(cloudTeamTxt())) + row('資料存放', '這台裝置；連上同步後存在你自己的 GitHub Gist') + '<div class="row"><button class="toggle" data-act="reset"><span class="danger">清除台股資料，從頭開始</span><i class="chev"></i></button></div></div><p class="say">股價和即時行情來自鉅亨網，法人、營收和融資來自 FinMind，公告來自證交所。所有交易都是模擬，不是投資建議。</p></section>'
  };
}
function viewAccount() {
  const sub = subOf('account');
  const eq = E.equity(state, S.prices);
  const mine = E.statsFor(E.mine(state));
  const r = E.RANKS[state.rank];
  const head = sub === 'learn' ? pageHead('帳戶　學習', '段位 ' + state.rank + '　' + esc(r.name), [['課程', LESSONS.filter((l) => lessonDone(l.id)).length + ' / ' + LESSONS.length]])
    : sub === 'settings' ? pageHead('帳戶　設定', '行情、規則與同步', [['同步', esc(syncStatus())]])
      : pageHead(sub === 'perf' ? '帳戶　成績' : '帳戶　資產', fU(eq) + '<small> 元</small>', [['可用', fU(state.cash)], ['你的交易', mine.n + ' 筆'], ['段位', state.rank + ' ' + esc(r.name)]]);
  const p = sub === 'learn' ? null : statsParts();
  const body = sub === 'learn' ? viewLearn() : sub === 'settings' ? p.settings : sub === 'perf' ? grid([p.perf]) : p.assets;
  return '<div class="page page-account">' + head + subNav('account') + '<div class="pbody2 sub-' + sub + '">' + body + '</div></div>';
}

function openKeys() {
  const K = keys();
  const f = (id, label, note, has, ph) => '<div class="field"><label for="' + id + '"><span>' + label + '</span><span>' + note + '</span></label><div class="inrow"><input class="inp" id="' + id + '" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="600" placeholder="' + (has ? '已設定，貼上新的可以更換' : ph) + '"><button class="btn solid" data-act="keySave" data-id="' + id + '">儲存</button></div>' + (has ? '<button class="lnk" data-act="keyDel" data-id="' + id + '">刪除這組金鑰</button>' : '') + '</div>';
  const step = (a) => '<ol class="steps">' + a.map((x) => '<li>' + x + '</li>').join('') + '</ol>';
  openSheet('keys', '<h2>即時行情設定</h2><p class="sub">不設定也能用，價格和五檔都有。設定後，你正在看的和手上的股票（最多 5 檔）會改用富果的逐筆推送，更快一點。金鑰只存在這台裝置，不會上傳、不會同步。</p>' +
    f('kFugle', '富果行情金鑰', '免費方案', K.fugle, '貼上 API Key') + step(['打開 <a href="https://developer.fugle.tw/" target="_blank" rel="noopener noreferrer">developer.fugle.tw</a>，註冊並登入', '進入「金鑰申請」，按「建立行情 API 金鑰」', '複製那一長串文字，貼到上面，按「儲存」']) + (DT.keyErr ? '<p class="say down">' + esc(DT.keyErr) + '</p>' : '') +
    f('kFm', 'FinMind 權杖', '可以不設', K.fm, '貼上 Token') + '<p class="say">只影響第一次下載歷史資料的速度：沒設定約每小時 300 次，設定後 600 次。到 <a href="https://finmindtrade.com/" target="_blank" rel="noopener noreferrer">finmindtrade.com</a> 免費註冊後，在使用者資訊頁複製 Token。</p>' +
    '<div class="cta"><button class="btn quiet" data-act="x">關閉</button></div>');
}
async function keySave(id) {
  const el = $('#' + id);
  const v = el ? String(el.value || '').trim() : '';
  if (el) el.value = '';
  const fug = id === 'kFugle';
  if (!(fug ? FUGRE : FMRE).test(v)) return toast('格式不對，請重新複製整串金鑰');
  if (!setKey(fug ? 'fugle' : 'fm', v)) return toast('這台裝置存不了金鑰');
  if (fug) {
    DT.keyErr = null;
    FG.ok = false;
    try { await fgQuote('2330'); toast('富果即時行情已連上'); } catch (e) { DT.keyErr = e.status === 401 || e.status === 403 ? '富果金鑰無效或權限不足' : null; toast(DT.keyErr || '已儲存，但現在連不上富果，稍後會再試'); }
    S.qLast = 0;
  } else { toast('已儲存'); DT.wait = 0; loadHistory(); }
  openKeys();
}
function keyDel(id) {
  setKey(id === 'kFugle' ? 'fugle' : 'fm', '');
  if (id === 'kFugle') { DT.keyErr = null; FG.ok = false; try { if (FG.ws) FG.ws.close(); } catch (e) { FG.ws = null; } }
  toast('已刪除');
  openKeys();
}

function lineSet(id, series, opt) {
  const c = $('#' + id);
  if (!c) return;
  const W = c.clientWidth, H = c.clientHeight;
  if (!W || !H) return;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  c.width = W * dpr; c.height = H * dpr;
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cs = getComputedStyle(document.documentElement);
  const v = (n) => cs.getPropertyValue(n).trim();
  g.font = '11px ' + v('--font');
  const all = [].concat(...series.map((s) => s.v));
  if (all.length < 3 || series[0].v.length < 3) { g.fillStyle = v('--muted'); g.font = '12px ' + v('--font'); g.fillText(opt.empty, 0, H / 2); return; }
  let lo = Math.min(...all), hi = Math.max(...all);
  if (hi === lo) { hi += 1; lo -= 1; }
  const R0 = opt.labels ? 64 : 6, B0 = opt.d ? 18 : 4;
  const n = series[0].v.length;
  const x = (i) => (i / (n - 1)) * (W - R0 - 2) + 1;
  const y = (k) => 8 + ((hi - k) / (hi - lo)) * (H - B0 - 14);
  if (opt.base != null) { g.strokeStyle = v('--line'); g.lineWidth = 1; g.beginPath(); g.moveTo(0, Math.round(y(opt.base)) + 0.5); g.lineTo(W - R0, Math.round(y(opt.base)) + 0.5); g.stroke(); }
  const ends = [];
  series.forEach((s) => {
    g.beginPath();
    s.v.forEach((k, i) => (i ? g.lineTo(x(i), y(k)) : g.moveTo(x(i), y(k))));
    g.strokeStyle = v(s.c); g.lineWidth = s.w || 1.25; g.stroke();
    const e = s.v[n - 1];
    g.beginPath(); g.arc(x(n - 1), y(e), 2.5, 0, 7); g.fillStyle = v(s.c); g.fill();
    ends.push({ y: y(e), t: s.name, c: v(s.c) });
  });
  if (opt.labels) {
    ends.sort((a, b) => a.y - b.y);
    if (ends.length > 1 && ends[1].y - ends[0].y < 14) { const m = (ends[0].y + ends[1].y) / 2; ends[0].y = m - 7; ends[1].y = m + 7; }
    g.textBaseline = 'middle';
    for (const e of ends) { g.fillStyle = e.c; g.fillText(e.t, W - R0 + 6, Math.max(6, Math.min(H - B0 - 4, e.y))); }
  }
  if (opt.d) {
    g.fillStyle = v('--muted'); g.textBaseline = 'alphabetic';
    const f = (d) => d.slice(0, 4) + '/' + Number(d.slice(5, 7));
    g.textAlign = 'left'; g.fillText(f(opt.d[0]), 0, H - 2);
    g.textAlign = 'right'; g.fillText(f(opt.d[opt.d.length - 1]), W - R0, H - 2);
    g.textAlign = 'left';
  }
}
function drawLines() {
  if ($('#spark')) lineSet('spark', [{ v: state.eqHist.map((p) => p.e).concat([E.equity(state, S.prices)]), c: '--ink' }], { empty: '完成幾筆交易後，這裡會畫出你的資產變化' });
  if ($('#walkCv') && BR.walk) { const w = BR.walk, a = w.eq[0], b = w.bench[0]; lineSet('walkCv', [{ v: w.bench.map((k) => k / b - 1), c: '--muted', name: '0050' }, { v: w.eq.map((k) => k / a - 1), c: '--accent', name: '團隊做法', w: 1.75 }], { labels: true, base: 0, d: w.d, empty: '' }); }
  if ($('#navCv')) { const N = TS.nav; if (N.length > 2) { const n0 = N[0]; lineSet('navCv', [{ v: N.map((k) => k.b / n0.b - 1), c: '--muted', name: '0050' }, { v: N.map((k) => (k.v - n0.v) / Math.max(1, k.a)), c: '--accent', name: '團隊', w: 1.75 }], { labels: true, base: 0, d: N.map((k) => k.d), empty: '' }); } }
}
