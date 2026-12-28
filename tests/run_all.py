import json, os, sys, subprocess, time
from playwright.sync_api import sync_playwright
import harness as H

ROOT = H.ROOT
os.makedirs(H.OUT, exist_ok=True)
RESULTS = []
def check(name, ok, info=''):
    RESULTS.append((name, bool(ok), info))
    print(('通過 ' if ok else '失敗 ') + name + ('　' + str(info)[:300] if info and not ok else ''), flush=True)

SIM = "window.__wsDown = true;"
TOK = 'ghp_' + 'a' * 36
SYNC = "try{ if(!localStorage.getItem('gaoqian.sync')) localStorage.setItem('gaoqian.sync', JSON.stringify({token:'%s', gist:'g1', ready:true, t:0})); }catch(e){}" % TOK
pw = sync_playwright().start()

def engine_tests():
    js = r"""
const E = require('%s/js/core/engine.js');
const out = {};
const s = E.newState(Date.now());
out.short10 = E.openPosition(s, { sym: 'BTC', side: 'short', lev: 10, amount: 100, price: 100, sl: 101, tp: 95, now: Date.now() }, { BTC: 100 }).ok;
out.lev11 = E.openPosition(s, { sym: 'BTC', side: 'long', lev: 126, amount: 100, price: 100, now: Date.now() }, { BTC: 100 }).ok;
out.lev125 = E.openPosition(s, { sym: 'SOL', side: 'long', lev: 125, amount: 100, price: 100, sl: 99.8, now: Date.now() }, { SOL: 100 });
out.lev125far = E.openPosition(s, { sym: 'XRP', side: 'long', lev: 125, amount: 100, price: 100, sl: 99, now: Date.now() }, { XRP: 100 }).ok;
out.slRank1 = E.openPosition(s, { sym: 'ETH', side: 'long', lev: 1, amount: 50, price: 10, sl: 9, tp: 12, now: Date.now() }, { ETH: 10 }).ok;
out.demote = E.checkDemotion(s, Date.now(), {});
const s2 = E.sanitize(JSON.parse(JSON.stringify(Object.assign(s, { favs: ['BTC', 'bad sym', 'ETH'], alerts: [{ id: 99, sym: 'BTC', px: 100, dir: 'up', t: 1 }, { id: 'x' }] }))), Date.now());
out.funds = (() => { const f = E.newState(Date.now()); const pk = f.peak; const a = E.adjustFunds(f, 5000, 1, {}); const eqA = E.equity(f, {}); const b = E.adjustFunds(f, -7000, 2, {}); const c = E.adjustFunds(f, -6000, 3, {}); const d = E.adjustFunds(f, 0, 4, {}); const f2 = E.sanitize(JSON.parse(JSON.stringify(f)), Date.now()); return { a: a.ok, eqA, b: b.ok, c: c.ok, cash: f.cash, d: d.ok, dd: f.maxDD, peak: f.peak, flows: f2.flows.length, cash2: f2.cash }; })(); out.keep125 = s2.positions.some((p) => p.lev === 125); out.favs = s2.favs; out.alerts = s2.alerts.length; out.nextId = s2.nextId > 99;
const eq0 = E.equity(s2, { BTC: 100, ETH: 10 });
out.eqOk = Math.abs(eq0 - E.equity(s, { BTC: 100, ETH: 10 })) < 1e-9;
console.log(JSON.stringify(out));
""" % ROOT
    r = json.loads(subprocess.check_output(['node', '-e', js]).decode())
    check('引擎：買跌 10 倍可以下單', r['short10'])
    check('引擎：超過 125 倍會擋下', not r['lev11'])
    check('引擎：125 倍可以下單，強平價正確', r['lev125']['ok'] and abs(r['lev125']['pos']['liq'] - 100 * (1 - 1/125 + 0.005)) < 1e-9, r['lev125'])
    check('引擎：125 倍時停損比強平遠會擋下', not r['lev125far'])
    check('引擎：125 倍持倉存回讀出還在', r['keep125'])
    fd = r['funds']
    check('引擎：資金可以加減、不能減到超過可用、加減不算回撤', fd['a'] and fd['eqA'] == 6000 and not fd['b'] and fd['c'] and fd['cash'] == 0 and not fd['d'] and fd['dd'] == 0 and fd['flows'] == 2 and fd['cash2'] == 0, fd)
    check('引擎：段位 1 也能設停損停利', r['slRank1'])
    check('引擎：不會再強制降級平倉', r['demote'] is None)
    check('引擎：自選與提醒資料驗證', r['favs'] == ['BTC', 'ETH'] and r['alerts'] == 1 and r['nextId'], r)
    check('引擎：資料存回讀出總資產不變', r['eqOk'])

def signal_tests():
    r = json.loads(subprocess.check_output(['node', os.path.join(ROOT, 'tests', 'js', 'signals.js'), ROOT]).decode())
    check('訊號：收斂突破（布林寬度最窄後放量突破）', r['sq'] == ['squeeze:long'] and r['sqFlag'], r)
    check('訊號：力竭錘子（急跌、跌破又收回、長下影、爆量），停損放在低點', r['hm'] == ['hammer:long'] and r['hmStop'], r)
    check('訊號：模擬出場記下最大浮盈與浮虧（R）', r['sim'] == {'t': ['target', 4, 0], 's': ['stop', 0.6, 1]}, r['sim'])

def regime_checks(pg):
    g = pg.evaluate("""async () => {
      await loadRegime(S.coins);
      const now = Date.now(); const r = rgAt(now);
      const out = { score: r && Math.round(r.score), zone: r && r.zone, comps: r ? Object.keys(r.C).filter((k) => r.C[k]) : [], alt: RG.uni.length, okCb: RG.ok.cb, okDv: RG.ok.dv, live: RG.live && RG.live.n };
      out.dist = distAt(now); out.ftd = ftdState();
      const e = extAt('ETH', now, true);
      out.ext = ['reg', 'dist', 'rs', 'cbp', 'ivol'].filter((k) => e[k] != null);
      const bt = rgAt(now - 5 * 86400000);
      out.bt = bt && Math.round(bt.score);
      out.btDom = bt ? !bt.C.dom : null;
      const kk = Array.from({ length: 300 }, (_, j) => { const c = 100 + 3 * Math.sin(j / 9); return { t: now - (300 - j) * 300000, o: c, h: c * 1.002, l: c * 0.998, c, v: 1000 }; }); const ind = Team.prepare(kk); const i = kk.length - 2;
      const ft = (x, side) => { const f = L.features(ind, kk, i, side, 'flat', 1, x, null); return [f.reg, f.dist, f.rs, f.cbp, f.ivol].join(','); };
      out.feat = [ft({ reg: 70, dist: 5, rs: 0.9, cbp: 0.001, ivol: 1.3 }, 'long'), ft({ reg: 50, dist: 3, rs: 0.9, cbp: -0.001, ivol: 0.8 }, 'short'), ft({ reg: 20, dist: 0, rs: 0.5, cbp: 0, ivol: 1 }, 'long'), ft({}, 'long')];
      out.shadowMin = [L.SHADOW_MIN.cbp, L.SHADOW_MIN.ivol];
      out.samples = (TS.samples || []).length; out.rsS = (TS.samples || []).filter((x) => x.f && x.f.rs && x.f.rs !== 'na').length; out.mfeS = (TS.samples || []).filter((x) => Number.isFinite(x.mfe) && x.d > 0).length;
      go('research', 'market');
      const el = Array.from(document.querySelectorAll('#view section h3')).find((h) => /市場體質/.test(h.textContent));
      out.txt = el ? el.parentElement.textContent : '';
      go('team', 'office');
      out.crew = !!Array.from(document.querySelectorAll('#view .crew')).find((c) => /體質分析師/.test(c.textContent) && /市場體質 [0-9]+ 分/.test(c.textContent));
      return out;
    }""")
    pg.evaluate("() => { go('research', 'market'); const el = Array.from(document.querySelectorAll('#view section h3')).find((h) => /市場體質/.test(h.textContent)); if (el) el.scrollIntoView(); }")
    pg.wait_for_timeout(300)
    pg.screenshot(path=H.OUT + 'regime-team.png')
    check('體質：市場體質分數 0～100（比特幣趨勢、山寨參與度、資金費率、回撤波動、動能），市佔率不足 30 天時權重分給其他項', g['score'] is not None and 0 <= g['score'] <= 100 and g['zone'] in ('on', 'neutral', 'off') and set(['trend', 'breadth', 'fund', 'dd', 'thrust']) <= set(g['comps']) and 'dom' not in g['comps'] and g['alt'] >= 5, g)
    check('體質：回測時用當時的資料重算（不偷看），派發日、追蹤日算得出來', g['bt'] is not None and g['btDom'] and g['dist'] is not None and g['ftd'] is not None, g)
    check('體質：相對強弱、Coinbase 溢價、隱含波動率讀得到並進入學習條件', g['live'] and g['okCb'] and g['okDv'] and g['ext'] == ['reg', 'dist', 'rs', 'cbp', 'ivol'], g)
    check('體質：學習條件分類正確，Coinbase 溢價與隱含波動率是影子條件（30 份）', g['feat'] == ['on,high,with,pos,high', 'mid,mid,against,neg,low', 'off,low,mid,flat,mid', 'na,na,na,na,na'] and g['shadowMin'] == [30, 30], g['feat'])
    check('體質：時光機樣本有相對強弱、最大浮盈浮虧與停損距離（滑價測試用）', g['samples'] > 0 and g['rsS'] > g['samples'] * 0.5 and g['mfeS'] == g['samples'], g)
    t = g['txt']
    check('體質：團隊頁顯示市場體質、派發日、相對強弱、出場檢討、滑價壓力測試、影子觀察，成員有體質分析師', all(x in t for x in ['分・', '派發日', '追蹤日', '最強', '出場檢討', '滑價', 'Coinbase', 'DVOL']) and g['crew'], t[:600])

