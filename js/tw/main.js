function redraw() { save(); render(); }
function stepQty(d) {
  const o = orderPlan();
  if (!o) return;
  const u = o.unit > 1 ? R.LOT : o.qty >= 100 ? 10 : 1;
  S.qty = Math.max(o.unit, Math.min(999999000, (o.qty || 0) + d * u));
  S.qtySym = state.settings.sym;
  openTicket();
  renderBar();
}
function setPick(key, v, list) {
  if (!list.includes(v)) return false;
  state.settings[key] = v;
  save();
  return true;
}
function onAct(act, idRaw, el) {
  const id = /^-?\d+(\.\d+)?$/.test(idRaw || '') && !/^0\d/.test(idRaw) ? parseFloat(idRaw) : idRaw;
  const sid = String(idRaw || '');
  const st = state.settings;
  switch (act) {
    case 'x': return closeSheet();
    case 'go': if (S.sheetKind) closeSheet(); return go(sid);
    case 'sub': if (SUBS[S.view] && SUBS[S.view].some((x) => x[0] === sid)) { S.sub[S.view] = sid; render(); $('#view').scrollTop = 0; try { history.replaceState(null, '', routeHash()); } catch (e) { return; } } return;
    case 'notes': return openNotes();
    case 'nread': try { localStorage.setItem(NKEY, String(now0())); } catch (e) { S.nseen = 1; } noteBtnUpdate(); closeSheet(); if (S.view === 'home') render(); return toast('通知全部標為已讀');
    case 'hgive': if (st.teamPct <= 0) st.teamPct = 0.5; TS.auto = true; TS.scan = ''; feed('交易員', '你把交易交給團隊：用總資產的 ' + st.teamPct * 100 + '%'); save(); saveTeam(); teamPlan(true); render(); return toast('團隊開始工作');
    case 'hpause': TS.auto = false; for (const o of state.orders.filter((x) => x.owner === 'team')) E.cancelOrder(state, o.id); feed('交易員', '你暫停了自動交易，手上的股票照常管到出場'); save(); saveTeam(); render(); return toast('不再買新的，手上的股票照常管完');
    case 'tpct': if (setPick('teamPct', id, [0, 0.25, 0.5, 0.75, 1])) { TS.monAt = ''; if (teamOn() && dataReady()) teamPlan(true); render(); toast(id ? '團隊額度改成 ' + id * 100 + '%' : '團隊不再買新的'); } return;
    case 'rescan': if (teamPlan(true)) { render(); toast('已重新做一次計畫'); } else toast('資料還沒到齊'); return;
    case 'tcrew': return crewSheet(sid);
    case 'tstrat': return stratSheet(sid);
    case 'tj': return journalSheet(id);
    case 'tsig': return sigSheet(sid);
    case 'coins': return renderCoins(false);
    case 'secf': S.secF = sid === 'all' || R.SECTORS[sid] ? sid : 'all'; CACHE.key = ''; renderCoins(true); return renderSide();
    case 'secgo': S.secF = R.SECTORS[sid] ? sid : 'all'; S.coinQ = ''; CACHE.key = ''; return renderCoins(false);
    case 'sym': return switchSym(sid);
    case 'iv': if (IVS[sid]) { st.interval = sid; S.off = 0; S.cross = null; state.flags.interval = true; save(); render(); return loadChart(); } return;
    case 'ind': return openInd();
    case 'indT': if (['ma', 'ema', 'boll', 'fib'].includes(sid)) { st[sid] = !st[sid]; save(); openInd(); markChart(); } return;
    case 'indSub': if (setPick('sub', sid, ['none', 'rsi', 'macd'])) { openInd(); markChart(); } return;
    case 'stock': return openStock();
    case 'book': return renderBook(false);
    case 'keys': return openKeys();
    case 'keySave': return keySave(sid);
    case 'keyDel': return keyDel(sid);
    case 'sync': SY.pending = null; return renderSync();
    case 'syncGo': { const e = $('#syncTok'); const v = e ? e.value : ''; if (e) e.value = ''; return syConnect(v); }
    case 'syncRemote': { const d = SY.pending; SY.pending = null; if (d && syApply(d)) { try { sessionStorage.setItem(SY.flag, '1'); } catch (e) { SY.err = null; } location.reload(); } return renderSync(); }
    case 'syncLocal': { SY.pending = null; const c = syRead(); c.ready = true; c.t = Date.now(); c.h = syLocal().h; c.pushedH = null; syWrite(c); return syPush(true).then(() => { toast(SY.err ? SY.err : '已用這台的資料覆蓋雲端'); renderSync(); }); }
    case 'syncNow': save(); saveTeam(); return syPush(true).then(() => syPullApply('manual')).then(() => { toast(SY.err ? SY.err : '已同步'); renderSync(); });
    case 'syncOff': { const c = syRead(); delete c.token; delete c.gist; delete c.ready; c.off = true; syWrite(c); SY.err = null; toast('這台已中斷台股同步'); return renderSync(); }
    case 'funds': return openFunds(false);
    case 'fundQ': { const e = $('#fundIn'); if (e) { e.value = sid === 'all' ? String(Math.floor(state.cash)) : String(id); e.focus(); } return; }
    case 'fundGo': return fundGo(id < 0 ? -1 : 1);
    case 'ticket': return openTicket();
    case 'mode': if (setPick('mode', sid, E.MODES)) { S.qty = null; if (sid !== 'cash') st.unit = 'lot'; save(); openTicket(); renderBar(); } return;
    case 'otype': if (setPick('ordType', sid, ['market', 'limit'])) { if (sid === 'limit') S.limitPx = S.prices[st.sym] > 0 ? roundP(S.prices[st.sym]) : null; openTicket(); renderBar(); } return;
    case 'unit': if (setPick('unit', sid, ['odd', 'lot'])) { S.qty = null; openTicket(); renderBar(); } return;
    case 'ltick': S.limitPx = R.stepTick(S.limitPx > 0 ? S.limitPx : S.prices[st.sym], R.isEtf(st.sym), id > 0 ? 1 : -1); openTicket(); return renderBar();
    case 'qstep': return stepQty(id > 0 ? 1 : -1);
    case 'pct': if (setPick('amtPct', id, E.AMT)) { S.qty = null; openTicket(); renderBar(); } return;
    case 'slm': if (SLM[sid]) { st.slMode = sid; save(); openTicket(); } return;
    case 'tpm': if (TPM[sid]) { st.tpMode = sid; save(); openTicket(); } return;
    case 'tbuy': { const a = $('#limPx'), b = $('#qtyIn'); if (a) onLimitInput(a); if (b && S.qty > 0) onQtyInput(b); closeSheet(); return tradeBuy(false); }
    case 'buy': return tradeBuy(false);
    case 'confirmBuy': closeSheet(); return tradeBuy(true, S.pendingBuy || undefined);
    case 'judge': if (setPick('judge', sid, ['me', 'team'])) renderBar(); return;
    case 'askTeam': return askTeam();
    case 'askGo': return askGo();
    case 'watch': return toggleWatch(sid || st.sym);
    case 'flat': { const P = curPos(); const p = P.find((x) => x.owner !== 'team') || P[0]; if (p) openSell(p.id); return; }
    case 'closeId': return openSell(id);
    case 'sellQ': { const [a, b] = sid.split(':').map(Number); const p = state.positions.find((x) => x.id === a); if (p && b > 0) sellPos(p, b); return; }
    case 'unexit': { const p = state.positions.find((x) => x.id === id); if (p) { E.setExit(state, id, null); save(); tickUI(); toast('已取消預約'); } return; }
    case 'cancel': { const r = E.cancelOrder(state, id); if (r.ok) { if (r.order.owner === 'team') feed('交易員', '你取消了 ' + nm(r.order.sym) + ' 的單'); save(); saveTeam(); toast('已取消，保留的資金退回'); if (S.sheetKind === 'book') renderBook(true); if (S.view !== 'trade') render(); tickUI(); markChart(); } return; }
    case 'xclose': return hideCross();
    case 'xlimit': case 'xsl': case 'xtp': case 'xalert': return crossAct(act);
    case 'bookpx': if (id > 0) { st.ordType = 'limit'; S.limitPx = id; save(); renderBar(); openTicket(); } return;
    case 'alerts': return openAlerts();
    case 'alertAdd': return addAlert($('#alertPx') ? parseFloat(String($('#alertPx').value).replace(/[^0-9.]/g, '')) : NaN);
    case 'alertQ': { const c = S.prices[st.sym]; if (c > 0 && isFinite(id)) addAlert(c * (1 + id)); return; }
    case 'alertDel': state.alerts = state.alerts.filter((a) => a.id !== id); save(); openAlerts(); return patchT24();
    case 'fav': { const s = sid || st.sym; if (!E.SYM.test(s)) return; state.favs = isFav(s) ? state.favs.filter((x) => x !== s) : state.favs.concat([s]).slice(-60); save(); CACHE.key = ''; toast(nm(s) + (isFav(s) ? ' 加入自選' : ' 移出自選')); if (S.view === 'trade') { const b = $('.favb'); if (b) b.classList.toggle('on', isFav(s)); renderSide(); } return; }
    case 'ptab': st.ptab = st.ptab === sid ? '' : PTABS[sid] ? sid : 'pos'; save(); patch($('#strip'), paneHTML()); return markChart();
    case 'takeover': return takeover(id);
    case 'handover': return handover(id);
    case 'reason': { const r = E.setReason(state, S.reviewId, sid); if (!r.ok) return; save(); const t = state.trades.find((x) => x.id === S.reviewId); if (t) showReview(t, S.reviewFresh); return; }
    case 'trade': { const t = state.trades.find((x) => x.id === id); if (t) showReview(t, false); return; }
    case 'lesson': if (S.sheetKind) { S.sheetKind = null; $('#sheet').hidden = true; } return openLesson(id);
    case 'gloss': return openGloss();
    case 'pclose': return closePage();
    case 'term': { const t = el.dataset.t; if (GLOSSARY[t]) showInfo(t, [GLOSSARY[t]]); return; }
    case 'sview': if (setPick('statsView', sid, ['all', 'me', 'team'])) render(); return;
    case 'tw': st.twColors = !st.twColors; return redraw();
    case 'disc': if (setPick('disc', id, [1, 0.6, 0.5, 0.28])) { render(); toast('手續費改成' + DISC[id]); } return;
    case 'credit': if (setPick('credit', sid, ['tmp', 'std'])) { R.setCredit(sid); E.reliq(state); redraw(); toast('融資融券改用' + R.CREDIT[sid].name); } return;
    case 'promote': {
      const r = E.promote(state, now0(), S.prices);
      if (!r.ok) return toast(r.err);
      redraw();
      return r.graduated ? showInfo('結業', ['你完成了全部段位和條件。', '這代表你有方法、有紀律，而且成績不像是運氣。它不保證真錢會賺。']) : showInfo('升上段位 ' + r.rank + '　' + E.RANKS[r.rank].name, ['規則不變：每筆最多賠總資產的 2%。']);
    }
    case 'reset': return openSheet('info', '<h2>清除台股資料？</h2><div class="lines"><p>台股的持股、交易紀錄、團隊紀錄和課程進度都會刪除，而且無法復原。加密貨幣的資料不受影響。</p></div><div class="cta"><button class="btn quiet" data-act="x">取消</button><button class="btn solid" data-act="doReset">確定清除</button></div>');
    case 'doReset': state = E.newState(now0()); R.setCredit(state.settings.credit); S.queue = []; try { localStorage.removeItem(TKEY); } catch (e) { S.noStore = true; } Object.assign(TS, { auto: true, journal: [], feed: [], sigs: [], plan: null, weeks: [], nav: [], watch: [], scan: '', gate: 0.05, halt: null, peak: 0, monAt: '', mom: null, lastRun: 0, start: null, bench: {}, hello: false }); BR.ver = 0; save(); saveTeam(); closeSheet(); go('home'); return toast('已清除，從頭開始');
    default: return lessonAct(act, id);
  }
}

