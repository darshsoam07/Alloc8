// Verbatim deterministic snapshots captured from FastAPI backend (MemoryStore, seed=42, days=90, events_per_day=300).
// Used strictly as an explicit offline fallback when the local API is unreachable.
import type { AnomaliesResponse, Costs, Route, UnitRow } from "../api";

export const SNAPSHOT_COSTS: Record<"team" | "service" | "day", Costs> = {
  "team": {
    "unallocated": "14124.89",
    "search": "33292.28",
    "support-ai": "45722.42",
    "platform": "15551.25"
  },
  "service": {
    "checkout-api": "18620.17",
    "search-api": "18044.37",
    "ranker": "18079.68",
    "support-bot": "17970.61",
    "docs-assist": "17976.01",
    "gpu-node-01": "9000.0",
    "gpu-node-02": "9000.0"
  },
  "day": {
    "1": "1190.06",
    "2": "1191.87",
    "3": "1208.25",
    "4": "1190.85",
    "5": "1211.79",
    "6": "1198.85",
    "7": "1202.78",
    "8": "1204.79",
    "9": "1210.88",
    "10": "1216.37",
    "11": "1185.96",
    "12": "1195.75",
    "13": "1210.24",
    "14": "1217.46",
    "15": "1204.08",
    "16": "1194.07",
    "17": "1192.19",
    "18": "1203.69",
    "19": "1200.21",
    "20": "1183.90",
    "21": "1199.60",
    "22": "1206.49",
    "23": "1193.56",
    "24": "1194.33",
    "25": "1191.23",
    "26": "1211.12",
    "27": "1207.67",
    "28": "1206.16",
    "29": "1207.69",
    "30": "1193.82",
    "31": "1199.69",
    "32": "1208.43",
    "33": "1203.74",
    "34": "1199.34",
    "35": "1194.45",
    "36": "1210.70",
    "37": "1214.20",
    "38": "1188.66",
    "39": "1196.86",
    "40": "1202.62",
    "41": "1201.49",
    "42": "1215.93",
    "43": "1202.16",
    "44": "1193.67",
    "45": "1212.17",
    "46": "1197.79",
    "47": "1198.12",
    "48": "1216.38",
    "49": "1199.88",
    "50": "1189.40",
    "51": "1201.70",
    "52": "1191.79",
    "53": "1202.04",
    "54": "1205.79",
    "55": "1198.19",
    "56": "1205.44",
    "57": "1179.74",
    "58": "1179.72",
    "59": "1213.65",
    "60": "1199.48",
    "61": "1768.21",
    "62": "1198.87",
    "63": "1198.02",
    "64": "1207.23",
    "65": "1207.34",
    "66": "1210.26",
    "67": "1204.39",
    "68": "1197.88",
    "69": "1197.27",
    "70": "1195.74",
    "71": "1214.55",
    "72": "1205.98",
    "73": "1202.71",
    "74": "1200.51",
    "75": "1203.78",
    "76": "1210.88",
    "77": "1210.78",
    "78": "1206.96",
    "79": "1185.12",
    "80": "1191.97",
    "81": "1205.11",
    "82": "1190.55",
    "83": "1212.42",
    "84": "1194.97",
    "85": "1200.01",
    "86": "1205.38",
    "87": "1214.59",
    "88": "1197.24",
    "89": "1203.43",
    "90": "1199.76"
  }
};

