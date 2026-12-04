"""Deterministic synthetic data. Ground-truth labels are written to a separate file;
application code must never read it (only tests/eval may)."""
import json, random
from datetime import date, timedelta
from pathlib import Path

START = date(2026, 1, 1)
TEAMS = {"checkout-api": "platform", "search-api": "search", "ranker": "search",
         "support-bot": "support-ai", "docs-assist": "support-ai"}
CUSTOMERS = [f"c-{i:03d}" for i in range(1, 21)]
TASKS = ["classification", "extraction", "summarization", "code"]
TASK_W = [35, 25, 25, 15]
FEATURE_TEAM = {"ticket-classification": "support-ai", "research-agent": "search",
                "doc-extract": "platform", "summarize": "support-ai", "codegen": "platform"}
TASK_FEATURE = {"classification": "ticket-classification", "extraction": "doc-extract",
                "summarization": "summarize", "code": "codegen"}

def generate(seed=42, days=90, events_per_day=400, out_dir=None):
    r = random.Random(seed)
    billing, events, util = [], [], []
    k = 0
    for d in range(1, days + 1):
        day = START + timedelta(days=d - 1)
        for svc in TEAMS:
            for res in ("compute", "database"):
                cost = 100 * (1 + r.uniform(-.05, .05))
                if svc == "checkout-api" and d == 61:
                    cost *= 4  # A1
                untagged = k % 20 < 3  # A3: exactly 15% of lines
                billing.append({"day": d, "date": day.isoformat(), "service": svc, "resource": res,
                                "team": None if untagged else TEAMS[svc], "cost": round(cost, 2)})
                k += 1
        for node in ("gpu-node-01", "gpu-node-02"):
            u = 0.6 + r.uniform(-.05, .05)
            if node == "gpu-node-02" and 30 <= d <= 60:
                u = 0.03 + r.uniform(0, .01)  # A2
            billing.append({"day": d, "date": day.isoformat(), "service": node, "resource": "gpu",
                            "team": "shared", "cost": 100.0})
            util.append({"day": d, "node": node, "util": round(u, 3)})
        f = 1.0 if day.weekday() < 5 else (0.5 if day.weekday() == 5 else 0.4)  # A6
        for _ in range(int(events_per_day * f)):
            task = r.choices(TASKS, TASK_W)[0]
            feature = TASK_FEATURE[task]
            model = "model-large" if feature == "ticket-classification" else (  # A5
                "model-small" if task == "classification" else r.choice(["model-mid", "model-large"]))
            events.append({"day": d, "hour": r.randint(8, 20), "customer": r.choice(CUSTOMERS),
                           "feature": feature, "task": task, "model": model,
                           "input_tokens": r.randint(300, 1500), "output_tokens": r.randint(50, 600),
                           "retries": 0, "latency_ms": r.randint(300, 3000)})
        if d == 75:  # A4
            for i in range(60):
                events.append({"day": 75, "hour": 2 + (i % 2), "customer": "c-017",
                               "feature": "research-agent", "task": "summarization", "model": "model-large",
                               "input_tokens": 40 * 900, "output_tokens": 40 * 300, "retries": 5,
                               "latency_ms": 3000})
    labels = {"A1": {"service": "checkout-api", "day": 61}, "A2": {"node": "gpu-node-02", "days": [30, 60]},
              "A3": {"untagged_pct": 15}, "A4": {"customer": "c-017", "day": 75, "hours": [2, 3]},
              "A5": {"feature": "ticket-classification"}}
    if out_dir:
        p = Path(out_dir); (p / "ground_truth").mkdir(parents=True, exist_ok=True)
        (p / "ground_truth" / "labels.json").write_text(json.dumps(labels, indent=2))
        (p / "billing.json").write_text(json.dumps(billing))
        (p / "events.json").write_text(json.dumps(events))
    return billing, events, util, labels
