import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { CHROME, findGist, log, serve, tokenOk } from './lib.mjs';

const TOKEN = process.env.GAOQIAN_TOKEN || '';
const FM = process.env.FINMIND_TOKEN || '';
const HIST = process.env.TW_HIST || 'tw-cache/hist.json';
const QUICK_MIN = Math.max(1, Math.min(30, Number(process.env.QUICK_MIN) || 14));
const FILE = 'gaoqian-tw-sync.json';

if (!tokenOk(TOKEN)) {
  log('沒有設定 GAOQIAN_TOKEN（或格式不對），這次不執行。');
  process.exit(0);
}

const STATUS = () => ({
  mode: S.mode, src: DT.src, stale: S.stale, yield: !!TS.yield, ok: !!SY.runnerOk, last: DT.last, busy: DT.busy, got: DT.done + '/' + DT.of, need: needs().length, wait: DT.wait > Date.now(),
  ready: dataReady(), cloud: DT.cloud ? DT.cloud.day : null, plan: TS.plan ? TS.plan.day + ' 找到 ' + TS.plan.found + ' 買 ' + TS.plan.list.filter((x) => x.qty).length : null,
  eq: Math.round(E.equity(state, S.prices)), team: teamPos().map((p) => p.sym + ' ' + p.qty), orders: state.orders.filter((o) => o.owner === 'team').length, journal: TS.journal.length,
  err: DT.err || null, sync: SY.err || null, day: R.isTradingDay(R.dayKey(now0())), min: R.minuteOf(now0())
});

async function seed(page, base) {
  let rows = null;
  try { rows = fs.readFileSync(HIST, 'utf8'); } catch (e) { rows = null; }
  if (!rows) { log('沒有上次的歷史資料，這次從頭下載'); return; }
  await page.goto(base + '/css/tw.css');
  const n = await page.evaluate(async (txt) => {
    const d = JSON.parse(txt);
    const db = await new Promise((ok, no) => { const r = indexedDB.open('gaoqian-tw', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(new Error('idb')); });
    const t = db.transaction('kv', 'readwrite');
    for (const k of Object.keys(d)) t.objectStore('kv').put(d[k], k);
    await new Promise((ok) => { t.oncomplete = ok; });
    db.close();
    return Object.keys(d).length;
  }, rows);
  log('沿用上次的歷史資料', n, '份');
}

async function keep(page) {
  const txt = await page.evaluate(() => (Object.keys(DT.raw).length > 20 ? JSON.stringify(DT.raw) : ''));
  if (!txt) return;
  let old = '';
  try { old = fs.readFileSync(HIST, 'utf8'); } catch (e) { old = ''; }
  if (old === txt) return;
  fs.mkdirSync(path.dirname(HIST), { recursive: true });
  fs.writeFileSync(HIST, txt);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'changed=1\n');
  log('歷史資料存好了', Math.round(txt.length / 1024), 'KB');
}

async function main() {
  const gist = await findGist(TOKEN, FILE);
  if (!gist) { log('找不到台股的雲端資料。先在手機或電腦打開一次台股頁面，它會自動連上。'); return; }
  const srv = await serve();
  const base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--disable-dev-shm-usage', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Taipei' });
  await ctx.addInitScript(({ tok, gid, fm }) => {
    try {
      if (!localStorage.getItem('gaoqian.tw.sync')) localStorage.setItem('gaoqian.tw.sync', JSON.stringify({ token: tok, gist: gid, ready: true, t: 0 }));
      if (fm) localStorage.setItem('gaoqian.tw.keys', JSON.stringify({ fm }));
    } catch (e) { return; }
  }, { tok: TOKEN, gid: gist, fm: FM });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => log('網頁錯誤：', String(e.message || e).slice(0, 300)));
  page.on('crash', () => { log('網頁當掉，重新載入'); page.reload().catch(() => {}); });
  const st = async () => { try { return await page.evaluate(STATUS); } catch (e) { return null; } };
  await seed(page, base);
  await page.goto(base + '/tw.html?runner=1#team', { waitUntil: 'load' });
  const t0 = Date.now();
  let s = null;
  while (Date.now() - t0 < 3 * 60000) { await page.waitForTimeout(3000); s = await st(); if (s && s.ok) break; }
  if (!s || !s.ok) { log('讀不到雲端資料，這次不交易也不上傳。', JSON.stringify(s)); await browser.close(); srv.close(); return; }
  const live = s.day && s.min >= 8 * 60 && s.min < 13 * 60 + 32;
  const end = live ? Date.now() + Math.min(350, 13 * 60 + 40 - s.min) * 60000 : Date.now() + QUICK_MIN * 60000;
  log(live ? '今天有開盤，值班到 13:40' : '收盤時段，補資料和做計畫', JSON.stringify(s));
  let last = Date.now(), calm = 0;
  while (Date.now() < end) {
    await page.waitForTimeout(live ? 15000 : 4000);
    s = await st();
    if (Date.now() - last >= (live ? 10 : 2) * 60000) { last = Date.now(); log(JSON.stringify(s)); if (live) await keep(page).catch(() => {}); }
    if (live || !s) continue;
    calm = !s.busy && (s.need === 0 || s.wait || s.err || Date.now() - t0 > 90000) ? calm + 1 : 0;
    if (calm >= 5) break;
  }
  try {
    const fin = await page.evaluate(async () => {
      if (TS.yield || !SY.runnerOk) return { pushed: false, why: TS.yield ? '手機正在使用' : '沒有讀到雲端資料' };
      teamPulse(); save(); saveTeam(); syTrack();
      await new Promise((r) => setTimeout(r, 1500));
      const pushed = await syFlush(10 * 60000);
      return { pushed, err: SY.err || null };
    });
    log('結束：', JSON.stringify(fin), JSON.stringify(await st()));
  } catch (e) { log('結束時上傳失敗：', String(e.message || e)); }
  await keep(page).catch((e) => log('歷史資料沒有存成', String(e.message || e)));
  await browser.close();
  srv.close();
}

main().catch((e) => { log('執行失敗：', String(e && e.message ? e.message : e)); process.exit(0); });