export const SNAPSHOT_UNIT: Record<"model" | "feature" | "customer", Record<string, UnitRow>> = {
  "model": {
    "model-large": {
      "requests": 15355,
      "cost": "319.1726",
      "cost_per_request": "0.020786"
    },
    "model-mid": {
      "requests": 7415,
      "cost": "16.3716",
      "cost_per_request": "0.002208"
    }
  },
  "feature": {
    "ticket-classification": {
      "requests": 7961,
      "cost": "87.4952",
      "cost_per_request": "0.010990"
    },
    "doc-extract": {
      "requests": 5745,
      "cost": "37.6141",
      "cost_per_request": "0.006547"
    },
    "codegen": {
      "requests": 3362,
      "cost": "22.0320",
      "cost_per_request": "0.006553"
    },
    "summarize": {
      "requests": 5642,
      "cost": "37.2029",
      "cost_per_request": "0.006594"
    },
    "research-agent": {
      "requests": 60,
      "cost": "151.2000",
      "cost_per_request": "2.520000"
    }
  },
  "customer": {
    "c-018": {
      "requests": 1141,
      "cost": "9.4090",
      "cost_per_request": "0.008246"
    },
    "c-006": {
      "requests": 1135,
      "cost": "9.2797",
      "cost_per_request": "0.008176"
    },
    "c-011": {
      "requests": 1143,
      "cost": "9.1025",
      "cost_per_request": "0.007964"
    },
    "c-020": {
      "requests": 1127,
      "cost": "9.1188",
      "cost_per_request": "0.008091"
    },
    "c-002": {
      "requests": 1067,
      "cost": "8.5905",
      "cost_per_request": "0.008051"
    },
    "c-009": {
      "requests": 1111,
      "cost": "8.7916",
      "cost_per_request": "0.007913"
    },
    "c-013": {
      "requests": 1127,
      "cost": "9.1229",
      "cost_per_request": "0.008095"
    },
    "c-014": {
      "requests": 1123,
      "cost": "9.2417",
      "cost_per_request": "0.008229"
    },
    "c-017": {
      "requests": 1194,
      "cost": "160.4681",
      "cost_per_request": "0.134395"
    },
    "c-010": {
      "requests": 1139,
      "cost": "9.3846",
      "cost_per_request": "0.008239"
    },
    "c-008": {
      "requests": 1120,
      "cost": "8.8335",
      "cost_per_request": "0.007887"
    },
    "c-003": {
      "requests": 1072,
      "cost": "8.7352",
      "cost_per_request": "0.008148"
    },
    "c-016": {
      "requests": 1164,
      "cost": "9.5819",
      "cost_per_request": "0.008232"
    },
    "c-012": {
      "requests": 1146,
      "cost": "9.0687",
      "cost_per_request": "0.007913"
    },
    "c-004": {
      "requests": 1143,
      "cost": "9.3571",
      "cost_per_request": "0.008186"
    },
    "c-007": {
      "requests": 1143,
      "cost": "9.4615",
      "cost_per_request": "0.008278"
    },
    "c-019": {
      "requests": 1148,
      "cost": "9.4596",
      "cost_per_request": "0.008240"
    },
    "c-005": {
      "requests": 1182,
      "cost": "9.4128",
      "cost_per_request": "0.007963"
    },
    "c-001": {
      "requests": 1170,
      "cost": "9.4405",
      "cost_per_request": "0.008069"
    },
    "c-015": {
      "requests": 1175,
      "cost": "9.6838",
      "cost_per_request": "0.008242"
    }
  }
};

