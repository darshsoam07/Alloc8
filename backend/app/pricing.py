"""Placeholder, editable prices ($ per 1M tokens). NOT authoritative."""
from decimal import Decimal as D
PRICING = {
    "model-small": (D("0.15"), D("0.60")),
    "model-mid": (D("1.00"), D("4.00")),
    "model-large": (D("5.00"), D("20.00")),
}
QUALITY = {  # mock eval matrix (simulated)
    "classification": {"model-small": .93, "model-mid": .94, "model-large": .95},
    "extraction": {"model-small": .80, "model-mid": .90, "model-large": .93},
    "summarization": {"model-small": .70, "model-mid": .84, "model-large": .90},
    "code": {"model-small": .45, "model-mid": .70, "model-large": .88},
}
P95_MS = {"model-small": 600, "model-mid": 1400, "model-large": 3200}
