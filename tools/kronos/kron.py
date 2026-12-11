import json
import re
import os
import sys
import time
import urllib.request

import numpy as np
import pandas as pd
import torch

KRONOS_DIR = os.environ.get('KRONOS_DIR', '/tmp/Kronos')
sys.path.insert(0, KRONOS_DIR)

from model.kronos import Kronos, KronosTokenizer, sample_from_logits

API = 'https://data-api.binance.vision/api/v3/'
MODELS = {
    'mini': ('NeoQuasar/Kronos-mini', 'NeoQuasar/Kronos-Tokenizer-2k', 2048),
    'small': ('NeoQuasar/Kronos-small', 'NeoQuasar/Kronos-Tokenizer-base', 512),
    'base': ('NeoQuasar/Kronos-base', 'NeoQuasar/Kronos-Tokenizer-base', 512),
}
STABLE = {'USDC', 'FDUSD', 'TUSD', 'USDP', 'DAI', 'BUSD', 'EUR', 'AEUR', 'USDE', 'XUSD', 'USD1', 'BFUSD', 'RLUSD', 'PAXG', 'XAUT', 'XAUM', 'PYUSD', 'U', 'WBTC', 'WBETH', 'BNSOL', 'EURI', 'USDS'}
STOCKS = {'NVDAB', 'SOXLB', 'TSLAB', 'AAPLB', 'MSTRB', 'COINB', 'GOOGLB', 'GOOGB', 'AMZNB', 'METAB', 'SPYB', 'QQQB', 'HOODB', 'CRCLB', 'MSFTB', 'AMDB', 'PLTRB', 'NFLXB', 'INTCB', 'ORCLB', 'UBERB', 'SHOPB', 'PYPLB', 'BABAB', 'GMEB', 'AMCB', 'DISB', 'JPMB', 'WMTB', 'COSTB', 'AVGOB', 'TSMB', 'ARMB', 'SMCIB', 'MUB', 'TQQQB', 'SQQQB', 'IWMB', 'GLDB', 'SLVB', 'USOB', 'IBITB', 'CONLB', 'NVDLB', 'TSLLB', 'MSTUB'}
CRYPTO_B = {'BNB', 'ARB', 'TRB', 'BB', 'AB', 'SB', 'XAB', 'MDB', 'TNB', 'KNCB'}
HOUR = 3600000


def get(path, tries=4):
    for n in range(tries):
        try:
            req = urllib.request.Request(API + path, headers={'User-Agent': 'gaoqian-kronos'})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode())
        except Exception as e:
            if n == tries - 1:
                raise
            time.sleep(2 * (n + 1))


def top_symbols(n):
    rows = get('ticker/24hr?type=MINI')
    out = []
    for r in rows:
        s = r['symbol']
        if not s.endswith('USDT'):
            continue
        base = s[:-4]
        if base in STABLE or base in STOCKS or base.endswith(('UP', 'DOWN', 'BULL', 'BEAR')):
            continue
        if re.fullmatch(r'[A-Z]{2,6}B', base) and base not in CRYPTO_B:
            continue
        last, hi, lo = float(r.get('lastPrice') or 0), float(r.get('highPrice') or 0), float(r.get('lowPrice') or 0)
        if not last > 0 or (0.97 < last < 1.03 and (hi - lo) / last < 0.01):
            continue
        out.append((float(r.get('quoteVolume') or 0), s))
    out.sort(reverse=True)
    return [s for _, s in out[:n]]


def klines(symbol, limit=1000, end=None, interval='1h'):
    q = 'klines?symbol=%s&interval=%s&limit=%d' % (symbol, interval, limit)
    if end is not None:
        q += '&endTime=%d' % end
    rows = get(q)
    return [{'t': int(r[0]), 'o': float(r[1]), 'h': float(r[2]), 'l': float(r[3]), 'c': float(r[4]), 'v': float(r[5]), 'a': float(r[7])} for r in rows]


def history(symbol, hours, now_ms=None):
    now_ms = now_ms or int(time.time() * 1000)
    out = []
    end = now_ms
    while len(out) < hours:
        part = klines(symbol, 1000, end)
        if not part:
            break
        out = part + out
        end = part[0]['t'] - 1
        if len(part) < 1000:
            break
    seen = {}
    for k in out:
        seen[k['t']] = k
    return [seen[t] for t in sorted(seen)]


def closed(rows, now_ms=None):
    now_ms = now_ms or int(time.time() * 1000)
    return [k for k in rows if k['t'] + HOUR <= now_ms]


