from decimal import Decimal as D
from .pricing import PRICING
M = D(1_000_000)

def request_cost(model, input_tokens, output_tokens, cached_tokens=0, retries=0):
    """Cost of one request. Cached input billed at 10% (placeholder). Each retry repeats the call."""
    p_in, p_out = PRICING[model]
    fresh = max(input_tokens - cached_tokens, 0)
    one = (D(fresh) * p_in + D(cached_tokens) * p_in * D("0.1") + D(output_tokens) * p_out) / M
    return one * (1 + retries)
