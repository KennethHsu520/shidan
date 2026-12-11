import os
import sys
import time

import kron

OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'
NAME = os.environ.get('KRONOS_MODEL', 'small')
N = int(os.environ.get('KRONOS_COINS', '20'))
SAMPLES = int(os.environ.get('KRONOS_SAMPLES', '20'))
PRED = 24
KEEP_DAYS = 35


def main():
    os.makedirs(OUT, exist_ok=True)
    t_start = time.time()
    now = int(t_start * 1000)
    syms = kron.top_symbols(N)
    for s in ('ETHUSDT', 'BTCUSDT'):
        if s not in syms:
            syms.insert(0, s)
    syms = syms[:max(N, 2)]
    tokenizer, model, ctx = kron.load(NAME)
    ctx = min(ctx, int(os.environ.get('KRONOS_CTX', '512')))
    data = {}
    for s in syms:
        try:
            rows = kron.closed(kron.klines(s, 1000), now)
        except Exception as e:
            print('skip', s, e)
            continue
        if len(rows) >= 200:
            data[s] = rows
    L = min(ctx, min(len(r) for r in data.values()))
    names = list(data)
    t_model = time.time()
    res = kron.paths(tokenizer, model, ctx, [data[s][-L:] for s in names], PRED, SAMPLES)
    took = time.time() - t_model
    coins = {}
    hist = kron.read_json(os.path.join(OUT, 'hist.json'), [])
    for s, p in zip(names, res):
        rows = data[s][-L:]
        c0 = rows[-1]['c']
        sm = kron.summarize(p, c0)
        sm.update({'c0': c0, 't0': rows[-1]['t']})
        coins[s] = kron.rnd(sm)
        prev = rows[-25]['c'] if len(rows) > 25 else c0
        hist.append({'s': s, 't': rows[-1]['t'], 'c0': c0, 'p4': round(sm['up4'], 4), 'p24': round(sm['up24'], 4), 'r24': round(sm['r24'], 6), 'mo': 1 if c0 >= prev else -1})
    uniq = {}
    for h in hist:
        uniq[(h['s'], h['t'])] = h
    hist = sorted(uniq.values(), key=lambda h: (h['t'], h['s']))
    hist = [h for h in hist if h['t'] >= now - KEEP_DAYS * 86400000]
    closes = {}
    for s, rows in data.items():
        closes[s] = {k['t']: k['c'] for k in rows}
    need = {}
    for h in hist:
        for hz, key in ((4, 'y4'), (24, 'y24')):
            if h.get(key) is None:
                need.setdefault(h['s'], []).append((h, hz, key))
    for s, items in need.items():
        if s not in closes:
            try:
                closes[s] = {k['t']: k['c'] for k in kron.closed(kron.klines(s, 1000), now)}
            except Exception as e:
                print('score skip', s, e)
                continue
        cs = closes[s]
        for h, hz, key in items:
            t = h['t'] + hz * kron.HOUR
            if t in cs:
                h[key] = round(cs[t] / h['c0'] - 1, 6)
    recent = [h for h in hist if h['t'] >= now - 30 * 86400000]
    live = {'h4': kron.rnd(kron.stats(recent, 'p4', 'y4'), 4), 'h24': kron.rnd(kron.stats(recent, 'p24', 'y24'), 4), 'since': hist[0]['t'] if hist else now}
    bt = kron.read_json(os.path.join(OUT, 'bt.json'), None)
    out = {
        'v': 1,
        'model': 'Kronos-' + NAME,
        'made': now,
        'int': '1h',
        'pred': PRED,
        'samples': SAMPLES,
        'ctx': min(L, ctx - PRED + 1),
        'secs': round(took, 1),
        'coins': coins,
        'live': live,
        'bt': {k: bt[k] for k in ('made', 'model', 'coins', 'days', 'n', 'h4', 'h24', 'calib24', 'secs') if k in bt} if bt else None,
    }
    kron.write_json(os.path.join(OUT, 'hist.json'), hist)
    kron.write_json(os.path.join(OUT, 'kronos.json'), out)
    print('coins', len(coins), 'ctx', L, 'model secs', round(took, 1), 'total secs', round(time.time() - t_start, 1))
    print('live', live)


if __name__ == '__main__':
    main()