def ui_tests(W, Hh, port):
    pg, errs, stop, ctx = H.start(W, Hh, port, init=SIM, pw=pw)
    pg.wait_for_function('() => window.__shidan && window.__shidan.S.mode === "sim"', timeout=60000)
    pg.wait_for_timeout(2500)
    tag = '%d' % W
    hm = pg.evaluate('''() => { const out = { view: S.view, verdict: !!document.querySelector('#view .today .verdict'), title: (document.querySelector('#view .today .verdict') || {}).textContent }; state.settings.teamPct = 0; TS.auto = false; refreshTeam(true); out.giveBtn = !!document.querySelector('#view [data-act="hgive"]'); document.querySelector('#view [data-act="hgive"]').click(); out.on = TS.auto && state.settings.teamPct === 0.25; out.pauseBtn = !!document.querySelector('#view [data-act="hpause"]'); document.querySelector('#view [data-act="hpause"]').click(); out.off = !TS.auto; document.querySelector('#view [data-act="hgive"]').click(); out.pro = !!document.querySelector('#view [data-act="go"][data-id="trade"]'); return out; }''')
    pg.screenshot(path=H.OUT + tag + '-home.png')
    check(tag + '：首頁是「今天該不該交易」，交給團隊／暫停按鈕可用', hm['view'] == 'home' and hm['verdict'] and hm['title'] and hm['giveBtn'] and hm['on'] and hm['pauseBtn'] and hm['off'] and hm['pro'], hm)
    pg.evaluate("() => go('trade')"); pg.wait_for_timeout(300)
    seq = [('book', ''), ('x', ''), ('coins', ''), ('x', ''), ('ticket', ''), ('otype', 'limit'), ('otype', 'market'), ('slm', 'p2'), ('tpm', 'r3'), ('tkside', 'short'), ('x', ''), ('ind', ''), ('indT', 'ma'), ('indT', 'ema'), ('indT', 'boll'), ('indSub', 'rsi'), ('indSub', 'macd'), ('x', '')]
    for iv in ['5m', '15m', '1h', '4h', '1d', '1m']: seq.append(('iv', iv))
    for t in ['book', 'tape', 'hist', 'ord', 'pos', 'pos', 'pos']: seq.append(('ptab', t))
    seq += [('alerts', ''), ('x', ''), ('fav', ''), ('fav', ''), ('judge', 'team'), ('askTeam', ''), ('x', ''), ('judge', 'me'), ('sync', ''), ('x', '')]
    bad = []
    for a, d in seq:
        try: H.act(pg, a, d); pg.wait_for_timeout(120)
        except Exception as e: bad.append((a, str(e)[:120]))
    check(tag + '：所有按鈕都能按，沒有錯誤', not bad and not errs, bad or errs[:3])
    est = pg.evaluate('''() => { state.settings.slMode = 'p2'; state.settings.tpMode = 'r2'; state.settings.lev = 3; state.settings.amtPct = 0.1; const e = ticketEst('long'); const q = e.notional / e.ref; return { e, liqOk: Math.abs(e.liq - E.liqPrice('long', e.ref, 3)) < 1e-9, lossOk: Math.abs(e.loss - (Math.abs(e.ref - e.sl) * q + e.fee)) < 1e-6, slPct: (e.ref - e.sl) / e.ref, tpR: (e.tp - e.ref) / (e.ref - e.sl) }; }''')
    check(tag + '：下單預估（強平價、最多賠、2% 停損、2R 停利）', est['liqOk'] and est['lossOk'] and abs(est['slPct'] - 0.02) < 0.001 and abs(est['tpR'] - 2) < 0.02, est)
    r = pg.evaluate('''() => { const n = state.positions.length; tradeBuy('short', true); const p = state.positions[state.positions.length - 1]; return { added: state.positions.length - n, side: p && p.side, lev: p && p.lev, sl: p && p.sl > p.entry, tp: p && p.tp < p.entry }; }''')
    check(tag + '：買跌 3 倍，停損在上、停利在下', r['added'] == 1 and r['side'] == 'short' and r['lev'] == 3 and r['sl'] and r['tp'], r)
    r = pg.evaluate('''() => { const sym = state.settings.sym; const cur = S.prices[sym]; state.settings.ordType = 'limit'; S.limitPx = roundP(cur * 0.995); const n = state.orders.length; tradeBuy('long', true); const o = state.orders[state.orders.length - 1]; const bad = (S.limitPx = roundP(cur * 1.01), tradeBuy('long', true), state.orders.length); state.settings.ordType = 'market'; closeSheet(); return { added: n + 1 === bad, sl: o && o.sl < o.limit, tp: o && o.tp > o.limit }; }''')
    check(tag + '：限價單（價格錯邊會擋下、帶停損停利）', r['added'] and r['sl'] and r['tp'], r)
    r = pg.evaluate('''() => { const sym = state.settings.sym; const cur = S.prices[sym]; addAlert(cur * 1.0006); const a = state.alerts[state.alerts.length - 1]; checkAlerts(sym, cur * 1.001); closeSheet(); return { made: !!a, gone: !state.alerts.some((x) => x.id === a.id) }; }''')
    check(tag + '：價格提醒新增與觸發', r['made'] and r['gone'], r)
    pg.evaluate("() => { closeSheet(); onAct('amount', ''); }"); pg.wait_for_timeout(200)
    nb = pg.evaluate("() => [...document.querySelectorAll('#sheetBody [data-act=\"lev\"]')].map((b) => b.dataset.id)")
    H.act(pg, 'lev', '100'); pg.wait_for_timeout(150)
    l100 = pg.evaluate('() => state.settings.lev')
    pg.fill('#levIn', ''); pg.type('#levIn', '25'); pg.wait_for_timeout(200)
    l25 = pg.evaluate('() => ({ lev: state.settings.lev, focus: document.activeElement && document.activeElement.id, on: [...document.querySelectorAll("#sheetBody [data-act=lev].on")].length })')
    pg.fill('#levIn', ''); pg.type('#levIn', '999'); pg.wait_for_timeout(150)
    l999 = pg.evaluate('() => ({ lev: state.settings.lev, v: document.querySelector("#levIn").value })')
    check(tag + '：槓桿按鈕到 125 倍、可以自訂倍數、超過會變成 125', nb == ['1','2','3','5','10','20','50','75','100','125'] and l100 == 100 and l25['lev'] == 25 and l25['focus'] == 'levIn' and l25['on'] == 0 and l999['lev'] == 125 and l999['v'] == '125', [nb, l100, l25, l999])
    r = pg.evaluate("""() => { closeSheet(); state.settings.lev = 50; state.settings.slMode = 'off'; state.settings.tpMode = 'off'; state.settings.amtPct = 0.05; const n = state.positions.length; tradeBuy('long', true); const p = state.positions[state.positions.length - 1]; state.settings.slMode = 'auto'; state.settings.tpMode = 'r2'; state.settings.lev = 1; return { added: state.positions.length - n, id: p.id, lev: p.lev, sl: p.sl, owner: p.owner }; }""")
    pg.evaluate("() => { state.settings.ptab = 'pos'; go('trade'); render(); }"); pg.wait_for_timeout(300)
    sel = '[data-act="handover"][data-id="%s"]' % r['id']
    vis = pg.evaluate('s => [...document.querySelectorAll(s)].some((b) => b.offsetParent)', sel)
    pg.evaluate('s => [...document.querySelectorAll(s)].find((b) => b.offsetParent).click()', sel); pg.wait_for_timeout(200)
    h = pg.evaluate('id => { const p = state.positions.find((x) => x.id === id); return { owner: p.owner, src: p.src, hand: p.hand, until: p.until > Date.now(), slOk: p.sl != null && p.sl < p.entry && p.sl > p.liq, btn: !!document.querySelector(\'[data-act="takeover"][data-id="\' + id + \'"]\') }; }', r['id'])
    check(tag + '：50 倍自己的單按「交給團隊管」，團隊補上比強平近的停損', r['added'] == 1 and r['lev'] == 50 and r['sl'] is None and vis and h['owner'] == 'team' and h['src'] == 'deleg' and h['hand'] and h['until'] and h['slOk'] and h['btn'], [r, vis, h])
    pg.evaluate('id => document.querySelector(\'[data-act="takeover"][data-id="\' + id + \'"]\').click()', r['id']); pg.wait_for_timeout(200)
    b = pg.evaluate('id => { const p = state.positions.find((x) => x.id === id); return { owner: p.owner, hand: !!p.hand, until: p.until == null, btn: !!document.querySelector(\'[data-act="handover"][data-id="\' + id + \'"]\') }; }', r['id'])
    pg.evaluate('id => onAct("handover", String(id))', r['id']); pg.wait_for_timeout(100)
    c = pg.evaluate('id => { const p = state.positions.find((x) => x.id === id); p.until = Date.now() - 1000; const nj = TS.journal.length; teamManage(); learnFromClosed(); const t = state.trades.find((x) => x.id === id); return { closed: !state.positions.some((x) => x.id === id), owner: t && t.owner, src: t && t.src, mine: E.mine(state).some((x) => x.id === id), nj: TS.journal.length - nj }; }', r['id'])
    check(tag + '：再改回我管、再交給團隊，團隊時間到會出場且不算進團隊學習', b['owner'] == 'me' and not b['hand'] and b['until'] and b['btn'] and c['closed'] and c['owner'] == 'team' and c['src'] == 'deleg' and not c['mine'] and c['nj'] == 0, [b, c])
    pg.evaluate("() => { const n = state.positions.length; state.settings.amtPct = 0.05; tradeBuy('long', true); const p = state.positions[state.positions.length - 1]; onAct('handover', String(p.id)); window.__hid = p.id; save(); }")
    pg.evaluate("() => { closeSheet(); onAct('book', ''); }"); pg.wait_for_timeout(200)
    pg.click('#sheetBody [data-act="funds"]'); pg.wait_for_timeout(200)
    e0 = pg.evaluate('() => E.equity(state, S.prices)')
    pg.fill('#fundIn', ''); pg.type('#fundIn', '12345.67'); pg.click('#sheetBody [data-act="fundGo"][data-id="1"]'); pg.wait_for_timeout(200)
    e1 = pg.evaluate('() => ({ e: E.equity(state, S.prices), dd: state.maxDD, flows: state.flows.length, list: document.querySelector("#sheetBody").innerText.includes("加入 12,345.67") })')
    pg.click('#sheetBody [data-act="fundQ"][data-id="all"]'); pg.click('#sheetBody [data-act="fundGo"][data-id="-1"]'); pg.wait_for_timeout(200)
    e2 = pg.evaluate('() => ({ cash: state.cash, pos: state.positions.length })')
    pg.fill('#fundIn', '1'); pg.click('#sheetBody [data-act="fundGo"][data-id="-1"]'); pg.wait_for_timeout(200)
    e3 = pg.evaluate('() => state.cash')
    pg.click('#sheetBody [data-act="fundQ"][data-id="100000"]'); pg.click('#sheetBody [data-act="fundGo"][data-id="1"]'); pg.wait_for_timeout(200)
    e4 = pg.evaluate('() => state.cash')
    pg.evaluate('() => closeSheet()')
    check(tag + '：調整資金（加入、全部減少、超過可用會擋、再加回）', abs(e1['e'] - e0 - 12345.67) < 0.02 and e1['flows'] >= 1 and e1['list'] and e2['cash'] < 0.01 and e2['pos'] >= 1 and e3 < 0.01 and abs(e4 - 100000 - e3) < 0.01, [e0, e1, e2, e3, e4])
    pg.evaluate("() => { onAct('fav', 'ETH'); save(); }")
    pg.reload()
    pg.wait_for_function('() => window.__shidan && window.__shidan.S.mode === "sim"', timeout=60000)
    pg.wait_for_timeout(1500)
    r = pg.evaluate('() => ({ favs: state.favs, ind: [state.settings.ema, state.settings.boll, state.settings.sub], orders: state.orders.length, hand: state.positions.some((p) => p.hand && p.owner === "team" && p.until) })')
    check(tag + '：重新整理後自選、指標、掛單、交給團隊的單都還在', 'ETH' in r['favs'] and r['ind'] == [True, True, 'macd'] and r['orders'] >= 1 and r['hand'], r)
    pages = [('team', 'office', '團隊額度'), ('team', 'perf', '策略淘汰制'), ('team', 'risk', '防守規則'), ('team', 'decide', '團隊守則'), ('research', 'market', '今日簡報'), ('research', 'sectors', '板塊輪動'), ('research', 'tech', '技術分析師'), ('research', 'news', '事件日曆'), ('account', 'assets', '你和團隊'), ('account', 'perf', '的成績'), ('account', 'learn', '課程'), ('account', 'settings', '雲端同步'), ('trade', None, ''), ('home', None, '今天該不該交易')]
    miss = []
    for v, sb, want in pages:
        pg.evaluate('([v, s]) => go(v, s)', [v, sb]); pg.wait_for_timeout(400); pg.screenshot(path=H.OUT + tag + '-' + v + ('-' + sb if sb else '') + '.png')
        got = pg.evaluate("() => ({ txt: document.querySelector('#view').innerText, hash: location.hash, on: (document.querySelector('.tabs a.on') || {}).dataset.v, sub: (document.querySelector('#view .subnav .on') || {}).textContent })")
        if want not in got['txt'] or got['on'] != v or (sb and got['hash'] != '#' + v + '/' + sb): miss.append([v, sb, got['hash'], got['on']])
    al = pg.evaluate("() => { go('learn'); const a = [S.view, subOf('account')]; go('stats'); const b = [S.view, subOf('account')]; go('team'); onAct('sub', 'risk'); const c = [location.hash, document.querySelector('#view').innerText.includes('防守規則')]; return [a, b, c]; }")
    check(tag + '：五個工作區與 12 個子分頁都能打開、網址正確、舊網址會轉到新位置', not miss and al == [['account', 'learn'], ['account', 'perf'], ['#team/risk', True]], [miss, al])
    nt = pg.evaluate("() => { localStorage.removeItem('gaoqian.nseen'); feed('週報', '測試通知 ' + Date.now()); hdrEq(); const before = noteUnread(); const badge = !!document.querySelector('#noteBtn i'); onAct('notes'); const open = S.sheetKind === 'notes' && document.querySelector('#sheetBody').innerText.includes('測試通知'); onAct('nread'); hdrEq(); return { before, badge, open, after: noteUnread(), badge2: !!document.querySelector('#noteBtn i') }; }")
    check(tag + '：通知中心有未讀數字、可以打開、全部標為已讀', nt['before'] >= 1 and nt['badge'] and nt['open'] and nt['after'] == 0 and not nt['badge2'], nt)
    of = pg.evaluate("""() => { go('team', 'office'); const n = document.querySelectorAll('#view .crew').length; const live = !!document.querySelector('#view .live .stream, #view .live .empty'); teamLog('測試：風控長紀錄', '風控長'); refreshTeam(); onAct('tcrew', 'risk'); const sh = S.sheetKind === 'crew' && document.querySelector('#sheetBody').innerText.includes('測試：風控長紀錄'); closeSheet(); const bad = CREW.map((c) => crewState(c)).filter((x) => !ST_TXT[x.st] || !x.task).length; return { n, crew: CREW.length, live, sh, bad }; }""")
    check(tag + '：團隊頁每位成員都顯示真實狀態、即時動態，點成員看工作紀錄', of['n'] == of['crew'] and of['live'] and of['sh'] and of['bad'] == 0, of)
    check(tag + '：五個分頁都能打開', not errs, errs[:3])
    stop()

