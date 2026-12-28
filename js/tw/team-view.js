const ST_TXT = { on: '工作中', idle: '待命', off: '暫停', warn: '警示' };
const HL_TXT = { on: '上場', watch: '觀察', bench: '淘汰', new: '樣本不足' };
const VK = { bench: '策略被淘汰', rule: '碰到避開守則', est: '預估不划算', con: '反方理由太多', dup: '已經持有', sec: '同產業太多', full: '持股已滿', money: '額度不夠', risk: '總風險已滿', warn: '處置股', guard: '風控暫停', ex: '快除權息', off: '自動交易關閉', gap: '開盤跳太高' };
const CREW = [
  { id: 'lead', who: ['市場總監'], name: '市場總監', role: '定大方向', desc: '額度分三份：四成長抱 0050，四成抱動能最強的 5 檔，兩成做短線。每天收盤後看加權指數的年線、季線和市場寬度，排出隔天的計畫。' },
  { id: 'scout', who: ['機會獵人'], name: '機會獵人', role: '找進場點', desc: '每天用 10 種策略掃過名單上每一檔股票，把出現訊號的交給大腦估算。' },
  { id: 'trader', who: ['交易員'], name: '交易員', role: '開盤下單、管出場', desc: '照計畫在開盤買賣，跳空超過 3% 不追。短線單賺 1.5R 之後把停損往上移，抱太久沒走出來就換掉。' },
  { id: 'risk', who: ['風控長'], name: '風控長', role: '控制虧損', desc: '短線每筆最多賠額度的 0.5%，全部加起來不超過 3%。短線一週賠 10% 或從高點回落 20% 就強制休息。0050 和動能股照月份調整，不因為一兩天大跌就砍掉。' },
  { id: 'judge', who: ['策略評審', '週報'], name: '策略評審', role: '淘汰沒用的策略', desc: '每種策略都要扣掉手續費和稅再算成績。最近表現差的先下場，只用影子單觀察，回穩才重新上場。' },
  { id: 'con', who: [], name: '反方審查', role: '專找不該買的理由', desc: '每個訊號都要先列出反對理由：法人賣超、融資暴增、離月線太遠、產業轉弱。理由太多就擋下。' },
  { id: 'brain', who: ['團隊大腦'], name: '團隊大腦', role: '從歷史學習', desc: '把過去幾年每一個訊號的結果都算過一遍，找出哪些情況容易成功、哪些容易失敗。前後兩段時間都成立才寫成守則。' },
  { id: 'time', who: [], name: '時光機', role: '重演歷史', desc: '用當時看得到的資料，把團隊的做法從頭跑一遍，跟同期抱 0050 比。' },
  { id: 'shadow', who: ['影子單'], name: '影子單', role: '追蹤放掉的單', desc: '沒買的訊號也會記下來，看後來是賺是賠。放掉太多會賺的，就把進場門檻調低。' },
  { id: 'chips', who: [], name: '籌碼分析師', role: '看法人和融資', desc: '看外資、投信最近 10 天買賣超，以及融資增減。投信連續買超是台股比較有證據的訊號之一。' },
  { id: 'rev', who: [], name: '營收分析師', role: '看每月營收', desc: '台股每月 10 日前公布營收。找出近 3 個月創高、年增兩成以上的公司，只用公布之後的日期計算，不偷看。' },
  { id: 'mom', who: ['動能選股員'], name: '動能選股員', role: '每月換股', desc: '每個月第一個交易日，把名單上的股票照近 20、60、120 天的漲幅排名，抱最強而且站上季線的 5 檔。掉出前 16 名才換，減少手續費。' },
  { id: 'sec', who: [], name: '產業觀察員', role: '比較各產業強弱', desc: '把 20 天報酬扣掉大盤，排出目前強勢和弱勢的產業。同一產業最多買兩檔。' },
  { id: 'news', who: ['價格提醒'], name: '行事曆管理員', role: '盯大事和除權息', desc: '盯營收公布、台積電法說會、央行會議、期貨結算和除權息，長假前自動減量。' },
  { id: 'data', who: ['資料查核員'], name: '資料查核員', role: '檢查資料', desc: '檢查歷史資料有沒有到最新一天、還原權息後的價格是否合理，資料不完整就不讓團隊下單。' },
  { id: 'cloud', who: ['雲端團隊'], name: '雲端值班', role: '你不在的時候接手', desc: '網頁關掉之後，由 GitHub 上的雲端團隊在開盤和收盤後自動執行，跟手機共用同一份資料。' }
];
function crewState(c) {
  const B = DT.B;
  const P = TS.plan;
  const on = teamOn();
  const se = sess();
  const st = (s, task) => ({ st: s, task });
  const wait = DT.busy ? st('on', '歷史資料下載中 ' + DT.done + ' / ' + DT.of) : st('idle', '等歷史資料');
  const g = S.gd || (S.gd = guard());
  const i = B ? B.n - 1 : 0;
  switch (c.id) {
    case 'lead': return !BR.rg ? wait : st('on', '大盤' + BR.rg.name + '，四成 0050、四成動能股、兩成短線');
    case 'scout': return !P ? wait : st('on', fDay(P.day) + ' 掃出 ' + P.found + ' 個訊號');
    case 'trader': { if (!on) return st('off', '沒有開自動交易'); const o = state.orders.filter((x) => x.owner === 'team').length; return st(teamPos().length || o ? 'on' : 'idle', '手上 ' + teamPos().length + ' 檔' + (o ? '，' + fDay(se.next) + ' 開盤有 ' + o + ' 張單' : '')); }
    case 'risk': return g.block ? st('warn', g.block) : st('on', g.notes.length ? g.notes.join('、') : '目前承擔 ' + (g.openRisk * 100).toFixed(1) + '% 的風險，規則全部正常');
    case 'judge': { if (!BR.kb) return wait; const n = TB.KEYS.filter((k) => BR.health[k].st === 'bench').length; return st('on', n ? '淘汰 ' + n + ' 種策略：' + TB.KEYS.filter((k) => BR.health[k].st === 'bench').map(typeName).join('、') : '10 種策略都還能上場'); }
    case 'con': { if (!P) return wait; const n = P.list.filter((x) => !x.qty).length; return st('on', '這次擋下 ' + n + ' 個訊號'); }
    case 'brain': return !BR.kb ? wait : st(BR.busy ? 'on' : 'idle', '讀過 ' + BR.kb.n.toLocaleString('en-US') + ' 筆歷史訊號，' + BR.rules.length + ' 條守則');
    case 'time': return !BR.walk ? wait : st('idle', '重演 ' + BR.walk.years.toFixed(1) + ' 年：團隊 ' + fPct(BR.walk.stat.ret, 0) + '，0050 ' + fPct(BR.walk.bstat.ret, 0));
    case 'shadow': { const n = TS.sigs.filter((s) => s.act === 'probe').length; return st(n ? 'on' : 'idle', '追蹤 ' + n + ' 個沒買的訊號，門檻 ' + TB.fmtR(TS.gate)); }
    case 'chips': { if (!B) return wait; const L0 = Object.keys(B.book).filter((s) => B.book[s].x.t10[i] > 0.02 && B.book[s].x.tdays[i] >= 6); return st('on', L0.length ? '投信連買：' + L0.slice(0, 4).map(nm).join('、') : '沒有投信明顯連買的股票'); }
    case 'rev': { if (!B) return wait; const L0 = Object.keys(B.book).filter((s) => B.book[s].x.rs[i] && B.book[s].x.rs[i].strong); return st('on', L0.length ? L0.length + ' 檔營收創高：' + L0.slice(0, 4).map(nm).join('、') : '目前沒有營收明顯創高的股票'); }
    case 'mom': { if (!B) return wait; const L0 = momTable().slice(0, 5); return st('on', '目前最強：' + L0.map((x) => nm(x.sym)).join('、')); }
    case 'sec': { const s = secRows(); return s.length ? st('on', '最強 ' + s[0].name + '，最弱 ' + s[s.length - 1].name) : wait; }
    case 'news': { const e = nextEvents(1)[0]; return st('on', e ? '下一件：' + fDay(e.d) + ' ' + e.name : '行事曆要更新了'); }
    case 'data': return DT.err ? st('warn', DT.err) : !DT.last ? wait : st(DT.busy ? 'on' : 'idle', Object.keys(B ? B.book : {}).length + ' 檔資料到 ' + fDay(DT.last) + (dataReady() ? '，可以下單' : '，等最新一天'));
    case 'cloud': return RUNNER ? st('on', '現在就是雲端團隊') : st(SY.remote && SY.remote.dev === 'runner' ? 'on' : 'off', syncStatus() === '未連線' ? '還沒連上雲端同步' : cloudTeamTxt());
    default: return st('idle', '');
  }
}
function crewFeed(c) { return TS.feed.filter((x) => c.who.includes(x.who)); }
function streamHTML(list, n) {
  const F = list.slice(-(n || 24)).reverse();
  return F.length ? '<ol class="stream">' + F.map((x) => '<li><time>' + fWhen(x.t) + '</time><b>' + esc(x.who) + '</b><span>' + esc(x.text) + '</span></li>').join('') + '</ol>' : '<div class="empty">團隊開始工作後，做了什麼都會出現在這裡。</div>';
}
function crewRow(c) {
  const s = crewState(c);
  const F = crewFeed(c);
  const last = F[F.length - 1];
  const k = R.dayKey(now0());
  const n = F.filter((x) => R.dayKey(x.t) === k).length;
  return '<button class="crew" data-act="tcrew" data-id="' + c.id + '"><span class="av">' + esc(c.name.slice(0, 1)) + '</span><span class="cm"><span class="cn"><b>' + esc(c.name) + '</b><small>' + esc(c.role) + '</small><span class="cst s-' + s.st + '"><i></i>' + ST_TXT[s.st] + '</span></span><span class="ct">' + esc(s.task) + '</span>' + (last ? '<span class="cl">' + fWhen(last.t) + '　' + esc(last.text.length > 70 ? last.text.slice(0, 70) + '…' : last.text) + '</span>' : '') + '</span>' + (c.who.length ? '<span class="cc"><b>' + n + '</b><small>今天</small></span>' : '') + '</button>';
}
function crewSheet(id) {
  const c = CREW.find((x) => x.id === id);
  if (!c) return;
  const s = crewState(c);
  openSheet('crew', '<div class="sub">' + esc(c.role) + '</div><h2>' + esc(c.name) + '<span class="cst s-' + s.st + '" style="margin-left:10px"><i></i>' + ST_TXT[s.st] + '</span></h2><p class="say">' + esc(c.desc) + '</p><h4 class="rh">現在</h4><p class="say">' + esc(s.task) + '</p>' + (c.who.length ? '<h4 class="rh">工作紀錄</h4>' + streamHTML(crewFeed(c)) : '') + '<div class="cta"><button class="btn quiet" data-act="x">關閉</button></div>');
}
function quotaHTML() {
  const st = state.settings;
  const b = budget();
  const on = teamOn();
  return '<section><h3>團隊額度</h3>' + seg('tpct', { 0: '不給', 0.25: '25%', 0.5: '50%', 0.75: '75%', 1: '全部' }, st.teamPct) + '<div class="calc" style="margin-top:12px"><div><span>額度</span><b>' + fU(b.A) + ' 元</b></div><div><span>已經買的</span><b>' + fU(b.used) + ' 元</b></div><div><span>還能用</span><b>' + fU(b.free) + ' 元</b></div></div><div class="cta">' + (on ? '<button class="btn" data-act="hpause">暫停自動交易</button>' : '<button class="btn solid" data-act="hgive">開始自動交易</button>') + '<button class="btn quiet" data-act="rescan"' + (dataReady() ? '' : ' disabled') + '>重新做一次計畫</button></div></section>';
}
function officeHTML() {
  const S0 = CREW.map(crewState);
  const w = S0.filter((s) => s.st === 'on' || s.st === 'warn').length;
  const k = R.dayKey(now0());
  const acts = TS.feed.filter((x) => R.dayKey(x.t) === k).length;
  const P = TS.plan;
  const on = teamOn();
  const where = RUNNER ? '雲端值班中' : TS.halt ? '風控長暫停了交易' : !dataReady() ? (DT.busy ? '正在讀歷史資料' : '等最新收盤資料') : on ? (sess().live ? '盤中，照計畫執行' : '盤後，準備下一個交易日') : '只找訊號，不下單';
  const kpi = (l, v, c) => '<div><label>' + l + '</label><b class="' + (c || '') + '">' + v + '</b></div>';
  const g = guard();
  return '<section class="office"><div class="ohead"><div><div class="eyebrow">台股交易團隊　' + esc(where) + '</div><h1>' + CREW.length + ' 位成員，' + w + ' 位正在工作</h1></div><div class="kpis">' + kpi('今天的動作', acts) + kpi('手上', teamPos().length + ' 檔') + kpi('開盤要買', P ? planLeft().length + holdLeft().length + ' 檔' : '—') + kpi('累計', fS(g.pnl), cls(g.pnl)) + '</div></div>' + subNav('team') +
    '<div class="ogrid"><div class="roster">' + CREW.map(crewRow).join('') + '</div><aside class="live"><h3 class="hrow">即時動態<span class="sub">' + TS.feed.length + ' 則</span></h3>' + streamHTML(TS.feed) + '<p class="say">每一則都是團隊真的做過的事。點成員看他的全部紀錄。</p></aside></div></section>';
}
function walkHTML() {
  const w = BR.walk;
  if (!w) return '<section><h3>時光機</h3><div class="empty">' + (DT.busy ? '歷史資料下載中 ' + DT.done + ' / ' + DT.of : '等歷史資料讀完就會自動重演。') + '</div></section>';
  const a = w.stat, b = w.bstat;
  const r = (l, f) => '<div class="tr"><span>' + l + '</span><b>' + f(a) + '</b><b>' + f(b) + '</b></div>';
  const better = a.ret > b.ret, calmer = a.dd < b.dd;
  return '<section><h3>時光機　過去 ' + w.years.toFixed(1) + ' 年重演</h3><canvas class="spark tall" id="walkCv" aria-label="團隊做法和 0050 的累計報酬比較"></canvas><div class="tbl"><div class="tr th"><span></span><b>團隊做法</b><b>一直抱 0050</b></div>' + r('總報酬', (x) => '<span class="' + cls(x.ret) + '">' + fPct(x.ret, 0) + '</span>') + r('平均每年', (x) => fPct(x.cagr, 1)) + r('最深回落', (x) => (x.dd * 100).toFixed(0) + '%') + r('夏普值', (x) => x.sharpe.toFixed(2)) + '</div><p class="say">' + (better && calmer ? '這段期間團隊賺得比較多，過程也比較平穩。' : better ? '這段期間團隊賺得比較多，但中間跌得比 0050 深。' : calmer ? '這段期間團隊賺得比抱 0050 少，換來的是中間跌得比較淺。' : '這段期間團隊輸給一直抱著 0050。') + '重演用的是當時看得到的資料，已扣手續費和稅，短線 ' + w.trades.length + ' 筆，動能換股 ' + w.mom.length + ' 次。</p>' + (DEMO ? '' : '<p class="say"><b>這張圖偏樂觀，要打折看。</b>名單是現在的大公司，等於先知道誰活下來。我們另外用 175 檔股票重測，每個月只從當時成交最熱的 80 檔裡挑，不管後來有沒有變差：2022 年 8 月到 2026 年 12 月，0050 加動能是 +295%，一直抱 0050 是 +224%；但中間最深跌 35%，比 0050 的 28% 更深。</p>') + '<p class="say">過去不代表未來。' + (DEMO ? '<b>現在是練習行情，數字是假的。</b>' : '') + '</p></section>';
}
function navHTML() {
  const N = TS.nav;
  const g = guard();
  const n = closedTeam();
  return '<section><h3>實際成績' + (TS.start ? '　' + fDay(TS.start) + ' 起' : '') + '</h3><div class="acc"><div><label>累計賺賠</label><b class="' + cls(g.pnl) + '">' + fS(g.pnl) + '</b><small>佔額度 ' + fPct(g.pnl / Math.max(1, g.b.A)) + '</small></div><div><label>同期 0050</label>' + (N.length > 1 ? '<b class="' + cls(N[N.length - 1].b / N[0].b - 1) + '">' + fPct(N[N.length - 1].b / N[0].b - 1) + '</b>' : '<b>—</b>') + '<small>一直抱著的話</small></div><div><label>結束</label><b>' + n.length + ' 筆</b><small>' + (n.length ? '平均 ' + TB.fmtR(TB.mean(n.map((j) => j.r))) : '還沒有') + '</small></div></div>' + (N.length > 2 ? '<canvas class="spark tall" id="navCv" aria-label="團隊實際成績和 0050 比較"></canvas>' : '<p class="say">累積 3 個交易日後會畫出和 0050 的比較圖。</p>') + '</section>';
}
function stratHTML() {
  if (!BR.kb) return '<section><h3>10 種策略</h3><div class="empty">等歷史資料讀完。</div></section>';
  const K = TB.KEYS.slice().sort((a, b) => BR.kb.types[b].est - BR.kb.types[a].est);
  return '<section><h3>10 種策略　扣掉手續費和稅</h3><div class="list">' + K.map((k) => { const t = BR.kb.types[k], h = BR.health[k]; return '<button class="row" data-act="tstrat" data-id="' + k + '"><div class="row-main"><div><b>' + esc(typeName(k)) + '</b><span class="tag' + (h.st === 'bench' ? ' who-t' : '') + '">' + HL_TXT[h.st] + '</span><div class="sub">' + t.n + ' 次　勝率 ' + (t.n ? Math.round(t.win * 100) + '%' : '—') + '　最近 ' + TB.fmtR(h.m) + '</div></div><div class="right"><b class="' + cls(t.m) + '">' + (t.n ? TB.fmtR(t.m) : '—') + '</b><div class="sub">比 0050 ' + (t.n ? TB.fmtR(t.x) : '—') + '</div></div></div></button>'; }).join('') + '</div><p class="say">1R 是一筆交易願意賠的金額。平均 +0.2R 代表長期每筆多賺願意賠金額的兩成。</p></section>';
}
function stratSheet(k) {
  const T = TB.TYPES[k];
  if (!T || !BR.kb) return;
  const t = BR.kb.types[k], h = BR.health[k], r = BR.rob && BR.rob[k];
  const ex = (BR.S || []).filter((s) => s.type === k && s.res.st === 'done').slice(-8).reverse();
  openSheet('strat', '<div class="sub">' + (T.side === 'short' ? '放空策略' : '買進策略') + '　' + HL_TXT[h.st] + '</div><h2>' + esc(T.name) + '</h2><p class="say">' + esc(T.why) + '。</p><div class="calc"><div><span>歷史次數</span><b>' + t.n + '</b></div><div><span>勝率</span><b>' + (t.n ? Math.round(t.win * 100) + '%' : '—') + '</b></div><div><span>平均每筆</span><b class="' + cls(t.m) + '">' + TB.fmtR(t.m) + '</b></div><div><span>扣掉同期 0050</span><b class="' + cls(t.x) + '">' + TB.fmtR(t.x) + '</b></div><div><span>前半段／後半段</span><b>' + TB.fmtR(t.half[0]) + '／' + TB.fmtR(t.half[1]) + '</b></div>' + (r ? '<div><span>換 9 組參數，幾組贏 0050</span><b>' + r.good + ' / ' + r.of + '</b></div>' : '') + '</div><p class="sub" style="margin-top:10px">依據：' + esc(T.src) + '</p>' + (ex.length ? '<h4 class="rh">最近的例子</h4><div class="list">' + ex.map((s) => '<div class="row"><div class="row-main"><div><b>' + esc(nm(s.sym)) + '</b><div class="sub">' + fDay(s.res.day0) + ' → ' + fDay(s.res.day1) + '　' + s.res.held + ' 天　' + ({ sl: '停損', tp: '停利', time: '時間到' }[s.res.why] || '') + '</div></div><div class="right"><b class="' + cls(s.res.r) + '">' + TB.fmtR(s.res.r) + '</b></div></div></div>').join('') + '</div>' : '') + '<div class="cta"><button class="btn quiet" data-act="x">關閉</button></div>');
}
function weeksHTML() {
  return '<section><h3>週報</h3>' + (TS.weeks.length ? '<div class="tbl"><div class="tr th"><span>週</span><b>結束</b><b>團隊</b><b>0050</b></div>' + TS.weeks.slice(0, 12).map((w) => '<div class="tr"><span>' + fDay(w.w) + '</span><b>' + w.n + ' 筆</b><b class="' + cls(w.nav || 0) + '">' + (w.nav == null ? '—' : fPct(w.nav, 1)) + '</b><b class="' + cls(w.bench || 0) + '">' + (w.bench == null ? '—' : fPct(w.bench, 1)) + '</b></div>').join('') + '</div>' : '<div class="empty">滿一週後，每週一會自動整理上週成績。</div>') + '</section>';
}
function journalHTML() {
  const J = TS.journal.slice(-30).reverse();
  return '<section><h3>交易日誌</h3>' + (J.length ? '<div class="list">' + J.map((j) => '<button class="row" data-act="tj" data-id="' + j.id + '"><div class="row-main"><div><b>' + esc(nm(j.sym)) + '</b><span class="tag">' + esc(typeName(j.type)) + '</span><div class="sub">' + fMD(j.t0) + ' 買 ' + fP(j.px) + (j.t1 ? '　' + fMD(j.t1) + ' ' + (WHY[j.out] || '出場') + ' ' + fP(j.exit) : '　持有中') + '</div></div><div class="right"><b class="' + cls(j.r == null ? j.pnl || 0 : j.r) + '">' + (!j.t1 ? '—' : j.type === 'mom' ? fPct(j.pct) : TB.fmtR(j.r)) + '</b></div></div></button>').join('') + '</div>' : '<div class="empty">團隊買賣後，每一筆的理由和結果都會記在這裡。</div>') + '</section>';
}
function journalSheet(id) {
  const j = TS.journal.find((x) => x.id === id);
  if (!j) return;
  const l = (t, a, c) => (a && a.length ? '<div><span>' + t + '</span><b class="' + (c || '') + '">' + esc(a.join('、')) + '</b></div>' : '');
  openSheet('tj', '<div class="sub">' + esc(typeName(j.type)) + '　' + fT(j.t0) + '</div><h2>' + esc(nm(j.sym)) + (j.t1 ? '　<span class="' + cls(j.pnl) + '">' + (j.type === 'mom' ? fPct(j.pct) : TB.fmtR(j.r)) + '</span>' : '　持有中') + '</h2><p class="say">' + esc(j.why || '') + '</p><div class="calc"><div><span>買進</span><b>' + fLot(j.qty) + ' @ ' + fP(j.px) + '</b></div>' + (j.sl0 != null ? '<div><span>一開始的停損</span><b>' + fP(j.sl0) + '</b></div>' : '') + (j.t1 ? '<div><span>出場</span><b>' + fP(j.exit) + '　' + (WHY[j.out] || '') + '</b></div><div><span>賺賠</span><b class="' + cls(j.pnl) + '">' + fS(j.pnl) + ' 元</b></div>' + (j.xr != null ? '<div><span>扣掉同期 0050</span><b class="' + cls(j.xr) + '">' + TB.fmtR(j.xr) + '</b></div>' : '') : '') + l('正方', j.pro) + l('反方', j.con) + '</div><div class="cta"><button class="btn quiet" data-act="x">關閉</button><button class="btn" data-act="sym" data-id="' + esc(j.sym) + '">看圖</button></div>');
}
function riskHTML() {
  const g = guard();
  const m = (l, v, max, f, note) => { const p = Math.max(0, Math.min(1, v / max)); return '<div class="rk1"><div><span>' + l + '</span><b>' + f(v) + ' / ' + f(max) + '</b></div><div class="meter"><i style="width:' + Math.round(p * 100) + '%"></i></div><small>' + note + '</small></div>'; };
  const pc = (x) => (Math.max(0, x) * 100).toFixed(1) + '%';
  const top = satPos().map((p) => ({ p, v: E.posValue(p, S.prices[p.sym] || p.entry) })).sort((a, b) => b.v - a.v)[0];
  return '<section><h3>防守規則</h3>' + (g.block ? '<p class="say accent">' + esc(g.block) + '</p>' : '') +
    m('同時承擔的風險', g.openRisk, RISK.open, pc, '所有停損同時被打到，最多賠這麼多') + m('短線這週虧損', -g.wk, RISK.halt, pc, '佔短線額度。到 5% 單量減半，到 10% 停到下週') + m('短線從最高點回落', g.dd, RISK.dd, pc, '佔短線額度。到 10% 打七折，到 20% 休息 5 個交易日') + m('短線檔數', satPos().length, RISK.pos, (x) => String(Math.round(x)), '不含 0050 和動能股；同產業最多 ' + RISK.sec + ' 檔') + m('短線最大單一持股', top ? top.v / Math.max(1, g.b.A) : 0, RISK.cap, pc, top ? nm(top.p.sym) : '目前沒有短線持股') + '<div class="list" style="margin-top:16px">' + row('整體從最高點回落', (g.ddAll * 100).toFixed(1) + '%') + '</div><p class="say">八成額度放在 0050 和動能股，會跟著大盤起伏。重演過去的行情，中間最深跌過' + (BR.walk ? ' ' + Math.round(BR.walk.stat.dd * 100) + '%' : '兩三成') + '，要有心理準備。</p></section>';
}
function sizeHTML() {
  const g = guard();
  return '<section><h3>現在怎麼決定買多少</h3><div class="list">' + row('長抱 0050', '額度的 ' + SL.core * 100 + '%') + row('動能股', '額度的 ' + SL.mom * 100 + '%，平均分給 ' + TB.MOM.k + ' 檔') + row('短線', '額度的 ' + SL.sig * 100 + '%') + row('短線每筆最多賠', fU(g.b.A * RISK.trade) + ' 元（額度的 0.5%）') + row('把握小的試單', '上面的 ' + RISK.probe * 100 + '%') + row('短線目前單量', g.mult < 1 ? '× ' + g.mult.toFixed(2) + '　' + esc(g.notes.join('、')) : '正常') + '</div></section>';
}
function stressHTML() {
  const P = state.positions;
  if (!P.length) return '<section><h3>壓力測試</h3><div class="empty">有持股後，會估算大盤急跌時你和團隊會賠多少。</div></section>';
  const eq = E.equity(state, S.prices);
  const beta = (s) => { const b = DT.B && DT.B.book[s]; const v = b && b.x.beta ? b.x.beta[DT.B.n - 1] : NaN; return s === '00632R' ? -1 : R.isLevEtf(s) ? 2 : v === v && v ? v : 1; };
  const at = (d) => P.reduce((a, p) => a + (S.prices[p.sym] || p.entry) * p.qty * Math.max(-0.1 * (R.isLevEtf(p.sym) ? 2 : 1), d * beta(p.sym)) * (p.side === 'long' ? 1 : -1), 0);
  return '<section><h3>壓力測試　全部持股</h3><div class="list">' + [[-0.03, '大盤一天跌 3%'], [-0.07, '大盤一天跌 7%'], [-0.1, '全部跌停一天']].map(([d, t]) => { const v = d === -0.1 ? P.reduce((a, p) => a - (S.prices[p.sym] || p.entry) * p.qty * 0.1 * (p.side === 'long' ? 1 : -1), 0) : at(d); return row(t, '<b class="' + cls(v) + '">' + fS(v) + ' 元</b>（總資產 ' + fPct(v / eq, 1) + '）'); }).join('') + '</div></section>';
}
function planState(x) {
  if (state.orders.some((o) => o.id === x.oid)) return '等開盤';
  if (teamPos().some((p) => p.sym === x.sym)) return '已買進';
  return state.trades.some((t) => t.owner === 'team' && t.sym === x.sym && R.dayKey(t.t0) === TS.plan.day) ? '已出場' : '沒有成交';
}
function planHTML() {
  const P = TS.plan;
  if (!P) return '<section><h3>計畫</h3><div class="empty">' + (DT.busy ? '歷史資料下載中，讀完會自動做出計畫。' : '收盤資料到齊後會自動做出下一個交易日的計畫。') + '</div></section>';
  const buy = P.list.filter((x) => x.qty), no = P.list.filter((x) => !x.qty);
  const by = {};
  for (const x of no) (by[x.vk] = by[x.vk] || []).push(x);
  return momHTML() + '<section><h3>短線　' + fDayW(P.day) + ' 的計畫</h3>' + (buy.length ? '<div class="list">' + buy.map((x) => '<button class="row" data-act="tsig" data-id="' + esc(x.id) + '"><div class="row-main"><div><b>' + esc(nm(x.sym)) + '</b><span class="tag">' + esc(typeName(x.type)) + '</span>' + (x.act === 'small' ? '<span class="tag">試單</span>' : '') + '<span class="tag">' + planState(x) + '</span><div class="sub">' + fLot(x.qty) + '　停損 ' + fP(x.sl) + '　' + esc(x.why) + '</div></div><div class="right"><b>' + TB.fmtR(x.est) + '</b></div></div></button>').join('') + '</div>' : '<div class="empty">' + (P.on ? '沒有划算的進場點。' : '沒有開自動交易，只列出訊號。') + '</div>') + '</section>' +
    '<section><h3>這次沒買的　' + no.length + ' 個</h3>' + (no.length ? '<div class="list">' + Object.keys(by).sort((a, b) => by[b].length - by[a].length).map((k) => row(VK[k] || k, by[k].slice(0, 5).map((x) => '<button class="lnk" data-act="tsig" data-id="' + esc(x.id) + '">' + esc(nm(x.sym)) + '</button>').join('　') + (by[k].length > 5 ? '　等 ' + by[k].length + ' 檔' : ''))).join('') + '</div><p class="say">放掉的訊號會變成影子單繼續追蹤，看擋得對不對。</p>' : '<div class="empty">沒有被擋下的訊號。</div>') + '</section>';
}
function sigSheet(id) {
  const x = TS.plan && TS.plan.list.find((s) => s.id === id);
  if (!x) return;
  const l = (t, a) => (a && a.length ? '<div><span>' + t + '</span><b>' + esc(a.join('、')) + '</b></div>' : '');
  openSheet('sig', '<div class="sub">' + esc(typeName(x.type)) + '　' + fDay(x.day) + ' 收盤 ' + fP(x.c) + '</div><h2>' + esc(nm(x.sym)) + '：' + (x.qty ? '要買 ' + fLot(x.qty) : '這次不買') + '</h2><p class="say">' + esc(x.why) + '</p><div class="calc"><div><span>歷史上類似情況平均</span><b class="' + cls(x.est) + '">' + TB.fmtR(x.est) + '</b></div><div><span>扣掉同期 0050</span><b class="' + cls(x.x) + '">' + TB.fmtR(x.x) + '</b></div>' + l('正方', x.pro) + l('反方', x.con) + l('符合偏好守則', x.good) + l('碰到避開守則', x.bad) + (x.qty ? '<div><span>停損／不追價</span><b>' + fP(x.sl) + '／' + fP(x.maxPx) + '</b></div>' : '') + '</div><div class="cta"><button class="btn quiet" data-act="x">關閉</button><button class="btn" data-act="sym" data-id="' + esc(x.sym) + '">看圖</button></div>');
}
function momTable() {
  if (!DT.B) return [];
  if (S.momV !== DT.ver) { S.momL = TB.momRank(DT.B, DT.B.n - 1); S.momV = DT.ver; }
  return S.momL;
}
function momHTML() {
  const L0 = momTable();
  const M = TS.mom;
  if (!L0.length) return '';
  const pc = (g) => g.map((x) => fPct(x, 0)).join('　');
  const line = (sym, tag, sub, g) => '<div class="row"><button class="row-main linkrow" data-act="sym" data-id="' + esc(sym) + '"><div><b>' + esc(nm(sym)) + '</b>' + (tag ? '<span class="tag">' + tag + '</span>' : '') + '<div class="sub">' + sub + '</div></div><div class="right"><div class="sub">' + pc(g) + '</div></div></button></div>';
  const mine = M ? M.list : [];
  const tagOf = (s) => { const p = momPos().find((x) => x.sym === s); return p ? (p.exit ? '要賣' : '持有') : state.orders.some((o) => o.owner === 'team' && o.src === 'mom' && o.sym === s) ? '等開盤' : teamOn() ? '等資金' : ''; };
  const now = (s) => L0.find((x) => x.sym === s);
  const A = mine.length ? mine.map((m) => { const o = now(m.sym); return line(m.sym, tagOf(m.sym), (o ? '目前第 ' + o.rank + ' 名' : '目前跌破季線') + '　' + fLot(m.want), o ? o.g : m.g); }) : L0.slice(0, 5).map((o) => line(o.sym, '', '第 ' + o.rank + ' 名', o.g));
  return '<section><h3 class="hrow">動能股　' + (mine.length ? Number(M.day.slice(5, 7)) + ' 月名單' : '目前最強 5 檔') + '<span class="sub">近 20／60／120 天</span></h3><div class="list">' + A.join('') + '</div><p class="say">每個月第一個交易日重新排名，還在前 ' + TB.MOM.keep + ' 名就續抱。這一份不設停損，跌深了要等換月才賣。</p></section>';
}
function rulesHTML() {
  const L0 = BR.rules;
  const f = (r) => row(esc(r.text), '<b class="' + cls(r.e) + '">' + TB.fmtR(r.e) + '</b>　' + r.n + ' 次');
  const a = L0.filter((r) => r.kind === 'prefer'), b = L0.filter((r) => r.kind === 'avoid');
  return '<section><h3>學到的守則</h3>' + (L0.length ? (a.length ? '<h4 class="rh">偏好</h4><div class="list">' + a.map(f).join('') + '</div>' : '') + (b.length ? '<h4 class="rh">避開</h4><div class="list">' + b.map(f).join('') + '</div>' : '') + '<p class="say">數字是跟同一種策略的平均相比，多賺或少賺多少。前半段和後半段歷史都成立，才會寫進來。</p>' : '<div class="empty">' + (BR.kb ? '還沒有夠明確的規律。寧可沒有守則，也不寫運氣。' : '等歷史資料讀完。') + '</div>') + '</section>';
}
function watchHTML() {
  return '<section><h3>你請團隊盯的</h3>' + (TS.watch.length ? '<div class="list">' + TS.watch.map((w) => row(esc(nm(w.sym)), '到 ' + fDay(w.until) + '　<button class="lnk" data-act="watch" data-id="' + esc(w.sym) + '">取消</button>')).join('') + '</div>' : '<div class="empty">在交易頁選「交給團隊」，再按「請團隊看」，可以請團隊盯某一檔。</div>') + '</section>';
}
function viewTeam() {
  const sub = subOf('team');
  S.gd = null;
  if (sub === 'office') return '<div class="page page-team">' + officeHTML() + grid([quotaHTML()]) + '</div>';
  const g = guard();
  const P = TS.plan;
  const head = sub === 'perf' ? pageHead('台股團隊　績效', '累計 <span class="' + cls(g.pnl) + '">' + fS(g.pnl) + '</span> 元', [['這週', fPct(g.wkAll), cls(g.wkAll)], ['結束', closedTeam().length + ' 筆']])
    : sub === 'risk' ? pageHead('台股團隊　風控', g.block ? '<span class="accent">' + esc(g.block) + '</span>' : g.mult < 1 ? '照常交易，但' + esc(g.notes[0]) : '防守規則全部正常', [['今天', fPct(g.tdAll), cls(g.tdAll)], ['從高點回落', (g.ddAll * 100).toFixed(1) + '%'], ['承擔風險', (g.openRisk * 100).toFixed(1) + '%']])
      : pageHead('台股團隊　決策', '為什麼買、為什麼不買', [['訊號', P ? P.found : '—'], ['要買', P ? P.list.filter((x) => x.qty).length : '—'], ['進場門檻', TB.fmtR(TS.gate)]]);
  const parts = sub === 'perf' ? [navHTML(), walkHTML(), stratHTML(), weeksHTML(), journalHTML()] : sub === 'risk' ? [riskHTML(), sizeHTML(), stressHTML()] : [planHTML(), rulesHTML(), watchHTML()];
  return '<div class="page page-team">' + head + subNav('team') + grid(parts) + '<p class="say note2">團隊看股價、成交量、法人買賣超、融資和月營收。研究顯示大型股很難長期贏過 0050，所以一半資金固定放 0050，成績也一律跟 0050 比。</p></div>';
}

