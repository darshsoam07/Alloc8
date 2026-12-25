"""Product-facing alerts built from the raw hits in detectors.py.

Detectors answer "where"; this module adds severity, a dollar impact, details and a remediation.
Detector outputs are not changed (tests pin their exact shape). Money is Decimal end to end and leaves
as strings, so the same data gives byte-identical output on every Store.

Impact figures are ESTIMATES. Each alert says how it was computed in `impact_basis`, and untagged spend is
typed "unattributed_spend" because it is not necessarily waste. The constants below are placeholders in the
same spirit as pricing.py: edit them, and the boundary tests show where behaviour flips.
"""
import statistics as st
from collections import defaultdict
from decimal import Decimal as D, ROUND_HALF_UP

from . import detectors
from .cost import request_cost

CENT = D("0.01")
TENTH = D("0.1")
IDLE_THRESHOLD = 0.10                # utilisation below this is idle
DAYS_PER_MONTH = 30                  # run-rate projection for recurring waste
SPIKE_WINDOW = 14                    # days of history behind a cost-spike baseline (the detector's own window)
IDLE_REFERENCE_UTIL = D("0.60")      # placeholder healthy GPU utilisation: idle waste = cost x (1 - util / reference)

# Severity rules, in one place.
SPIKE_CRITICAL_RATIO = D(2)          # a day costing >= 2x its baseline
IDLE_CRITICAL_DAYS = 30              # >= 30 flagged idle days
RUNAWAY_CRITICAL_MULTIPLE = D(50)    # an hour >= 50x the customer's median hour
UNTAGGED_THRESHOLDS = ((D(25), "critical"), (D(10), "warning"), (D(5), "info"))  # % of non-shared spend

SEVERITY_RANK = {"critical": 0, "warning": 1, "info": 2}
TYPES = ("cost_spike", "idle_gpu", "token_runaway", "untagged_spend")


def _d(x) -> D:
    return D(str(x))  # float costs from MemoryStore and Decimal costs from PostgresStore normalise identically


def _money(x: D) -> str:
    return str(x.quantize(CENT, ROUND_HALF_UP))


def _alert(*, type, severity, entity, first_day, last_day, title, impact, kind, basis, details, remediation, id_suffix,
           run_rate=None, run_rate_basis=None):
    return {"id": f"{type}:{id_suffix}", "type": type, "severity": severity, "title": title, "entity": entity,
            "first_day": first_day, "last_day": last_day, "impact_usd": _money(impact), "impact_kind": kind,
            "impact_basis": basis, "details": details, "remediation": remediation,
            "monthly_run_rate_usd": None if run_rate is None else _money(run_rate), "monthly_run_rate_basis": run_rate_basis}


# ---------------------------------------------------------------- cost spikes
def _cost_spike_alerts(billing):
    hits = detectors.cost_spikes(billing, window=SPIKE_WINDOW)
    if not hits:
        return []
    daily = defaultdict(lambda: defaultdict(D))  # service -> day -> Decimal cost (non-shared, as the detector sees it)
    for l in billing:
        if l["team"] != "shared":
            daily[l["service"]][l["day"]] += _d(l["cost"])
    out = []
    for h in hits:
        days = sorted(daily[h["service"]])
        series = [daily[h["service"]][day] for day in days]
        pos = days.index(h["day"])
        observed, history = series[pos], series[pos - SPIKE_WINDOW:pos]
        baseline = sum(history) / len(history)
        ratio = (observed / baseline).quantize(CENT, ROUND_HALF_UP) if baseline > 0 else None
        critical = ratio is None or ratio >= SPIKE_CRITICAL_RATIO
        out.append(_alert(
            type="cost_spike", severity="critical" if critical else "warning", entity=h["service"],
            first_day=h["day"], last_day=h["day"], id_suffix=f"{h['service']}:{h['day']}",
            title=(f"{h['service']} cost spiked {ratio}x on day {h['day']}" if ratio is not None
                   else f"{h['service']} cost spiked from zero on day {h['day']}"),
            impact=observed - baseline, kind="estimated_waste",
            basis=f"The day's cost minus the mean of the previous {SPIKE_WINDOW} days.",
            details={"observed_usd": _money(observed), "baseline_usd": _money(baseline),
                     "ratio": None if ratio is None else str(ratio), "window_days": SPIKE_WINDOW},
            remediation="Compare that day's line items with the prior two weeks, find the resource that jumped, "
                        "and confirm with the service owner whether it was a deploy, a retry storm or a billing correction."))
    return out


