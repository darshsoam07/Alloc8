from collections import defaultdict
from decimal import Decimal as D, ROUND_HALF_UP
from .generator import FEATURE_TEAM
C = D("0.01")

def split(amount, weights):
    """Split amount by weights to the cent; remainder goes to the largest share (no leakage)."""
    tot = sum(weights.values())
    out = {k: (amount * D(v) / D(tot)).quantize(C, ROUND_HALF_UP) for k, v in weights.items()}
    out[max(weights, key=weights.get)] += amount - sum(out.values())
    return out

def allocate(billing, events, shared_by="tokens"):
    """Direct by tag; untagged -> 'unallocated'; 'shared' GPU split by team token (or event) share."""
    w = defaultdict(int)
    for e in events:
        w[FEATURE_TEAM[e["feature"]]] += (e["input_tokens"] + e["output_tokens"]) if shared_by == "tokens" else 1
    result, trace = defaultdict(D), defaultdict(list)
    for i, line in enumerate(billing):
        amt = D(str(line["cost"]))
        if line["team"] == "shared":
            for team, part in split(amt, w).items():
                result[team] += part; trace[team].append((i, part))
        else:
            team = line["team"] or "unallocated"
            result[team] += amt; trace[team].append((i, amt))
    return dict(result), dict(trace)  # trace -> source line indexes (explain endpoint)