def load(name):
    repo, tok, ctx = MODELS[name]
    torch.set_num_threads(max(1, os.cpu_count() or 1))
    tokenizer = KronosTokenizer.from_pretrained(tok).eval()
    model = Kronos.from_pretrained(repo).eval()
    return tokenizer, model, ctx


def stamps(ts):
    d = pd.to_datetime(pd.Series(ts), unit='ms', utc=True)
    return np.stack([d.dt.minute, d.dt.hour, d.dt.weekday, d.dt.day, d.dt.month], axis=1).astype(np.float32)


def prep(rows):
    x = np.array([[k['o'], k['h'], k['l'], k['c'], k['v'], k['a']] for k in rows], dtype=np.float32)
    mean, std = x.mean(axis=0), x.std(axis=0)
    xn = np.clip((x - mean) / (std + 1e-5), -5, 5)
    return xn, mean, std


def rope(x, cos, sin):
    a, b = x.chunk(2, dim=-1)
    return x * cos + torch.cat((-b, a), dim=-1) * sin


def forward_cached(model, x, cache, pos0):
    B, T, _ = x.shape
    for li, layer in enumerate(model.transformer):
        att = layer.self_attn
        H, hd = att.n_heads, att.head_dim
        h = layer.norm1(x)
        q = att.q_proj(h).view(B, T, H, hd).transpose(1, 2)
        k = att.k_proj(h).view(B, T, H, hd).transpose(1, 2)
        v = att.v_proj(h).view(B, T, H, hd).transpose(1, 2)
        inv = att.rotary.inv_freq
        t = torch.arange(pos0, pos0 + T, device=x.device).type_as(inv)
        fr = torch.einsum('i,j->ij', t, inv)
        emb = torch.cat((fr, fr), dim=-1)
        cos, sin = emb.cos()[None, None], emb.sin()[None, None]
        q, k = rope(q, cos, sin), rope(k, cos, sin)
        if li in cache:
            k = torch.cat([cache[li][0], k], dim=2)
            v = torch.cat([cache[li][1], v], dim=2)
        cache[li] = (k, v)
        o = torch.nn.functional.scaled_dot_product_attention(q, k, v, is_causal=T > 1)
        o = o.transpose(1, 2).contiguous().view(B, T, att.d_model)
        x = x + att.out_proj(o)
        x = x + layer.ffn(layer.norm2(x))
    return model.norm(x)


def paths(tokenizer, model, max_ctx, series, pred_len, samples, T=1.0, top_p=0.9, clip=5, chunk=64):
    xs, xst, yst, means, stds = [], [], [], [], []
    keep = max_ctx - pred_len + 1
    for rows in series:
        rows = rows[-keep:]
        xn, mean, std = prep(rows)
        ts = [k['t'] for k in rows]
        fut = [ts[-1] + HOUR * (i + 1) for i in range(pred_len)]
        xs.append(xn)
        xst.append(stamps(ts))
        yst.append(stamps(fut))
        means.append(mean)
        stds.append(std)
    if len({len(a) for a in xs}) != 1:
        raise ValueError('series must have equal length')
    B = len(series)
    L = xs[0].shape[0]
    x = torch.clip(torch.from_numpy(np.stack(xs)).float(), -clip, clip)
    x_stamp = torch.from_numpy(np.stack(xst)).float()
    y_stamp = torch.from_numpy(np.stack(yst)).float()
    x = x.unsqueeze(1).repeat(1, samples, 1, 1).reshape(-1, L, x.size(2))
    x_stamp = x_stamp.unsqueeze(1).repeat(1, samples, 1, 1).reshape(-1, L, x_stamp.size(2))
    y_stamp = y_stamp.unsqueeze(1).repeat(1, samples, 1, 1).reshape(-1, pred_len, y_stamp.size(2))
    full_stamp = torch.cat([x_stamp, y_stamp], dim=1)
    zs = []
    with torch.no_grad():
        for c0 in range(0, x.size(0), chunk):
            xc = x[c0:c0 + chunk]
            st = full_stamp[c0:c0 + chunk]
            n = xc.size(0)
            tok = tokenizer.encode(xc, half=True)
            pre, post = tok[0], tok[1]
            cache = {}
            emb = model.embedding([pre, post]) + model.time_emb(st[:, :L, :])
            ctx = forward_cached(model, emb, cache, 0)
            for i in range(pred_len):
                last = ctx[:, -1:, :]
                a = sample_from_logits(model.head(last)[:, -1, :], temperature=T, top_k=0, top_p=top_p, sample_logits=True)
                b = sample_from_logits(model.decode_s2(ctx, a)[:, -1, :], temperature=T, top_k=0, top_p=top_p, sample_logits=True)
                pre = torch.cat([pre, a.reshape(-1, 1)], dim=1)
                post = torch.cat([post, b.reshape(-1, 1)], dim=1)
                if i < pred_len - 1:
                    pos = L + i
                    e = model.embedding([a.reshape(-1, 1), b.reshape(-1, 1)]) + model.time_emb(st[:, pos:pos + 1, :])
                    ctx = torch.cat([ctx, forward_cached(model, e, cache, pos)], dim=1)
            total = L + pred_len
            s = max(0, total - max_ctx)
            z = tokenizer.decode([pre[:, s:total].contiguous(), post[:, s:total].contiguous()], half=True)
            zs.append(z[:, -pred_len:, :])
    z = torch.cat(zs, dim=0).reshape(B, samples, pred_len, -1).cpu().numpy()
    return [z[i] * (stds[i] + 1e-5) + means[i] for i in range(B)]


