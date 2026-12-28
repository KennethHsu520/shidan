const TwBrain = (() => {
  const R = TWR;
  const TYPES = {
    rev: { name: '營收動能', side: 'long', hold: 20, max: 60, dep: 'rev', why: '近 3 個月營收創高、年增兩成以上，股價站上均線', src: '台股研究：營收動能是最有效的因子之一，但在大型股較弱' },
    trust: { name: '投信連買', side: 'long', hold: 11, max: 30, dep: 'inst', why: '投信最近 10 天明顯買超，股價在月線上', src: '2015～2025 研究：跟投信抱 6～15 天才蓋得過成本，11 天最好' },
    brk: { name: '帶量突破', side: 'long', hold: 20, max: 60, why: '收盤突破 60 日最高價，成交量放大', src: '趨勢延續' },
    high: { name: '一年新高', side: 'long', hold: 20, max: 60, why: '股價創一年新高附近，而且還在加速', src: '52 週高點效應，1987～2017 台股有效，近年變弱' },
    pull: { name: '多頭拉回', side: 'long', hold: 20, max: 45, why: '上升趨勢中拉回到月線附近止跌', src: '順勢低接' },
    lead: { name: '強勢領先', side: 'long', hold: 20, max: 60, why: '扣掉大盤影響後還是最強的兩成，而且波動不大', src: '殘差動能與低波動研究' },
    sqz: { name: '壓縮突破', side: 'long', hold: 20, max: 45, why: '波動縮到最小後，往上突破布林上緣', src: '波動循環' },
    dip: { name: '跌深反彈', side: 'long', hold: 6, max: 10, tgt: 2, why: '長期趨勢向上，短線急跌過頭', src: '台股歷史上效果差，先用影子單觀察' },
    down: { name: '破底放空', side: 'short', hold: 11, max: 25, why: '收盤跌破 60 日最低價，外資同時賣超', src: '台股放空的獲利遠低於做多，門檻較高' },
    hedge: { name: '反向避險', side: 'long', hold: 11, max: 40, only: '00632R', why: '大盤跌破季線而且季線往下，買反向 ETF 避險', src: '大盤體質' }
  };
  const KEYS = Object.keys(TYPES);
  const P0 = { atr: 2.5, minStop: 0.05, maxStop: 0.1, trailAt: 1.5, trail: 3, hold: 1, chase: 0.03 };
  const MINBAR = 130;

  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  function sma(a, n) {
    const out = new Array(a.length).fill(NaN);
    let s = 0, c = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === a[i]) { s += a[i]; c++; }
      if (i >= n && a[i - n] === a[i - n]) { s -= a[i - n]; c--; }
      if (i >= n - 1 && c === n) out[i] = s / n;
    }
    return out;
  }
  function roll(a, n, f) {
    const out = new Array(a.length).fill(NaN);
    for (let i = n - 1; i < a.length; i++) {
      let x = a[i - n + 1];
      let ok = x === x;
      for (let j = i - n + 2; ok && j <= i; j++) { if (a[j] !== a[j]) ok = false; else x = f(x, a[j]); }
      if (ok) out[i] = x;
    }
    return out;
  }
  function rsi(c, n) {
    const out = new Array(c.length).fill(NaN);
    let g = 0, l = 0, k = 0;
    for (let i = 1; i < c.length; i++) {
      const d = c[i] - c[i - 1];
      if (d !== d) { g = l = k = 0; continue; }
      k++;
      if (k <= n) { g += Math.max(0, d) / n; l += Math.max(0, -d) / n; }
      else { g = (g * (n - 1) + Math.max(0, d)) / n; l = (l * (n - 1) + Math.max(0, -d)) / n; }
      if (k >= n) out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
    }
    return out;
  }
  function revAt(list, day) {
    let hit = -1;
    for (let i = 0; i < list.length; i++) { if (list[i].at < day) hit = i; else break; }
    return hit;
  }
  function revState(list, k) {
    if (!list || k < 0) return null;
    const v = (j) => (j >= 0 && list[j] ? list[j].v : null);
    const a3 = [], a12 = [];
    for (let j = k; j > k - 12 && j >= 0; j--) { if (k - j < 3) a3.push(v(j)); a12.push(v(j)); }
    if (a12.length < 12) return null;
    const m3 = mean(a3), m12 = mean(a12);
    let hi = true;
    for (let j = k - 1; j > k - 12 && j >= 2; j--) if (mean([v(j), v(j - 1), v(j - 2)]) > m3) { hi = false; break; }
    const yoy = list[k].yoy;
    return { acc: m3 > m12, hi, yoy, strong: yoy != null && yoy > 0.2 && (hi || m3 > m12 * 1.05), m: list[k].m, at: list[k].at };
  }

  function prepIndex(ix) {
    const c = ix.c;
    const m60 = sma(c, 60), m200 = sma(c, 200), m20 = sma(c, 20);
    const ret = c.map((x, i) => (i ? Math.log(x / c[i - 1]) : 0));
    const st = [];
    let run = 0, last = null;
    for (let i = 0; i < c.length; i++) {
      const base = m200[i] === m200[i] ? m200[i] : m60[i];
      const up = base === base ? c[i] > base : null;
      run = up === last ? run + 1 : 1;
      last = up;
      st.push(up == null ? null : (up ? 'up' : 'down') + (run >= 20 ? '2' : '1'));
    }
    const vol = [];
    for (let i = 0; i < c.length; i++) { if (i < 20) { vol.push(NaN); continue; } const w = ret.slice(i - 19, i + 1); const mu = mean(w); vol.push(Math.sqrt(mean(w.map((x) => (x - mu) * (x - mu))) * 250)); }
    return { c, m20, m60, m200, ret, st, vol };
  }

  function prep(h, ix, list) {
    const n = h.c.length;
    const c = h.c, o = h.o, hi = h.h, lo = h.l, v = h.v;
    const tr = c.map((x, i) => (i ? Math.max(hi[i] - lo[i], Math.abs(hi[i] - c[i - 1]), Math.abs(lo[i] - c[i - 1])) : hi[i] - lo[i]));
    const ret = c.map((x, i) => (i ? Math.log(x / c[i - 1]) : NaN));
    const x = {
      n, m5: sma(c, 5), m20: sma(c, 20), m60: sma(c, 60), m120: sma(c, 120), atr: sma(tr, 20), v20: sma(v, 20), r14: rsi(c, 14), r2: rsi(c, 2),
      hh60: roll(hi, 60, Math.max), ll60: roll(lo, 60, Math.min), hh240: roll(c, Math.min(240, Math.max(60, n - 1)), Math.max), ret
    };
    x.bbw = new Array(n).fill(NaN);
    x.bbu = new Array(n).fill(NaN);
    for (let i = 19; i < n; i++) {
      if (x.m20[i] !== x.m20[i]) continue;
      let s = 0;
      for (let j = i - 19; j <= i; j++) s += (c[j] - x.m20[i]) * (c[j] - x.m20[i]);
      const sd = Math.sqrt(s / 20);
      x.bbw[i] = (4 * sd) / x.m20[i];
      x.bbu[i] = x.m20[i] + 2 * sd;
    }
    x.sq = new Array(n).fill(false);
    for (let i = 120; i < n; i++) {
      if (x.bbw[i] !== x.bbw[i]) continue;
      let below = 0, all = 0;
      for (let j = i - 119; j <= i; j++) if (x.bbw[j] === x.bbw[j]) { all++; if (x.bbw[j] < x.bbw[i]) below++; }
      x.sq[i] = all >= 80 && below / all <= 0.2;
    }
    x.rmom = new Array(n).fill(NaN);
    x.v120 = new Array(n).fill(NaN);
    x.io = new Array(n).fill(NaN);
    x.beta = new Array(n).fill(NaN);
    for (let i = MINBAR; i < n; i++) {
      if (!(c[i - 125] > 0)) continue;
      let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0, k = 0, io = 0;
      for (let j = i - 124; j <= i; j++) {
        const y = ret[j], m = ix.ret[j];
        if (y !== y || m !== m) continue;
        k++; sx += m; sy += y; sxx += m * m; sxy += m * y; syy += y * y;
        if (j > i - 120 && o[j] > 0) io += Math.log(c[j] / o[j]) - Math.log(o[j] / c[j - 1]);
      }
      if (k < 100) continue;
      const den = sxx - (sx * sx) / k;
      const beta = den > 0 ? (sxy - (sx * sy) / k) / den : 1;
      x.beta[i] = beta;
      let rs = 0, rv = 0, rk = 0;
      for (let j = i - 124; j <= i - 20; j++) { const e = ret[j] - beta * ix.ret[j]; if (e !== e) continue; rs += e; rv += e * e; rk++; }
      const sd = Math.sqrt(Math.max(1e-12, rv / rk));
      x.rmom[i] = rs / (sd * Math.sqrt(rk));
      x.v120[i] = Math.sqrt(Math.max(0, syy / k - (sy / k) * (sy / k)) * 250);
      x.io[i] = io;
    }
    x.lim = new Array(n).fill(0);
    for (let i = 1; i < n; i++) x.lim[i] = c[i] / c[i - 1] - 1 >= 0.094 ? 1 : c[i] / c[i - 1] - 1 <= -0.094 ? -1 : 0;
    const sum = (a, i, k) => { if (!a) return NaN; let s = 0; for (let j = i - k + 1; j <= i; j++) { if (j < 0 || a[j] !== a[j] || a[j] == null) return NaN; s += a[j]; } return s; };
    x.t10 = new Array(n).fill(NaN); x.f10 = new Array(n).fill(NaN); x.tdays = new Array(n).fill(0); x.mg20 = new Array(n).fill(NaN);
    for (let i = 20; i < n; i++) {
      const base = x.v20[i] * 10;
      if (base > 0) { x.t10[i] = sum(h.i, i, 10) / base; x.f10[i] = sum(h.f, i, 10) / base; }
      if (h.i) { let k = 0; for (let j = i - 9; j <= i; j++) if (h.i[j] > 0) k++; x.tdays[i] = k; }
      if (h.m && h.m[i] >= 0 && h.m[i - 20] > 0) x.mg20[i] = h.m[i] / h.m[i - 20] - 1;
    }
    x.rk = new Array(n).fill(-1);
    x.rs = new Array(n).fill(null);
    if (list && list.length) {
      const memo = {};
      for (let i = 0; i < n; i++) { const k = revAt(list, h.d[i]); x.rk[i] = k; if (k >= 0) x.rs[i] = memo[k] || (memo[k] = revState(list, k)); }
    }
    return x;
  }

  function ranks(book, field, n) {
    const out = {};
    const syms = Object.keys(book).filter((s) => !R.isEtf(s));
    for (const s of syms) out[s] = new Array(n).fill(NaN);
    for (let i = 0; i < n; i++) {
      const row = [];
      for (const s of syms) { const v = book[s].x[field][i]; if (v === v) row.push([v, s]); }
      if (row.length < 10) continue;
      row.sort((a, b) => a[0] - b[0]);
      row.forEach((r, k) => { out[r[1]][i] = k / (row.length - 1); });
    }
    return out;
  }
  function makeBook(data) {
    const ix = prepIndex(data.ix);
    const n = data.ix.c.length;
    const book = {};
    for (const sym of Object.keys(data.h)) {
      const h = data.h[sym];
      h.d = data.ix.d;
      book[sym] = { sym, h, x: prep(h, ix, data.rev && data.rev[sym]) };
    }
    const B = { d: data.ix.d, n, ix, book };
    B.rm = ranks(book, 'rmom', n);
    B.rv = ranks(book, 'v120', n);
    B.sec = {};
    const by = {};
    for (const s of Object.keys(book)) if (!R.isEtf(s)) (by[R.sector(s)] = by[R.sector(s)] || []).push(s);
    for (const k of Object.keys(by)) {
      const a = new Array(n).fill(NaN);
      for (let i = 20; i < n; i++) { const r = []; for (const s of by[k]) { const c = book[s].h.c; if (c[i] > 0 && c[i - 20] > 0) r.push(c[i] / c[i - 20] - 1); } if (r.length) a[i] = mean(r) - (ix.c[i] / ix.c[i - 20] - 1); }
      B.sec[k] = a;
    }
    B.breadth = new Array(n).fill(NaN);
    for (let i = 60; i < n; i++) { let up = 0, all = 0; for (const s of Object.keys(book)) { if (R.isEtf(s)) continue; const x = book[s].x; if (x.m60[i] === x.m60[i]) { all++; if (book[s].h.c[i] > x.m60[i]) up++; } } if (all) B.breadth[i] = up / all; }
    return B;
  }

  function hit(B, sym, type, i) {
    const b = B.book[sym];
    const h = b.h, x = b.x, c = h.c[i];
    if (!(c > 0) || i < MINBAR || !(h.c[i - MINBAR + 5] > 0) || !(x.atr[i] > 0)) return false;
    if (!(h.v[i] > 0)) return false;
    const T = TYPES[type];
    if (T.only) { if (sym !== T.only) return false; }
    else if (R.isLevEtf(sym) || R.isBondEtf(sym)) return false;
    if (T.side === 'long' && x.lim[i] === 1) return false;
    if (T.side === 'short' && x.lim[i] === -1) return false;
    switch (type) {
      case 'rev': { const r = x.rs[i]; return !!(r && r.strong && c > x.m20[i] && c > x.m60[i] && (x.rk[i] !== x.rk[i - 1] || (h.c[i - 1] <= x.m20[i - 1]))); }
      case 'trust': return x.t10[i] > 0.02 && x.tdays[i] >= 6 && c > x.m20[i] && !(x.t10[i - 1] > 0.02 && x.tdays[i - 1] >= 6 && h.c[i - 1] > x.m20[i - 1]);
      case 'brk': return c > x.hh60[i - 1] && h.v[i] > 1.5 * x.v20[i - 1] && c > h.o[i];
      case 'high': return c >= x.hh240[i] * 0.995 && c > x.m20[i] && x.m20[i] > x.m60[i] && !recent(h, x, i);
      case 'pull': return x.m20[i] > x.m60[i] && x.m60[i] > x.m60[i - 10] && h.l[i] <= x.m20[i] * 1.01 && c > x.m20[i] && c > h.o[i] && c / h.c[i - 60] - 1 > 0.08;
      case 'lead': return isMonthStart(B.d, i) && B.rm[sym] && B.rm[sym][i] >= 0.8 && B.rv[sym][i] <= 0.6 && c > x.m60[i];
      case 'sqz': { if (!(c > x.bbu[i] && h.c[i - 1] <= x.bbu[i - 1])) return false; for (let j = i - 1; j >= i - 8; j--) if (x.sq[j]) return true; return false; }
      case 'dip': return c > x.m120[i] && x.m60[i] > x.m120[i] && x.r2[i] < 8 && c < x.m5[i];
      case 'down': return c < x.ll60[i - 1] && (x.f10[i] !== x.f10[i] || x.f10[i] < -0.02) && x.m20[i] < x.m60[i];
      case 'hedge': { const X = B.ix; return X.c[i] < X.m60[i] && X.m60[i] < X.m60[i - 5] && !(X.c[i - 1] < X.m60[i - 1] && X.m60[i - 1] < X.m60[i - 6]); }
      default: return false;
    }
  }
  function recent(h, x, i) {
    for (let j = i - 1; j >= i - 20; j--) if (h.c[j] >= x.hh240[j] * 0.995) return true;
    return false;
  }
  function isMonthStart(d, i) {
    return i > 0 && d[i].slice(0, 7) !== d[i - 1].slice(0, 7);
  }

  const bin3 = (v, a, b, N) => (v !== v || v == null ? null : v <= a ? N[0] : v >= b ? N[2] : N[1]);
  const FEATS = {
    mkt: { name: '大盤', v: (B, b, i) => B.ix.st[i], t: { up2: '大盤長期偏多', up1: '大盤剛轉多', down1: '大盤剛轉空', down2: '大盤長期偏空' } },
    rev: { name: '月營收', v: (B, b, i) => { const r = b.x.rs[i]; return !r ? null : r.strong ? 'hot' : r.acc ? 'up' : 'weak'; }, t: { hot: '營收創高且年增兩成', up: '營收加速', weak: '營收轉弱' } },
    trust: { name: '投信', v: (B, b, i) => bin3(b.x.t10[i], -0.005, 0.005, ['s', 'n', 'b']), t: { s: '投信賣超', n: '投信沒動作', b: '投信買超' } },
    forg: { name: '外資', v: (B, b, i) => bin3(b.x.f10[i], -0.02, 0.02, ['s', 'n', 'b']), t: { s: '外資賣超', n: '外資中性', b: '外資買超' } },
    mg: { name: '融資', v: (B, b, i) => bin3(b.x.mg20[i], -0.1, 0.2, ['d', 'n', 'u']), t: { d: '融資減少', n: '融資平穩', u: '融資暴增' } },
    rmom: { name: '相對強弱', v: (B, b, i) => (B.rm[b.sym] ? bin3(B.rm[b.sym][i], 0.33, 0.67, ['w', 'm', 's']) : null), t: { w: '比大盤弱', m: '跟大盤差不多', s: '比大盤強' } },
    hi: { name: '離一年高點', v: (B, b, i) => bin3(b.h.c[i] / b.x.hh240[i], 0.85, 0.95, ['far', 'mid', 'near']), t: { far: '離高點超過 15%', mid: '離高點 5～15%', near: '接近一年高點' } },
    vola: { name: '波動', v: (B, b, i) => (B.rv[b.sym] ? bin3(B.rv[b.sym][i], 0.33, 0.67, ['l', 'm', 'h']) : null), t: { l: '低波動', m: '中波動', h: '高波動' } },
    io: { name: '盤中買盤', v: (B, b, i) => (b.x.io[i] !== b.x.io[i] ? null : b.x.io[i] > 0 ? 'in' : 'on'), t: { in: '漲在盤中', on: '漲在跳空' } },
    lim: { name: '漲停', v: (B, b, i) => { let k = 0; for (let j = i - 19; j <= i; j++) k += b.x.lim[j] === 1 ? 1 : 0; return k ? 'y' : 'n'; }, t: { y: '20 天內有漲停', n: '沒有漲停' } },
    ext: { name: '離月線', v: (B, b, i) => bin3((b.h.c[i] - b.x.m20[i]) / b.x.atr[i], 1, 3, ['near', 'mid', 'far']), t: { near: '貼近月線', mid: '離月線適中', far: '離月線太遠' } },
    volr: { name: '量能', v: (B, b, i) => bin3(b.h.v[i] / b.x.v20[i], 0.8, 2, ['l', 'm', 'h']), t: { l: '量縮', m: '量平', h: '爆量' } },
    sec: { name: '產業', v: (B, b, i) => (B.sec[R.sector(b.sym)] ? bin3(B.sec[R.sector(b.sym)][i], -0.03, 0.03, ['w', 'm', 's']) : null), t: { w: '產業弱勢', m: '產業中性', s: '產業強勢' } },
    brd: { name: '市場寬度', v: (B, b, i) => bin3(B.breadth[i], 0.35, 0.65, ['l', 'm', 'h']), t: { l: '多數股票在季線下', m: '一半在季線上', h: '多數股票在季線上' } },
    cal: { name: '假期', v: (B, b, i) => calAt(B.d[i]), t: { pre: '長假前', post: '長假後', no: '一般日子' } }
  };
  const FK = Object.keys(FEATS);
  const calMemo = {};
  function calAt(day) {
    if (calMemo[day]) return calMemo[day];
    let r = 'no';
    let k = day, gap = 0;
    for (let s = 0; s < 3; s++) { const nx = R.nextDay(k); gap = Math.round((R.dayT(nx) - R.dayT(k)) / R.DAY); if (gap >= 5) { r = 'pre'; break; } k = nx; }
    if (r === 'no') { k = day; for (let s = 0; s < 3; s++) { const pv = R.prevDay(k); gap = Math.round((R.dayT(k) - R.dayT(pv)) / R.DAY); if (gap >= 5) { r = 'post'; break; } k = pv; } }
    return (calMemo[day] = r);
  }
  function features(B, sym, i) {
    const b = B.book[sym];
    const f = {};
    for (const k of FK) f[k] = FEATS[k].v(B, b, i);
    return f;
  }

  function stopDist(b, i, p) {
    const c = b.h.c[i];
    return Math.max(c * p.minStop, Math.min(c * p.maxStop, b.x.atr[i] * p.atr));
  }
  function detect(B, sym, i) {
    const out = [];
    for (const type of KEYS) {
      if (!hit(B, sym, type, i)) continue;
      const b = B.book[sym];
      out.push({ sym, type, i, day: B.d[i], side: TYPES[type].side, c: b.h.c[i], dist: stopDist(b, i, P0), atr: b.x.atr[i], f: features(B, sym, i) });
    }
    return out;
  }
  function holdOf(type, p) {
    const T = TYPES[type];
    return { min: Math.max(3, Math.round(T.hold * (p.hold || 1))), max: Math.max(5, Math.round(T.max * (p.hold || 1))) };
  }
  function simulate(B, sig, pRaw) {
    const p = pRaw || P0;
    const b = B.book[sig.sym];
    const h = b.h, x = b.x, n = B.n;
    const long = sig.side === 'long';
    const s = long ? 1 : -1;
    const e = sig.i + 1;
    if (e >= n) return { st: 'wait' };
    const px = h.o[e];
    if (!(px > 0) || !(h.v[e] > 0)) return { st: 'skip', why: '沒有開盤' };
    const c0 = h.c[sig.i];
    if (s * (px / c0 - 1) > p.chase) return { st: 'skip', why: '開盤跳太高，不追' };
    const dist = stopDist(b, sig.i, p);
    const risk = dist / px;
    const cost = long ? R.roundTrip(sig.sym, 1) : R.roundTrip(sig.sym, 1) + R.SHORT_FEE;
    const H = holdOf(sig.type, p);
    const T = TYPES[sig.type];
    let stop = px - s * dist;
    const tgt = T.tgt ? px + s * dist * T.tgt : null;
    let best = px, exit = null, why = null, j = e;
    let mfe = 0, mae = 0;
    for (; j < n; j++) {
      const o = h.o[j], hi = h.h[j], lo = h.l[j], c = h.c[j];
      if (!(c > 0)) continue;
      if (j > e && why === 'time') { exit = o; break; }
      const locked = hi === lo && s * (c / h.c[j - 1] - 1) <= -0.094;
      const adverse = long ? lo : hi, favor = long ? hi : lo;
      mfe = Math.max(mfe, (s * (favor - px)) / dist);
      mae = Math.min(mae, (s * (adverse - px)) / dist);
      const can = j > e || !long;
      if (can && !locked && s * (adverse - stop) <= 0) { exit = long ? Math.min(o, stop) : Math.max(o, stop); why = 'sl'; break; }
      if (can && tgt != null && s * (favor - tgt) >= 0) { exit = long ? Math.max(o, tgt) : Math.min(o, tgt); why = 'tp'; break; }
      if (s * (c - best) > 0) best = c;
      const cur = (s * (c - px)) / dist;
      if ((s * (best - px)) / dist >= p.trailAt) { const ns = best - s * p.trail * x.atr[j]; if (s * (ns - stop) > 0) stop = ns; }
      const held = j - e + 1;
      if (held >= H.max || (held >= H.min && cur < 1)) why = 'time';
    }
    if (exit == null) {
      const c = h.c[n - 1];
      const pct = s * (c / px - 1) - cost;
      return { st: 'open', px, stop, best, i0: e, held: n - e, pct, r: pct / risk, risk, mfe, mae, wantExit: why === 'time' };
    }
    const pct = s * (exit / px - 1) - cost;
    const bm = B.book['0050'];
    const bc = bm ? bm.h : null;
    const bp = bc && bc.o[e] > 0 && bc.c[j] > 0 ? bc.c[j] / bc.o[e] - 1 : 0;
    return { st: 'done', px, exit, i0: e, i1: j, held: j - e + 1, why, pct, r: pct / risk, risk, bp, xr: (pct - bp) / risk, mfe, mae, day0: B.d[e], day1: B.d[j] };
  }

  function samples(B, from, to, p) {
    const out = [];
    const a = Math.max(MINBAR, from || 0);
    const z = Math.min(B.n - 1, to == null ? B.n - 1 : to);
    for (const sym of Object.keys(B.book)) {
      const last = {};
      for (let i = a; i <= z; i++) {
        for (const sg of detect(B, sym, i)) {
          if (last[sg.type] != null && i - last[sg.type] < 8) continue;
          last[sg.type] = i;
          const r = simulate(B, sg, p);
          sg.res = r;
          sg.id = sym + '|' + sg.type + '|' + sg.day;
          out.push(sg);
        }
      }
    }
    out.sort((q, w) => q.i - w.i);
    return out;
  }

  function clusterT(rows, key) {
    const by = {};
    for (const r of rows) (by[r.day] = by[r.day] || []).push(r[key]);
    const m = Object.values(by).map(mean);
    const n = m.length;
    if (n < 5) return { n, t: 0, mean: mean(m) };
    const mu = mean(m);
    const sd = Math.sqrt(m.reduce((a, x) => a + (x - mu) * (x - mu), 0) / (n - 1));
    return { n, t: sd > 0 ? mu / (sd / Math.sqrt(n)) : 0, mean: mu };
  }
  const K_TYPE = 60;
  const K_FEAT = 40;
  function build(rowsAll) {
    const rows = rowsAll.filter((s) => s.res && s.res.st === 'done').map((s) => ({ type: s.type, f: s.f, day: s.day, sym: s.sym, r: clamp(s.res.r, -2, 6), x: clamp(s.res.xr, -4, 6), w: s.w || 1, i: s.i }));
    const kb = { n: rows.length, m: mean(rows.map((r) => r.r)), mx: mean(rows.map((r) => r.x)), types: {}, feats: {} };
    const days = Array.from(new Set(rows.map((r) => r.day))).sort();
    const midDay = days[Math.floor(days.length / 2)] || '';
    for (const k of KEYS) {
      const T = rows.filter((r) => r.type === k);
      if (!T.length) { kb.types[k] = { n: 0, m: 0, est: 0, estX: 0, win: 0, t: 0, x: 0, tx: 0, half: [0, 0] }; continue; }
      const w = T.reduce((a, r) => a + r.w, 0);
      const s = T.reduce((a, r) => a + r.r * r.w, 0), sx = T.reduce((a, r) => a + r.x * r.w, 0);
      const c = clusterT(T, 'r'), cx = clusterT(T, 'x');
      const h1 = T.filter((r) => r.day < midDay), h2 = T.filter((r) => r.day >= midDay);
      const gw = T.filter((r) => r.r > 0).reduce((a, r) => a + r.r, 0), gl = -T.filter((r) => r.r <= 0).reduce((a, r) => a + r.r, 0);
      kb.types[k] = { n: T.length, nd: c.n, m: s / w, est: s / (w + K_TYPE), estX: sx / (w + K_TYPE), win: T.filter((r) => r.r > 0).length / T.length, t: c.t, x: sx / w, tx: cx.t, half: [mean(h1.map((r) => r.r)), mean(h2.map((r) => r.r))], pf: gl > 0 ? gw / gl : null };
    }
    for (const f of FK) {
      kb.feats[f] = {};
      const by = {};
      for (const r of rows) { const v = r.f[f]; if (v == null) continue; (by[v] = by[v] || []).push({ day: r.day, e: r.r - kb.types[r.type].m, r: r.r, x: r.x }); }
      for (const v of Object.keys(by)) {
        const c = clusterT(by[v], 'e');
        const h1 = by[v].filter((r) => r.day < midDay), h2 = by[v].filter((r) => r.day >= midDay);
        kb.feats[f][v] = { n: by[v].length, nd: c.n, e: c.mean, eff: (c.mean * c.n) / (c.n + K_FEAT), t: c.t, m: mean(by[v].map((r) => r.r)), half: [mean(h1.map((r) => r.e)), mean(h2.map((r) => r.e))] };
      }
    }
    return kb;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function estimate(kb, type, f) {
    if (!kb || !kb.n) return { r: 0, x: 0, parts: [], n: 0 };
    const T = kb.types[type] || { est: 0, estX: 0, n: 0 };
    const parts = [];
    for (const k of FK) { const c = f[k] != null && kb.feats[k] ? kb.feats[k][f[k]] : null; if (c && c.nd >= 20 && Math.abs(c.t) >= 1) parts.push({ k, v: f[k], eff: c.eff, t: c.t }); }
    parts.sort((a, b) => Math.abs(b.eff) - Math.abs(a.eff));
    const adj = clamp(parts.slice(0, 5).reduce((a, p) => a + p.eff, 0) * 0.5, -0.4, 0.4);
    return { r: T.est + adj, x: T.estX + adj, base: T.est, adj, parts: parts.slice(0, 5), n: T.n };
  }
  function rules(kb) {
    const out = [];
    if (!kb) return out;
    for (const f of FK) for (const v of Object.keys(kb.feats[f] || {})) {
      const c = kb.feats[f][v];
      if (c.nd < 30 || Math.abs(c.t) < 2.2) continue;
      if (Math.sign(c.half[0]) !== Math.sign(c.half[1])) continue;
      out.push({ f, v, kind: c.t > 0 ? 'prefer' : 'avoid', t: c.t, n: c.n, e: c.e, text: FEATS[f].t[v] || v });
    }
    return out.sort((a, b) => Math.abs(b.t) - Math.abs(a.t)).slice(0, 14);
  }
  function hits(rl, f) {
    return rl.filter((r) => f[r.f] === r.v);
  }

  function health(S0, type, asOf, live) {
    const D = S0.filter((s) => s.type === type && s.res.st === 'done' && (asOf == null || s.res.i1 <= asOf));
    const last = D.slice(-40);
    const rows = last.map((s) => ({ r: clamp(s.res.r, -2, 6), day: s.day }));
    for (const t of live || []) if (t.type === type) rows.push({ r: clamp(t.r, -2, 6), day: t.day }, { r: clamp(t.r, -2, 6), day: t.day });
    if (rows.length < 12) return { st: 'new', n: rows.length, m: mean(rows.map((r) => r.r)) };
    const m = mean(rows.map((r) => r.r));
    return { st: m < -0.12 ? 'bench' : m < 0 ? 'watch' : 'on', n: rows.length, m };
  }

  function decide(ctx, sig) {
    const e = estimate(ctx.kb, sig.type, sig.f);
    const H = hits(ctx.rules, sig.f);
    const bad = H.filter((r) => r.kind === 'avoid'), good = H.filter((r) => r.kind === 'prefer');
    const st = ctx.health[sig.type] || { st: 'new' };
    const gate = ctx.gate == null ? 0.05 : ctx.gate;
    let act = 'skip', why = '';
    if (st.st === 'bench') { act = 'probe'; why = '這種策略最近成績差，被淘汰觀察中'; }
    else if (bad.length >= 2 && bad.length > good.length) { act = 'probe'; why = '碰到「' + bad.map((r) => r.text).join('、') + '」'; }
    else if (e.r >= gate && e.x > -0.05) { act = 'full'; why = '預估 ' + fmtR(e.r); }
    else if (e.r >= gate) { act = 'small'; why = '預估會賺，但可能輸給抱 0050'; }
    else if (e.r > -0.05) { act = 'small'; why = '預估接近打平，小量試單'; }
    else { act = 'probe'; why = '預估 ' + fmtR(e.r) + '，不划算'; }
    const score = e.r + 0.5 * Math.max(-0.3, e.x) + good.length * 0.05 - bad.length * 0.08;
    const conf = clamp(0.5 + score, 0.2, 1.2);
    return { act, why, est: e, good, bad, score, conf };
  }
  const fmtR = (r) => (r == null || !isFinite(r) ? '—' : (r >= 0 ? '+' : '−') + Math.abs(r).toFixed(2) + 'R');

  function regime(B, i0) {
    const i = i0 == null ? B.n - 1 : i0;
    const X = B.ix;
    const c = X.c[i];
    const L = [
      { k: '年線', v: X.m200[i] === X.m200[i] ? (c > X.m200[i] ? 1 : -1) : 0, d: X.m200[i] },
      { k: '季線', v: X.m60[i] === X.m60[i] ? (c > X.m60[i] ? 1 : -1) : 0, d: X.m60[i] },
      { k: '季線方向', v: X.m60[i - 10] === X.m60[i - 10] ? (X.m60[i] > X.m60[i - 10] ? 1 : -1) : 0, d: null },
      { k: '市場寬度', v: B.breadth[i] === B.breadth[i] ? (B.breadth[i] > 0.55 ? 1 : B.breadth[i] < 0.45 ? -1 : 0) : 0, d: B.breadth[i] }
    ];
    const s = L.reduce((a, l) => a + l.v, 0);
    const st = s >= 3 ? 'bull' : s >= 1 ? 'mild' : s > -2 ? 'mixed' : 'bear';
    return { st, s, L, c, vol: X.vol[i], state: X.st[i], breadth: B.breadth[i], name: { bull: '多頭', mild: '偏多', mixed: '盤整', bear: '空頭' }[st], core: { bull: 1, mild: 1, mixed: 0.8, bear: 0.5 }[st], d1: i ? c / X.c[i - 1] - 1 : 0, d20: i >= 20 ? c / X.c[i - 20] - 1 : 0 };
  }

  function sizing(budget, price, dist, conf, sym, disc, o) {
    const k = Object.assign({ risk: 0.01, cap: 0.2 }, o || {});
    const riskAmt = budget * k.risk * conf;
    let q = Math.floor(Math.min(riskAmt / dist, (budget * k.cap) / price));
    if (q < 1) q = budget * k.cap * 1.5 >= price && riskAmt * 2 >= dist ? 1 : 0;
    return q;
  }

  const MOM = { k: 5, keep: 16, look: [20, 60, 120] };
  const SLEEVE = { core: 0.4, mom: 0.4, sig: 0.2 };
  function momRank(B, i) {
    const L = [];
    const far = Math.max(...MOM.look);
    if (i < far) return L;
    for (const sym of Object.keys(B.book)) {
      if (R.isEtf(sym)) continue;
      const h = B.book[sym].h, x = B.book[sym].x;
      if (!(h.c[i] > 0) || !(h.c[i - far] > 0) || !(h.v[i] > 0)) continue;
      L.push({ sym, sc: 0, up: h.c[i] > x.m60[i], g: MOM.look.map((n) => h.c[i] / h.c[i - n] - 1) });
    }
    MOM.look.forEach((n, k) => L.slice().sort((a, b) => b.g[k] - a.g[k]).forEach((o, j) => { o.sc += j; }));
    L.sort((a, b) => a.sc - b.sc);
    const U = L.filter((o) => o.up);
    U.forEach((o, j) => { o.rank = j + 1; });
    return U;
  }
  function momPick(L, cur, skip) {
    const no = skip || {};
    const out = [];
    for (const s of cur || []) { const o = L.find((q) => q.sym === s); if (o && o.rank <= MOM.keep && !no[s] && out.length < MOM.k) out.push(s); }
    for (const o of L) { if (out.length >= MOM.k) break; if (!out.includes(o.sym) && !no[o.sym]) out.push(o.sym); }
    return out;
  }
  function walk(B, S0, opt) {
    const o = Object.assign({ start: 100000, core: SLEEVE.core, mom: SLEEVE.mom, sig: SLEEVE.sig, from: MINBAR + 120, maxPos: 5, secMax: 2, disc: 1, cap: 0.1, risk: 0.005 }, opt || {});
    const done = S0.filter((s) => s.res.st !== 'wait');
    const byDay = {};
    for (const s of done) (byDay[s.i] = byDay[s.i] || []).push(s);
    const bm = B.book['0050'].h;
    const from = Math.min(o.from, B.n - 30);
    let cash = o.start, core = 0, ctx = null, lastM = '', fees = 0;
    const openP = [];
    const M = {};
    const eq = [], bench = [], trades = [], momT = [];
    const b0 = bm.o[from];
    const at = (sym, k, i) => { const h = B.book[sym].h; for (let j = i; j >= 0; j--) if (h[k][j] > 0) return h[k][j]; return 0; };
    const val = (i) => { let v = cash + core * (bm.c[i] || 0); for (const p of openP) { const c = B.book[p.s.sym].h.c[i]; v += p.q * (c > 0 ? c : p.s.res.px); } for (const s in M) v += M[s].q * at(s, 'c', i); return v; };
    const sellM = (s, q, px, i) => { const v = q * px, f = R.fee(v, q, o.disc) + R.tax(s, v, false); cash += v - f; fees += f; const m = M[s]; const c = (m.cost * q) / m.q; m.cost -= c; m.q -= q; if (m.q < 1) { momT.push({ sym: s, day0: m.day, day1: B.d[i], pct: (v - f) / c - 1 }); delete M[s]; } };
    for (let i = from; i < B.n; i++) {
      const eq0 = i > from ? val(i - 1) : o.start;
      for (const p of openP.slice()) {
        const r = p.s.res;
        if (r.st === 'done' && r.i1 === i) {
          const gross = p.q * r.exit;
          const f = R.fee(gross, p.q, o.disc) + R.tax(p.s.sym, gross, false);
          cash += gross - f; fees += f;
          trades.push({ sym: p.s.sym, type: p.s.type, day0: r.day0, day1: r.day1, r: r.r, pnl: gross - f - p.cost, pct: r.pct, x: r.xr });
          openP.splice(openP.indexOf(p), 1);
        }
      }
      const m = B.d[i].slice(0, 7);
      if (m !== lastM || !ctx) {
        lastM = m;
        if (o.sig > 0) {
          const past = done.filter((s) => s.res.st === 'done' && s.res.i1 < i);
          const hl = {};
          for (const k of KEYS) hl[k] = health(past, k);
          const kb = build(past);
          ctx = { kb, rules: rules(kb), health: hl, gate: 0.05 };
        } else ctx = {};
        const T = o.mom > 0 ? momPick(momRank(B, i - 1), Object.keys(M)) : [];
        const px = {};
        for (const s of new Set(T.concat(Object.keys(M)))) px[s] = B.book[s].h.o[i] > 0 ? B.book[s].h.o[i] : at(s, 'c', i);
        const each = (eq0 * o.mom) / MOM.k;
        for (const s of Object.keys(M)) { const want = T.includes(s) ? Math.round(each / px[s]) : 0; if (!want) sellM(s, M[s].q, px[s], i); else if ((M[s].q - want) * px[s] > each * 0.35) sellM(s, M[s].q - want, px[s], i); }
        const want = Math.floor((eq0 * (o.core + (o.mom * (MOM.k - T.length)) / MOM.k)) / bm.o[i]);
        const d = want - core;
        const move = () => {
          const q = d > 0 ? Math.min(d, Math.floor(cash / (bm.o[i] * 1.0015))) : d;
          if (!q || (q > 0 && q < 1)) return;
          const v = Math.abs(q) * bm.o[i];
          const f = R.fee(v, Math.abs(q), o.disc) + (q < 0 ? R.tax('0050', v) : 0); cash += q > 0 ? -v - f : v - f; core += q; fees += f;
        };
        const far = Math.abs(d) * bm.o[i] > eq0 * 0.05 || (core === 0 && want > 0);
        if (far && d < 0) move();
        for (const s of T) {
          const have = M[s] ? M[s].q : 0;
          let q = Math.floor(each / px[s]) - have;
          if (!have && q < 1 && px[s] < each * 1.5) q = 1;
          if (q < 1 || (have && q * px[s] < each * 0.35)) continue;
          while (q > 0 && q * px[s] + R.fee(q * px[s], q, o.disc) > cash) q--;
          if (q < 1) continue;
          const v = q * px[s], f = R.fee(v, q, o.disc);
          cash -= v + f; fees += f;
          if (M[s]) { M[s].q += q; M[s].cost += v + f; } else M[s] = { q, cost: v + f, day: B.d[i] };
        }
        if (far && d > 0) move();
      }
      const cand = o.sig > 0 ? (byDay[i - 1] || []).filter((s) => s.side === 'long' && s.res.px > 0 && s.res.i0 === i).map((s) => ({ s, d: decide(ctx, s) })).filter((c) => c.d.act === 'full' || c.d.act === 'small').sort((a, b) => b.d.score - a.d.score) : [];
      let room = eq0 * o.sig - openP.reduce((a, p) => a + p.cost, 0);
      for (const c of cand) {
        if (openP.length >= o.maxPos || M[c.s.sym] || openP.some((p) => p.s.sym === c.s.sym)) continue;
        const sec = R.sector(c.s.sym);
        if (openP.filter((p) => R.sector(p.s.sym) === sec).length >= o.secMax) continue;
        const px = c.s.res.px;
        const conf = c.d.act === 'full' ? Math.min(1.2, c.d.conf + 0.3) : 0.4;
        let q = sizing(eq0, px, px * c.s.res.risk, conf, c.s.sym, o.disc, { risk: o.risk, cap: o.cap });
        while (q > 0 && q * px + R.fee(q * px, q, o.disc) > Math.min(cash, room)) q--;
        if (q < 1) continue;
        const cost = q * px + R.fee(q * px, q, o.disc);
        cash -= cost; room -= cost; fees += cost - q * px;
        openP.push({ s: c.s, q, cost });
      }
      eq.push(val(i));
      bench.push((bm.c[i] / b0) * o.start * (1 - 0.001425));
    }
    return { d: B.d.slice(from), eq, bench, trades, mom: momT, fees, open: openP.length + Object.keys(M).length, stat: perf(eq), bstat: perf(bench), years: eq.length / 245 };
  }
  function perf(eq) {
    const n = eq.length;
    if (n < 2) return { ret: 0, cagr: 0, dd: 0, sharpe: 0, vol: 0 };
    let peak = eq[0], dd = 0;
    const r = [];
    for (let i = 0; i < n; i++) { if (eq[i] > peak) peak = eq[i]; dd = Math.max(dd, 1 - eq[i] / peak); if (i) r.push(eq[i] / eq[i - 1] - 1); }
    const m = mean(r), sd = Math.sqrt(mean(r.map((x) => (x - m) * (x - m))));
    const ret = eq[n - 1] / eq[0] - 1;
    return { ret, cagr: Math.pow(1 + ret, 245 / n) - 1, dd, sharpe: sd > 0 ? (m / sd) * Math.sqrt(245) : 0, vol: sd * Math.sqrt(245) };
  }
  function robust(B, S0, type) {
    const sg = S0.filter((s) => s.type === type);
    let good = 0;
    const grid = [];
    for (const a of [2, 2.5, 3]) for (const h of [0.6, 1, 1.5]) {
      const p = Object.assign({}, P0, { atr: a, hold: h });
      const rs = sg.map((s) => simulate(B, s, p)).filter((r) => r.st === 'done');
      const m = mean(rs.map((r) => r.pct)), x = mean(rs.map((r) => r.pct - r.bp));
      if (rs.length >= 20 && m > 0 && x > 0) good++;
      grid.push({ a, h, m, x, n: rs.length });
    }
    return { good, of: 9, grid };
  }

  return { TYPES, KEYS, FEATS, FK, P0, MINBAR, sma, rsi, prep, prepIndex, makeBook, revState, revAt, detect, features, simulate, samples, build, estimate, rules, hits, health, decide, regime, sizing, MOM, SLEEVE, momRank, momPick, walk, perf, robust, clusterT, fmtR, holdOf, clamp, mean };
})();
if (typeof module !== 'undefined') module.exports = TwBrain;
