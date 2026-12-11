import os
import random
import sys
import time

import kron

OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'
NAME = os.environ.get('KRONOS_MODEL', 'small')
COINS = os.environ.get('BT_COINS', 'BTCUSDT,ETHUSDT,SOLUSDT,XRPUSDT,BNBUSDT,DOGEUSDT').split(',')
DAYS = int(os.environ.get('BT_DAYS', '180'))
STEP = int(os.environ.get('BT_STEP', '6'))
SAMPLES = int(os.environ.get('BT_SAMPLES', '10'))
BATCH = int(os.environ.get('BT_BATCH', '24'))
BUDGET = float(os.environ.get('BT_MIN', '25')) * 60
PRED = 24


def main():
    os.makedirs(OUT, exist_ok=True)
    t0 = time.time()
    now = int(t0 * 1000)
    tokenizer, model, ctx = kron.load(NAME)
    ctx = min(ctx, int(os.environ.get('KRONOS_CTX', '512')))
    jobs = []
    for s in COINS:
        rows = kron.closed(kron.history(s, DAYS * 24 + ctx + PRED + 30, now), now)
        start = max(ctx - 1, len(rows) - DAYS * 24 - PRED)
        for i in range(start, len(rows) - PRED, STEP):
            if i < 24:
                continue
            c0 = rows[i]['c']
            jobs.append({'s': s, 't': rows[i]['t'], 'c0': c0, 'x': rows[i - ctx + 1:i + 1], 'y4': rows[i + 4]['c'] / c0 - 1, 'y24': rows[i + 24]['c'] / c0 - 1, 'mo': 1 if c0 >= rows[i - 24]['c'] else -1})
    random.Random(7).shuffle(jobs)
    done = []
    for b in range(0, len(jobs), BATCH):
        if time.time() - t0 > BUDGET:
            break
        part = jobs[b:b + BATCH]
        res = kron.paths(tokenizer, model, ctx, [j['x'] for j in part], PRED, SAMPLES)
        for j, p in zip(part, res):
            sm = kron.summarize(p, j['c0'])
            done.append({'s': j['s'], 't': j['t'], 'p4': sm['up4'], 'p24': sm['up24'], 'y4': j['y4'], 'y24': j['y24'], 'mo': j['mo']})
        print('done', len(done), '/', len(jobs), round(time.time() - t0), 's', flush=True)
    out = {
        'made': now,
        'model': 'Kronos-' + NAME,
        'coins': COINS,
        'days': DAYS,
        'step': STEP,
        'samples': SAMPLES,
        'n': len(done),
        'planned': len(jobs),
        'secs': round(time.time() - t0),
        'h4': kron.rnd(kron.stats(done, 'p4', 'y4'), 4),
        'h24': kron.rnd(kron.stats(done, 'p24', 'y24'), 4),
        'calib24': kron.rnd(kron.calib(done, 'p24', 'y24'), 4),
        'calib4': kron.rnd(kron.calib(done, 'p4', 'y4'), 4),
        'per': {s: {'h4': kron.rnd(kron.stats([d for d in done if d['s'] == s], 'p4', 'y4'), 4), 'h24': kron.rnd(kron.stats([d for d in done if d['s'] == s], 'p24', 'y24'), 4)} for s in COINS},
    }
    kron.write_json(os.path.join(OUT, 'bt.json'), out)
    print(out['h4'])
    print(out['h24'])


if __name__ == '__main__':
    main()