def team_tests(port):
    pg, errs, stop, ctx = H.start(390, 844, port, init=SIM, pw=pw)
    pg.wait_for_function('() => window.__shidan && window.__shidan.TS.loadedAt > 0 && window.__shidan.TS.lastScan > 0', timeout=240000)
    r = pg.evaluate('''() => {
      const out = {};
      const k = simAgg('ETH', 5); const ind = Team.prepare(k); let n = 0, ok = 0;
      for (let i = Math.max(60, k.length - 400); i < k.length - 60 && n < 20; i++) for (const s of Team.detect(ind, k, i)) { const pl = Team.plan(ind, k, i, s.side, s.stopRef); const full = Team.simulate(k, i, pl, s.side); const sig = { id: 'T' + i + s.type + s.side, sym: 'ETH', type: s.type, side: s.side, plan: pl, barT: k[i].t, f: {}, dec: { go: false } }; shadowAdd(sig, 'est', 't'); TS.recent.ETH = k; shadowResolve(); const x = TS.shadows.find((z) => z.id === sig.id); n++; if (x && full && x.r === +full.r.toFixed(3)) ok++; }
      out.shadow = [n, ok];
      out.lev = [teamLev(10, 0.005, 1000, 'long'), teamLev(10, 0.005, 400, 'long'), teamLev(10, 0.005, 100, 'long'), teamLev(10, 0.15, 100, 'long')];
      TS.tune = { con: 3, est: 0.1, at: 0 };
      const base = Date.now();
      for (let i = 0; i < 25; i++) TS.shadows.push({ id: 'c' + i, sym: 'BTC', type: 'pullback', side: 'long', barT: base - 3600000, plan: { entry: 1, stop: 0.9, target: 1.4, dist: 0.1 }, f: {}, cat: 'con', why: '', r: 0.5, t1: base });
      tuneGates(true); out.con = conMax();
      TS.halt = true; TS.haltAt = Date.now(); out.halt = guard().block; TS.halt = false; TS.haltAt = 0;
      const jn = TS.journal.length, ra = TS.resumeAt;
      TS.resumeAt = 0;
      for (let i = 0; i < 6; i++) TS.journal.push({ id: 800000 + i, t0: base - 7200000, t1: base - 3600000 + i, sym: 'BTC', type: 'pullback', side: 'long', f: null, src: 'auto', r: -1, riskReal: 0.01, pnl: -10, why: '' });
      const g1 = guard(); const c0 = state.cash; state.cash = c0 / 30; const g2 = guard(); state.cash = c0;
      TS.halt = true; TS.haltAt = 0; const g3 = guard(); const cleared = !TS.halt && TS.haltAt === 0;
      TS.halt = true; TS.haltAt = Date.now() - 86400000 - 1000; guard(); const auto = !TS.halt && TS.rehab > 0 && guard().notes.some((x) => x.includes('恢復'));
      TS.rehab = 0;
      TS.journal.splice(jn); TS.resumeAt = ra;
      out.dec = { dd1: g1.dd, dd2: g2.dd, day1: g1.dayF, day2: g2.dayF, cleared, auto };
      const before = state.positions.length;
      TS.auto = true; state.settings.teamPct = 0.25;
      const kk = TS.recent.ETH || simAgg('ETH', 5).slice(-150);
      const pl = { entry: S.prices.ETH, stop: S.prices.ETH * 0.99, target: S.prices.ETH * 1.02, dist: S.prices.ETH * 0.01 };
      const pl2 = { entry: S.prices.ETH, stop: S.prices.ETH * 1.01, target: S.prices.ETH * 0.98, dist: S.prices.ETH * 0.01 };
      const bt = Date.now() - 1000;
      addSignal('ETH', { type: 'pullback', side: 'long', plan: pl, barT: bt, f: { align: 'flat' } }, kk, true);
      addSignal('ETH', { type: 'pullback', side: 'short', plan: pl2, barT: bt, f: { align: 'flat' } }, kk, true);
      const mixedSkip = TS.signals.filter((x) => x.barT === bt && x.mixed).every((x) => x.skip && x.skip.cat === 'mixed');
      const tp = E.openPosition(state, { sym: 'ADA', side: 'long', lev: 1, amount: 20, price: S.prices.ADA, now: Date.now(), owner: 'team', src: 'auto' }, S.prices);
      E.setStops(state, tp.pos.id, S.prices.ADA * 0.98, null, S.prices.ADA, true);
      const plA = { entry: S.prices.ADA, stop: S.prices.ADA * 1.01, target: S.prices.ADA * 0.98, dist: S.prices.ADA * 0.01 };
      addSignal('ADA', { type: 'pullback', side: 'short', plan: plA, barT: bt + 1, f: { align: 'flat' } }, kk, false);
      const keptNew = state.positions.some((p) => p.id === tp.pos.id);
      out.flip = { mixedSkip, keptNew, opened: state.positions.length - before };
      const kb0 = JSON.stringify(L.build([], TS.journal.filter((j) => !j.cancel && j.src !== 'deleg'), [])); const nj = TS.journal.length;
      for (let i = 0; i < 40; i++) TS.journal.push({ id: 900000 + i, t0: base - 7200000, t1: base - 3600000, sym: 'BTC', type: 'pullback', side: 'long', f: { align: Object.keys(L.FEATS.align)[0] }, est: 0.1, src: 'deleg', r: -3, pnl: -10, why: '', cancel: false });
      learnRebuild(true);
      const kb1 = JSON.stringify(L.build([], TS.journal.filter((j) => !j.cancel && j.src !== 'deleg'), []));
      const usedKb = JSON.stringify(TS.kb) === JSON.stringify(L.build(TS.samples || [], TS.journal.filter((j) => !j.cancel && j.src !== 'deleg'), shadowLearn(TS.sampleCut)));
      out.sep = { same: kb0 === kb1, usedKb };
      TS.journal.splice(nj);
      return out;
    }''')
    q = pg.evaluate('''() => {
      const out = {};
      out.fee = Team.FEE;
      out.cost = [Team.costOk({ entry: 100, dist: 0.5 }), Team.costOk({ entry: 100, dist: 1 })];
      const kb = { key: {}, cell: {} };
      const put = (o, rs) => { for (const r of rs) { o.n++; o.s += r; o.ss += r * r; o.w2 += 1; } return o; };
      const z = () => ({ n: 0, s: 0, ss: 0, w2: 0, live: 0, liveS: 0 });
      const wav = (m, n) => Array.from({ length: n }, (_, i) => m + (i % 2 ? 0.6 : -0.6));
      kb.key['fib:long'] = put(z(), wav(-0.3, 400));
      kb.cell['fib:long|vol:low'] = put(z(), wav(-0.35, 200));
      kb.cell['fib:long|vol:high'] = put(z(), wav(-0.7, 100));
      kb.cell['fib:long|rsi:low'] = put(z(), wav(0.3, 100));
      const rs = L.rules(kb);
      out.rules = rs.map((r) => r.kind + ':' + r.fk + ':' + r.val).sort();
      const pr = rs.filter((r) => r.kind === 'prefer');
      out.pick = L.decide({ key: { 'x:long': put(z(), wav(0.05, 50)) }, cell: {} }, [{ kind: 'prefer', key: 'x:long', fk: 'rsi', val: 'low', avg: 0.3 }], 'x:long', { rsi: 'low' }, null, 0.1).go;
      out.noPick = L.decide({ key: { 'x:long': put(z(), wav(0.05, 50)) }, cell: {} }, [], 'x:long', { rsi: 'low' }, null, 0.1).go;
      const sg = (type, side, f) => ({ type, side, f });
      out.reg = [regimeBlock(sg('pullback', 'long', { reg: 'off', align: 'flat' })), regimeBlock(sg('pullback', 'short', { reg: 'off', align: 'flat' })), regimeBlock(sg('breakout', 'short', { reg: 'on', align: 'flat' })), regimeBlock(sg('fib', 'long', { reg: 'mid', align: 'against' })), regimeBlock(sg('reversal', 'long', { reg: 'off', align: 'against' })), regimeBlock(sg('hammer', 'short', { reg: 'on', align: 'against' }))].map((x) => !!x);
      out.ex = [exploreWorthy({ dec: { est: 0.02, avoid: [] }, replay: { avgR: 0.1 } }), exploreWorthy({ dec: { est: -0.05, avoid: [] } }), exploreWorthy({ dec: { est: 0.2, avoid: [{}] } }), exploreWorthy({ dec: { est: 0.2, avoid: [] }, replay: { avgR: -0.1 } })];
      const keep = TS.shadows; TS.shadows = [];
      const now = Date.now(); const rnd = Math.random; Math.random = () => 0.99;
      const pl = { entry: 100, stop: 99, target: 104, dist: 1 };
      for (let i = 0; i < 100; i++) shadowAdd({ id: 'cap' + i, sym: 'ETH', type: 'fib', side: 'long', barT: now - i * 1000, plan: pl, f: {}, dec: { go: false } }, 'avoid', 'x');
      shadowAdd({ id: 'capR', sym: 'ETH', type: 'fib', side: 'long', barT: now, plan: pl, f: {}, dec: { go: false } }, 'regime', 'x');
      Math.random = rnd;
      out.cap = [TS.shadows.filter((x) => x.cat === 'avoid').length, TS.shadows.filter((x) => x.cat === 'regime').length];
      TS.shadows = [];
      for (let i = 0; i < SH_MAX; i++) TS.shadows.push({ id: 'old' + i, sym: 'ETH', type: 'fib', side: 'long', barT: now - 86400000 + i, plan: pl, f: {}, cat: 'est', r: i < 10 ? null : -1 });
      shadowAdd({ id: 'new1', sym: 'ETH', type: 'fib', side: 'long', barT: now, plan: pl, f: {}, dec: { go: false } }, 'est', 'x');
      out.trim = [TS.shadows.length, TS.shadows.filter((x) => x.r == null).length, TS.shadows.some((x) => x.id === 'new1')];
      TS.shadows = keep;
      return out;
    }''')
    check('團隊：時光機和影子單手續費用合約 0.06%（含滑價），停損太近、手續費超過 0.15R 的訊號不做', q['fee'] == 0.0006 and q['cost'] == [False, True], q)
    check('團隊：守則要比同策略平均差（好）0.1R 以上才成立，偏好守則可以讓預估 0 以上的單成交', q['rules'] == ['avoid:vol:high', 'prefer:rsi:low'] and q['pick'] and not q['noPick'], q)
    check('團隊：順勢訊號不逆市場體質和比特幣大方向，反彈類不受限', q['reg'] == [True, False, True, True, False, False], q['reg'])
    check('團隊：試單只挑沒碰避開守則、預估和重播都不賠的訊號', q['ex'] == [True, False, False, False], q['ex'])
    check('團隊：影子單同類每小時最多約 40 筆、滿了先丟已有結果的（避免只留下很快停損的單）', q['cap'] == [40, 1] and q['trim'] == [1500, 11, True], q)
    check('團隊：影子單結果和時光機一致', r['shadow'][0] > 0 and r['shadow'][0] == r['shadow'][1], r['shadow'])
    lv = r['lev']
    check('團隊：一律用合約（至少 2 倍、手續費 0.05%），只用剛好放得下的倍數、最多 5 倍', lv[0]['lev'] == 2 and lv[1]['lev'] == 5 and lv[2]['lev'] == 5 and lv[2]['amount'] <= 100 and lv[3]['lev'] == 2, lv)
    check('團隊：反方審查會依影子單自動放寬', r['con'] == 4, r['con'])
    check('團隊：防守規則照常擋下', bool(r['halt']), r['halt'])
    d = r['dec']
    check('團隊：回落和每日虧損不受你帳戶大小影響，誤判的暫停會解除、暫停 24 小時自動恢復', abs(d['dd1'] - d['dd2']) < 1e-12 and abs(d['day1'] - d['day2']) < 1e-12 and abs(d['day1'] + 0.06) < 1e-9 and d['cleared'] and d['auto'], d)
    check('團隊：同時出現買漲買跌不做、剛進場的單不會被反向訊號洗掉', r['flip']['mixedSkip'] and r['flip']['keptNew'], r['flip'])
    check('團隊：你委託或交給團隊的單不進團隊學習', r['sep']['same'] and r['sep']['usedKb'], r['sep'])
    r2 = pg.evaluate('''() => {
      const out = {};
      const base = Date.now();
      const old = Date.now() - 2 * DAY;
      const nj = TS.journal.length, ns = (TS.shadows || []).length, st0 = JSON.stringify(TS.strat || {});
      const bc0 = brainCheck; brainCheck = () => ({ con: [], mult: 1, notes: [] }); const pct0 = state.settings.teamPct; state.settings.teamPct = 1;
      TS.strat = {}; const bold0 = TS.bold; TS.bold = false;
      for (let i = 0; i < 6; i++) TS.journal.push({ id: 720000 + i, t0: old + i, t1: base - 3600000 + i, sym: 'SOL', type: 'fib', side: 'long', f: null, src: 'auto', r: -0.2, riskReal: 0.005, pnl: -1, why: '' });
      for (let i = 0; i < 8; i++) TS.journal.push({ id: 700000 + i, t0: old + 100 + i, t1: base - 3000000 + i, sym: 'BTC', type: 'breakout', side: 'long', f: null, src: 'auto', r: -1, riskReal: 0.005, pnl: -5, why: '' });
      for (let i = 0; i < 8; i++) TS.journal.push({ id: 710000 + i, t0: old + 200 + i, t1: base - 2000000 + i, sym: 'ETH', type: 'pullback', side: 'short', f: null, src: 'auto', r: 0.6, riskReal: 0.005, pnl: 3, why: '' });
      stratRun(true);
      out.st = { bo: stratOf('breakout:long'), pb: stratOf('pullback:short'), fib: stratOf('fib:long'), other: stratOf('grail:long') };
      for (const p of state.positions.filter((x) => x.owner === 'team' && ['SUI', 'DOT', 'LINK'].includes(x.sym))) E.closePosition(state, p.id, S.prices[p.sym], Date.now(), 'manual', S.prices);
      const px = S.prices.SUI;
      const sig = { id: 'X1', sym: 'SUI', type: 'breakout', side: 'long', plan: { entry: px, stop: px * 0.99, target: px * 1.04, dist: px * 0.01 }, barT: base, f: { align: 'flat' }, grade: 'A', dec: { go: true, est: 0.3, why: 't' } };
      out.benchBlock = [teamTrade(sig, 'auto', false), sig.bcat];
      out.benchDeleg = teamTrade(Object.assign({}, sig, { id: 'X2' }), 'deleg');
      if (out.benchDeleg) { const p = state.positions.find((x) => x.sym === 'SUI' && x.owner === 'team'); if (p) E.closePosition(state, p.id, px, Date.now(), 'manual', S.prices); }
      for (let i = 0; i < 10; i++) TS.shadows.push({ id: 'rv' + i, sym: 'BTC', type: 'breakout', side: 'long', barT: Date.now() + 1000 + i, plan: { entry: 1, stop: 0.9, target: 1.4, dist: 0.1 }, f: {}, cat: 'bench', why: '', r: 0.4, t1: Date.now() });
      stratRun(true);
      out.revive = stratOf('breakout:long');
      out.feedStrat = TS.feed.filter((x) => x.who === '策略評審').length;
      const dp = S.prices.DOT;
      const sp = Object.assign({}, sig, { id: 'X3', sym: 'DOT', type: 'pullback', side: 'short', plan: { entry: dp, stop: dp * 1.01, target: dp * 0.96, dist: dp * 0.01 } });
      const ok3 = teamTrade(sp, 'auto', false);
      const j3 = TS.journal[TS.journal.length - 1];
      out.plan = { ok: ok3, why: sp.block, plan: ok3 && j3.plan ? { rr: j3.plan.rr, inv: j3.plan.inv.length, e: j3.plan.e > 0 } : null, boostNote: ok3 && /加權/.test(j3.why) };
      let saved = null; try { saved = JSON.parse(localStorage.getItem(TKEY)).journal.find((x) => x.id === j3.id); } catch (e) { saved = null; }
      out.planSaved = !!(saved && saved.plan && j3.plan && saved.plan.inv.length === j3.plan.inv.length);
      if (ok3) { const p = state.positions.find((x) => x.id === j3.id); if (p) E.closePosition(state, p.id, dp, Date.now(), 'manual', S.prices); }
      for (let i = 0; i < 16; i++) TS.journal.push({ id: 730000 + i, t0: Date.now() - 1000 * i, t1: null, sym: 'BTC', type: 'grail', side: 'long', f: null, src: 'auto', r: null, why: '', cancel: false });
      const lp = S.prices.LINK;
      const sc = Object.assign({}, sig, { id: 'X4', sym: 'LINK', type: 'grail', plan: { entry: lp, stop: lp * 0.99, target: lp * 1.04, dist: lp * 0.01 } });
      out.cap = [teamTrade(sc, 'auto', false), sc.bcat];
      TS.bold = true; out.capBold = [dayMax(), dayTrades()]; TS.bold = bold0;
      brainCheck = bc0; state.settings.teamPct = pct0;
      const wc = weekCalc([{ r: 1, t1: 1 }, { r: -1, t1: 2 }, { r: -1, t1: 3 }, { r: 2, t1: 4 }].map((j) => Object.assign({ type: 'pullback', side: 'long', pnl: j.r * 10, riskReal: 0.01 }, j)));
      out.week = { exp: wc.exp, dd: wc.dd, ddp: wc.ddp, ev: wc.ev };
      TS.journal.splice(nj); TS.shadows.splice(ns);
      const ws = weekStart(weekStart(Date.now()) - DAY);
      TS.weeks = TS.weeks.filter((w) => w.w !== ws);
      for (let i = 0; i < 3; i++) TS.journal.push({ id: 740000 + i, t0: ws + DAY, t1: ws + DAY + 3600000 * (i + 1), sym: 'BTC', type: 'pullback', side: 'long', f: null, src: 'auto', r: [1, -0.5, 2][i], riskReal: 0.01, pnl: [10, -5, 20][i], why: '' });
      TS.weekChk = 0; rollWeeks();
      const w0 = TS.weeks.find((w) => w.w === ws);
      out.roll = w0 ? { n: w0.n, exp: w0.exp, dd: w0.dd, strat: w0.strat.length, feed: TS.feed.some((x) => x.who === '週報') } : null;
      TS.journal.splice(nj); TS.weeks = TS.weeks.filter((w) => w.w !== ws);
      TS.strat = JSON.parse(st0); saveTeam();
      out.feat = { up: L.momT(Array.from({ length: 61 }, (_, i) => 100 * Math.pow(1.002, i) * (1 + 0.0005 * Math.sin(i)))), flat: L.momT(Array.from({ length: 61 }, (_, i) => 100 * (1 + 0.01 * Math.sin(i)))), panic: L.crowdState(2.5, 'short', true), contra: L.crowdState(-2.5, 'long', false), withC: L.crowdState(2.5, 'long', true), norm: L.crowdState(1, 'long', true), z: L.fundZ(Array.from({ length: 30 }, (_, i) => ({ t: i * 28800000, v: i === 29 ? 0.002 : 0.0001 })), 29 * 28800000 + 1000) };
      const k = simAgg('ETH', 5); const ind = Team.prepare(k); const i = k.length - 2;
      const f = L.features(ind, k, i, 'long', 'flat', 1, { fz: -3 }, null);
      out.featKeys = [f.mom in L.FEATS.mom, f.fcrowd];
      return out;
    }''')
    check('團隊：策略淘汰制（實戰差的淘汰、好的加權、小虧降權、影子單證明後回歸試用）', r2['st'] == {'bo': 'bench', 'pb': 'boost', 'fib': 'cut', 'other': 'new'} and r2['revive'] == 'probe' and r2['feedStrat'] >= 3, [r2['st'], r2['revive'], r2['feedStrat']])
    check('團隊：淘汰的策略不做，你委託指定方向的單不受影響', r2['benchBlock'] == [False, 'bench'] and r2['benchDeleg'], [r2['benchBlock'], r2['benchDeleg']])
    check('團隊：每筆團隊單附交易計畫（風險報酬比、失效條件），存檔後還在', r2['plan']['ok'] and r2['plan']['plan'] and r2['plan']['plan']['rr'] > 0 and r2['plan']['plan']['inv'] >= 2 and r2['plan']['boostNote'] and r2['planSaved'], [r2['plan'], r2['planSaved']])
    check('團隊：24 小時最多 16 筆，大膽學習時 40 筆', r2['cap'] == [False, 'daycap'] and r2['capBold'][0] == 40, [r2['cap'], r2['capBold']])
    w = r2['week']
    check('團隊：週報期望值、最大回撤計算正確', abs(w['exp'] - 0.25) < 1e-9 and abs(w['dd'] - 2) < 1e-9 and abs(w['ddp'] - 0.02) < 1e-9 and abs(w['ev'] - 2.5) < 1e-9, w)
    check('團隊：每週一自動存上週週報（含期望值、回撤、各策略）並通知', r2['roll'] and r2['roll']['n'] == 3 and abs(r2['roll']['exp'] - 0.833) < 0.001 and abs(r2['roll']['dd'] - 0.5) < 1e-9 and r2['roll']['strat'] == 1 and r2['roll']['feed'], r2['roll'])
    ft = r2['feat']
    check('團隊：新學習條件（60 小時滾動夏普、恐慌時資金費率反向）', ft['up'] > 3 and abs(ft['flat']) < 1.5 and ft['panic'] == 'panic' and ft['contra'] == 'contra' and ft['withC'] == 'with' and ft['norm'] == 'normal' and ft['z'] > 4 and r2['featKeys'][0] and r2['featKeys'][1] in ('panic', 'contra', 'na'), [ft, r2['featKeys']])
    bold_checks(pg)
    st = pg.evaluate("""() => {
      const kb = { key: {}, cell: {} };
      const mk = (rs) => { const c = { n: 0, s: 0, ss: 0, w2: 0, live: 0 }; for (const r of rs) { c.n++; c.s += r; c.ss += r * r; c.w2++; } return c; };
      kb.cell['pullback:long|vol:high'] = mk(Array.from({ length: 16 }, (_, i) => (i % 2 ? 1.2 : -1.5)));
      kb.cell['pullback:long|vol:low'] = mk(Array.from({ length: 30 }, (_, i) => -0.6 + (i % 3) * 0.1));
      kb.cell['pullback:long|rsi:low'] = mk(Array.from({ length: 30 }, (_, i) => 0.6 + (i % 3) * 0.1));
      const R = L.rules(kb);
      const merged = JSON.parse(shMerge(JSON.stringify({ v: 1, s: [{ id: 'a', barT: 1, r: null }, { id: 'b', barT: 2, r: 0.5 }], feed: [{ t: 1, who: 'x', text: 'p' }] }), JSON.stringify({ v: 1, s: [{ id: 'a', barT: 1, r: -1 }, { id: 'c', barT: 3, r: null }], feed: [{ t: 2, who: 'y', text: 'q' }, { t: 1, who: 'x', text: 'p' }] })));
      return { noise: R.some((r) => r.fk === 'vol' && r.val === 'high'), avoid: R.some((r) => r.kind === 'avoid' && r.val === 'low' && r.fk === 'vol'), prefer: R.some((r) => r.kind === 'prefer' && r.fk === 'rsi'), ms: merged.s.map((x) => x.id + ':' + x.r).join(','), mf: merged.feed.length };
    }""")
    check('團隊：守則要統計顯著才成立（巧合不會變守則）', not st['noise'] and st['avoid'] and st['prefer'], st)
    check('團隊：手機和雲端的影子單、團隊動態合併同步', st['ms'] == 'a:-1,b:0.5,c:null' and st['mf'] == 2, st)
    check('團隊：沒有錯誤', not errs, errs[:3])
    stop()