def summarize(p, c0):
    close = p[:, :, 3]
    q = lambda a: [float(v) for v in a]
    return {
        'med': q(np.median(close, axis=0)),
        'lo': q(np.percentile(close, 10, axis=0)),
        'hi': q(np.percentile(close, 90, axis=0)),
        'up4': float((close[:, 3] > c0).mean()),
        'up24': float((close[:, -1] > c0).mean()),
        'r4': float(np.median(close[:, 3]) / c0 - 1),
        'r24': float(np.median(close[:, -1]) / c0 - 1),
    }


def rnd(v, sig=6):
    if isinstance(v, float):
        if v == 0 or not np.isfinite(v):
            return 0.0
        return float('%.*g' % (sig, v))
    if isinstance(v, list):
        return [rnd(x, sig) for x in v]
    if isinstance(v, dict):
        return {k: rnd(x, sig) for k, x in v.items()}
    return v


def read_json(path, default):
    try:
        with open(path) as f:
            return json.load(f)
    except Exception:
        return default


def write_json(path, obj):
    tmp = path + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
    os.replace(tmp, path)


FEE = 0.0008
CONF = 0.15


def stats(rows, pk, yk):
    rows = [r for r in rows if r.get(yk) is not None and r.get(pk) is not None]
    n = len(rows)
    if not n:
        return {'n': 0}
    hit = sum(1 for r in rows if (r[pk] > 0.5) == (r[yk] > 0)) / n
    up = sum(1 for r in rows if r[yk] > 0) / n
    mo = sum(1 for r in rows if (r.get('mo', 1) > 0) == (r[yk] > 0)) / n
    brier = sum((r[pk] - (1.0 if r[yk] > 0 else 0.0)) ** 2 for r in rows) / n
    conf = [r for r in rows if abs(r[pk] - 0.5) >= CONF]
    cn = len(conf)
    chit = sum(1 for r in conf if (r[pk] > 0.5) == (r[yk] > 0)) / cn if cn else None
    cmo = sum(1 for r in conf if (r.get('mo', 1) > 0) == (r[yk] > 0)) / cn if cn else None
    cret = sum((1 if r[pk] > 0.5 else -1) * r[yk] - FEE for r in conf) / cn if cn else None
    mret = sum((1 if r.get('mo', 1) > 0 else -1) * r[yk] - FEE for r in rows) / n
    base = max(up, 1 - up, mo, 0.5)
    cbase = max(cmo if cmo is not None else 0.5, 0.5)
    z = None
    if cn >= 30 and chit is not None:
        z = (chit - cbase) / (cbase * (1 - cbase) / cn) ** 0.5
    if cn < 60 or z is None:
        verdict = 'few'
    elif z >= 2 and cret is not None and cret > 0:
        verdict = 'useful'
    elif chit > cbase:
        verdict = 'weak'
    else:
        verdict = 'no'
    return {'n': n, 'hit': hit, 'up': up, 'mo': mo, 'base': base, 'brier': brier, 'cn': cn, 'chit': chit, 'cmo': cmo, 'cret': cret, 'mret': mret, 'z': z, 'verdict': verdict}


def calib(rows, pk, yk, edges=(0, 0.2, 0.35, 0.5, 0.65, 0.8, 1.0001)):
    out = []
    for a, b in zip(edges[:-1], edges[1:]):
        g = [r for r in rows if r.get(yk) is not None and a <= r[pk] < b]
        if g:
            out.append({'a': a, 'b': min(b, 1.0), 'n': len(g), 'up': sum(1 for r in g if r[yk] > 0) / len(g)})
    return out
