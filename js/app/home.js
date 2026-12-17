function homeVerdict() {
  const now = Date.now();
  if (S.mode === 'connecting') return { lvl: 'wait', title: '連線中', why: ['正在接上即時行情，接上後馬上判斷'] };
  if (!TS.regime && !TS.kb) return { lvl: 'wait', title: '判斷中', why: ['團隊正在讀取大盤資料，大約 1 分鐘'] };
  const g = guard();
  const ly = layers('long', now);
  const rg = TS.regime;
  const mw = macroWindow(now);
  const ev = MACRO_CAL.filter((e) => e.t > now && e.t < now + 12 * 3600000);
  const fgv = MD.fg.length ? MD.fg[MD.fg.length - 1].v : null;
  const st = stratAll();
  const bench = st.filter((e) => e.st === 'bench').length;
  const rest = [], care = [], good = [];
  if (g.block) rest.push(g.block);
  if (mw) rest.push('「' + mw.name + '」公布前後波動大，先別進場');
  if (rg && rg.vol > 0.025) rest.push('比特幣每小時波動 ' + (rg.vol * 100).toFixed(1) + '%，太劇烈，停損容易被掃');
  if (ly.known >= 2 && ly.against > 0 && ly.against < ly.known) care.push('大方向不一致（' + ly.L3.filter((x) => x.v).map((x) => x.k + (x.against ? '偏空' : '偏多')).join('、') + '）');
  if (rg && rg.dir === 'flat') care.push('比特幣 1 小時方向不明，容易來回洗');
  if (fgv != null && (fgv >= 80 || fgv <= 20)) care.push('市場' + (fgv >= 80 ? '極度貪婪' : '極度恐懼') + '（恐懼貪婪 ' + fgv + '），不追高殺低');
  for (const e of ev) care.push(fHM(e.t) + ' 公布「' + e.name + '」，前 30 分鐘到後 1 小時團隊不進場');
  if (g.wkend) care.push('週末成交量小，團隊用半量');
  if (g.mult < 1 && !g.wkend) care.push(g.notes.join('、'));
  if (bench >= 5) care.push(bench + ' 種策略最近實戰太差被淘汰，機會會比較少');
  if (ly.known >= 2 && ly.against === 0) good.push('三層判斷沒有相反訊號，大方向偏多');
  if (ly.known >= 2 && ly.against === ly.known) good.push('三層判斷都偏空，團隊只考慮買跌');
  if (rg && rg.dir !== 'flat') good.push('比特幣 1 小時線' + (rg.dir === 'up' ? '偏多' : '偏空') + '，方向清楚');
  if (!ev.length && !mw) good.push('接下來 12 小時沒有重大數據');
  if (rest.length) return { lvl: 'rest', title: '今天先休息', why: rest.concat(care).slice(0, 4) };
  if (care.length >= 2) return { lvl: 'care', title: '可以做，但少做一點', why: care.slice(0, 4) };
  if (care.length) return { lvl: 'care', title: '可以交易，留意一件事', why: care.concat(good).slice(0, 4) };
  return { lvl: 'go', title: '適合交易', why: good.slice(0, 4) };
}
function homeTeam() {
  const d0 = dayStart(Date.now());
  const C = TS.journal.filter((j) => !j.cancel && j.src !== 'deleg' && j.r != null && j.t1 >= d0);
  const real = C.reduce((a, j) => a + (j.pnl || 0), 0);
  let un = 0;
  const P = teamPos();
  for (const p of P) { const px = S.prices[p.sym] > 0 ? S.prices[p.sym] : p.entry; un += E.posValue(p, px) - p.margin; }
  const w0 = weekStart(Date.now());
  const W = closedTeam().filter((j) => j.src !== 'deleg' && j.t1 >= w0);
  return { real, un, n: C.length, P, weekR: W.reduce((a, j) => a + j.r, 0), weekN: W.length };
}
function viewHome() {
  const now = Date.now();
  const v = homeVerdict();
  const wd = '日一二三四五六'[new Date(now).getDay()];
  const ly = layers('long', now);
  const rg = TS.regime;
  const fgv = MD.fg.length ? MD.fg[MD.fg.length - 1].v : null;
  const nm = nextMacro(now);
  const btc = S.prices.BTC;
  const row = (k, val) => '<div class="row"><div class="row-main"><span>' + k + '</span><span class="sub">' + val + '</span></div></div>';
  const dirTxt = ly.known < 2 ? (rg ? '比特幣 1 小時' + (rg.dir === 'up' ? '偏多' : rg.dir === 'down' ? '偏空' : '盤整') + '（長期資料讀取中）' : '讀取中') : lyVerdict(ly);
  const tm = homeTeam();
  const on = TS.auto && state.settings.teamPct > 0;
  const today = tm.real + tm.un;
  const posRows = tm.P.slice(0, 5).map((p) => {
    const px = S.prices[p.sym] > 0 ? S.prices[p.sym] : p.entry;
    const val = E.posValue(p, px) - p.margin;
    const j = TS.journal.find((x) => x.id === p.id);
    return '<div class="row"><div class="row-main"><div><b>' + esc(p.sym) + '</b><span class="tag ' + (p.side === 'long' ? 'up' : 'down') + '">' + SIDE[p.side] + (p.lev > 1 ? ' ' + p.lev + 'x' : '') + '</span>' + (j && j.plan && j.plan.rr ? '<div class="sub">風險報酬比 1 : ' + j.plan.rr.toFixed(1) + '　停損 ' + fP(p.sl) + '</div>' : '<div class="sub">停損 ' + fP(p.sl) + '</div>') + '</div><div class="right"><b class="' + cls(val) + '">' + fS(val) + '</b></div></div></div>';
  }).join('');
  const wk = TS.weeks[0];
  const lastW = wk && wk.w === weekStart(weekStart(now) - DAY) ? wk : null;
  const wkHTML = lastW ? '<section><h3>上週週報</h3><div class="list">' + row('成績', lastW.n + ' 筆　勝率 ' + Math.round((lastW.win / lastW.n) * 100) + '%　<b class="' + cls(lastW.R) + '">' + L.fmtR(lastW.R) + '</b>') + (lastW.exp != null ? row('期望值・最大回撤', '每筆 ' + L.fmtR(lastW.exp) + '・' + lastW.dd.toFixed(1) + 'R') : '') + (lastW.strat && lastW.strat.length ? row('最好的策略', esc(stratName(lastW.strat[0].k)) + ' ' + L.fmtR(lastW.strat[0].avg)) : '') + '</div></section>' : '';
  const eq = E.equity(state, S.prices);
  const myToday = state.trades.filter((t) => t.t1 >= dayStart(now) && t.owner !== 'team').reduce((a, t) => a + t.pnl, 0);
  return '<div class="home">' +
    '<section class="today"><h3>今天該不該交易　' + (new Date(now).getMonth() + 1) + '/' + new Date(now).getDate() + '（' + wd + '）</h3><div class="verdict v-' + v.lvl + '">' + esc(v.title) + '</div>' + (v.why.length ? '<ul class="why">' + v.why.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') + (S.mode === 'sim' ? '<p class="say">目前是練習行情，不是真實價格。</p>' : '') + '</section>' +
    '<section><h3>市場狀態</h3><div class="list">' + row('大方向', esc(dirTxt)) + row('比特幣', btc > 0 ? fP(btc) + (S.chg.BTC != null ? '　<span class="' + cls(S.chg.BTC) + '">' + fPct(S.chg.BTC) + '</span>' : '') : '—') + (fgv != null ? row('市場情緒', '恐懼貪婪 ' + fgv) : '') + row('下一個重大數據', nm ? esc(nm.name) + '　' + fT(nm.t) : '—') + '</div></section>' +
    '<section><h3>團隊</h3><div class="acc"><div><label>今天賺賠</label><b class="' + cls(today) + '">' + fS(today) + '</b><small>已實現 ' + fS(tm.real) + '</small></div><div><label>手上的單</label><b>' + tm.P.length + '</b><small>今天結束 ' + tm.n + ' 筆</small></div><div><label>這週</label><b class="' + cls(tm.weekR) + '">' + (tm.weekN ? L.fmtR(tm.weekR) : '—') + '</b><small>' + tm.weekN + ' 筆</small></div></div>' +
    (posRows ? '<div class="list" style="margin-top:12px">' + posRows + '</div>' : '') +
    '<div class="cta">' + (on ? '<button class="btn" data-act="hpause">暫停團隊</button><button class="btn solid" data-act="go" data-id="team">看團隊在做什麼</button>' : '<button class="btn solid" data-act="hgive">交給團隊</button>') + '</div>' +
    '<p class="say">' + (on ? '團隊正在用總資產的 ' + Math.round(state.settings.teamPct * 100) + '%（' + fU(eq * state.settings.teamPct) + ' USDT）自己找單。網頁開著時在這台跑，關掉後由雲端團隊每小時接手。' : '按「交給團隊」後，團隊用總資產的 ' + Math.round((state.settings.teamPct > 0 ? state.settings.teamPct : 0.25) * 100) + '% 自己找單，每筆都附交易計畫，最多賠多少由停損決定。') + '</p></section>' +
    wkHTML +
    '<section class="hnotes"><h3 class="hrow">通知<button class="lnk" data-act="notes">全部</button></h3>' + noteRows(notes().slice(0, 5)) + '</section>' +
    '<section class="hacct"><h3>我的帳戶</h3><div class="list">' + row('總資產', fU(eq) + ' USDT') + row('今天自己的單', '<span class="' + cls(myToday) + '">' + fS(myToday) + ' USDT</span>') + '</div><div class="cta"><button class="btn" data-act="go" data-id="trade">專業模式<small>看 K 線、指標、自己下單</small></button></div></section>' +
    '</div>';
}
function homeAct(act) {
  if (act === 'hgive') {
    if (state.settings.teamPct <= 0) { state.settings.teamPct = 0.25; save(); }
    TS.auto = true;
    teamLog('你把交易交給團隊：用總資產的 ' + Math.round(state.settings.teamPct * 100) + '% 自己找單');
    saveTeam();
    toast('團隊開始幫你找單');
    refreshTeam(true);
    return true;
  }
  if (act === 'hpause') { TS.auto = false; teamLog('你暫停了團隊自己找單，手上的單照常管完'); saveTeam(); toast('團隊暫停找新單，手上的單照常管完'); refreshTeam(true); return true; }
  return false;
}