def bold_checks(pg):
    r = pg.evaluate("""() => {
      const out = {};
      const J0 = TS.journal, S0 = TS.shadows, K0 = TS.kb, R0 = TS.rules, X0 = TS.results, st0 = TS.strat, bc0 = brainCheck, g0 = guard, sg0 = TS.signals, rs0 = TS.resumeAt, auto0 = TS.auto, dl0 = TS.delegs, hl0 = TS.halt;
      const set0 = state.settings.teamPct, cash0 = state.cash, pos0 = state.positions, tr0 = state.trades;
      const z = (m) => ({ n: 400, s: 400 * m, ss: 400 * (m * m + 0.36), w2: 400, live: 0, liveS: 0 });
      const rule = (fk, val) => ({ kind: 'avoid', key: 'reversal:long', fk, val, n: 100, live: 0, avg: -0.4, t: -4, base: 0 });
      const old = Array.from({ length: 30 }, (_, i) => ({ id: 850000 + i, t0: Date.now() - 9 * DAY, t1: Date.now() - 8 * DAY + i, sym: 'BTC', type: 'grail', side: 'short', f: null, src: 'auto', explore: true, r: i % 2 ? 0.1 : -0.1, riskReal: 0.0025, pnl: 0, why: '' }));
      const syms = S.coins.filter((c) => c !== 'BTC' && S.prices[c] > 0);
      let n = 0;
      const reset = (cash) => { TS.journal = old.slice(); TS.shadows = []; TS.signals = []; TS.rules = []; TS.strat = {}; TS.auto = true; TS.delegs = []; TS.halt = false; state.settings.teamPct = 1; state.positions = []; state.cash = cash; };
      const clean = { con: [], mult: 1, notes: [] };
      guard = () => Object.assign(g0(), { block: null, mult: 1, notes: [], btc: 0 });
      const go1 = (bold, est, rules, o) => {
        o = o || {};
        if (!o.keep) reset(o.cash || 1000);
        TS.bold = bold;
        TS.results = {};
        TS.rules = rules || [];
        TS.kb = { key: { 'reversal:long': z(est), 'pullback:long': z(est) }, cell: {} };
        brainCheck = () => o.brain || clean;
        const sym = syms[n++ % syms.length], px = S.prices[sym], d = px * (o.dist || 0.01);
        const s = { type: o.type || 'reversal', side: 'long', plan: { entry: px, stop: px - d, target: px + 4 * d, dist: d }, barT: Date.now() - n * 1000, f: Object.assign({ align: 'flat', vol: 'low', rsi: 'low', liq: 'big' }, o.f), replay: { avgR: o.rep == null ? 0.05 : o.rep, pTarget: 0.2, pStop: 0.6, pNone: 0.2 } };
        const before = TS.journal.length;
        addSignal(sym, s, []);
        const j = TS.journal.length > before ? TS.journal[TS.journal.length - 1] : null, x = TS.signals[0];
        return j ? { did: j.explore ? 'try' : 'go', av: !!j.av, risk: +j.risk.toFixed(5), real: j.riskReal, amt: state.positions[state.positions.length - 1].margin, why: j.why } : { did: 'no', cat: x.skip && x.skip.cat };
      };
      out.safe = [go1(false, 0.05), go1(false, -0.1), go1(false, 0.05, [rule('vol', 'low')])];
      out.go = go1(true, 0.05);
      out.weak = go1(true, -0.1);
      out.bad = go1(true, -0.4);
      out.av1 = go1(true, 0.05, [rule('vol', 'low')]);
      out.av2 = go1(true, 0.05, [rule('vol', 'low'), rule('rsi', 'low')]);
      out.avBad = go1(true, -0.3, [rule('vol', 'low')]);
      out.small = go1(true, 0.05, [], { f: { liq: 'small' } });
      out.smallSafe = go1(false, 0.05, [], { f: { liq: 'small' } });
      out.replay = go1(true, 0.05, [], { rep: -0.5 });
      out.con = go1(true, 0.05, [], { brain: { block: '反方審查：找到 3 個反對理由，不做', conBlock: true, con: ['a', 'b', 'c'], mult: 1, notes: [] } });
      out.macro = go1(true, 0.05, [], { brain: { block: '重大數據公布前後', con: [], mult: 1, notes: [] } });
      out.regOff = go1(true, 0.05, [], { type: 'pullback', f: { reg: 'off' } });
      out.against = go1(true, 0.05, [], { type: 'pullback', f: { reg: 'mid', align: 'against' } });
      out.tiny = go1(true, 0.05, [], { cash: 107, dist: 0.03, brain: { con: [], mult: 0.25, notes: [] } });
      out.tinySafe = go1(false, 0.05, [], { cash: 107, dist: 0.03, brain: { con: [], mult: 0.25, notes: [] } });
      out.tooRisky = go1(true, 0.05, [], { cash: 60, dist: 0.05 });
      reset(5000); const q = [];
      for (let i = 0; i < 8; i++) q.push(go1(true, 0.05, [rule('vol', 'low')], { keep: true }));
      out.quota = q.map((x) => x.did + (x.cat || ''));
      for (const j of TS.journal) if (j.av) { j.r = -1; j.t1 = Date.now(); j.riskReal = 0; j.pnl = 0; }
      for (let i = 0; i < 18; i++) TS.journal.push(Object.assign({}, TS.journal[TS.journal.length - 1], { id: 860000 + i }));
      state.positions = [];
      out.quotaDay = go1(true, 0.05, [rule('vol', 'low')], { keep: true }).cat;
      reset(5000);
      const w = []; for (let i = 0; i < 12; i++) w.push(go1(true, -0.1, [], { keep: true }).did);
      out.nsym = syms.length; out.open6 = w.filter((x) => x === 'try').length;
      guard = g0;
      const loss = (tot, bold) => { reset(1000); TS.bold = bold; TS.resumeAt = 0; const t = new Date(); t.setHours(0, 0, 0, 0); const at = Math.min(Date.now(), t.getTime() + 1000); TS.journal = [{ id: 1, t0: at, t1: at, sym: 'BTC', type: 'fib', side: 'long', src: 'auto', r: -1, riskReal: tot, pnl: -1 }]; const b = guard().block; TS.halt = false; TS.haltAt = 0; return b; };
      out.day = [loss(0.04, false), loss(0.04, true), loss(0.065, true)];
      out.halt = loss(0.2, false);
      reset(107); TS.bold = true; out.low = lowFunds(); state.cash = 5000; out.rich = lowFunds();
      TS.journal = J0; TS.shadows = S0; TS.kb = K0; TS.rules = R0; TS.results = X0; TS.strat = st0; brainCheck = bc0; TS.signals = sg0; TS.resumeAt = rs0; TS.auto = auto0; TS.delegs = dl0; TS.halt = hl0; TS.haltAt = 0;
      state.settings.teamPct = set0; state.cash = cash0; state.positions = pos0; state.trades = tr0;
      TS.journal.push(Object.assign({}, old[0], { id: 870000, av: true })); TS.bold = false; saveTeam(); TS.bold = true; loadTeam();
      out.persist = [TS.bold, TS.journal[TS.journal.length - 1].av]; TS.journal.pop();
      TS.bold = true; TS.boldAt = 0; boldHello(); boldHello(); out.hello = [TS.boldAt > 0, TS.feed.filter((x) => /川的指示/.test(x.text)).length >= 1];
      go('team', 'office'); const bt = document.querySelector('#view [data-act="tbold"]'); out.ui = [!!bt, bt && bt.getAttribute('aria-checked')];
      bt.click(); out.ui.push(TS.bold, document.querySelector('#view [data-act="tbold"]').getAttribute('aria-checked')); document.querySelector('#view [data-act="tbold"]').click(); out.ui.push(TS.bold); saveTeam();
      return out;
    }""")
    s = r['safe']
    check('大膽學習：關掉時跟以前一樣保守（預估 +0.05 只試單、預估偏負和碰到避開守則不做）', [x['did'] for x in s] == ['try', 'no', 'no'], s)
    check('大膽學習：預估不賠就做正式單，風險比試單大', r['go']['did'] == 'go' and r['go']['risk'] > 0.005, r['go'])
    check('大膽學習：預估略負、碰到避開守則（不管幾條）用 0.25% 小量做', r['weak']['did'] == 'try' and abs(r['weak']['risk'] - 0.0025) < 1e-9 and r['av1']['did'] == 'try' and r['av1']['av'] and abs(r['av1']['risk'] - 0.0025) < 1e-9 and r['av2']['did'] == 'try' and r['av2']['av'], [r['weak'], r['av1'], r['av2']])
    check('大膽學習：明顯會賠的還是不做（預估太差、碰到守則又預估太差、重播太差），記成影子單', [r[k]['did'] for k in ('bad', 'avBad', 'replay')] == ['no'] * 3 and [r[k]['cat'] for k in ('bad', 'avBad', 'replay')] == ['est', 'avoid', 'replay'], [r['bad'], r['avBad'], r['replay']])
    check('大膽學習：小幣 C 級用更小量做，關掉時照舊不做', r['small']['did'] == 'try' and abs(r['small']['risk'] - 0.00125) < 1e-9 and r['smallSafe'] == {'did': 'no', 'cat': 'small'}, [r['small'], r['smallSafe']])
    check('大膽學習：反方理由多、跟市場體質相反改成小量做；重大數據、逆比特幣方向照樣不做', r['con']['did'] == 'try' and r['regOff']['did'] == 'try' and r['macro'] == {'did': 'no', 'cat': 'brain'} and r['against'] == {'did': 'no', 'cat': 'regime'}, [r['con'], r['regOff'], r['macro'], r['against']])
    check('大膽學習：額度小時用最小下單金額，單筆風險不超過 1%；超過就不做並寫出真正原因', r['tiny']['did'] == 'go' and r['tiny']['amt'] >= 10 and r['tiny']['real'] <= 0.0101 and r['tinySafe'] == {'did': 'no', 'cat': 'size'} and r['tooRisky'] == {'did': 'no', 'cat': 'size'}, [r['tiny'], r['tinySafe'], r['tooRisky']])
    check('大膽學習：避開守則的試單同時最多 6 筆、一天 24 筆；試單同時最多 10 筆', r['quota'] == ['try'] * 6 + ['nobusy'] * 2 and r['quotaDay'] == 'busy' and r['open6'] == min(10, r['nsym']), [r['quota'], r['quotaDay'], r['open6']])
    check('大膽學習：一天虧損上限 3% 變 6%，超過照樣停', bool(r['day'][0]) and not r['day'][1] and bool(r['day'][2]) and '15%' in (r['halt'] or ''), [r['day'], r['halt']])
    check('大膽學習：額度太少會提醒補錢、夠了就不提醒', r['low'] and '107' in r['low'] and r['rich'] is None, [r['low'], r['rich']])
    check('大膽學習：開關可用、存檔後還在，全隊收到指示', r['persist'] == [False, True] and r['hello'] == [True, True] and r['ui'] == [True, 'true', False, 'false', True], [r['persist'], r['hello'], r['ui']])
    pg.wait_for_timeout(300)
    pg.evaluate("() => { const b = document.querySelector('#view [data-act=tbold]'); if (b) b.scrollIntoView({ block: 'center' }); }")
    pg.wait_for_timeout(300)
    pg.screenshot(path=H.OUT + 'bold-team.png')

