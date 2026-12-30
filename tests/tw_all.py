import json, os, sys, subprocess, time, math, threading, functools, http.server, datetime as dt
from urllib.parse import urlparse, parse_qs, unquote

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
NAMES = ['engine', 'brain', 'data', 'demo-mobile', 'demo-desktop', 'live', 'offline', 'fallback', 'rotate', 'runner']
def jobs():
    return [(n, [sys.executable, os.path.abspath(__file__), n]) for n in NAMES]

RESULTS = []
def check(name, ok, info=''):
    RESULTS.append((name, bool(ok), info))
    print(('通過 ' if ok else '失敗 ') + name + ('　' + str(info)[:900] if info and not ok else ''), flush=True)

def node_tests(f):
    r = subprocess.run(['node', os.path.join(HERE, f)], capture_output=True, text=True, timeout=300)
    n = 0
    for l in r.stdout.splitlines():
        if l.startswith('PASS '): check(l[5:], True); n += 1
        elif l.startswith('FAIL '): check(l[5:], False, 'node'); n += 1
    check(f + ' 執行完成', n > 20, r.stderr[-300:])

META = json.loads(subprocess.run(['node', '-e', "const fs=require('fs'),vm=require('vm');const b=vm.createContext({Date});for(const f of ['js/tw/rules.js','js/tw/universe.js'])vm.runInContext(fs.readFileSync(f,'utf8'),b);console.log(vm.runInContext('JSON.stringify({L:TWR.LIST,E:TWR.LIST.filter((s)=>TWR.isEtf(s)),H:Object.keys(TWR.HOLIDAYS)})',b))"], capture_output=True, text=True, cwd=ROOT).stdout)
LIST, ETF, HOL = META['L'], set(META['E']), set(META['H'])
TZ = dt.timezone(dt.timedelta(hours=8))
def days(a, b):
    out = []; d = a
    while d <= b:
        if d.weekday() < 5 and d.isoformat() not in HOL: out.append(d)
        d += dt.timedelta(days=1)
    return out
def rnd(n):
    n = (n * 2654435761) & 0xffffffff
    return ((n ^ (n >> 13)) * 1274126177 & 0xffffffff) / 0xffffffff
def tk(p, e):
    s = (0.01 if p < 50 else 0.05) if e else 0.01 if p < 10 else 0.05 if p < 50 else 0.1 if p < 100 else 0.5 if p < 500 else 1 if p < 1000 else 5
    return round(round(p / s) * s, 2)
D0 = dt.date(2022, 6, 1)
def px(sym, d):
    i = (d - D0).days; k = sum((j + 3) * ord(c) for j, c in enumerate(sym)) % 991
    b = 2000 if sym == '2330' else 80 if sym == '0050' else 20000 if sym == 'TAIEX' else 25 + (k * 7) % 380
    p = b * (1 + i / 4200) * (1 + 0.1 * math.sin(i / 71 + k) + 0.05 * math.sin(i / 19 + k * 2) + 0.018 * (rnd(i * 31 + k) - 0.5))
    return round(p, 2) if sym == 'TAIEX' else tk(p, sym in ETF)

