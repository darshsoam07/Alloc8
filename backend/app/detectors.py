import statistics as st
from collections import defaultdict

def cost_spikes(billing, window=14, z=3.0):
    daily = defaultdict(float)  # detection statistics are float by design; costs may arrive as Decimal (PostgresStore)
    for l in billing:
        if l["team"] != "shared":
            daily[(l["service"], l["day"])] += float(l["cost"])
    out = []
    for svc in {s for s, _ in daily}:
        series = [daily[(svc, d)] for d in sorted(d for s, d in daily if s == svc)]
        for i in range(window, len(series)):
            h = series[i - window:i]; sd = st.pstdev(h) or 1e-9
            if (series[i] - st.mean(h)) / sd > z:
                out.append({"service": svc, "day": i + 1})
    return out

def idle_gpus(util, window=7, thresh=0.10):
    by = defaultdict(list)
    for u in util: by[u["node"]].append(u["util"])
    return [{"node": n, "day": i + 1} for n, v in by.items() for i in range(window - 1, len(v))
            if st.mean(v[i - window + 1:i + 1]) < thresh]

def token_runaways(events, mult=10):
    hourly = defaultdict(int)
    for e in events:
        hourly[(e["customer"], e["day"], e["hour"])] += e["input_tokens"] + e["output_tokens"]
    med = defaultdict(list)
    for (c, _, _), v in hourly.items(): med[c].append(v)
    base = {c: st.median(v) for c, v in med.items()}
    return [{"customer": c, "day": d, "hour": h} for (c, d, h), v in hourly.items() if v > mult * base[c]]

def untagged_pct(billing):
    tot = sum(float(l["cost"]) for l in billing if l["team"] != "shared")
    return 100 * sum(float(l["cost"]) for l in billing if l["team"] is None) / tot  # float on every store
