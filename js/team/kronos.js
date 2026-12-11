const KR = { d: null, t: 0, busy: false, err: null };
const KR_URL = 'https://raw.githubusercontent.com/KennethHsu520/shidan/kronos-data/kronos.json';
const KR_MIN = 30;
const KR_VERDICT = { useful: '有幫助', weak: '略好於簡單方法，但還不顯著', no: '沒有比簡單方法好', few: '樣本還不夠，先觀察' };
const krNum = (x) => typeof x === 'number' && isFinite(x);
function krStat(s) {
  if (!s || !krNum(s.n)) return { n: 0 };
  const o = { n: Math.max(0, Math.round(s.n)) };
  for (const k of ['hit', 'up', 'mo', 'base', 'brier', 'cn', 'chit', 'cmo', 'cret', 'mret', 'z']) if (krNum(s[k])) o[k] = s[k];
  o.verdict = KR_VERDICT[s.verdict] ? s.verdict : 'few';
  return o;
}
function krClean(d) {
  if (!d || d.v !== 1 || !krNum(d.made) || !krNum(d.pred) || !d.coins || typeof d.coins !== 'object') return null;
  const pred = Math.round(d.pred);
  if (pred < 4 || pred > 96) return null;
  const arr = (a) => (Array.isArray(a) && a.length === pred && a.every((v) => krNum(v) && v > 0) ? a.slice() : null);
  const coins = {};
  for (const k of Object.keys(d.coins).slice(0, 80)) {
    const m = /^([A-Z0-9]{1,15})USDT$/.exec(k);
    const c = d.coins[k];
    if (!m || !c || !E.SYM.test(m[1])) continue;
    const med = arr(c.med), lo = arr(c.lo), hi = arr(c.hi);
    if (!med || !lo || !hi || ![c.up4, c.up24, c.r4, c.r24, c.c0, c.t0].every(krNum) || !(c.c0 > 0)) continue;
    coins[m[1]] = { med, lo, hi, up4: Math.min(1, Math.max(0, c.up4)), up24: Math.min(1, Math.max(0, c.up24)), r4: c.r4, r24: c.r24, c0: c.c0, t0: c.t0 };
  }
  const bt = d.bt && typeof d.bt === 'object' ? { made: krNum(d.bt.made) ? d.bt.made : null, days: krNum(d.bt.days) ? d.bt.days : null, coins: Array.isArray(d.bt.coins) ? d.bt.coins.filter((x) => typeof x === 'string').map((x) => x.replace(/USDT$/, '').slice(0, 12)).slice(0, 20) : [], h4: krStat(d.bt.h4), h24: krStat(d.bt.h24) } : null;
  const live = d.live && typeof d.live === 'object' ? { h4: krStat(d.live.h4), h24: krStat(d.live.h24), since: krNum(d.live.since) ? d.live.since : null } : { h4: { n: 0 }, h24: { n: 0 }, since: null };
  return { made: d.made, model: String(d.model || 'Kronos').slice(0, 30), pred, samples: krNum(d.samples) ? Math.round(d.samples) : null, coins, bt, live };
}
async function krLoad(force) {
  if (KR.busy) return;
  if (!force && KR.t && Date.now() - KR.t < (KR.err ? 3 : 10) * 60000) return;
  KR.busy = true;
  try {
    const r = await fetch(KR_URL + '?t=' + Math.floor(Date.now() / 300000), { cache: 'no-store' });
    if (!r.ok) throw new Error('http');
    const d = krClean(await r.json());
    if (!d) throw new Error('bad');
    const prev = KR.d;
    KR.d = d;
    KR.err = null;
    if ((!prev || prev.made !== d.made) && typeof teamLog === 'function') {
      const top = Object.keys(d.coins).filter((k) => krCoin(k)).sort((a, b) => Math.abs(d.coins[b].up4 - 0.5) - Math.abs(d.coins[a].up4 - 0.5)).slice(0, 3);
      if (top.length) teamLog('Kronos 更新 ' + Object.keys(d.coins).length + ' 個幣的預測；4 小時最有把握：' + top.map((k) => k + (d.coins[k].up4 >= 0.5 ? ' 漲 ' : ' 跌 ') + Math.round(Math.max(d.coins[k].up4, 1 - d.coins[k].up4) * 100) + '%').join('、'), 'AI 預測員');
    }
  } catch (e) { KR.err = '讀不到 Kronos 預測'; }
  KR.t = Date.now();
  KR.busy = false;
  if (typeof markChart === 'function') markChart();
}
function krTick() { if (S.mode === 'live') krLoad(); }
function krCoin(sym, t) {
  const c = KR.d && KR.d.coins[sym];
  if (!c) return null;
  const now = t != null ? t : Date.now();
  return now >= c.t0 + 3600000 - 60000 && now < c.t0 + 3 * 3600000 ? c : null;
}
function kronAt(sym, t, live) {
  if (!live) return null;
  const c = krCoin(sym, t);
  return c ? c.up4 : null;
}
function krChart(sym, all) {
  const c = krCoin(sym);
  if (!c || !all || all.length < 2) return null;
  let i0 = -1;
  for (let i = all.length - 1; i >= Math.max(0, all.length - 3); i--) if (all[i].t === c.t0) { i0 = i; break; }
  if (i0 < 0) return null;
  return { c, i0, extra: Math.max(0, c.med.length - (all.length - 1 - i0)) };
}
function krPct(x) { return krNum(x) ? Math.round(x * 100) + '%' : '—'; }
function krLine(s, label) {
  if (!s || !s.n) return label + '：還沒有資料';
  let t = label + '：' + s.n + ' 次，方向命中 ' + krPct(s.hit);
  if (s.cn) t += '；有把握時 ' + s.cn + ' 次命中 ' + krPct(s.chit) + '（同一批照「過去 24 小時往哪走就繼續往哪走」猜：' + krPct(s.cmo) + '）';
  if (krNum(s.cret)) t += '；有把握時照做每次平均 ' + fPct(s.cret) + '（已扣手續費）';
  return t;
}
function krCells() {
  const out = { with: 0, against: 0, flat: 0 };
  const kb = typeof TS !== 'undefined' && TS.kb;
  if (!kb || !kb.cell) return out;
  for (const ck of Object.keys(kb.cell)) {
    const m = /\|kron:(with|against|flat)$/.exec(ck);
    if (m) out[m[1]] += kb.cell[ck].n;
  }
  return out;
}
function krHTML() {
  const d = KR.d;
  if (S.mode !== 'live') return '<section><h3>Kronos 走勢預測</h3><div class="empty">練習行情是模擬的價格，Kronos 只預測真實行情。</div></section>';
  if (!d) return '<section><h3>Kronos 走勢預測</h3><div class="empty">' + (KR.err ? KR.err + '，稍後自動重試。' : '讀取中') + '</div></section>';
  const bt = d.bt, lv = d.live;
  const main = lv.h4.n >= 300 ? lv.h4 : bt ? bt.h4 : lv.h4;
  const src = main === lv.h4 ? '上線後實測' : '歷史回測';
  const verdict = src + '結論：' + KR_VERDICT[main.verdict || 'few'];
  const cells = krCells();
  const used = Math.max(cells.with, cells.against) >= KR_MIN;
  const cur = state.settings.sym;
  const list = Object.keys(d.coins).filter((s) => krCoin(s)).sort((a, b) => (a === cur ? -1 : b === cur ? 1 : Math.abs(d.coins[b].up4 - 0.5) - Math.abs(d.coins[a].up4 - 0.5))).slice(0, 8);
  const row = (s) => { const c = d.coins[s]; return '<div class="row"><div class="row-main"><span>' + esc(s) + '<span class="sub" style="display:block">4 小時上漲機率 ' + krPct(c.up4) + '・24 小時 ' + krPct(c.up24) + '</span></span><b class="' + (c.r24 > 0 ? 'up' : c.r24 < 0 ? 'down' : '') + '">' + fPct(c.r24) + '</b></div></div>'; };
  return '<section><h3>Kronos 走勢預測　開源 AI 模型</h3><div class="verdict" style="font-size:20px">' + esc(verdict) + '</div>' +
    '<div class="list" style="margin-top:10px">' +
    '<div class="row"><div class="row-main"><span>歷史回測<span class="sub" style="display:block">' + (bt ? esc(krLine(bt.h4, '4 小時')) + '<br>' + esc(krLine(bt.h24, '24 小時')) + (bt.days ? '<br>' + esc(bt.coins.join('、')) + '，過去 ' + bt.days + ' 天' : '') : '還沒跑完，每天自動加跑一批') + '</span></span></div></div>' +
    '<div class="row"><div class="row-main"><span>上線後實測（最近 30 天）<span class="sub" style="display:block">' + esc(krLine(lv.h4, '4 小時')) + '<br>' + esc(krLine(lv.h24, '24 小時')) + '</span></span></div></div>' +
    '<div class="row"><div class="row-main"><span>團隊怎麼用<span class="sub" style="display:block">' + (used ? '已累積足夠樣本，Kronos 的方向已經算進團隊的預估，跟其他條件一樣依實際成績加減分。' : '影子條件：每次判斷都記下 Kronos 怎麼看，但還不影響下單。同一種情況累積 ' + KR_MIN + ' 份樣本後，才依實際成績算進預估。') + '目前樣本：同方向 ' + Math.round(cells.with) + '、反方向 ' + Math.round(cells.against) + '、不明 ' + Math.round(cells.flat) + '。</span></span></div></div>' +
    '</div>' +
    (list.length ? '<h4 class="rh">目前預測　未來 24 小時中位數</h4><div class="list">' + list.map(row).join('') + '</div>' : '<div class="empty" style="margin-top:10px">目前沒有新的預測（每小時整點後更新）。</div>') +
    '<p class="say">' + esc(d.model) + '：專門讀 K 線的開源模型（AAAI 2026），每小時在 GitHub 雲端用 1 小時 K 線預測未來 24 小時，每個幣模擬 ' + (d.samples || 20) + ' 條走勢，「上漲機率」就是有幾條收在現價之上；「有把握」指機率 65% 以上或 35% 以下。最後更新 ' + fT(d.made) + '。獨立研究發現這類模型對加密貨幣常常跟亂猜差不多，所以這裡只當參考，不能單獨拿來下單。交易頁選 1 小時 K 線可以看到預測線。</p></section>';
}
setTimeout(krTick, 2500);
setInterval(krTick, 60000);
