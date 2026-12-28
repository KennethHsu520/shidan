import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const OUT = process.argv[2] || 'out';
const BASE = process.env.TWSE_BASE || 'https://openapi.twse.com.tw/v1';
const FILE = path.join(OUT, 'day.json');
const log = (...a) => console.log(...a);

const box = vm.createContext({ Date, console });
for (const f of ['js/tw/rules.js', 'js/tw/universe.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), box, { filename: f });
const SYMS = new Set(vm.runInContext('TWR.LIST.slice()', box));

const num = (v) => { const x = parseFloat(String(v == null ? '' : v).replace(/[,\s]/g, '')); return Number.isFinite(x) ? x : null; };
function roc(v) {
  const s = String(v == null ? '' : v).trim();
  const m = s.match(/^(\d{2,3})(?:年|\/|-)?(\d{2})(?:月|\/|-)?(\d{2})日?$/);
  if (m) return +m[1] + 1911 + '-' + m[2] + '-' + m[3];
  const w = s.match(/^(20\d{2})[-/]?(\d{2})[-/]?(\d{2})$/);
  return w ? w[1] + '-' + w[2] + '-' + w[3] : null;
}
const pick = (o, ...K) => { for (const k of Object.keys(o)) if (K.includes(k.trim())) return o[k]; return null; };
async function get(p) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(BASE + p, { headers: { Accept: 'application/json', 'User-Agent': 'tw-market-data/1.0' }, signal: AbortSignal.timeout(40000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      if (!Array.isArray(d) || !d.length) throw new Error('沒有資料');
      return d;
    } catch (e) { log(p, '第', i + 1, '次失敗：', String(e.message || e).slice(0, 120)); await new Promise((ok) => setTimeout(ok, 1500 * (i + 1))); }
  }
  return null;
}
const own = (r, ...K) => { const s = String(pick(r, ...(K.length ? K : ['Code'])) || '').trim(); return SYMS.has(s) ? s : null; };

const SRC = {
  async px(o) {
    const d = await get('/exchangeReport/STOCK_DAY_ALL');
    if (!d) return false;
    const px = {};
    let day = null;
    for (const r of d) {
      const s = own(r);
      if (!s) continue;
      const v = ['OpeningPrice', 'HighestPrice', 'LowestPrice', 'ClosingPrice', 'TradeVolume', 'Change'].map((k) => num(pick(r, k)));
      if (!(v[3] > 0)) continue;
      day = day || roc(pick(r, 'Date'));
      px[s] = [v[0] || v[3], v[1] || v[3], v[2] || v[3], v[3], v[4] || 0, v[5] || 0];
    }
    if (Object.keys(px).length < 40 || !day) return false;
    if (o.day && day < o.day) return false;
    o.px = px;
    o.day = day;
    return true;
  },
  async ix(o) {
    const d = await get('/indicesReport/MI_5MINS_HIST');
    if (!d) return false;
    const L = d.map((r) => [roc(pick(r, 'Date')), num(pick(r, 'ClosingIndex'))]).filter((r) => r[0] && r[1] > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const l = L[L.length - 1];
    o.ix = l && l[0] === o.day ? l[1] : null;
    return !!o.ix;
  },
  async val(o) {
    const d = await get('/exchangeReport/BWIBBU_ALL');
    if (!d) return false;
    const val = {};
    for (const r of d) { const s = own(r); if (s) val[s] = { pe: num(pick(r, 'PEratio')), dy: num(pick(r, 'DividendYield')), pb: num(pick(r, 'PBratio')) }; }
    if (Object.keys(val).length < 20) return false;
    o.val = val;
    return true;
  },
  async ex(o) {
    const d = await get('/exchangeReport/TWT48U_ALL');
    if (!d) return false;
    o.ex = d.map((r) => ({ sym: own(r, 'Code', '股票代號'), d: roc(pick(r, 'Date', '除權除息日期')), cash: num(pick(r, 'CashDividend', '現金股利')) })).filter((x) => x.sym && x.d && x.d >= (o.day || '')).sort((a, b) => (a.d < b.d ? -1 : 1)).slice(0, 80);
    return true;
  },
  async hol(o) {
    const d = await get('/holidaySchedule/holidaySchedule');
    if (!d) return false;
    const hol = {};
    for (const r of d) {
      const k = roc(pick(r, 'Date', '日期'));
      const n = String(pick(r, 'Name', '名稱') || '').trim(), t = String(pick(r, 'Description', '說明') || '');
      if (!k || /開始交易|最後交易/.test(n) || (/開始交易|最後交易/.test(t) && !/放假|無交易|休市/.test(t))) continue;
      const w = new Date(k + 'T00:00:00Z').getUTCDay();
      if (w > 0 && w < 6) hol[k] = n.slice(0, 20) || '休市';
    }
    const n = Object.keys(hol).length;
    if (n < 5 || n > 40) return false;
    o.hol = hol;
    return true;
  },
  async rev(o) {
    const d = await get('/opendata/t187ap05_L');
    if (!d) return false;
    const rev = {};
    for (const r of d) {
      const s = own(r, '公司代號');
      const ym = String(pick(r, '資料年月') || '').match(/^(\d{2,3})(\d{2})$/);
      const v = num(pick(r, '營業收入-當月營收')), y = num(pick(r, '營業收入-去年同月增減(%)'));
      if (!s || !ym || !(v > 0)) continue;
      const m = +ym[1] + 1911 + '-' + ym[2];
      const old = o.rev && o.rev[s];
      rev[s] = { m, v: v * 1000, yoy: y == null ? null : Math.round(y * 100) / 10000, at: old && old.m === m && old.at ? old.at : o.day };
    }
    if (Object.keys(rev).length < 10) return false;
    o.rev = Object.assign({}, o.rev || {}, rev);
    return true;
  },
  async news(o) {
    const d = await get('/opendata/t187ap04_L');
    if (!d) return false;
    const L = [];
    for (const r of d) {
      const s = own(r, '公司代號'), k = roc(pick(r, '發言日期'));
      const title = String(pick(r, '主旨') || '').replace(/[\r\n<>]+/g, ' ').trim().slice(0, 140);
      if (s && k && title) L.push({ sym: s, d: k, h: String(pick(r, '發言時間') || '').replace(/\D/g, '').padStart(6, '0').slice(0, 4), t: k.slice(5).replace('-', '/'), title });
    }
    const seen = new Set();
    o.news = L.concat(o.news || []).filter((x) => { const k = x.sym + x.d + x.title; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => (a.d + a.h < b.d + b.h ? 1 : -1)).slice(0, 60);
    return true;
  },
  async warn(o) {
    const d = await get('/announcement/punish');
    if (!d) return false;
    const warn = {};
    const today = new Date(Date.now() + 28800000).toISOString().slice(0, 10);
    for (const r of d) {
      const s = own(r, 'Code', '證券代號');
      if (!s) continue;
      const p = String(pick(r, 'DispositionPeriod', '處置起迄時間') || '').split(/[～~]/).map(roc);
      if (!p[1] || p[1] >= today) warn[s] = '處置股';
    }
    o.warn = warn;
    return true;
  }
};

let old = {};
try { old = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { old = {}; }
const o = Object.assign({ v: 1 }, old && old.v === 1 ? old : {});
const res = {};
res.px = await SRC.px(o);
if (!o.day) { log('讀不到證交所每日行情，這次不更新'); process.exit(0); }
for (const k of ['ix', 'val', 'ex', 'hol', 'rev', 'news', 'warn']) { try { res[k] = await SRC[k](o); } catch (e) { res[k] = false; log(k, '解析失敗：', String(e.message || e).slice(0, 120)); } }
log('資料日', o.day, JSON.stringify(res));
const strip = (x) => JSON.stringify(Object.assign({}, x, { at: 0 }));
if (strip(o) === strip(old)) { log('內容沒有變'); process.exit(0); }
o.at = Date.now();
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(FILE, JSON.stringify(o));
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'changed=1\n');
log('已寫入', FILE, fs.statSync(FILE).size, 'bytes');