# ---------------------------------------------------------------- idle GPUs
def _runs(days):
    """Split sorted day numbers into runs of consecutive days."""
    run = []
    for day in days:
        if run and day != run[-1] + 1:
            yield run
            run = []
        run.append(day)
    if run:
        yield run


def _idle_gpu_alerts(billing, utilization):
    hits = detectors.idle_gpus(utilization, thresh=IDLE_THRESHOLD)
    if not hits:
        return []
    flagged = defaultdict(set)
    for h in hits:
        flagged[h["node"]].add(h["day"])
    cost = defaultdict(D)
    for l in billing:
        if l["resource"] == "gpu":
            cost[(l["service"], l["day"])] += _d(l["cost"])  # no billing line for a node-day means zero impact
    util = {(u["node"], u["day"]): _d(u["util"]) for u in utilization}
    latest = max(row["day"] for row in [*billing, *utilization])  # dataset-wide, so a silent node is not "ongoing"
    out = []
    for node in sorted(flagged):
        for run in _runs(sorted(flagged[node])):
            impact = sum((cost[(node, day)] * max(D(0), 1 - util[(node, day)] / IDLE_REFERENCE_UTIL) for day in run), D(0))
            avg = (sum(util[(node, day)] for day in run) / len(run)).quantize(D("0.001"), ROUND_HALF_UP)
            ongoing = run[-1] == latest and util[(node, run[-1])] < _d(IDLE_THRESHOLD)
            out.append(_alert(
                run_rate=impact / len(run) * DAYS_PER_MONTH,
                run_rate_basis=f"Average daily idle waste over the flagged days x {DAYS_PER_MONTH}."
                               + ("" if ongoing else f" This episode ended on day {run[-1]}: it is the rate while idle, not waste still accruing."),
                type="idle_gpu", severity="critical" if len(run) >= IDLE_CRITICAL_DAYS else "warning", entity=node,
                first_day=run[0], last_day=run[-1], id_suffix=f"{node}:{run[0]}",
                title=f"{node} idle for {len(run)} days (average utilisation {(avg * 100).quantize(D(1), ROUND_HALF_UP)}%)",
                impact=impact, kind="estimated_waste",
                basis=f"Billed GPU cost on the flagged days x (1 - utilisation / {IDLE_REFERENCE_UTIL} reference utilisation).",
                details={"flagged_days": len(run), "avg_util": float(avg), "reference_util": float(IDLE_REFERENCE_UTIL),
                         "billed_usd": _money(sum((cost[(node, day)] for day in run), D(0))), "ongoing": ongoing},
                remediation="Consolidate or schedule workloads onto this node, or scale the node pool down. "
                            "Confirm the low utilisation is not a metrics gap before acting."))
    return out


# ---------------------------------------------------------------- token runaways
def _token_runaway_alerts(events):
    hits = detectors.token_runaways(events)
    if not hits:
        return []
    tokens, per_customer = defaultdict(int), defaultdict(list)
    for e in events:
        tokens[(e["customer"], e["day"], e["hour"])] += e["input_tokens"] + e["output_tokens"]
    for (customer, _, _), v in tokens.items():
        per_customer[customer].append(v)
    baseline = {c: _d(st.median(v)) for c, v in per_customer.items()}  # the detector's own baseline
    slots = {(h["customer"], h["day"], h["hour"]) for h in hits}
    slot_cost, slot_retries = defaultdict(D), defaultdict(int)
    for e in events:
        key = (e["customer"], e["day"], e["hour"])
        if key in slots:
            slot_cost[key] += request_cost(e["model"], e["input_tokens"], e["output_tokens"], 0, e["retries"])
            slot_retries[key] += e["retries"]
    grouped = defaultdict(list)
    for customer, day, hour in slots:
        grouped[(customer, day)].append(hour)
    out = []
    for (customer, day) in sorted(grouped):
        hours = sorted(grouped[(customer, day)])
        base = baseline[customer]
        impact, peak, total_tokens, total_cost = D(0), None, 0, D(0)
        for hour in hours:
            key = (customer, day, hour)
            t = D(tokens[key])
            impact += slot_cost[key] * (1 - base / t)  # cost of the share of tokens above the customer's median hour
            total_tokens += tokens[key]; total_cost += slot_cost[key]
            if base > 0:
                peak = max(peak or D(0), t / base)
        peak = None if peak is None else peak.quantize(TENTH, ROUND_HALF_UP)
        critical = peak is None or peak >= RUNAWAY_CRITICAL_MULTIPLE
        out.append(_alert(
            type="token_runaway", severity="critical" if critical else "warning", entity=customer,
            first_day=day, last_day=day, id_suffix=f"{customer}:{day}",
            title=(f"{customer} token runaway on day {day}: peak {peak}x its median hour" if peak is not None
                   else f"{customer} token runaway on day {day}"),
            impact=impact, kind="estimated_waste",
            basis="Cost of the flagged hours, scaled to the share of tokens above the customer's median hour.",
            details={"hours": hours, "tokens": total_tokens, "baseline_tokens_per_hour": float(base),
                     "peak_multiple": None if peak is None else str(peak),
                     "retries_total": sum(slot_retries[(customer, day, h)] for h in hours),
                     "slot_cost_usd": _money(total_cost)},
            remediation="Check the caller for retry loops or unbounded prompts, cap max tokens and retries, "
                        "and consider a per-customer hourly token budget."))
    return out


