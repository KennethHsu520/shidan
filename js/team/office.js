const CREW = [
  { id: 'cd', name: '市場總監', role: '判斷大盤方向', who: ['市場總監'], desc: '每分鐘看比特幣 1 小時線的 4 項指標，加上結構層、資金層、觸發層三層判斷，決定今天偏多、偏空還是盤整。' },
  { id: 'hunt', name: '機會獵人', role: '掃描訊號', who: ['掃描器', '機會獵人'], desc: '每分鐘掃描前 100 大幣的 5 分 K：突破、拉回、反彈、0.618 回檔、聖杯、收斂突破、力竭錘子，找出值得做的訊號並評級。' },
  { id: 'trader', name: '交易員', role: '下單與管單', who: ['交易員'], desc: '照交易計畫進場、移動停損、停利和時間到出場；每筆都寫進團隊筆記。' },
  { id: 'risk', name: '風控長', role: '防守規則', who: ['風控長'], get desc() { const R = riskLim(); return '每日虧損 ' + pctN(R.day) + '、每週 ' + pctN(R.week) + '、回落 ' + pctN(R.halt) + '、同時風險 ' + pctN(R.open) + '、同方向 ' + pctN(R.side) + '、連賠冷靜、比特幣急動暫停。這些是硬性規定。'; } },
  { id: 'judge', name: '策略評審', role: '策略淘汰制', who: ['策略評審', '週報'], desc: '每種策略看最近 20 筆實戰：賺的加權、賠的降權、統計上確定賠錢才淘汰；淘汰後由影子單證明恢復才回歸。每週一出週報。' },
  { id: 'con', name: '反方審查', role: '找反對理由', who: ['反方審查'], desc: '每筆進場前列出反對理由，太多就不做，理由寫進筆記。門檻依影子單自動調整。' },
  { id: 'brain', name: '團隊大腦', role: '學習與守則', who: ['團隊大腦', '團隊守則'], desc: '把時光機、實戰、影子單的結果整理成守則。只有統計上站得住的條件才會變成「避開」或「偏好」。' },
  { id: 'tm', name: '時光機', role: '回測與補跑', who: ['時光機'], desc: '讀 14 天 5 分 K 回測每種策略，切成前 70% 和最近 30% 檢查過度擬合；你不在的時間會補跑。' },
  { id: 'shadow', name: '影子單', role: '檢查沒做的單', who: ['影子單'], desc: '團隊沒做的每個訊號都在背後照出場計畫跑完，看每一關是不是擋太多或擋太少。' },
  { id: 'thesis', name: '論點追蹤', role: '盯進場理由', who: ['論點追蹤'], desc: '記下每筆單進場時成立的理由，兩項以上翻轉或出現重大壞消息就提早出場。' },
  { id: 'whale', name: '巨鯨觀察員', role: '大單與爆倉', who: ['巨鯨觀察員'], desc: '追蹤大單、爆倉和大戶多空比，只當參考；方向相反且金額很大才算一個反方理由。' },
  { id: 'reg', name: '體質分析師', role: '市場體質與相對強弱', who: ['體質分析師'], desc: '每小時算市場體質 0～100 分（比特幣趨勢、山寨幣參與度、資金費率、回撤與波動、30 天動能、市佔率）、比特幣派發日和底部確認，並把所有幣依 72 小時漲跌排出強弱。這些都當學習條件，用實際成績決定份量。' },
  { id: 'kron', name: 'AI 預測員', role: 'Kronos K 線預測', who: ['AI 預測員'], desc: '每小時用開源模型 Kronos 預測主要幣種未來 24 小時，給出上漲機率和價格區間。先當影子條件，用實際成績證明有用才算進團隊判斷。' },
  { id: 'news', name: '新聞分析', role: '讀新聞', who: ['新聞'], desc: '每 5 分鐘讀新聞，判斷好壞與幣種；駭客、下架、停止提款這類重大壞消息會擋住買漲。' },
  { id: 'data', name: '資料查核員', role: '資料品質', who: ['資料查核員'], desc: '檢查行情、資金費率、未平倉、恐懼貪婪是否讀得到；有幣沒有報價就先不進場。' },
  { id: 'cloud', name: '雲端值班', role: '24 小時接手', who: ['雲端團隊'], desc: '網頁關掉後，GitHub 上的雲端團隊每小時上班 50 分鐘，用真實行情接手；你打開手機時它會讓給手機。' }
];
const ST_TXT = { on: '工作中', idle: '待命', off: '暫停', warn: '警示' };
function crewLast(c) {
  const F = TS.feed || [];
  for (let i = F.length - 1; i >= 0; i--) if (c.who.includes(F[i].who)) return F[i];
  return null;
}
function crewToday(c) {
  const d0 = dayStart(Date.now());
  return (TS.feed || []).filter((x) => x.t >= d0 && c.who.includes(x.who)).length;
}
function cloudOn() {
  if (RUNNER) return true;
  const r = SY.remote;
  return !!(r && r.dev === 'runner' && Date.now() - r.t < 70 * 60000);
}
function crewState(c) {
  const now = Date.now();
  const live = teamReady();
  const on = TS.auto && state.settings.teamPct > 0;
  const P = teamPos();
  const down = !live ? '等行情連上才會開始工作' : null;
  if (c.id === 'cd') {
    const rg = TS.regime;
    if (!rg) return { st: live ? 'on' : 'off', task: down || '讀取比特幣走勢' };
    const ly = layers('long', now);
    return { st: 'on', task: (rg.dir === 'up' ? '大盤偏多' : rg.dir === 'down' ? '大盤偏空' : '大盤盤整') + '，24 小時 ' + fPct(rg.chg) + '；' + lyVerdict(ly) };
  }
  if (c.id === 'hunt') {
    if (down) return { st: 'off', task: down };
    const next = Math.max(0, Math.round((TS.nextScan - now) / 1000));
    const n = TS.signals.filter((s) => (s.dec && s.dec.go) || s.grade === 'A' || s.grade === 'B').length;
    return { st: 'on', task: TS.scanning ? '正在掃描前 ' + S.coins.length + ' 大幣' : TS.lastScan ? fHM(TS.lastScan) + ' 掃完 ' + S.coins.length + ' 個幣，手上 ' + n + ' 個值得看的訊號；' + next + ' 秒後再掃' : '準備第一次掃描' };
  }
  if (c.id === 'trader') {
    if (P.length) return { st: 'on', task: '管理 ' + P.length + ' 筆單：' + P.slice(0, 4).map((p) => p.sym + ' ' + SIDE[p.side]).join('、') + (P.length > 4 ? ' 等' : '') };
    if (!on) return { st: 'idle', task: '你關掉了自己找單，等你交代' };
    return { st: down ? 'off' : 'idle', task: down || '手上沒有單，等下一個值得做的訊號（24 小時已開 ' + dayTrades() + ' / ' + dayMax() + ' 筆）' };
  }
  if (c.id === 'risk') {
    const g = guard();
    const pc = g.A > 0 ? (g.open / g.A) * 100 : 0;
    if (g.block || TS.halt) return { st: 'warn', task: '擋下新單：' + (g.block || '團隊暫停中') };
    return { st: 'on', task: '今天 ' + fPct(g.dayF) + '、從高點回落 ' + (g.dd * 100).toFixed(1) + '%、同時承擔風險 ' + pc.toFixed(1) + '%、連賠 ' + g.streak + ' 筆' + (g.mult < 1 ? '；' + g.notes.join('、') : '') };
  }
  if (c.id === 'judge') {
    const A = stratAll();
    const k = (s) => A.filter((e) => e.st === s).length;
    const parts = [['boost', '加權'], ['normal', '正常'], ['new', '觀察中'], ['probe', '回歸試用'], ['cut', '降權'], ['bench', '淘汰']].filter(([s]) => k(s)).map(([s, l]) => k(s) + ' 個' + l);
    return { st: 'on', task: A.length + ' 種策略：' + parts.join('、') };
  }
  if (c.id === 'con') {
    const d0 = dayStart(now);
    const n = (TS.shadows || []).filter((x) => x.barT >= d0 && x.cat === 'con').length;
    return { st: live ? 'on' : 'off', task: conMax() + ' 個以上反對理由就' + (isBold() ? '只用小量做' : '不做') + '；今天擋下 ' + n + ' 筆' };
  }
  if (c.id === 'brain') {
    const R = TS.rules || [];
    if (!TS.kb) return { st: 'on', task: '等時光機讀完資料再訂守則' };
    return { st: 'on', task: '避開 ' + R.filter((r) => r.kind === 'avoid').length + ' 條、偏好 ' + R.filter((r) => r.kind === 'prefer').length + ' 條；預估要 ' + L.fmtR(TS.tune ? TS.tune.est : 0.1) + ' 以上才做' };
  }
  if (c.id === 'tm') {
    if (TS.replaying) return { st: 'on', task: '補跑你不在的時間：' + TS.rpDone + ' / ' + TS.rpTotal + ' 個幣' };
    if (TS.loading) return { st: 'on', task: '讀取 14 天資料 ' + TS.loaded + ' / ' + TS.total };
    if (!TS.results) return { st: down ? 'off' : 'idle', task: down || '等行情連上後開始回測' };
    const R = Object.values(TS.results);
    return { st: 'idle', task: '回測完成：A 級 ' + R.filter((r) => r.grade === 'A').length + ' 個、B 級 ' + R.filter((r) => r.grade === 'B').length + ' 個' + (TS.loadedAt ? '，' + fHM(TS.loadedAt) + ' 讀的資料' : '') };
  }
  if (c.id === 'shadow') {
    const X = TS.shadows || [];
    const vs = vetoStats(7);
    return { st: X.some((x) => x.r == null) ? 'on' : 'idle', task: '還在跑 ' + X.filter((x) => x.r == null).length + ' 筆' + (vs.n ? '；過去 7 天被擋的單平均 ' + L.fmtR(vs.avg) + '（' + vs.n + ' 筆）' : '') };
  }
  if (c.id === 'thesis') {
    const n = P.filter((p) => { const j = TS.journal.find((x) => x.id === p.id); return j && j.th && j.th.length; }).length;
    const shaky = P.filter((p) => { const j = TS.journal.find((x) => x.id === p.id); return j && j.thb && j.thb.length; }).length;
    return { st: n ? (shaky ? 'warn' : 'on') : 'idle', task: n ? '盯 ' + n + ' 筆單的進場理由' + (shaky ? '，' + shaky + ' 筆開始動搖' : '，全部成立') : '手上沒有要追蹤的單' };
  }
  if (c.id === 'whale') {
    if (S.mode !== 'live') return { st: 'off', task: '練習行情沒有大單資料' };
    return { st: 'on', task: '追蹤大單與爆倉（' + (WH.lSrc === 'gate' ? 'Gate.io' : '幣安') + '）、大戶多空比' };
  }
  if (c.id === 'news') {
    if (S.mode !== 'live') return { st: 'off', task: '練習行情不讀新聞' };
    if (NW.ok === false) return { st: 'warn', task: '新聞來源暫時讀不到，團隊照常用其他資料' };
    const n = (NW.items || []).length;
    return { st: NW.loading ? 'on' : 'idle', task: NW.loading ? '讀新聞中' : n + ' 則新聞' + (NW.t ? '，' + fHM(NW.t) + ' 更新，5 分鐘後再讀' : '') };
  }
  if (c.id === 'data') {
    if (S.mode === 'sim') return { st: 'warn', task: '目前是練習行情，不是真實價格' };
    if (S.mode !== 'live' || S.stale) return { st: 'warn', task: '行情斷線，重新連線中' };
    return { st: 'on', task: '行情即時；期貨資料 ' + srcName() + (MD.t ? '（' + fHM(MD.t) + '）' : '讀取中') + (MD.fg.length ? '；恐懼貪婪 ' + MD.fg[MD.fg.length - 1].v : '') };
  }
  if (c.id === 'kron') {
    if (S.mode !== 'live') return { st: 'off', task: '練習行情不預測' };
    if (typeof KR === 'undefined' || !KR.d) return { st: KR && KR.err ? 'warn' : 'idle', task: KR && KR.err ? KR.err + '，稍後重試' : '讀取預測中' };
    const fresh = Object.keys(KR.d.coins).filter((s) => krCoin(s));
    const b = KR.d.bt && KR.d.bt.h4;
    return { st: fresh.length ? 'on' : 'idle', task: (fresh.length ? fresh.length + ' 個幣有最新預測（' + fHM(KR.d.made) + '）' : '等下一次整點預測') + (b && b.n ? '；回測 4 小時方向命中 ' + Math.round(b.hit * 100) + '%' : '') };
  }
  if (c.id === 'reg') {
    if (S.mode !== 'live') return { st: 'off', task: '練習行情不算市場體質' };
    const r = typeof rgAt === 'function' ? rgAt(Date.now()) : null;
    if (!r) return { st: RG.busy || !RG.t ? 'on' : 'warn', task: RG.busy || !RG.t ? '讀取日線資料中' : '資料不足，算不出市場體質' };
    const d = distAt(Date.now());
    return { st: 'on', task: '市場體質 ' + Math.round(r.score) + ' 分（' + RG_ZONE[r.zone] + '）' + (d ? '；派發日 ' + d.n + ' 天' : '') + (RG.live ? '；' + RG.live.n + ' 個幣排出強弱' : '') };
  }
  if (c.id === 'cloud') {
    if (RUNNER) return { st: 'on', task: TS.yield ? '手機在用，讓給手機' : '值班中' };
    if (cloudOn()) return { st: 'on', task: '值班中，' + fHM(SY.remote.t) + ' 上傳過' };
    return { st: 'idle', task: cloudTeamTxt() };
  }
  return { st: 'idle', task: '' };
}
function crewRow(c) {
  const s = crewState(c);
  const last = crewLast(c);
  const n = crewToday(c);
  return '<button class="crew" data-act="tcrew" data-id="' + c.id + '"><span class="av">' + esc(c.name.slice(0, 1)) + '</span><span class="cm"><span class="cn"><b>' + esc(c.name) + '</b><small>' + esc(c.role) + '</small><span class="cst s-' + s.st + '"><i></i>' + ST_TXT[s.st] + '</span></span><span class="ct">' + esc(s.task) + '</span>' + (last ? '<span class="cl">' + esc(fAgoS(last.t)) + '　' + esc(last.text.length > 70 ? last.text.slice(0, 70) + '…' : last.text) + '</span>' : '') + '</span><span class="cc"><b>' + n + '</b><small>今天</small></span></button>';
}
function fAgoS(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return '剛剛';
  if (m < 60) return m + ' 分鐘前';
  if (m < 24 * 60) return Math.floor(m / 60) + ' 小時前';
  return fT(t);
}
function streamHTML(filter) {
  const F = (TS.feed || []).filter((x) => !filter || filter.includes(x.who)).slice(-24).reverse();
  const nameOf = (w) => { const c = CREW.find((x) => x.who.includes(w)); return c ? c.name : w; };
  return F.length ? '<ol class="stream">' + F.map((x) => '<li><time>' + fHM(x.t) + '</time><b>' + esc(nameOf(x.who)) + '</b><span>' + esc(x.text) + '</span></li>').join('') + '</ol>' : '<div class="empty">團隊開始工作後，每個成員做了什麼都會即時出現在這裡。</div>';
}
function officeHTML() {
  const now = Date.now();
  const S0 = CREW.map((c) => crewState(c));
  const working = S0.filter((s) => s.st === 'on' || s.st === 'warn').length;
  const d0 = dayStart(now);
  const acts = (TS.feed || []).filter((x) => x.t >= d0).length;
  const opened = TS.journal.filter((j) => !j.cancel && j.src !== 'deleg' && j.t0 >= d0).length;
  const skipped = (TS.shadows || []).filter((x) => x.barT >= d0).length;
  const C = closedTeam().filter((j) => j.src !== 'deleg' && j.t1 >= d0);
  const R = C.reduce((a, j) => a + j.r, 0);
  const on = TS.auto && state.settings.teamPct > 0;
  const where = RUNNER ? '雲端值班中' : !teamReady() ? '等行情連上' : TS.halt ? '風控長暫停了團隊交易' : on ? '在這台裝置上班，網頁關掉後雲端接手' : '只找訊號，不自己下單';
  const kpi = (l, v, c) => '<div><label>' + l + '</label><b class="' + (c || '') + '">' + v + '</b></div>';
  return '<section class="office"><div class="ohead"><div><div class="eyebrow">交易團隊　' + esc(where) + '</div><h1>' + CREW.length + ' 位成員，' + working + ' 位正在工作</h1></div><div class="kpis">' +
    kpi('今天的動作', acts) + kpi('今天開單', opened) + kpi('今天沒做', skipped) + kpi('今天結算', C.length ? L.fmtR(R) : '—', C.length ? cls(R) : '') + '</div></div>' +
    '<div class="ogrid"><div class="roster">' + CREW.map(crewRow).join('') + '</div><aside class="live"><h3 class="hrow">即時動態<span class="sub">' + (TS.feed || []).length + ' 則</span></h3>' + streamHTML() + '<p class="say">每一則都是團隊真的做過的事，手機和雲端值班的紀錄會同步合併。點成員看他的全部紀錄。</p></aside></div></section>';
}
function crewSheet(id) {
  const c = CREW.find((x) => x.id === id);
  if (!c) return;
  const s = crewState(c);
  openSheet('crew', '<div class="sub">' + esc(c.role) + '</div><h2>' + esc(c.name) + '<span class="cst s-' + s.st + '" style="margin-left:10px"><i></i>' + ST_TXT[s.st] + '</span></h2><p class="say">' + esc(c.desc) + '</p><h4 class="rh">現在</h4><p class="say">' + esc(s.task) + '</p><h4 class="rh">工作紀錄</h4>' + streamHTML(c.who) + '<div class="cta"><button class="btn quiet" data-act="x">關閉</button></div>');
}