def live_tests(port):
    pg, errs, stop, ctx = H.start(390, 844, port, pw=pw)
    pg.wait_for_function('() => window.__shidan && window.__shidan.S.mode === "live" && !window.__shidan.S.catching', timeout=60000)
    pg.wait_for_timeout(4000)
    r = pg.evaluate('() => ({ book: S.book && S.book.bids.length, tape: S.tape.length, hi: S.hi[state.settings.sym] > 0, coins: S.coins.length })')
    check('即時：訂單簿、成交、24 小時高低都有資料', r['book'] == 20 and r['tape'] > 0 and r['hi'], r)
    pg.evaluate("() => switchSym('ETH')"); pg.wait_for_timeout(2500)
    r = pg.evaluate("() => ({ sub: Live.mSub, tape: S.tape.every((x) => true), book: !!S.book })")
    check('即時：換幣後訂單簿跟著換', r['sub'] and r['sub'][0].startswith('ethusdt'), r)
    pg.wait_for_function('() => window.__shidan.TS.loadedAt > 0', timeout=240000)
    pg.wait_for_timeout(70000)
    r = pg.evaluate('() => ({ scans: TS.lastScan > 0, sig: TS.feed.filter((x) => x.who === "掃描器").length, err: TS.err })')
    check('即時：團隊照常掃描', r['scans'] and not r['err'], r)
    g = pg.evaluate('''async () => { WH.lOk = false; GLQ.t = 0; GLQ.last = 0; GLQ.seen = new Set(); WH.liq = []; const n = await liqPoll(); const l = liqSum(60); return { src: MD.src, fund: (MD.fund.BTC || []).length, oi: (MD.oi.BTC || []).length, top: (MD.top.BTC || []).length, okOi: MD.ok.oi, now: MD.fundNow.ETH, n, lsrc: WH.lSrc, long: l.long, short: l.short, btcLiq: l.by.BTC ? l.by.BTC.long : 0, again: await (async () => { GLQ.t = 0; return liqPoll(); })(), ext: extAt('BTC', Date.now() - 600000), name: srcName(), dc: dataCheck ? JSON.stringify(dataCheck()).includes('Gate.io') : null }; }''')
    check('即時：幣安期貨被擋時改用 Gate.io（資金費率、未平倉、大戶多空比、爆倉）', g['src'] == 'gate' and g['fund'] >= 80 and g['oi'] >= 400 and g['top'] >= 400 and g['okOi'] and g['n'] == 2 and g['lsrc'] == 'gate' and abs(g['btcLiq'] - 20000 * 0.0001 * 68000) < 68000 * 0.2 and g['again'] == 0 and 'fund' in g['ext'] and 'oiChg' in g['ext'] and 'top' in g['ext'] and 'fz' in g['ext'] and g['name'] == 'Gate.io 期貨' and g['dc'], g)
    kronos_checks(pg)
    regime_checks(pg)
    check('即時：沒有錯誤', not errs, errs[:3])
    stop()