# ---------------------------------------------------------------- untagged spend
def _untagged_alerts(billing):
    spend = [l for l in billing if l["team"] != "shared"]
    total = sum((_d(l["cost"]) for l in spend), D(0))
    if total <= 0:
        return []
    pct = _d(detectors.untagged_pct(billing)).quantize(CENT, ROUND_HALF_UP)
    severity = next((s for threshold, s in UNTAGGED_THRESHOLDS if pct >= threshold), None)
    if severity is None:
        return []
    lines = [l for l in spend if l["team"] is None]
    untagged = sum((_d(l["cost"]) for l in lines), D(0))
    by_service = defaultdict(D)
    for l in lines:
        by_service[l["service"]] += _d(l["cost"])
    top = sorted(by_service.items(), key=lambda kv: (-kv[1], kv[0]))[:3]
    return [_alert(
        type="untagged_spend", severity=severity, entity="billing", id_suffix="billing",
        first_day=min(l["day"] for l in lines), last_day=max(l["day"] for l in lines),
        title=f"{pct}% of non-shared spend has no team tag", impact=untagged, kind="unattributed_spend",
        basis="Cost of non-shared billing lines with no team tag. Unattributed, not necessarily wasted.",
        details={"untagged_usd": _money(untagged), "total_usd": _money(total), "pct": str(pct),
                 "line_items": len(lines), "top_services": [{"service": s, "usd": _money(v)} for s, v in top]},
        remediation="Require a team tag at provisioning and backfill the top untagged services listed in the details.")]


# ---------------------------------------------------------------- totals and public interface
def _totals(selected, all_alerts) -> dict:
    """Money totals for `selected`. Ongoing state is judged on `all_alerts`, so deselecting a node's live episode
    never turns that node into a "recurrence". Ended run rates count once per node: its latest selected episode."""
    total = lambda values: _money(sum((D(v) for v in values), D(0)))
    live_nodes = {a["entity"] for a in all_alerts if a["type"] == "idle_gpu" and a["details"]["ongoing"]}
    idle = sorted((a for a in selected if a["type"] == "idle_gpu"), key=lambda a: a["last_day"])
    ended = {a["entity"]: a["monthly_run_rate_usd"] for a in idle if a["entity"] not in live_nodes}
    return {"estimated_waste_usd": total(a["impact_usd"] for a in selected if a["impact_kind"] == "estimated_waste"),
            "unattributed_usd": total(a["impact_usd"] for a in selected if a["impact_kind"] == "unattributed_spend"),
            "ongoing_monthly_waste_usd": total(a["monthly_run_rate_usd"] for a in idle if a["details"]["ongoing"]),
            "ended_monthly_run_rate_usd": total(ended.values())}


def build_anomalies(billing, events, utilization) -> dict:
    """Run every detector and return {"alerts": [...], "summary": {...}}, most severe and costly first."""
    alerts = [*_cost_spike_alerts(billing), *_idle_gpu_alerts(billing, utilization),
              *_token_runaway_alerts(events), *_untagged_alerts(billing)]
    alerts.sort(key=lambda a: (SEVERITY_RANK[a["severity"]], -D(a["impact_usd"]), a["id"]))
    return {"alerts": alerts,
            "summary": {"total": len(alerts),
                        "by_severity": {s: sum(a["severity"] == s for a in alerts) for s in SEVERITY_RANK},
                        "by_type": {t: sum(a["type"] == t for a in alerts) for t in TYPES},
                        **_totals(alerts, alerts)}}


def simulate(report, alert_ids) -> dict:
    """Totals for a selection of a report's alerts. Unknown (stale) ids are reported, not treated as errors."""
    by_id = {a["id"]: a for a in report["alerts"]}
    wanted = list(dict.fromkeys(alert_ids))
    matched = [i for i in wanted if i in by_id]
    return {"matched_ids": matched, "unknown_ids": [i for i in wanted if i not in by_id],
            **_totals([by_id[i] for i in matched], report["alerts"])}