function secRows() {
  const B = DT.B;
  if (!B) return [];
  const i = B.n - 1;
  return Object.keys(B.sec).map((k) => ({ k, name: R.SECTORS[k], v: B.sec[k][i], n: R.LIST.filter((s) => R.sector(s) === k && !R.isEtf(s)).length })).filter((x) => x.v === x.v).sort((a, b) => b.v - a.v);
}
function regimeHTML() {
  const r = BR.rg;
  if (!r) return '<section><h3>大盤體質</h3><div class="empty">' + (DT.busy ? '歷史資料下載中 ' + DT.done + ' / ' + DT.of : '等歷史資料。') + '</div></section>';
  return '<section><h3>大盤體質</h3><div class="verdict">' + r.name + '</div><div class="list" style="margin-top:10px">' + r.L.map((l) => row(l.k, (l.k === '市場寬度' ? Math.round((l.d || 0) * 100) + '% 的股票在季線上' : l.d ? l.d.toLocaleString('en-US', { maximumFractionDigits: 0 }) : l.v > 0 ? '往上' : '往下') + '　<b class="' + cls(l.v) + '">' + (l.v > 0 ? '偏多' : l.v < 0 ? '偏空' : '中性') + '</b>')).join('') + row('最近 20 天', '<span class="' + cls(r.d20) + '">' + fPct(r.d20) + '</span>') + '</div></section>';
}
function rankHTML(title, note, f, fmt, n) {
  const B = DT.B;
  if (!B) return '';
  const i = B.n - 1;
  const L0 = Object.keys(B.book).filter((s) => !R.isEtf(s)).map((s) => [s, f(B.book[s], i, s)]).filter((x) => x[1] === x[1] && x[1] != null).sort((a, b) => b[1] - a[1]).slice(0, n || 6);
  return '<section><h3>' + title + '</h3>' + (L0.length ? '<div class="list">' + L0.map(([s, v]) => '<button class="row" data-act="sym" data-id="' + esc(s) + '"><div class="row-main"><span>' + esc(nm(s)) + '<small class="sc">' + esc(s) + '</small></span><b>' + fmt(v) + '</b></div></button>').join('') + '</div><p class="sub" style="margin-top:8px">' + note + '</p>' : '<div class="empty">等資料。</div>') + '</section>';
}
function dataHTML() {
  const n = DT.B ? Object.keys(DT.B.book).length : 0;
  return '<section><h3>資料狀態</h3><div class="list">' + row('行情', esc(srcTxt()) + (S.mode === 'live' && DT.qOk ? '　' + fHM(DT.qOk) + ' 更新' : '')) + row('歷史資料', DT.busy ? '下載中 ' + DT.done + ' / ' + DT.of : DT.last ? n + ' 檔，到 ' + fDayW(DT.last) : '還沒有') + (DT.wait > Date.now() ? row('下載額度', '每小時有上限，' + fHM(DT.wait) + ' 自動繼續') : '') + row('證交所每日資料', DT.cloud ? fDayW(DT.cloud.day) : '還沒讀到') + (DT.err ? row('狀況', '<span class="accent">' + esc(DT.err) + '</span>') : '') + '</div></section>';
}
function stockParts(sym) {
  const B = DT.B, b = B && B.book[sym];
  const out = [];
  const q = S.q[sym] || {};
  const F = DT.fund && DT.fund[sym];
  const etf = R.isEtf(sym);
  if (b) {
    const i = B.n - 1, x = b.x, c = b.h.c[i];
    const ma = (l, v) => row(l, fP(R.roundTick(v, etf)) + '　<b class="' + cls(c - v) + '">' + (c > v ? '在上面' : '在下面') + '</b>');
    out.push('<section><h3>位置</h3><div class="list">' + ma('月線（20 日）', x.m20[i]) + ma('季線（60 日）', x.m60[i]) + (x.m120[i] > 0 ? ma('半年線（120 日）', x.m120[i]) : '') + row('離一年高點', fPct(c / x.hh240[i] - 1, 1)) + row('RSI（14 日）', Math.round(x.r14[i]) + (x.r14[i] > 70 ? '　偏熱' : x.r14[i] < 30 ? '　偏冷' : '')) + row('平均一天的波動', fP(R.roundTick(x.atr[i], etf)) + ' 元（' + ((x.atr[i] / c) * 100).toFixed(1) + '%）') + '</div></section>');
    const j = judge(sym);
    if (j) out.push('<section><h3>團隊怎麼看</h3><p class="say">' + (j.best ? '最近出現「' + esc(typeName(j.best.type)) + '」訊號，歷史平均 ' + TB.fmtR(j.best.d.est.r) + '。' : '10 種策略目前都沒有訊號。') + '</p><div class="calc">' + (j.rv.pro.length ? '<div><span>有利</span><b>' + esc(j.rv.pro.join('、')) + '</b></div>' : '') + (j.rv.con.length ? '<div><span>不利</span><b>' + esc(j.rv.con.join('、')) + '</b></div>' : '') + '</div></section>');
  }
  if (!etf) {
    const I = DT.raw[RK('in', sym)], M = DT.raw[RK('mg', sym)];
    if (I && I.rows.length > 10) {
      const l = I.rows.slice(-5).reverse();
      const n = (v) => '<b class="' + cls(v) + '">' + (v > 0 ? '+' : v < 0 ? '−' : '') + Math.round(Math.abs(v) / 1000).toLocaleString('en-US') + '</b>';
      const s10 = (k) => I.rows.slice(-10).reduce((a, r) => a + r[k], 0);
      out.push('<section><h3>法人買賣超　張</h3><div class="tbl"><div class="tr th"><span>日期</span><b>外資</b><b>投信</b><b>自營</b></div>' + l.map((r) => '<div class="tr"><span>' + fDay(r[0]) + '</span>' + n(r[1]) + n(r[2]) + n(r[3]) + '</div>').join('') + '<div class="tr sum"><span>10 天合計</span>' + n(s10(1)) + n(s10(2)) + n(s10(3)) + '</div></div>' + (M && M.rows.length > 20 ? '<p class="sub" style="margin-top:8px">融資餘額 ' + M.rows[M.rows.length - 1][1].toLocaleString('en-US') + ' 張，20 天' + fPct(M.rows[M.rows.length - 1][1] / Math.max(1, M.rows[M.rows.length - 21][1]) - 1, 1) + '</p>' : '') + '</section>');
    }
    const V = DT.rev[sym];
    if (V && V.length) out.push('<section><h3>月營收</h3><div class="tbl"><div class="tr th"><span>月份</span><b>營收</b><b>年增</b></div>' + V.slice(-6).reverse().map((r) => '<div class="tr"><span>' + r.m.replace('-', '/') + '</span><b>' + fBig(r.v) + '</b><b class="' + cls(r.yoy || 0) + '">' + (r.yoy == null ? '—' : fPct(r.yoy, 1)) + '</b></div>').join('') + '</div></section>');
  }
  const ex = DT.ex.filter((x) => x.sym === sym)[0], sp = R.SPLITS.find((x) => x.sym === sym && x.to >= R.dayKey(now0()));
  out.push('<section><h3>基本資料</h3><div class="list">' + row('產業', esc(R.SECTORS[R.sector(sym)] || '其他')) + (F && F.pe > 0 ? row('本益比', F.pe.toFixed(1) + ' 倍') : '') + (F && F.dy > 0 ? row('殖利率', F.dy.toFixed(2) + '%') : '') + (F && F.pb > 0 ? row('股價淨值比', F.pb.toFixed(2)) : '') + (ex ? row('除權息', fDayW(ex.d)) : '') + (sp ? row('分割', esc(sp.note)) : '') + row('今天成交', q.v > 0 ? fBig(q.v / 1000) + ' 張' : '—') + row('來回成本', '約 ' + (R.roundTrip(sym, E.discOf(state)) * 100).toFixed(2) + '%（手續費加證交稅）') + '</div></section>');
  return out;
}
function openStock() {
  const sym = state.settings.sym;
  openSheet('stock', '<div class="sub">' + esc(sym) + '</div><h2>' + esc(nm(sym)) + '　' + fP(S.prices[sym]) + (S.chg[sym] != null ? ' <span class="rtag ' + cls(S.chg[sym]) + '">' + fPct(S.chg[sym]) + '</span>' : '') + '</h2>' + (DT.warn && DT.warn[sym] ? '<p class="say accent">目前是' + esc(DT.warn[sym]) + '，交易會受限制。</p>' : '') + '<div class="stk">' + stockParts(sym).join('') + '</div><div class="cta"><button class="btn quiet" data-act="x">關閉</button><button class="btn" data-act="watch" data-id="' + esc(sym) + '">' + (TS.watch.some((w) => w.sym === sym) ? '取消盯盤' : '請團隊盯這檔') + '</button></div>');
}
function calHTML() {
  const L0 = nextEvents(14);
  const T = { m: '營收', x: '重要', f: '期貨', i: '指數', c: '央行', r: '財報' };
  return '<section><h3>接下來的大事</h3><div class="list">' + L0.map((e) => row(fDayW(e.d) + '<small class="sc">' + (T[e.k] || '') + '</small>', esc(e.name))).join('') + '</div></section>';
}
function exHTML() {
  const k = R.dayKey(now0());
  const L0 = DT.ex.filter((x) => x.d >= k).sort((a, b) => (a.d < b.d ? -1 : 1)).slice(0, 16);
  const H = Object.keys(R.HOLIDAYS).filter((d) => d >= k).sort().slice(0, 8);
  return '<section><h3>除權息</h3>' + (L0.length ? '<div class="list">' + L0.map((x) => row(fDayW(x.d), esc(nm(x.sym)) + (state.positions.some((p) => p.sym === x.sym) ? '　<b class="accent">你有持股</b>' : ''))).join('') + '</div>' : '<div class="empty">' + (DT.cloud ? '名單上的股票近期沒有公告除權息。' : '還沒讀到證交所的公告，讀到後會自動出現。') + '</div>') + '</section>' + (R.SPLITS.filter((x) => x.to >= k).length ? '<section><h3>股票分割</h3><div class="list">' + R.SPLITS.filter((x) => x.to >= k).map((x) => row(esc(nm(x.sym)), esc(x.note))).join('') + '</div></section>' : '') +
    '<section><h3>休市日</h3><div class="list">' + H.map((d) => row(fDayW(d), esc(R.NOTE[d]))).join('') + '</div></section>';
}
function noticeHTML() {
  const N = DT.notice || [];
  return '<section><h3>重大訊息</h3>' + (N.length ? '<ol class="stream">' + N.slice(0, 20).map((x) => '<li><time>' + esc(String(x.t || '').slice(0, 5)) + '</time><b>' + esc(nm(String(x.sym || ''))) + '</b><span>' + esc(x.title.slice(0, 120)) + '</span></li>').join('') + '</ol>' : '<div class="empty">' + (DT.cloud ? '名單上的公司沒有新的重大訊息。' : '還沒讀到證交所的公告，讀到後會自動出現。') + '</div>') + '</section>';
}
function viewResearch() {
  const sub = subOf('research');
  const sym = state.settings.sym;
  const r = BR.rg;
  const sc = secRows();
  const head = sub === 'market' ? pageHead('研究　市場', r ? '大盤' + r.name : '讀取市場資料中', [['加權指數', S.ix > 0 ? S.ix.toLocaleString('en-US', { maximumFractionDigits: 0 }) : '—'], ['今天', S.ixc != null ? fPct(S.ixc) : '—', S.ixc != null ? cls(S.ixc) : ''], ['季線上', r && r.breadth === r.breadth ? Math.round(r.breadth * 100) + '%' : '—']])
    : sub === 'sectors' ? pageHead('研究　產業', sc.length ? '最近 20 天最強的是' + sc[0].name : '等歷史資料', [['產業', sc.length || '—'], ['股票和 ETF', R.LIST.length]])
      : sub === 'stock' ? pageHead('研究　個股', '<button class="hsel" data-act="coins">' + esc(nm(sym)) + '<i class="caret"></i></button>', [['價格', fP(S.prices[sym]), S.chg[sym] != null ? cls(S.chg[sym]) : ''], ['今天', S.chg[sym] != null ? fPct(S.chg[sym]) : '—', S.chg[sym] != null ? cls(S.chg[sym]) : '']])
        : pageHead('研究　行事曆', '法說、營收、除權息和休市', [['下一件', nextEvents(1)[0] ? fDay(nextEvents(1)[0].d) : '—']]);
  const mx = Math.max(0.01, ...sc.map((s) => Math.abs(s.v)));
  const parts = sub === 'market' ? [regimeHTML(), rankHTML('投信買最多', '最近 10 天投信買超佔成交量的比例', (b, i) => (b.x.t10[i] > 0 ? b.x.t10[i] : NaN), (v) => (v * 100).toFixed(1) + '%'), rankHTML('比大盤強', '扣掉大盤影響後，近半年最強的股票', (b, i) => b.x.rmom[i], (v) => v.toFixed(2)), rankHTML('營收年增', '最新公布的月營收', (b, i) => (b.x.rs[i] ? b.x.rs[i].yoy : NaN), (v) => fPct(v, 0)), dataHTML()]
    : sub === 'sectors' ? ['<section><h3>最近 20 天，跟大盤比</h3>' + (sc.length ? '<div class="sbars">' + sc.map((s) => '<button data-act="secgo" data-id="' + s.k + '"><span>' + esc(s.name) + '<small>' + s.n + ' 檔</small></span><i class="' + (s.v >= 0 ? 'p' : 'n') + '"><u style="width:' + Math.round((Math.abs(s.v) / mx) * 100) + '%"></u></i><b class="' + cls(s.v) + '">' + fPct(s.v, 1) + '</b></button>').join('') + '</div><p class="say">點產業看裡面的股票。</p>' : '<div class="empty">等歷史資料。</div>') + '</section>']
      : sub === 'stock' ? stockParts(sym) : [calHTML(), exHTML(), noticeHTML()];
  return '<div class="page page-research">' + head + subNav('research') + grid(parts) + '</div>';
}