class Mock:
    def __init__(self, now):
        self.now = now; self.last = None; self.fm = 0; self.fmMode = 'ok'; self.split = None; self.cn = 'ok'; self.cloud = 'ok'; self.over = {}; self.hits = {}; self.gists = {}; self.patches = 0; self.gh = 0; self.ghLimit = False; self.auth = set(); self.cache = {}
    def today(self): return self.now.date()
    def hist_end(self):
        d = self.today()
        return d if self.now.hour * 60 + self.now.minute >= 17 * 60 + 30 else d - dt.timedelta(days=1)
    def finmind(self, q):
        self.fm += 1
        ds = q['dataset'][0]; sym = q.get('data_id', [''])[0]; a = dt.date.fromisoformat(q['start_date'][0])
        end = self.hist_end(); key = (ds, sym, a, end)
        if key in self.cache: return self.cache[key]
        D = days(max(a, D0), end) if ds != 'TaiwanStockMonthRevenue' else []
        rows = []
        if ds == 'TaiwanStockPrice':
            for d in D:
                c = px(sym, d); o = tk((px(sym, d - dt.timedelta(days=1)) + c) / 2, sym in ETF)
                rows.append({'date': d.isoformat(), 'stock_id': sym, 'Trading_Volume': int(3e6 * (0.6 + rnd(d.toordinal() + len(sym)))), 'Trading_money': 1, 'open': o, 'max': tk(max(o, c) * 1.006, sym in ETF), 'min': tk(min(o, c) * 0.994, sym in ETF), 'close': c, 'spread': 0, 'Trading_turnover': 1})
        elif ds == 'TaiwanStockInstitutionalInvestorsBuySell':
            for d in D:
                n = d.toordinal() + sum(map(ord, sym))
                for nm in ('Foreign_Investor', 'Foreign_Dealer_Self', 'Investment_Trust', 'Dealer_self', 'Dealer_Hedging'):
                    rows.append({'date': d.isoformat(), 'stock_id': sym, 'buy': int(9e5 * rnd(n * 7 + len(nm))), 'sell': int(9e5 * rnd(n * 11 + len(nm))), 'name': nm})
        elif ds == 'TaiwanStockMarginPurchaseShortSale':
            for d in D: rows.append({'date': d.isoformat(), 'stock_id': sym, 'MarginPurchaseTodayBalance': int(5000 + 900 * math.sin(d.toordinal() / 30)), 'ShortSaleTodayBalance': 120})
        elif ds == 'TaiwanStockMonthRevenue':
            y, m = 2021, 1
            while (y, m) < (end.year, end.month):
                rows.append({'date': '%d-%02d-01' % (y + (m == 12), m % 12 + 1), 'stock_id': sym, 'country': 'Taiwan', 'revenue': int(5e9 * (1 + 0.01 * ((y - 2021) * 12 + m)) * (1 + 0.1 * rnd(y * 13 + m + sum(map(ord, sym))))), 'revenue_month': m, 'revenue_year': y}); m += 1
                if m > 12: y, m = y + 1, 1
        self.cache[key] = json.dumps({'msg': 'success', 'status': 200, 'data': rows})
        return self.cache[key]
    def quote(self, code):
        t = self.now; d = self.today(); s = code.split(':')[1]
        live = d.weekday() < 5 and d.isoformat() not in HOL and t.hour >= 9
        if not live:
            d -= dt.timedelta(days=1)
            while d.weekday() > 4 or d.isoformat() in HOL: d -= dt.timedelta(days=1)
        p0 = d - dt.timedelta(days=1)
        while p0.weekday() > 4 or p0.isoformat() in HOL: p0 -= dt.timedelta(days=1)
        key = 'TAIEX' if s in ('TSE01', 'TXF') else s
        ref = px(key, p0); e = s in ETF
        p = self.over.get(s, tk(ref * 1.004, e) if key != 'TAIEX' else round(ref * 1.004, 2))
        end = dt.datetime.combine(d, dt.time(13, 30), TZ)
        ts = min(t, end) if live else end
        return {'0': code, '6': p, '11': round(p - ref, 2), '12': max(p, ref), '13': min(p, ref), '19': tk(ref * 1.002, e), '21': ref, '56': round((p / ref - 1) * 100, 2), '200007': int(ts.timestamp()), '200009': s, '200010': s, '200013': 12345, '75': tk(ref * 1.1, e), '76': tk(ref * 0.9, e), **{str(436 + i): tk(p * (1 - 0.002 * (i + 1)), e) for i in range(5)}, **{str(200014 + i): 100 + i for i in range(5)}, **{str(441 + i): tk(p * (1 + 0.002 * (i + 1)), e) for i in range(5)}, **{str(200019 + i): 90 + i for i in range(5)}}
    def chart(self, q):
        s = q['symbol'][0].split(':')[1]; res = q['resolution'][0]; key = 'TAIEX' if s == 'TSE01' else s; e = s in ETF; t = self.now
        op = t.date().weekday() < 5 and t.date().isoformat() not in HOL and t.hour >= 9
        if res == 'D':
            end = t.date() if op else t.date() - dt.timedelta(days=1); a = max(dt.date(2021, 12, 29), dt.datetime.fromtimestamp(int(q['to'][0]), TZ).date()); k = ('D', s, a, end)
            if k not in self.cache:
                T, O, HI, L, C, V = [], [], [], [], [], []
                for d in reversed(days(a, end)):
                    c = px(key, d); o = tk((px(key, d - dt.timedelta(days=1)) + c) / 2, e) if key != 'TAIEX' else c
                    if s == self.split and d < dt.date(2024, 3, 4): c, o = c * 4, o * 4
                    T.append(int(dt.datetime.combine(d, dt.time(8), TZ).timestamp())); O.append(o); C.append(c); HI.append(max(o, c) * 1.006); L.append(min(o, c) * 0.994); V.append(round(3e3 * (0.6 + rnd(d.toordinal() + len(s))), 3))
                self.cache[k] = {'t': T, 'o': O, 'h': HI, 'l': L, 'c': C, 'v': V, 's': 'ok'}
            return self.cache[k]
        if res not in ('1', '5', '10') or not op: return {'t': [], 'o': [], 'h': [], 'l': [], 'c': [], 'v': [], 's': 'no_data'}
        m = int(res); a = dt.datetime.combine(t.date(), dt.time(9), TZ); n = max(1, min(int((t - a).total_seconds() // 60 // m) + 1, 270 // m)); c = px(key, t.date())
        T = [int(a.timestamp()) + i * m * 60 for i in range(n)][::-1]
        return {'t': T, 'o': [c] * n, 'h': [c * 1.002] * n, 'l': [c * 0.998] * n, 'c': [c * 1.001] * n, 'v': [12.5] * n, 's': 'ok'}
    def day_json(self):
        d = self.today() - dt.timedelta(days=1)
        while d.weekday() > 4 or d.isoformat() in HOL: d -= dt.timedelta(days=1)
        return json.dumps({'v': 1, 'day': d.isoformat(), 'at': 1, 'px': {s: [px(s, d)] * 4 + [1000000, 0.5] for s in LIST}, 'ix': px('TAIEX', d), 'val': {'2330': {'pe': 25.5, 'dy': 1.1, 'pb': 7.2}}, 'ex': [{'sym': '2330', 'd': '2027-01-14', 'cash': 6}], 'hol': {'2027-01-01': '開國紀念日'}, 'rev': {}, 'news': [{'sym': '2330', 't': '12/28', 'title': '公告<b>董事會決議</b>'}], 'warn': {'2317': '處置股'}})
    def handle(self, route):
        r = route.request; u = urlparse(r.url); q = parse_qs(u.query); H = {'Access-Control-Allow-Origin': '*'}
        self.hits[u.hostname] = self.hits.get(u.hostname, 0) + 1
        js = lambda b, s=200, h=None: route.fulfill(status=s, content_type='application/json', headers=dict(H, **(h or {})), body=b if isinstance(b, str) else json.dumps(b))
        if u.hostname == '127.0.0.1': return route.continue_()
        if r.method == 'OPTIONS': return route.fulfill(status=204, headers=dict(H, **{'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}))
        if u.hostname == 'api.finmindtrade.com':
            if self.fmMode == 'limit': return route.fulfill(status=402, content_type='application/json', body='{"msg": "Requests reach the upper limit", "status": 402}')
            if self.fmMode == 'down': return route.abort()
            return js(self.finmind(q))
        if u.hostname == 'ws.api.cnyes.com':
            if self.cn == 'down': return route.abort()
            if '/quote/quotes/' in u.path: return js({'statusCode': 200, 'message': 'OK', 'data': [self.quote(c) for c in unquote(u.path.split('/quote/quotes/')[1]).split(',')]})
            if q['resolution'][0] in ('15', '30', '60'): return js({}, 404)
            return js({'statusCode': 200, 'data': self.chart(q)})
        if u.hostname == 'raw.githubusercontent.com':
            return js(self.day_json()) if self.cloud == 'ok' and u.path.endswith('/tw-data/day.json') else route.fulfill(status=404, headers=H, body='')
        if u.hostname == 'api.github.com':
            self.auth.add(r.headers.get('authorization', '')); self.gh += 1
            if self.ghLimit: return js({'message': 'You have exceeded a secondary rate limit.'}, 403, {'Retry-After': '90', 'Access-Control-Expose-Headers': 'ETag, Retry-After, X-RateLimit-Remaining'})
            full = lambda i: {'id': i, 'files': {k: {'content': v, 'truncated': False} for k, v in self.gists[i].items()}}
            if u.path == '/gists' and r.method == 'GET': return js([{'id': i, 'files': {k: {} for k in f}} for i, f in self.gists.items()] if q.get('page', ['1'])[0] == '1' else [])
            if u.path == '/gists' and r.method == 'POST':
                b = json.loads(r.post_data); i = 'n%d' % (len(self.gists) + 1); self.gists[i] = {k: v['content'] for k, v in b['files'].items()}; self.public = b.get('public'); return js(full(i), 201)
            i = u.path.split('/')[-1]
            if i in self.gists:
                if r.method == 'PATCH':
                    for k, v in json.loads(r.post_data)['files'].items(): self.gists[i][k] = v['content']
                    self.patches += 1
                return js(full(i), 200, {'ETag': '"e%d"' % self.patches})
            return js({}, 404)
        return route.abort()

class Page:
    def __init__(self, W=390, HH=844, path='/tw.html', now=None, init=None, mock=None):
        from playwright.sync_api import sync_playwright
        import harness as H
        self.srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT))
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.base = 'http://127.0.0.1:%d' % self.srv.server_address[1]
        self.now = now or dt.datetime.now(TZ); self.m = mock or Mock(self.now)
        self.pw = sync_playwright().start()
        self.b = self.pw.chromium.launch(executable_path=os.environ.get('CHROME_PATH', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        self.ctx = self.b.new_context(viewport={'width': W, 'height': HH}, has_touch=W < 800, timezone_id='Asia/Taipei')
        self.ctx.route('**/*', self.m.handle)
        if init: self.ctx.add_init_script(init)
        self.errs = []
        self.pg = self.open(path, now)
    def open(self, path, now=None):
        pg = self.ctx.new_page()
        pg.on('pageerror', lambda e: self.errs.append('pageerror ' + str(e) + ' ' + (e.stack or '')[:300]))
        pg.on('console', lambda m: self.errs.append('console ' + m.text) if m.type == 'error' and 'net::' not in m.text and 'Failed to load' not in m.text else None)
        if now: pg.clock.install(time=now)
        pg.goto(self.base + path)
        return pg
    def at(self, now):
        self.m.now = now
        self.pg.clock.set_system_time(now)
    def ev(self, x, a=None): return self.pg.evaluate(x, a)
    def act(self, a, i=None): self.pg.evaluate('([a,i]) => onAct(a, i, document.body)', [a, i]); self.pg.wait_for_timeout(120)
    def wait(self, x, t=30000):
        try: self.pg.wait_for_function(x, timeout=t); return True
        except Exception: return False
    def stop(self): self.b.close(); self.pw.stop(); self.srv.shutdown()

BAD = r"""() => { const t = document.querySelector('#app').innerText; const b = (t.match(/.{0,20}(NaN|undefined|null|Infinity|\[object).{0,20}/g) || []).slice(0, 3); const W = innerWidth;
const o = [...document.querySelectorAll('#view *,#sheetBody *,#pageBody *,header *')].filter((e) => { const r = e.getBoundingClientRect(); if (!(r.width > 0 && r.height > 0 && r.right > W + 1)) return false; let p = e.parentElement; while (p && p.id !== 'app') { const s = getComputedStyle(p); if (/auto|scroll|hidden/.test(s.overflowX) && p.id !== 'view' && p.id !== 'sheetBody') return false; p = p.parentElement; } return true; }).slice(0, 2).map((e) => e.tagName + '.' + e.className);
return b.concat(o); }"""

def data_tests():
    rocd = lambda d: '%d%02d%02d' % (d.year - 1911, d.month, d.day)
    D = {
        '/exchangeReport/STOCK_DAY_ALL': [{'Date': '1151228', 'Code': s, 'TradeVolume': '1,234,567', 'OpeningPrice': '100.00', 'HighestPrice': '103.00', 'LowestPrice': '99.00', 'ClosingPrice': '102.00', 'Change': '2.0000'} for s in LIST] + [{'Date': '1151228', 'Code': '9999', 'ClosingPrice': '1'}],
        '/indicesReport/MI_5MINS_HIST': [{'Date': '1151225', 'ClosingIndex': '29,000.1'}, {'Date': '1151228', 'ClosingIndex': '29,440.55'}],
        '/exchangeReport/BWIBBU_ALL': [{'Code': s, 'PEratio': '22.1', 'DividendYield': '', 'PBratio': '5.2'} for s in LIST],
        '/exchangeReport/TWT48U_ALL': [{'Date': '1160114', 'Code': '2330', 'CashDividend': '6.0'}, {'Date': '1150101', 'Code': '2317'}],
        '/holidaySchedule/holidaySchedule': [{'Name': '開國紀念日', 'Date': '1160101', 'Description': '依規定放假1日。'}, {'Name': '國曆新年開始交易日', 'Date': '1160104', 'Description': '開始交易。'}, {'Name': '農曆春節前最後交易日', 'Date': '1160201', 'Description': '最後交易。'}, {'Name': '市場無交易', 'Date': '1160202', 'Description': '市場無交易，僅辦理結算交割作業。'}] + [{'Name': '農曆春節', 'Date': '11602' + x, 'Description': '放假'} for x in ('04', '05', '08', '09')],
        '/opendata/t187ap05_L': [{'資料年月': '11511', '公司代號': s, '營業收入-當月營收': '1000', '營業收入-去年同月增減(%)': '23.456'} for s in LIST[:30]],
        '/opendata/t187ap04_L': [{'發言日期': '1151228', '發言時間': '70015', '公司代號': '2330', '主旨 ': '公告<b>董事會\r\n決議'}],
        '/announcement/punish': [{'Code': '2317', 'DispositionPeriod': '115/12/20～199/01/05'}, {'Code': '2454', 'DispositionPeriod': '115/01/01～115/01/05'}],
    }
    class S(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            d = D.get(self.path); self.send_response(200 if d else 404); self.end_headers(); self.wfile.write(json.dumps(d).encode() if d else b'')
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), S); threading.Thread(target=srv.serve_forever, daemon=True).start()
    import tempfile
    out = tempfile.mkdtemp()
    run = lambda: subprocess.run(['node', 'tools/tw-data.mjs', out], capture_output=True, text=True, cwd=ROOT, timeout=60, env=dict(os.environ, TWSE_BASE='http://127.0.0.1:%d' % srv.server_address[1]))
    r = run(); f = os.path.join(out, 'day.json')
    check('每日資料：產生檔案', os.path.exists(f), r.stdout + r.stderr)
    j = json.load(open(f)); s0 = open(f).read()
    check('每日資料：行情 77 檔、排除名單外', len(j['px']) == len(LIST) and j['day'] == '2026-12-28' and j['px']['2330'] == [100, 103, 99, 102, 1234567, 2])
    check('每日資料：指數與本益比', j['ix'] == 29440.55 and j['val']['2330'] == {'pe': 22.1, 'dy': None, 'pb': 5.2})
    check('每日資料：只留未來的除權息', [x['sym'] for x in j['ex']] == ['2330'] and j['ex'][0]['d'] == '2027-01-14')
    check('每日資料：休市日不把開始交易日算進去', '2027-01-04' not in j['hol'] and '2027-02-01' not in j['hol'] and '2027-02-02' in j['hol'] and '2027-01-01' in j['hol'], j['hol'])
    check('每日資料：營收單位千元轉成元', j['rev'][LIST[0]]['v'] == 1000000 and abs(j['rev'][LIST[0]]['yoy'] - 0.2346) < 1e-9 and j['rev'][LIST[0]]['m'] == '2026-11')
    check('每日資料：重大訊息去掉換行和標籤符號', '<' not in j['news'][0]['title'] and '\n' not in j['news'][0]['title'])
    check('每日資料：處置股只留有效的', j['warn'] == {'2317': '處置股'}, j['warn'])
    run(); check('每日資料：內容沒變就不重寫', open(f).read() == s0)
    D['/exchangeReport/BWIBBU_ALL'] = None; D['/exchangeReport/STOCK_DAY_ALL'][0]['ClosingPrice'] = '101'
    run(); j = json.load(open(f)); check('每日資料：單一來源失敗時沿用舊的', j['val']['2330']['pe'] == 22.1 and j['px'][LIST[0]][3] == 101)
    srv.shutdown()

def demo_tests(W, HH):
    tag = '台股 %d 寬：' % W
    p = Page(W, HH, '/tw.html?demo=1')
    check(tag + '練習行情啟動', p.wait("() => window.__tw && S.mode === 'sim' && BR.kb && TS.plan"))
    p.pg.wait_for_timeout(1500)
    bad = []
    subs = p.ev("() => Object.fromEntries(Object.entries(SUBS).map(([k, v]) => [k, v.map((x) => x[0])]))")
    for v, s in [('home', None), ('trade', None)] + [(v, s) for v, L in subs.items() for s in L]:
        p.ev('([v, s]) => go(v, s || undefined)', [v, s]); p.pg.wait_for_timeout(180)
        r = p.ev(BAD)
        if r: bad.append((v, s, r))
    check(tag + '每一頁都沒有破版或亂碼', not bad, bad)
    p.ev("() => go('trade')")
    bad = []
    for a, i in [('coins', None), ('stock', None), ('ind', None), ('alerts', None), ('book', None), ('funds', None), ('notes', None), ('keys', None), ('sync', None), ('ticket', None), ('tcrew', 'risk'), ('tcrew', 'cloud'), ('tstrat', 'trust'), ('reset', None)]:
        p.act(a, i); r = p.ev(BAD)
        if r or p.ev("() => document.querySelector('#sheet').hidden"): bad.append((a, r))
        p.act('x')
    check(tag + '每個視窗都開得起來', not bad, bad)
    p.ev("() => { const L = Object.keys(S.prices); switchSym('2330'); }"); p.pg.wait_for_timeout(200)
    c0 = p.ev('() => state.cash')
    p.act('mode', 'cash'); p.act('unit', 'odd'); p.act('otype', 'market'); p.act('pct', '0.1'); p.act('x')
    p.act('buy'); p.pg.wait_for_timeout(300)
    if p.ev("() => !!document.querySelector('[data-act=confirmBuy]')"): p.act('confirmBuy')
    pos = p.ev("() => state.positions.find((x) => x.owner === 'me' && x.sym === '2330')")
    check(tag + '零股買進成功', bool(pos) and pos['qty'] < 1000 and p.ev('() => state.cash') < c0, pos)
    check(tag + '每筆預設都有停損', bool(pos) and pos['sl'] and pos['sl'] < pos['entry'])
    p.act('closeId', str(pos['id'])); p.pg.wait_for_timeout(200)
    h = p.ev("() => { const t = document.querySelector('#toast').innerText + document.querySelector('#sheetBody').innerText; return t; }")
    check(tag + '當天買的零股不能賣，會說明原因', p.ev("() => state.positions.some((x) => x.sym === '2330' && x.owner === 'me')"), h)
    p.act('x')
    p.act('otype', 'limit'); p.ev("() => { S.limitPx = R.stepTick(S.prices['2330'] * 0.97, false, -1); }"); p.act('x'); p.act('buy'); p.pg.wait_for_timeout(200)
    if p.ev("() => !!document.querySelector('[data-act=confirmBuy]')"): p.act('confirmBuy')
    od = p.ev("() => state.orders.find((o) => o.owner === 'me')")
    check(tag + '限價單掛得上去', bool(od) and od['kind'] == 'limit', od)
    if od:
        c1 = p.ev('() => state.cash'); p.act('cancel', str(od['id'])); check(tag + '取消委託退回保留款', abs(p.ev('() => state.cash') - c1 - od['reserve']) < 0.01)
    p.act('otype', 'market'); p.act('x')
    p.ev("() => switchSym(R.LIST.filter((s) => !R.isEtf(s) && S.prices[s] > 12 && S.prices[s] < 60).sort((a, b) => S.prices[a] - S.prices[b])[0])"); p.pg.wait_for_timeout(200)
    p.act('mode', 'margin'); p.act('x'); p.act('buy'); p.pg.wait_for_timeout(200)
    if p.ev("() => !!document.querySelector('[data-act=confirmBuy]')"): p.act('confirmBuy')
    m = p.ev("() => state.positions.find((x) => x.mode === 'margin')")
    check(tag + '融資買進一張，有借款和斷頭價', bool(m) and m['qty'] == 1000 and m['loan'] > 0 and 0 < m['liq'] < m['entry'], m)
    if m:
        p.act('sellQ', '%d:1000' % m['id']); p.pg.wait_for_timeout(200)
        t = p.ev("() => state.trades.find((x) => x.mode === 'margin')")
        check(tag + '融資當沖賣出，成本有算進去', bool(t) and t['pnl'] < 0, t)
    p.ev('() => { S.queue = []; closeSheet(); }')
    p.act('mode', 'cash'); p.act('unit', 'odd'); p.act('x')
    a = p.ev('() => E.equity(state, S.prices)'); p.ev("() => openFunds(false)"); p.pg.fill('#fundIn', '50000'); p.act('fundGo', '1'); 
    check(tag + '調整資金', abs(p.ev('() => E.equity(state, S.prices)') - a - 50000) < 3000)
    p.act('x'); p.act('lesson', '1'); p.pg.wait_for_timeout(150)
    for _ in range(12):
        if p.ev("() => !!document.querySelector('#pageBody .opt')"): break
        b = p.pg.query_selector('#pageFoot [data-act="lnext"], #pageFoot [data-act="lquiz"], #pageBody [data-act="lquiz"], #pageBody [data-act="lnext"]')
        if not b: break
        b.click(); p.pg.wait_for_timeout(100)
    check(tag + '課程可以上到測驗', p.ev("() => !!document.querySelector('#pageBody .opt')"), p.ev("() => document.querySelector('#page').innerText.slice(0, 200)"))
    p.act('pclose')
    p.ev("() => go('team', 'office')"); p.act('hpause'); check(tag + '可以暫停團隊', not p.ev('() => TS.auto')); p.act('hgive'); check(tag + '可以重新交給團隊', p.ev('() => TS.auto && teamOn()'))
    k = p.ev("() => Object.keys(localStorage)")
    check(tag + '練習盤和正式帳戶分開存', all(not x.startswith('gaoqian.tw.') for x in k) and 'gaoqian.twdemo.state' in k, k)
    check(tag + '沒有錯誤', not p.errs, p.errs[:3])
    p.stop()

MON = dt.datetime(2026, 12, 28, 10, 0, tzinfo=TZ)
def live_tests():
    p = Page(390, 844, '/tw.html', now=MON)
    check('台股盤中：接上行情', p.wait("() => window.__tw && S.mode === 'live'"), p.errs)
    check('台股盤中：歷史資料下載完成', p.wait("() => !DT.busy && DT.B && BR.kb", 60000), p.ev('() => [DT.done, DT.of, DT.err]'))
    check('台股盤中：沒金鑰也不超過免費額度', p.m.fm <= 280, p.m.fm)
    check('台股盤中：顯示交易中', p.ev("() => feedState()[1]") == '交易中')
    check('台股盤中：證交所資料讀到', p.ev("() => DT.fund['2330'] && DT.fund['2330'].pe === 25.5 && DT.warn['2317'] === '處置股'"))
    check('台股盤中：團隊做出計畫', p.wait('() => TS.plan && TS.scan', 40000), p.ev('() => [DT.last, planDay(), dataReady()]'))
    r = p.ev("() => ({ m: TS.mom, o: state.orders.filter((o) => o.owner === 'team').map((o) => [o.src, o.sym, o.qty, o.reserve]), p: teamPos().map((x) => [x.src, x.sym, x.qty, x.entry * x.qty]), A: budget().A })")
    val = sum(o[3] for o in r['o']) + sum(x[3] for x in r['p']); src = [o[0] for o in r['o']] + [x[0] for x in r['p']]
    check('台股團隊：0050 核心和動能股都有安排', 'core' in src and src.count('mom') >= 1 and len(r['m']['list']) <= 5, r)
    check('台股團隊：加起來不超過額度', 0 < val <= r['A'] * 1.001, [val, r['A']])
    p.ev("() => { TS.auto = false; for (const o of state.orders.slice()) E.cancelOrder(state, o.id); for (const x of teamPos()) { state.cash += x.margin; state.positions.splice(state.positions.indexOf(x), 1); } go('trade'); switchSym('2330'); }")
    p.act('ptab', 'book'); p.pg.wait_for_timeout(300)
    check('台股盤中：不用金鑰就有五檔', p.ev("() => { const b = S.q['2330'].bk; return b.b.length === 5 && b.a.length === 5 && b.b[0][0] < b.a[0][0] && document.querySelectorAll('.brow').length === 10; }"), p.ev("() => S.q['2330'].bk"))
    p.act('ptab', 'pos'); iv = {}
    for k in ('1m', '5m', '15m', '1w', '1M', '1d'):
        p.act('iv', k); p.pg.wait_for_timeout(700); iv[k] = p.ev('() => S.candles.length')
    check('台股盤中：六種週期都畫得出來', all(v > 0 for v in iv.values()), iv)
    ref = p.ev("() => S.q['2330'].ref")
    p.act('mode', 'cash'); p.act('unit', 'odd'); p.act('otype', 'market'); p.act('pct', '0.25'); p.act('x'); p.act('buy'); p.pg.wait_for_timeout(200)
    if p.ev("() => !!document.querySelector('[data-act=confirmBuy]')"): p.act('confirmBuy')
    pos = p.ev("() => state.positions.find((x) => x.sym === '2330' && x.owner === 'me')")
    check('台股盤中：市價零股成交', bool(pos), p.ev("() => document.querySelector('#toast').innerText"))
    p.act('otype', 'limit'); tgt = p.ev("() => { S.limitPx = R.roundTick(S.q['2330'].ref * 0.985, false); return S.limitPx; }"); p.act('x'); p.act('buy'); p.pg.wait_for_timeout(200)
    if p.ev("() => !!document.querySelector('[data-act=confirmBuy]')"): p.act('confirmBuy')
    check('台股盤中：限價單等待中', p.ev("() => state.orders.filter((o) => o.owner === 'me').length") == 1)
    p.m.over['2330'] = tgt
    n0 = pos['qty'] if pos else 0
    check('台股盤中：價格跌到就成交', p.wait("() => !state.orders.some((o) => o.owner === 'me')", 20000) and p.ev("() => state.positions.filter((x) => x.sym === '2330').reduce((a, x) => a + x.qty, 0)") > n0)
    p.act('otype', 'market'); p.act('x')
    p.at(dt.datetime(2026, 12, 28, 14, 0, tzinfo=TZ)); p.ev('() => { S.qLast = 0; minute(); }')
    check('台股收盤：顯示已收盤', p.wait("() => { setMode(S.mode, S.stale); return feedState()[1] === '已收盤'; }"))
    p.ev("() => switchSym('0050')"); p.act('buy'); p.pg.wait_for_timeout(200)
    if p.ev("() => !!document.querySelector('[data-act=confirmBuy]')"): p.act('confirmBuy')
    od = p.ev("() => state.orders.find((o) => o.sym === '0050' && o.owner === 'me')")
    check('台股收盤：下單變成隔天開盤的預約單', bool(od) and od['kind'] == 'open' and od['day'] == '2026-12-29', od)
    p.ev('() => { save(); saveTeam(); }')
    p.m.over = {}; p.at(dt.datetime(2026, 12, 29, 9, 1, tzinfo=TZ)); p.ev('() => { minute(); S.qLast = 0; }')
    check('台股隔天：預約單開盤成交', p.wait("() => state.positions.some((x) => x.sym === '0050' && x.owner === 'me')", 25000), p.ev("() => [S.mode, S.q['0050'], state.orders]"))
    p.act('closeId', str(pos['id'])); p.pg.wait_for_timeout(200)
    r = p.ev("(q) => { const p0 = state.positions.find((x) => x.id === q); if (p0) sellPos(p0, p0.qty); return !state.positions.some((x) => x.id === q); }", pos['id'])
    check('台股隔天：昨天買的零股可以賣', r)
    p.ev('() => { S.queue = []; closeSheet(); save(); saveTeam(); }')
    check('台股：沒有錯誤', not p.errs, p.errs[:3])
    st = p.ev("() => localStorage.getItem('gaoqian.tw.state')")
    eq = p.ev('() => state.cash')
    p.pg.reload(); ok = p.wait("() => window.__tw && S.mode === 'live' && DT.B", 40000)
    check('台股：重新整理後資料還在，歷史資料不用重抓', ok and abs(p.ev('() => state.cash') - eq) < 1 and p.ev("() => state.trades.length") >= 1, [eq, p.ev('() => state.cash')])
    check('台股：加密貨幣的資料沒被動到', not p.ev("() => Object.keys(localStorage).some((k) => k === 'gaoqian.state' || k === 'gaoqian.team')"))
    p.pg.click('.mkt a[data-m="crypto"]'); p.pg.wait_for_url('**/', timeout=15000)
    check('切換：點加密貨幣會換過去', p.ev("() => document.title").startswith('搞錢 加密貨幣') and p.ev("() => localStorage.getItem('gaoqian.mkt')") == 'crypto')
    p.pg.click('.mkt a[data-m="tw"]'); p.pg.wait_for_url('**/tw.html*', timeout=15000)
    q = p.ctx.new_page(); q.goto(p.base + '/'); q.wait_for_timeout(1200)
    check('切換：下次打開記得上次選的市場', q.url.endswith('/tw.html'), q.url)
    p.stop()

def offline_tests():
    m = Mock(MON); m.cn = 'down'; m.fmMode = 'limit'
    p = Page(390, 844, '/tw.html', now=MON, mock=m)
    p.wait("() => window.__tw && S.mode !== 'connecting'"); p.pg.wait_for_timeout(1500)
    check('台股斷線：改用證交所收盤資料，不假裝是即時', p.ev('() => S.mode') in ('eod', 'down') and p.ev("() => S.prices['2330'] > 0"), p.ev('() => S.mode'))
    check('台股斷線：免費額度用完會等下一小時', p.ev('() => DT.wait > Date.now()') and m.fm <= 12, m.fm)
    p.ev("() => { go('trade'); switchSym('0050'); }"); p.act('mode', 'cash'); p.act('otype', 'market'); p.act('x'); p.act('buy'); p.pg.wait_for_timeout(200)
    check('台股斷線：沒有即時價不會成交', not p.ev("() => state.positions.length"), p.ev("() => document.querySelector('#toast').innerText"))
    bad = []
    for v in ('home', 'team', 'research', 'account', 'trade'):
        p.ev('(v) => go(v)', v); p.pg.wait_for_timeout(150); r = p.ev(BAD)
        if r: bad.append((v, r))
    check('台股斷線：每頁都還能看', not bad, bad)
    check('台股斷線：沒有錯誤', not p.errs, p.errs[:3])
    p.stop()
    m = Mock(MON); m.cn = 'down'; m.fmMode = 'down'; m.cloud = 'down'
    p = Page(390, 844, '/tw.html', now=MON, mock=m); p.wait("() => window.__tw && S.mode !== 'connecting'", 15000)
    check('台股全斷：顯示連不上，不會用假價格', p.ev("() => S.mode === 'down' && !(S.prices['2330'] > 0)"), p.ev('() => S.mode'))
    check('台股全斷：沒有錯誤', not p.errs, p.errs[:3])
    p.stop()

def rotate_tests():
    p = Page(390, 844, '/tw.html', now=dt.datetime(2026, 12, 28, 18, 0, tzinfo=TZ))
    ok = p.wait("() => window.__tw && !DT.busy && DT.B && BR.kb && TS.plan", 70000)
    check('輪動：收盤後排好隔天的單', ok and p.ev("() => TS.plan.day === '2026-12-29' && TS.monAt === '2026-12' && state.orders.some((o) => o.src === 'core') && state.orders.some((o) => o.src === 'mom')"), p.ev('() => [DT.last, planDay(), TS.monAt, state.orders.map((o) => o.src)]'))
    p.at(dt.datetime(2026, 12, 29, 9, 1, tzinfo=TZ)); p.ev('() => { minute(); S.qLast = 0; }')
    check('輪動：開盤買進 0050 和動能股', p.wait("() => corePos().length === 1 && momPos().length === TS.mom.list.length", 25000), p.ev('() => [teamPos().map((x) => [x.src, x.sym]), TS.mom, state.orders.length]'))
    check('輪動：長線部位沒有停損、日誌有寫理由', p.ev("() => teamPos().filter((x) => HELD[x.src]).every((x) => x.sl == null) && TS.journal.filter((j) => j.type === 'mom').length === momPos().length && TS.journal.every((j) => j.type !== 'mom' || j.why.includes('第'))"))
    check('輪動：同一個月不會重複下單', p.ev("() => { const n = state.orders.length, q = teamPos().length; TS.scan = ''; teamPlan(true); return state.orders.filter((o) => HELD[o.src]).length === 0 && teamPos().length === q; }"), p.ev('() => state.orders.map((o) => [o.src, o.sym, o.qty])'))
    s0 = p.ev("() => { save(); saveTeam(); return JSON.stringify([TS.mom, TS.monAt]); }"); p.pg.reload(); p.wait("() => window.__tw && S.mode === 'live' && !DT.busy && BR.kb && BR.ver === DT.ver", 60000)
    s1 = p.ev('() => JSON.stringify([TS.mom, TS.monAt])')
    check('輪動：重新整理後名單還在', json.loads(s1) == json.loads(s0), s0 + ' → ' + s1)
    r = p.ev("""() => { const a = momPos()[0].sym; const L = TB.momRank; TB.momRank = (B, i) => L(B, i).filter((o) => o.sym !== a).map((o, j) => Object.assign({}, o, { rank: j + 1 })); const A = guard().b.A; rotate('2027-01-04', A); holdPlan('2027-01-04', guard()); TB.momRank = L; const x = momPos().find((q) => q.sym === a); return { a, exit: x.exit, list: TS.mom.list.map((q) => q.sym), at: TS.monAt, out: TS.mom.out }; }""")
    check('輪動：換月時掉出名單的排隔天賣', r['exit'] and r['exit']['why'] == 'rot' and r['a'] not in r['list'] and r['out'] == [r['a']] and r['at'] == '2027-01', r)
    bad = []
    for v, s in (('home', None), ('team', 'office'), ('team', 'decide'), ('team', 'perf'), ('team', 'risk'), ('trade', None), ('account', 'assets')):
        p.ev('([v, s]) => go(v, s || undefined)', [v, s]); p.pg.wait_for_timeout(200); x = p.ev(BAD)
        if x: bad.append((v, s, x))
    check('輪動：有持股時每頁都正常', not bad, bad)
    check('輪動：沒有錯誤', not p.errs, p.errs[:3])
    p.stop()

def fallback_tests():
    m = Mock(MON); m.fmMode = 'limit'; m.split = '0050'
    p = Page(1440, 900, '/tw.html', now=MON, mock=m)
    ok = p.wait("() => window.__tw && S.mode === 'live' && DT.B && BR.kb && TS.plan", 70000)
    check('法人資料來源掛掉：有股價就照樣做計畫', ok and p.ev("() => state.orders.some((o) => o.src === 'core') || corePos().length > 0"), p.ev('() => [S.mode, DT.done, DT.of, DT.err, DT.last, !!BR.kb]'))
    j = p.ev("() => { const h = DT.h['0050']; let w = 0; for (let i = 1; i < h.c.length; i++) w = Math.max(w, Math.abs(h.c[i] / h.c[i - 1] - 1)); return w; }")
    check('沒有分割公告時，會自己認出股票分割', j < 0.12, j)
    check('法人資料來源掛掉：沒有錯誤', not p.errs, p.errs[:3])
    p.stop()

def runner_tests():
    TOK = 'ghp_' + 'a' * 36
    crypto = "try{ if(!localStorage.getItem('gaoqian.sync')) localStorage.setItem('gaoqian.sync', JSON.stringify({token:'%s', gist:'c1', ready:true, t:0})); }catch(e){}" % TOK
    m = Mock(MON); m.gists['c1'] = {'gaoqian-sync.json': '{}'}
    p = Page(390, 844, '/tw.html', now=MON, init=crypto, mock=m)
    ok = p.wait("() => { const c = JSON.parse(localStorage.getItem('gaoqian.tw.sync') || '{}'); return c.ready; }", 60000)
    tw = [i for i, f in m.gists.items() if 'gaoqian-tw-sync.json' in f]
    check('台股同步：沿用加密貨幣的權杖，自動另開一份台股資料', ok and len(tw) == 1 and m.gists['c1'] == {'gaoqian-sync.json': '{}'}, m.gists.keys())
    check('台股同步：雲端資料是不公開的', getattr(m, 'public', None) is False)
    p.wait("() => !DT.busy && DT.B && BR.kb", 60000)
    p.ev("() => { E.adjustFunds(state, 23456, now0(), S.prices); save(); saveTeam(); SY.lastPush = 0; }")
    p.ev("async () => { syTrack(); await syPush(false); }")
    for _ in range(30):
        body = json.loads(m.gists[tw[0]]['gaoqian-tw-sync.json']) if tw else {}
        if '123456' in json.dumps(body): break
        p.pg.wait_for_timeout(1000)
    check('台股同步：有上傳到雲端', '123456' in json.dumps(body).replace('\\', ''), str(body)[:200])
    check('台股同步：權杖不會寫進雲端資料', TOK not in json.dumps(m.gists))
    init2 = "try{ if(!localStorage.getItem('gaoqian.tw.sync')) localStorage.setItem('gaoqian.tw.sync', JSON.stringify({token:'%s', gist:'%s', ready:true, t:0})); }catch(e){}" % (TOK, tw[0] if tw else 'x')
    q = Page.__new__(Page); q.__dict__.update(p.__dict__)
    c2 = p.b.new_context(viewport={'width': 1280, 'height': 900}, timezone_id='Asia/Taipei'); c2.route('**/*', m.handle); c2.add_init_script(init2)
    q.ctx = c2; q.errs = []; q.pg = q.open('/tw.html?runner=1', MON)
    check('台股雲端：讀到同一個帳戶', q.wait("() => window.__tw && SY.runnerOk && E.equity(state, S.prices) > 120000", 60000), q.ev('() => [SY.runnerOk, state.cash, SY.err]'))
    p.ev('async () => { await syBeat(); }'); q.ev('async () => { await runnerTick(); }')
    check('台股雲端：手機在用時雲端先暫停', q.ev('() => !!TS.yield'))
    n = m.patches; q.ev('async () => { E.adjustFunds(state, 1000, now0(), S.prices); save(); await syPush(false); }')
    check('台股雲端：暫停時不會覆蓋手機的資料', m.patches == n)
    hb = json.loads(m.gists[tw[0]]['gaoqian-tw-hb.json']); hb['t'] -= 400000; m.gists[tw[0]]['gaoqian-tw-hb.json'] = json.dumps(hb); m.patches += 1
    p.pg.close(); q.ev('async () => { await runnerTick(); }')
    check('台股雲端：手機離開後接手', q.wait('() => !TS.yield', 15000))
    check('台股雲端：團隊會做計畫', q.wait('() => TS.plan && BR.kb', 60000), q.ev('() => [DT.last, DT.busy, dataReady()]'))
    q.ev("() => { E.openPosition(state, { sym: '0050', mode: 'cash', qty: 10, price: S.prices['0050'], reason: 'trend', now: now0(), owner: 'team', src: 'core' }, S.prices); save(); saveTeam(); }")
    q.ev('async () => { await syFlush(20000); }'); h0 = q.ev('() => syLocal().h')
    h1 = q.ev("() => { for (const x of state.positions) x.last = (x.last || x.entry) * 1.01; TS.peak += 5; save(); saveTeam(); return syLocal().h; }")
    check('台股同步：只有價格跳動時不會一直上傳', h0 == h1)
    m.ghLimit = True; q.ev('() => { E.adjustFunds(state, 777, now0(), S.prices); save(); }'); q.ev('async () => { await syPush(false); }')
    g0 = m.gh; e = q.ev("async () => { SY.lastPush = 0; syTrack(); await syPush(false); await syPush(false); return [SY.err, SY.until - Date.now()]; }")
    check('台股同步：GitHub 要求放慢時會停下來等，不說權杖失效', '權杖' not in (e[0] or '') and '自動再試' in (e[0] or '') and 60000 <= e[1] <= 3600000 and m.gh == g0, [e, m.gh - g0])
    m.ghLimit = False
    check('台股同步：等完會自動補傳', q.ev('async () => { SY.until = 0; return await syFlush(20000); }') and '777' in json.dumps(m.gists[tw[0]]) and q.ev('() => !SY.err && !SY.failed'), q.ev('() => [SY.err, SY.until]'))
    check('台股雲端：沒有錯誤', not q.errs and not p.errs, (q.errs + p.errs)[:3])
    p.stop()

SECTIONS = {'engine': lambda: node_tests('tw_engine.js'), 'brain': lambda: node_tests('tw_brain.js'), 'data': data_tests, 'demo-mobile': lambda: demo_tests(390, 844), 'demo-desktop': lambda: demo_tests(1440, 900), 'live': live_tests, 'offline': offline_tests, 'fallback': fallback_tests, 'rotate': rotate_tests, 'runner': runner_tests}
if __name__ == '__main__':
    http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
    try: SECTIONS[sys.argv[1]]()
    except Exception as e: check(sys.argv[1] + ' 執行', False, repr(e)[:300])
    fail = [r for r in RESULTS if not r[1]]
    print('小計 %d %d' % (len(RESULTS), len(fail)), flush=True)
    os._exit(1 if fail else 0)