export const SNAPSHOT_ANOMALIES: AnomaliesResponse = {
  "alerts": [
    {
      "id": "cost_spike:checkout-api:61",
      "type": "cost_spike",
      "severity": "critical",
      "title": "checkout-api cost spiked 3.89x on day 61",
      "entity": "checkout-api",
      "first_day": 61,
      "last_day": 61,
      "impact_usd": "574.07",
      "impact_kind": "estimated_waste",
      "impact_basis": "The day's cost minus the mean of the previous 14 days.",
      "details": {
        "observed_usd": "772.87",
        "baseline_usd": "198.80",
        "ratio": "3.89",
        "window_days": 14
      },
      "remediation": "Compare that day's line items with the prior two weeks, find the resource that jumped, and confirm with the service owner whether it was a deploy, a retry storm or a billing correction."
    },
    {
      "id": "token_runaway:c-017:75",
      "type": "token_runaway",
      "severity": "critical",
      "title": "c-017 token runaway on day 75: peak 887.8x its median hour",
      "entity": "c-017",
      "first_day": 75,
      "last_day": 75,
      "impact_usd": "151.03",
      "impact_kind": "estimated_waste",
      "impact_basis": "Cost of the flagged hours, scaled to the share of tokens above the customer's median hour.",
      "details": {
        "hours": [
          2,
          3
        ],
        "tokens": 2880000,
        "baseline_tokens_per_hour": 1622.0,
        "peak_multiple": "887.8",
        "retries_total": 300,
        "slot_cost_usd": "151.20"
      },
      "remediation": "Check the caller for retry loops or unbounded prompts, cap max tokens and retries, and consider a per-customer hourly token budget."
    },
    {
      "id": "untagged_spend:billing",
      "type": "untagged_spend",
      "severity": "warning",
      "title": "15.57% of non-shared spend has no team tag",
      "entity": "billing",
      "first_day": 1,
      "last_day": 89,
      "impact_usd": "14124.89",
      "impact_kind": "unattributed_spend",
      "impact_basis": "Cost of non-shared billing lines with no team tag. Unattributed, not necessarily wasted.",
      "details": {
        "untagged_usd": "14124.89",
        "total_usd": "90690.84",
        "pct": "15.57",
        "line_items": 135,
        "top_services": [
          {
            "service": "checkout-api",
            "usd": "9604.72"
          },
          {
            "service": "search-api",
            "usd": "4520.17"
          }
        ]
      },
      "remediation": "Require a team tag at provisioning and backfill the top untagged services listed in the details."
    },
    {
      "id": "idle_gpu:gpu-node-02:36",
      "type": "idle_gpu",
      "severity": "warning",
      "title": "gpu-node-02 idle for 25 days (average utilisation 4%)",
      "entity": "gpu-node-02",
      "first_day": 36,
      "last_day": 60,
      "impact_usd": "2349.83",
      "impact_kind": "estimated_waste",
      "impact_basis": "Billed GPU cost on the flagged days x (1 - utilisation / 0.60 reference utilisation).",
      "details": {
        "flagged_days": 25,
        "avg_util": 0.036,
        "reference_util": 0.6,
        "billed_usd": "2500.00"
      },
      "remediation": "Consolidate or schedule workloads onto this node, or scale the node pool down. Confirm the low utilisation is not a metrics gap before acting."
    }
  ],
  "summary": {
    "total": 4,
    "by_severity": {
      "critical": 2,
      "warning": 2,
      "info": 0
    },
    "by_type": {
      "cost_spike": 1,
      "idle_gpu": 1,
      "token_runaway": 1,
      "untagged_spend": 1
    },
    "estimated_waste_usd": "3074.93",
    "unattributed_usd": "14124.89"
  }
};

export const SNAPSHOT_ROUTE_DEFAULT: Route = {
  "recommendation": "model-small",
  "runner_up": "model-mid",
  "est_cost_per_request": "0.000315",
  "current_cost_per_request": "0.0105",
  "est_savings_pct": 97.0,
  "quality_risk": 0.02,
  "simulated": true,
  "reason": "cheapest of 3 models meeting quality>=0.9 and p95<=5000ms",
  "candidates": [
    {
      "model": "model-small",
      "quality": 0.93,
      "p95_ms": 600,
      "est_cost_per_request": "0.000315",
      "est_savings_pct": 97.0,
      "quality_risk": 0.02,
      "meets_quality": true,
      "meets_latency": true,
      "qualifies": true,
      "is_recommended": true,
      "is_current": false,
      "rank": 1
    },
    {
      "model": "model-mid",
      "quality": 0.94,
      "p95_ms": 1400,
      "est_cost_per_request": "0.0021",
      "est_savings_pct": 80.0,
      "quality_risk": 0.01,
      "meets_quality": true,
      "meets_latency": true,
      "qualifies": true,
      "is_recommended": false,
      "is_current": false,
      "rank": 2
    },
    {
      "model": "model-large",
      "quality": 0.95,
      "p95_ms": 3200,
      "est_cost_per_request": "0.0105",
      "est_savings_pct": 0.0,
      "quality_risk": 0.0,
      "meets_quality": true,
      "meets_latency": true,
      "qualifies": true,
      "is_recommended": false,
      "is_current": true,
      "rank": 3
    }
  ]
};

export const SNAPSHOT_READINESS = {
  ok: true,
  store_backend: "memory",
  db_reachable: true,
  alembic_revision: "in-memory",
  alembic_expected_head: "002_ingest_keys",
  schema_at_head: true,
  row_counts: {
    billing: 1080,
    events: 22770,
    utilization: 180,
  },
} as const;
