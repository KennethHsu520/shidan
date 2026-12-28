const TWR = (() => {
  const TZ = 8 * 3600000;
  const DAY = 86400000;
  const MIN = 60000;
  const OPEN_M = 9 * 60;
  const CLOSE_M = 13 * 60 + 30;
  const AUCTION_M = 13 * 60 + 25;
  const AFTER_M = 14 * 60 + 30;

  const HOLIDAYS = {};
  const NOTE = {};
  function setHolidays(map) {
    for (const k of Object.keys(map || {})) if (/^\d{4}-\d{2}-\d{2}$/.test(k)) { HOLIDAYS[k] = 1; NOTE[k] = String(map[k] || '休市').slice(0, 30); }
  }

  const FEE = 0.001425;
  const FEE_MIN_LOT = 20;
  const FEE_MIN_ODD = 1;
  const TAX = 0.003;
  const TAX_ETF = 0.001;
  const TAX_DAY = 0.0015;
  const TAX_DAY_END = '2027-12-31';
  const FINE_TICK = '2027-07-05';
  const FIN_RATIO = 0.6;
  const FIN_RATE = 0.0645;
  const SHORT_FEE = 0.0008;
  const SHORT_RATE = 0.002;
  const CREDIT = {
    tmp: { name: '目前的暫行措施', dep: 1.5, call: 1.2, floor: true },
    std: { name: '平常的規則', dep: 0.9, call: 1.3, floor: false }
  };
  const NOLIMIT = { '00662': 1 };
  const LIMIT = 0.1;
  const LOT = 1000;

  const isEtf = (sym) => /^00/.test(sym);
  const isLevEtf = (sym) => /^00\d{3}[LR]$/.test(sym);
  const isBondEtf = (sym) => /^00\d{3}B$/.test(sym);

  let today = '';
  function tick(p, etf) {
    if (etf) return p < 50 ? 0.01 : 0.05;
    if (p < 10) return 0.01;
    if (p < 50) return 0.05;
    if (p < 100) return 0.1;
    if (p < 500) return 0.5;
    if (p < 1000) return 1;
    return today >= FINE_TICK ? 1 : 5;
  }
  const clean = (x) => Math.round(x * 100) / 100;
  function roundTick(p, etf, mode) {
    if (!(p > 0)) return 0;
    const t = tick(p, etf);
    const n = p / t;
    const k = mode === 'up' ? Math.ceil(n - 1e-7) : mode === 'down' ? Math.floor(n + 1e-7) : Math.round(n);
    return clean(Math.max(t, k * t));
  }
  function stepTick(p, etf, n) {
    let x = roundTick(p, etf);
    for (let i = 0; i < Math.abs(n); i++) {
      if (n > 0) x = clean(x + tick(x, etf));
      else {
        const t = tick(x - 1e-6, etf);
        x = clean(x - t);
      }
    }
    return Math.max(0.01, x);
  }
  function limitRate(sym) {
    if (NOLIMIT[sym]) return Infinity;
    if (/L$/.test(sym) && isLevEtf(sym)) return LIMIT * 2;
    return LIMIT;
  }
  function limits(ref, sym) {
    if (!(ref > 0)) return { up: Infinity, dn: 0 };
    const e = isEtf(sym || '');
    const r = limitRate(sym || '');
    if (r === Infinity) return { up: Infinity, dn: 0 };
    return { up: roundTick(ref * (1 + r), e, 'down'), dn: roundTick(ref * (1 - r), e, 'up') };
  }

  function fee(value, shares, disc) {
    if (!(value > 0)) return 0;
    const d = disc > 0 && disc <= 1 ? disc : 1;
    const min = shares >= LOT ? FEE_MIN_LOT : FEE_MIN_ODD;
    return Math.max(min, Math.floor(value * FEE * d));
  }
  function taxRate(sym, sameDay) {
    if (isBondEtf(sym)) return 0;
    if (isEtf(sym)) return TAX_ETF;
    return sameDay && today <= TAX_DAY_END ? TAX_DAY : TAX;
  }
  const tax = (sym, value, sameDay) => Math.floor(value * taxRate(sym, sameDay));
  function roundTrip(sym, disc) {
    const d = disc > 0 && disc <= 1 ? disc : 1;
    return FEE * d * 2 + taxRate(sym, false);
  }

  const shift = (t) => new Date(t + TZ);
  function dayKey(t) {
    return shift(t).toISOString().slice(0, 10);
  }
  function setToday(t) {
    today = dayKey(t);
  }
  function dayT(key) {
    return Date.parse(key + 'T00:00:00Z') - TZ;
  }
  function minuteOf(t) {
    const d = shift(t);
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  }
  function wday(key) {
    return new Date(key + 'T00:00:00Z').getUTCDay();
  }
  function isTradingDay(key) {
    const w = wday(key);
    return w !== 0 && w !== 6 && !HOLIDAYS[key];
  }
  function addDays(key, n) {
    return new Date(Date.parse(key + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
  }
  function nextDay(key) {
    let k = addDays(key, 1);
    for (let i = 0; i < 30 && !isTradingDay(k); i++) k = addDays(k, 1);
    return k;
  }
  function prevDay(key) {
    let k = addDays(key, -1);
    for (let i = 0; i < 30 && !isTradingDay(k); i++) k = addDays(k, -1);
    return k;
  }
  function tradingDaysBetween(a, b) {
    let n = 0;
    let k = a;
    for (let i = 0; i < 2000 && k < b; i++) { k = addDays(k, 1); if (isTradingDay(k)) n++; }
    return n;
  }
  function session(t) {
    const key = dayKey(t);
    const m = minuteOf(t);
    const trading = isTradingDay(key);
    const openT = dayT(key) + OPEN_M * MIN;
    const closeT = dayT(key) + CLOSE_M * MIN;
    let ph;
    if (!trading) ph = 'holiday';
    else if (m < 8 * 60 + 30) ph = 'before';
    else if (m < OPEN_M) ph = 'pre';
    else if (m < AUCTION_M) ph = 'open';
    else if (m < CLOSE_M) ph = 'auction';
    else ph = 'after';
    const live = ph === 'open' || ph === 'auction';
    const nk = trading && m < OPEN_M ? key : nextDay(key);
    return { key, ph, live, trading, openT, closeT, next: nk, nextOpenT: dayT(nk) + OPEN_M * MIN, note: NOTE[key] || (trading ? '' : '週末') };
  }
  function lastTradingDay(t) {
    const s = session(t);
    if (s.trading && minuteOf(t) >= OPEN_M) return s.key;
    return prevDay(s.key);
  }
  function lastClosedDay(t) {
    const s = session(t);
    if (s.trading && minuteOf(t) >= CLOSE_M + 5) return s.key;
    return prevDay(s.key);
  }
  function phaseText(t) {
    const s = session(t);
    if (s.ph === 'open') return '交易中';
    if (s.ph === 'auction') return '收盤競價';
    if (s.ph === 'pre') return '盤前試撮';
    if (s.ph === 'before') return '今天 9:00 開盤';
    const d = s.next.slice(5).replace('-', '/').replace(/^0/, '').replace('/0', '/');
    const w = '日一二三四五六'[wday(s.next)];
    return (s.ph === 'holiday' ? '休市' : '已收盤') + '，' + d + '（' + w + '）9:00 開盤';
  }

  const credit = { key: 'tmp' };
  function setCredit(k) {
    credit.key = CREDIT[k] ? k : 'tmp';
    api.SHORT_DEP = CREDIT[credit.key].dep;
    api.CALL = CREDIT[credit.key].call;
  }
  const shortFloor = (sym, ref) => (CREDIT[credit.key].floor && !isEtf(sym) && ref > 0 ? ref : 0);

  const SECTORS = {
    semi: '半導體', bio: '生技醫療', hw: '電腦與伺服器', ec: '電子零組件', net: '通信網路', fin: '金融', petro: '塑化', steel: '鋼鐵', ship: '航運', food: '食品', tel: '電信', auto: '汽車', cement: '水泥', retail: '百貨零售', opt: '光電', oth: '其他', etf: 'ETF'
  };
  const LIST = [];
  const META = {};
  function setUniverse(rows) {
    for (const r of rows) {
      const [sym, name, sec, kind, mkt] = r;
      if (!/^\d{4,6}[A-Z]?$/.test(sym) || META[sym]) continue;
      META[sym] = { sym, name, sec, kind: kind || (isEtf(sym) ? 'etf' : 'stock'), mkt: mkt || 'TWS' };
      LIST.push(sym);
    }
  }
  const name = (sym) => (META[sym] ? META[sym].name : sym);
  const sector = (sym) => (META[sym] ? META[sym].sec : isEtf(sym) ? 'etf' : 'oth');
  const has = (sym) => !!META[sym];

  const api = {
    TZ, DAY, MIN, OPEN_M, CLOSE_M, AUCTION_M, AFTER_M, HOLIDAYS, NOTE, setHolidays, FEE, FEE_MIN_LOT, FEE_MIN_ODD, TAX, TAX_ETF, TAX_DAY, FIN_RATIO, FIN_RATE, SHORT_DEP: 1.5, SHORT_FEE, SHORT_RATE, CALL: 1.2, CREDIT, credit, setCredit, shortFloor, NOLIMIT, setToday, LIMIT, LOT,
    isEtf, isLevEtf, isBondEtf, tick, roundTick, stepTick, limits, limitRate, fee, tax, taxRate, roundTrip,
    dayKey, dayT, minuteOf, wday, isTradingDay, addDays, nextDay, prevDay, tradingDaysBetween, session, lastTradingDay, lastClosedDay, phaseText,
    SECTORS, LIST, META, setUniverse, name, sector, has
  };
  setToday(Date.now());
  return api;
})();
if (typeof module !== 'undefined') module.exports = TWR;
