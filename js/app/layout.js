const VIEWS = ['home', 'trade', 'team', 'research', 'account'];
const SUBS = {
  team: [['office', '辦公室'], ['perf', '績效'], ['risk', '風控'], ['decide', '決策']],
  research: [['market', '市場'], ['sectors', '板塊'], ['tech', '技術'], ['news', '消息']],
  account: [['assets', '資產'], ['perf', '成績'], ['learn', '學習'], ['settings', '設定']]
};
const VIEW_ALIAS = { learn: ['account', 'learn'], stats: ['account', 'perf'] };
const NKEY = 'gaoqian.nseen';
function subOf(v) {
  S.sub = S.sub || {};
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
function pageHead(eyebrow, title, kpis) {
  return '<header class="phead"><div class="pht"><div class="eyebrow">' + esc(eyebrow) + '</div><h1>' + title + '</h1></div>' + (kpis && kpis.length ? '<div class="kpis">' + kpis.map((k) => '<div><label>' + esc(k[0]) + '</label><b class="' + (k[2] || '') + '">' + k[1] + '</b></div>').join('') + '</div>' : '') + '</header>';
}
const grid = (parts) => '<div class="cols">' + parts.filter(Boolean).join('') + '</div>';
function viewTeam() {
  const sub = subOf('team');
  const P = teamParts();
  const gd = guard();
  const foot = '<p class="say note2">團隊看 K 線、成交量、資金費率、未平倉量、恐懼貪婪指數、新聞和板塊強弱。它學的是「哪些情況比較容易成功」，不是預測未來；筆數少的時候，結果大多是運氣。</p>';
  let body;
  if (sub === 'office') body = officeHTML().replace('<div class="ogrid">', subNav('team') + '<div class="ogrid">') + grid([P.quota(), gd.block || TS.halt ? P.guard() : '']);
  else {
    const C = closedTeam().filter((j) => j.src !== 'deleg');
    const w0 = weekStart(Date.now());
    const W = C.filter((j) => j.t1 >= w0);
    const wR = W.reduce((a, j) => a + j.r, 0);
    const last = C.slice(-20);
    const aR = last.length ? last.reduce((a, j) => a + j.r, 0) / last.length : null;
    const pc = gd.A > 0 ? (gd.open / gd.A) * 100 : 0;
    const R = TS.rules || [];
    const head = sub === 'perf' ? pageHead('交易團隊　績效', W.length ? '這週 ' + W.length + ' 筆，合計 <span class="' + cls(wR) + '">' + L.fmtR(wR) + '</span>' : '這週還沒有結束的單', [['最近 20 筆平均', aR == null ? '—' : L.fmtR(aR), aR == null ? '' : cls(aR)], ['已結束', C.length + ' 筆']])
      : sub === 'risk' ? pageHead('交易團隊　風控', gd.block || TS.halt ? '<span class="accent">' + esc(gd.block || '團隊暫停中') + '</span>' : gd.mult < 1 ? '照常交易，但' + esc(gd.notes.join('、')) : '防守規則全部正常', [['今天', fPct(gd.dayF), cls(gd.dayF)], ['從高點回落', (gd.dd * 100).toFixed(1) + '%'], ['同時承擔風險', pc.toFixed(1) + '%']])
        : pageHead('交易團隊　決策', '團隊怎麼決定做或不做', [['避開守則', R.filter((r) => r.kind === 'avoid').length], ['偏好守則', R.filter((r) => r.kind === 'prefer').length], ['預估門檻', L.fmtR(gateEst())]]);
    const parts = sub === 'perf' ? [stratHTML(), weekHTML(), P.acc(), P.explore(), P.journal()]
      : sub === 'risk' ? [P.guard(), P.sizing(), stressHTML()]
        : [P.sigs(), vetoHTML(), P.rules(), P.tm(), P.brain()];
    body = head + subNav('team') + grid(parts) + foot;
  }
  return '<div class="page page-team">' + body + '</div>';
}
function viewResearch() {
  const sub = subOf('research');
  const P = teamParts();
  const now = Date.now();
  const ly = layers('long', now);
  const fgv = MD.fg.length ? MD.fg[MD.fg.length - 1].v : null;
  const nm = nextMacro(now);
  const btc = S.prices.BTC;
  const sc = sectors();
  const head = sub === 'market' ? pageHead('研究　市場', esc(ly.known >= 2 ? lyVerdict(ly) : TS.regime ? '比特幣 1 小時' + (TS.regime.dir === 'up' ? '偏多' : TS.regime.dir === 'down' ? '偏空' : '盤整') : '讀取市場資料中'), [['比特幣', btc > 0 ? fP(btc) : '—'], ['24 小時', S.chg.BTC != null ? fPct(S.chg.BTC) : '—', S.chg.BTC != null ? cls(S.chg.BTC) : ''], ['恐懼貪婪', fgv == null ? '—' : fgv]])
    : sub === 'sectors' ? pageHead('研究　板塊', sc.rows.length ? '強勢 ' + sc.rows.filter((r) => r.st === 'strong').length + ' 個、弱勢 ' + sc.rows.filter((r) => r.st === 'weak').length + ' 個板塊' : '掃描完第一輪後開始計算', [['板塊', sc.rows.length || '—'], ['追蹤幣種', S.coins.length]])
      : sub === 'tech' ? pageHead('研究　技術', esc(state.settings.sym) + ' 的日線、週線與 AI 預測', [['價格', S.prices[state.settings.sym] > 0 ? fP(S.prices[state.settings.sym]) : '—']])
        : pageHead('研究　消息', '新聞、巨鯨與重大數據', [['新聞', (NW.items || []).length + ' 則'], ['下一個數據', nm ? esc(nm.name) : '—']]);
  const parts = sub === 'market' ? [briefHTML(), P.layers(), typeof regimeHTML === 'function' ? regimeHTML() : '', P.mood(), dataHTML()]
    : sub === 'sectors' ? [sectorHTML()]
      : sub === 'tech' ? [taHTML(), typeof krHTML === 'function' ? krHTML() : '']
        : [newsHTML() || '<section><h3>新聞</h3><div class="empty">練習行情不讀新聞，接上即時行情後才會出現。</div></section>', whaleHTML() || '<section><h3>巨鯨觀察員</h3><div class="empty">練習行情沒有大單和爆倉資料。</div></section>', calHTML()];
  return '<div class="page page-research">' + head + subNav('research') + grid(parts) + '</div>';
}
function viewAccount() {
  const sub = subOf('account');
  const eq = E.equity(state, S.prices);
  const mine = E.statsFor(E.mine(state));
  const r = E.RANKS[state.rank];
  const head = sub === 'learn' ? pageHead('帳戶　學習', '段位 ' + state.rank + '　' + esc(r.name), [['課程', LESSONS.filter((l) => lessonDone(l.id)).length + ' / ' + LESSONS.length]])
    : sub === 'settings' ? pageHead('帳戶　設定', '同步、顯示與資料', [['同步', esc(syncStatus())]])
      : pageHead(sub === 'perf' ? '帳戶　成績' : '帳戶　資產', fU(eq) + '<small> USDT</small>', [['可用', fU(state.cash)], ['你的交易', mine.n + ' 筆'], ['段位', state.rank + ' ' + esc(r.name)]]);
  let body;
  if (sub === 'learn') body = viewLearn();
  else if (sub === 'settings') body = statsParts().settings + '<section><h3>關於</h3><div class="list"><div class="row"><div class="row-main"><span>版本</span><span class="sub">搞錢 ' + APP_VER + '</span></div></div><div class="row"><div class="row-main"><span>雲端團隊</span><span class="sub">' + esc(cloudTeamTxt()) + '</span></div></div><div class="row"><div class="row-main"><span>資料存放</span><span class="sub">這台裝置；連上雲端同步後存在你自己的 GitHub Gist</span></div></div></div></section>';
  else {
    const p = statsParts();
    body = sub === 'perf' ? grid([p.perf, teamParts().myrisk(), coachHTML()]) : p.assets;
  }
  return '<div class="page page-account">' + head + subNav('account') + '<div class="pbody2 sub-' + sub + '">' + body + '</div></div>';
}
const NOTE_WHO = ['週報', '策略評審', '價格提醒', '雲端團隊', '團隊大腦'];
function notes() {
  const F = (TS.feed || []).filter((x) => NOTE_WHO.includes(x.who) || (x.who === '風控長' && /暫停|恢復|冷靜|上限/.test(x.text)) || /^你(把|暫停|恢復)/.test(x.text));
  const out = F.slice(-40).reverse().map((x) => ({ t: x.t, who: x.who, text: x.text }));
  const now = Date.now();
  const ev = MACRO_CAL.filter((e) => e.t > now && e.t < now + 12 * 3600000);
  const lf = lowFunds();
  if (lf) out.unshift({ t: now, who: '資金', text: lf, ev: true });
  for (const e of ev) out.unshift({ t: now, who: '重大數據', text: fHM(e.t) + ' 公布「' + e.name + '」，前 30 分鐘到後 1 小時團隊不進場', ev: true });
  return out;
}
function noteSeen() { try { return Number(localStorage.getItem(NKEY)) || 0; } catch (e) { return 0; } }
function noteUnread() { const s = noteSeen(); return notes().filter((x) => !x.ev && x.t > s).length; }
function noteBtnUpdate() {
  const b = $('#noteBtn');
  if (!b) return;
  const n = noteUnread();
  const h = n ? '<i>' + (n > 99 ? '99+' : n) + '</i>' : '';
  if (b.dataset.h !== h) { b.dataset.h = h; b.innerHTML = ICON.bell + h; b.setAttribute('aria-label', n ? '通知，' + n + ' 則未讀' : '通知'); b.classList.toggle('on', !!n); }
}
function noteRows(list) {
  const s = noteSeen();
  return list.length ? '<ol class="stream notes">' + list.map((x) => '<li class="' + (!x.ev && x.t > s ? 'new' : '') + '"><time>' + (x.ev ? '今天' : fHM(x.t)) + '</time><b>' + esc(x.who) + '</b><span>' + esc(x.text) + '</span></li>').join('') + '</ol>' : '<div class="empty">目前沒有通知。週報、策略淘汰或回歸、風控暫停、價格提醒、雲端接手都會出現在這裡。</div>';
}
function openNotes() {
  const list = notes();
  openSheet('notes', '<h2>通知</h2><p class="sub">週報、策略變動、風控、價格提醒、雲端值班和接下來 12 小時的重大數據。</p>' + noteRows(list) + '<div class="cta"><button class="btn quiet" data-act="x">關閉</button><button class="btn solid" data-act="nread">全部標為已讀</button></div>');
}
function layoutAct(act, id) {
  if (act === 'sub') {
    if (SUBS[S.view] && SUBS[S.view].some((x) => x[0] === id)) { S.sub[S.view] = id; render(); $('#view').scrollTop = 0; try { history.replaceState(null, '', routeHash()); } catch (e) { return true; } }
    return true;
  }
  if (act === 'notes') { openNotes(); return true; }
  if (act === 'nread') { try { localStorage.setItem(NKEY, String(Date.now())); } catch (e) { S.nseen = Date.now(); } noteBtnUpdate(); closeSheet(); toast('通知全部標為已讀'); return true; }
  return false;
}