function minute() {
  R.setToday(now0());
  if (S.mode === 'sim') return;
  for (const o of E.expireOrders(state, now0())) {
    if (o.owner === 'team') teamRejected({ order: o }, '收盤前沒有成交');
    else S.queue.push({ kind: 'info', title: nm(o.sym) + ' 沒有成交', lines: ['限價單當天有效，收盤前沒有到你的價格，已自動取消。', '保留的資金已經退回。'] });
    save();
    S.dirty = true;
  }
  flushQueue();
  setMode(S.mode, S.stale);
}
function benchMark() {
  if (state.bench || !(S.prices['0050'] > 0) || S.mode === 'connecting') return;
  state.bench = { t: now0(), px: S.prices['0050'] };
  save();
}
async function histRound() {
  if (DEMO) return;
  await loadHistory();
  if (DT.of && S.view === 'trade') loadChart();
  catchUp();
}
async function cloudRound() {
  const old = DT.cloud && DT.cloud.day + DT.cloud.at;
  await loadCloud();
  if (DT.cloud && DT.cloud.day + DT.cloud.at !== old) { rebuildAll(); if (S.view === 'trade' && !S.candles.length) loadChart(); }
}
async function syAuto() {
  if (DEMO || RUNNER) return;
  const c = syRead();
  if (c.token || c.off) return;
  let t = '';
  try { t = (JSON.parse(localStorage.getItem('gaoqian.sync')) || {}).token || ''; } catch (e) { t = ''; }
  if (!TOKRE.test(t)) return;
  const pristine = !state.trades.length && !state.positions.length && !state.orders.length;
  await syConnect(t);
  if (S.sheetKind === 'sync') closeSheet();
  if (SY.pending && pristine) { const d = SY.pending; SY.pending = null; if (syApply(d)) { try { sessionStorage.setItem(SY.flag, '1'); } catch (e) { SY.err = null; } location.reload(); } }
}
async function startData() {
  if (DEMO) { Demo.start(); loadChart(); render(); setInterval(() => { Demo.tick(); }, 1500); return; }
  try { const a = await IDB.all(); for (const k of Object.keys(a)) if (a[k] && Array.isArray(a[k].rows)) DT.raw[k] = a[k]; } catch (e) { DT.noStore = true; }
  if (Object.keys(DT.raw).length) { rebuildAll(); loadChart(); }
  const old = (state.positions.length || state.orders.length) && bootSeen > 0 && R.dayKey(bootSeen) < R.lastClosedDay(now0());
  S.catching = !!old;
  cloudRound();
  quoteLoop();
  setInterval(quoteLoop, 1000);
  const free = setTimeout(() => { S.catching = false; }, 45000);
  await histRound();
  clearTimeout(free);
  S.catching = false;
  if (!S.candles.length) loadChart();
  setInterval(histRound, 180000);
  setInterval(cloudRound, 900000);
}

