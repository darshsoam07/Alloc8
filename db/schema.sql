-- Target schema (the scaffold API still uses an in-memory store). Money is NUMERIC, never float.
CREATE EXTENSION IF NOT EXISTS timescaledb;
CREATE TABLE billing_line_items (id BIGSERIAL PRIMARY KEY, charge_date DATE NOT NULL, service TEXT NOT NULL,
  resource TEXT NOT NULL, team TEXT, billed_cost NUMERIC(14,4) NOT NULL);
CREATE TABLE model_pricing (model TEXT, input_per_m NUMERIC(10,4), output_per_m NUMERIC(10,4),
  effective_from DATE, PRIMARY KEY (model, effective_from));
CREATE TABLE ai_request_events (event_id TEXT NOT NULL, ts TIMESTAMPTZ NOT NULL, customer_id TEXT, feature TEXT,
  task TEXT, model TEXT, input_tokens INT, output_tokens INT, cached_tokens INT DEFAULT 0, retries INT DEFAULT 0,
  latency_ms INT, PRIMARY KEY (event_id, ts));
SELECT create_hypertable('ai_request_events', 'ts');
CREATE TABLE allocated_costs (line_id BIGINT REFERENCES billing_line_items(id), team TEXT, amount NUMERIC(14,2));
CREATE TABLE budgets (id SERIAL PRIMARY KEY, scope TEXT, scope_id TEXT, monthly_limit NUMERIC(14,2));
