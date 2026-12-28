const T0 = require('./tw_engine.js');
const { ctx, load, ok, out } = T0;
load('js/tw/brain.js');
const vm = require('vm');
const B0 = ctx.TwBrain;
const R = ctx.TWR;
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const g = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.283 * rnd());
const N = 900;
const d = [];
let k = '2023-04-03';
while (d.length < N) { d.push(k); k = R.nextDay(k); }
if (!R.LIST.length) R.setUniverse(Array.from({ length: 40 }, (_, i) => [String(2300 + i), '股' + i, ['semi', 'fin', 'hw', 'ship'][i % 4]]).concat([['0050', '元大台灣50', 'etf', 'etf'], ['00632R', '反1', 'etf', 'etf']]));
const syms = R.LIST.filter((s) => !R.isEtf(s)).slice(0, 40);
const mk = [];
for (let i = 0; i < N; i++) mk.push(0.0005 + 0.01 * g() + (i > 500 && i < 620 ? -0.003 : 0));
function series(p0, beta, vol, drift, own) {
  const h = { o: [], h: [], l: [], c: [], v: [], f: [], i: [], m: [], s: [] };
  let c = p0;
  let run = 0;
  for (let i = 0; i < N; i++) {
    if (own && rnd() < 0.01) run = 25;
    const extra = run-- > 0 ? 0.004 : 0;
    const op = c * (1 + 0.004 * g());
    const cl = Math.max(1, Math.min(c * 1.1, Math.max(c * 0.9, c * (1 + beta * mk[i] + vol * g() + drift + extra))));
    h.o.push(op); h.c.push(cl); h.h.push(Math.max(op, cl) * (1 + 0.004 * rnd())); h.l.push(Math.min(op, cl) * (1 - 0.004 * rnd()));
    h.v.push(1e6 * (0.6 + rnd()) * (extra ? 2 : 1)); h.i.push(extra ? 6e4 : (rnd() - 0.5) * 4e4); h.f.push((rnd() - 0.5) * 4e5); h.m.push(1000 + 100 * g()); h.s.push(100);
    c = cl;
  }
  return h;
}
const data = { ix: { d, c: [] }, h: {}, rev: {} };
let x = 18000;
for (let i = 0; i < N; i++) { x *= 1 + mk[i]; data.ix.c.push(x); }
for (const s of syms) {
  data.h[s] = series(40 + rnd() * 400, 0.8 + rnd() * 0.6, 0.012, 0, true);
  data.rev[s] = [];
  for (let m = 0; m < 50; m++) { const y = 2022 + Math.floor(m / 12), mo = (m % 12) + 1; const at = new Date(Date.UTC(y, mo, 10)).toISOString().slice(0, 10); data.rev[s].push({ m: y + '-' + String(mo).padStart(2, '0'), v: 100 * (1 + m * 0.02) * (0.8 + 0.4 * rnd()), yoy: 0.3 * g(), at }); }
}
data.h['0050'] = series(100, 1, 0.001, 0);
data.h['00632R'] = series(20, -1, 0.001, 0);
const t1 = Date.now();
const B = B0.makeBook(data);
const S = B0.samples(B);
const ms = Date.now() - t1;
const cnt = {};
for (const s of S) cnt[s.type] = (cnt[s.type] || 0) + 1;
ok('每種策略都找得到訊號', B0.KEYS.filter((q) => q !== 'hedge').every((q) => cnt[q] > 0), cnt);
ok('運算夠快（手機可用）', ms < 6000, ms);
ok('不偷看未來：截斷資料後同一天的訊號相同', (() => {
  const cut = 700;
  const sl = (a) => a.slice(0, cut);
  const d2 = { ix: { d: sl(data.ix.d), c: sl(data.ix.c) }, h: {}, rev: data.rev };
  for (const s of Object.keys(data.h)) { d2.h[s] = {}; for (const q of ['o', 'h', 'l', 'c', 'v', 'f', 'i', 'm', 's']) d2.h[s][q] = sl(data.h[s][q]); }
  const B2 = B0.makeBook(d2);
  for (let i = 400; i < cut; i += 7) for (const s of syms.slice(0, 15)) { const a = JSON.stringify(B0.detect(B, s, i)), b = JSON.stringify(B0.detect(B2, s, i)); if (a !== b) return false; }
  return true;
})());
const one = S.find((s) => s.res.st === 'done' && s.res.why === 'sl' && s.res.held <= 2);
ok('隔天開盤才進場', S.every((s) => s.res.st !== 'done' || s.res.i0 === s.i + 1));
ok('停損單有算成本', one && one.res.r <= -0.9, one && one.res);
const kb = B0.build(S);
ok('學得到哪種策略有效', kb.n > 200 && isFinite(kb.types.brk.est) && isFinite(B0.estimate(kb, 'brk', S[50].f).r));
const w = B0.walk(B, S);
ok('時光機跑完整段歷史', w.eq.length === w.bench.length && w.eq.every((v) => v > 0) && w.trades.length > 5, { n: w.trades.length, s: w.stat, b: w.bstat });
ok('體質判斷', ['bull', 'mild', 'mixed', 'bear'].includes(B0.regime(B).st));
ok('部位大小不超過單檔上限', B0.sizing(100000, 1000, 60, 1, '2330', 1) * 1000 <= 20000 && B0.sizing(100000, 5000, 300, 1, '2330', 1) <= 6);
module.exports = { T0, data, B, S };
if (require.main === module) { let bad = 0; for (const [n, o, i] of out) { if (!o) bad++; console.log((o ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); } console.log(cnt, ms, w.stat, w.bstat, w.trades.length); process.exit(bad ? 1 : 0); }