def kronos_checks(pg):
    H.KRONOS['mode'] = 'ok'
    k = pg.evaluate('''async () => {
      await krLoad(true);
      const out = { coins: Object.keys(KR.d ? KR.d.coins : {}).sort(), err: KR.err, verdict: KR.d && KR.d.bt.h4.verdict };
      out.at = kronAt('BTC', Date.now(), true);
      out.atSim = kronAt('BTC', Date.now(), false);
      out.old = kronAt('BTC', Date.now() + 4 * 3600000, true);
      out.ext = extAt('BTC', Date.now(), true).kron;
      const kk = Array.from({ length: 300 }, (_, j) => { const c = 100 + 3 * Math.sin(j / 9); return { t: Date.now() - (300 - j) * 300000, o: c, h: c * 1.002, l: c * 0.998, c, v: 1000 }; }); const ind = Team.prepare(kk); const i = kk.length - 2;
      const ft = (v, side) => L.features(ind, kk, i, side, 'flat', 1, v == null ? {} : { kron: v }, null).kron;
      out.feat = [ft(0.7, 'long'), ft(0.7, 'short'), ft(0.3, 'long'), ft(0.3, 'short'), ft(0.5, 'long'), ft(null, 'long')];
      const f = { align: 'with', kron: 'with' };
      const kb = { key: { 'pullback:long': { n: 100, s: 10 } }, cell: { 'pullback:long|align:with': { n: 100, s: 10, live: 0, liveS: 0 }, 'pullback:long|kron:with': { n: 29, s: 29 * 2, live: 0, liveS: 0 } } };
      const e1 = L.estimate(kb, 'pullback:long', f);
      const r1 = L.rules(kb).filter((r) => r.fk === 'kron').length;
      kb.cell['pullback:long|kron:with'] = { n: 30, s: 60, live: 0, liveS: 0 };
      const e2 = L.estimate(kb, 'pullback:long', f);
      const r2 = L.rules(kb).filter((r) => r.fk === 'kron').length;
      out.gate = { p1: e1.parts.map((p) => p.fk), r1, p2: e2.parts.map((p) => p.fk), r2, up: e2.est > e1.est };
      go('trade'); switchSym('BTC'); onAct('iv', '1h', document.createElement('button'));
      return out;
    }''')
    check('Kronos：讀到預測、擋掉格式錯的幣', k['coins'] == ['BTC', 'ETH'] and not k['err'] and k['verdict'] == 'weak', k)
    check('Kronos：只在真實行情、預測還新鮮時給團隊用', k['at'] == 0.72 and k['atSim'] is None and k['old'] is None and k['ext'] == 0.72, k)
    check('Kronos：學習條件方向正確（買漲／買跌、不明、沒資料）', k['feat'] == ['with', 'against', 'against', 'with', 'flat', 'na'], k['feat'])
    g = k['gate']
    check('Kronos：未滿 30 份樣本只記錄不影響判斷，滿了才算進預估與守則', g['p1'] == ['align'] and g['r1'] == 0 and g['p2'] == ['align', 'kron'] and g['r2'] == 1 and g['up'], g)
    pg.wait_for_function('() => S.candles.length > 30 && state.settings.interval === "1h"', timeout=30000)
    pg.wait_for_timeout(800)
    c = pg.evaluate('() => { const kf = krChart("BTC", S.candles); drawChart(); return { kf: !!kf, extra: kf && kf.extra, n: S.candles.length }; }')
    pg.screenshot(path=H.OUT + 'kronos-chart.png')
    check('Kronos：1 小時 K 線畫出未來 24 小時預測', c['kf'] and c['extra'] >= 23, c)
    p = pg.evaluate('''() => { go('research', 'tech'); const el = Array.from(document.querySelectorAll('#view section h3')).find((h) => /Kronos/.test(h.textContent)); return { has: !!el, txt: el ? el.parentElement.textContent.slice(0, 400) : '' }; }''')
    pg.wait_for_timeout(300)
    pg.screenshot(path=H.OUT + 'kronos-team.png', full_page=False)
    check('Kronos：團隊頁顯示回測結果、團隊怎麼用、目前預測', p['has'] and '歷史回測' in p['txt'] and '影子條件' in p['txt'] and 'BTC' in p['txt'], p)
    H.KRONOS['mode'] = 'bad'
    b = pg.evaluate('async () => { const d0 = KR.d; await krLoad(true); const r = { err: KR.err, kept: KR.d === d0 }; return r; }')
    H.KRONOS['mode'] = 'ok'
    check('Kronos：資料格式錯誤時不採用、保留上一份', b['err'] and b['kept'], b)
    pg.evaluate("() => { go('trade'); }")