async function boot() {
  R.setToday(Date.now());
  try { await syBoot(); } catch (e) { SY.err = '讀不到雲端資料，先用這台的資料'; }
  load();
  loadTeam();
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    e.preventDefault();
    onAct(el.dataset.act, el.dataset.id, el);
  });
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (e.key === 'Enter' && t.classList && t.classList.contains('term')) onAct('term', null, t);
    const map = { syncTok: 'syncGo', alertPx: 'alertAdd' };
    if (e.key === 'Enter' && map[t.id]) { e.preventDefault(); onAct(map[t.id], null, t); }
    if (e.key === 'Enter' && (t.id === 'kFugle' || t.id === 'kFm')) { e.preventDefault(); keySave(t.id); }
    if (e.key === 'Enter' && (t.id === 'limPx' || t.id === 'qtyIn' || t.id === 'fundIn')) { e.preventDefault(); t.blur(); }
    if (e.key === 'Escape') { if (S.sheetKind) closeSheet(); else if (S.cross) hideCross(); }
    if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '') || S.sheetKind || S.lesson || S.view !== 'trade') return;
    const k = (e.key || '').toLowerCase();
    if (k === 'b') { const b = $('#bar [data-act="buy"]'); if (b) { e.preventDefault(); b.click(); } }
    if (k === 's') { const b = $('#bar [data-act="flat"]'); if (b) { e.preventDefault(); b.click(); } }
  });
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!el) return;
    if (el.id === 'limPx') return onLimitInput(el);
    if (el.id === 'qtyIn') return onQtyInput(el);
    if (el.id === 'fundIn') { const v = String(el.value || '').replace(/[^0-9]/g, ''); if (v !== el.value) el.value = v; return; }
    if (el.id !== 'coinQ' && el.id !== 'coinQs') return;
    S.coinQ = String(el.value || '').replace(/[<>"'&]/g, '').trim().slice(0, 12);
    if (S.sheetKind === 'coins') renderCoins(true);
    if (S.view === 'trade') renderSide();
  });
  document.addEventListener('focusout', (e) => { if (e.target && (e.target.id === 'qtyIn' || e.target.id === 'limPx') && S.sheetKind === 'ticket') setTimeout(() => { if (S.sheetKind === 'ticket' && !/^(limPx|qtyIn)$/.test((document.activeElement || {}).id || '')) { if (S.limitPx > 0) S.limitPx = roundP(S.limitPx); openTicket(); renderBar(); } }, 60); });
  $('#sheet .backdrop').addEventListener('click', () => closeSheet());
  $$('.tabs a').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); go(a.dataset.v); }));
  for (const q of [WIDE, XL]) if (q.addEventListener) q.addEventListener('change', () => { S.hover = null; render(); });
  for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  const rt = parseRoute(location.hash);
  S.view = rt.v;
  if (rt.s) S.sub[rt.v] = rt.s;
  window.addEventListener('hashchange', () => { const r = parseRoute(location.hash); if (r.v !== S.view || (r.s && r.s !== subOf(r.v))) go(r.v, r.s); });
  setMode('connecting', false);
  render();
  startData();
  setInterval(() => { if (S.mode !== 'connecting') { E.touchDD(state, S.prices); save(); } }, 10000);
  setInterval(teamPulse, 2000);
  setInterval(minute, 20000);
  setInterval(benchMark, 3000);
  setInterval(syTrack, 5000);
  setInterval(syBeat, 60000);
  setTimeout(syBeat, 1500);
  setTimeout(syAuto, 6000);
  if (RUNNER) { setInterval(runnerTick, 30000); setTimeout(runnerTick, 5000); }
  try { if (sessionStorage.getItem(SY.flag)) { sessionStorage.removeItem(SY.flag); setTimeout(() => toast('已換成另一台裝置的最新資料'), 600); } } catch (e) { SY.err = null; }
  const loop = () => {
    if (S.chartDirty && S.view === 'trade') { S.chartDirty = false; drawChart(); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  setInterval(() => { if (S.dirty && !G.pts.size) { S.dirty = false; tickUI(); if (S.view === 'trade') tickChart(); else S.softDirty = true; } }, 250);
  setInterval(() => { if (S.softDirty && !S.sheetKind) { S.softDirty = false; softRender(); } }, 2500);
  window.addEventListener('resize', () => { markChart(); drawLines(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { save(); saveTeam(); SY.lastPush = 0; SY.lastTry = 0; syTrack(); return; }
    if (Date.now() - SY.lastPull > 15000) syPullApply('visible');
    syBeat();
    S.qLast = 0;
    histRound();
  });
  window.addEventListener('pagehide', () => { save(); saveTeam(); });
  window.__tw = { S, G, get state() { return state; }, set state(v) { state = v; }, E, R, TB, DT, TS, BR, IDB, applyQuote, teamPlan, catchUp, dataReady, guard, judge, loadHistory, rebuildAll, handleEvents, render, go, minute };
}
boot();