def runner_tests(portA, portB):
    H.GIST['files'].clear(); H.GIST['patches'].clear()
    A, ea, stopA, _ = H.start(390, 844, portA, init=SYNC, pw=pw)
    A.wait_for_function('() => window.__shidan && window.__shidan.S.mode === "live" && !window.__shidan.S.catching', timeout=60000)
    A.wait_for_timeout(1500)
    H.act(A, 'buy', 'long'); A.wait_for_timeout(300)
    A.evaluate('async () => { save(); saveTeam(); const c = syRead(); c.t = Date.now(); c.h = syLocal().h; syWrite(c); await syPush(true); }')
    B, eb, stopB, _ = H.start(1280, 900, portB, init=SYNC, url='/index.html?runner=1', pw=pw)
    B.wait_for_function('() => window.__shidan && window.__shidan.S.mode === "live" && SY.runnerOk', timeout=90000)
    B.wait_for_timeout(2000)
    check('雲端：雲端團隊讀到手機的資料', B.evaluate('() => state.positions.some((p) => p.owner === "me")'))
    A.evaluate('async () => { await syBeat(); }')
    B.evaluate('async () => { await runnerTick(); }')
    n = len(H.GIST['patches'])
    B.evaluate('async () => { save(); saveTeam(); syTrack(); await syPush(true); }')
    check('雲端：手機在用時雲端暫停、不上傳', B.evaluate('() => TS.yield') and len(H.GIST['patches']) == n)
    hb = json.loads(H.GIST['files']['gaoqian-hb.json'])
    H.GIST['files']['gaoqian-hb.json'] = json.dumps({'dev': hb['dev'], 't': int(time.time() * 1000) - 200000})
    try: B.evaluate('async () => { await runnerTick(); }')
    except Exception: pass
    B.wait_for_timeout(2500)
    B.wait_for_function('() => window.__shidan && SY.runnerOk', timeout=60000)
    n = len(H.GIST['patches'])
    B.evaluate('async () => { state.flags.cloudtest = true; save(); saveTeam(); syTrack(); await new Promise((r) => setTimeout(r, 300)); await syPush(false); }')
    check('雲端：手機離開後雲端接手並上傳', not B.evaluate('() => !!TS.yield') and len(H.GIST['patches']) == n + 1 and json.loads(H.GIST['files']['gaoqian-sync.json'])['dev'] == 'runner')
    check('雲端：雲端團隊從不切到練習行情', B.evaluate('() => S.mode') == 'live')
    check('雲端：沒有錯誤', not ea and not eb, (ea + eb)[:3])
    stopB()
    stopA()

SECTIONS = {
    'engine': lambda p: engine_tests(),
    'signals': lambda p: signal_tests(),
    'ui-mobile': lambda p: ui_tests(390, 844, p),
    'ui-desktop': lambda p: ui_tests(1440, 900, p),
    'team': lambda p: team_tests(p),
    'live': lambda p: live_tests(p),
    'runner': lambda p: runner_tests(p, p + 1),
}
def run_one(name):
    try:
        SECTIONS[name](8801 + list(SECTIONS).index(name) * 3)
    except Exception as e:
        check(name + ' 執行', False, repr(e)[:300])
    pw.stop()
    fail = [r for r in RESULTS if not r[1]]
    print('小計 %d %d' % (len(RESULTS), len(fail)))
    sys.exit(1 if fail else 0)

if len(sys.argv) > 1 and sys.argv[1] in SECTIONS:
    run_one(sys.argv[1])
pw.stop()
import concurrent.futures as cf
import tw_all
HERE = os.path.dirname(os.path.abspath(__file__))
JOBS = [('加密貨幣 ' + n, [sys.executable, os.path.join(HERE, 'run_all.py'), n]) for n in SECTIONS] + [('台股 ' + n, c) for n, c in tw_all.jobs()]
def job(j):
    r = subprocess.run(j[1], capture_output=True, text=True, timeout=900, cwd=ROOT)
    return j[0], r
total = bad = 0
with cf.ThreadPoolExecutor(int(os.environ.get('TEST_JOBS', '3'))) as ex:
    for name, r in ex.map(job, JOBS):
        print('\n== ' + name)
        L = r.stdout.splitlines()
        m = [x for x in L if x.startswith('小計 ')]
        print('\n'.join(x for x in L if not x.startswith('小計 ')))
        if m: a, b = map(int, m[-1].split()[1:]); total += a; bad += b
        else: total += 1; bad += 1; print('失敗 ' + name + ' 沒有跑完　' + r.stderr[-600:])
print('\n共 %d 項，通過 %d 項，失敗 %d 項' % (total, total - bad, bad))
sys.exit(1 if bad else 0)
