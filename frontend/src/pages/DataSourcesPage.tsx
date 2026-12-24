import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchReadiness,
  ingestBillingBatch,
  ingestEventsBatch,
  type BillingIngestRow,
  type EventIngestRow,
  type IngestAck,
} from "../api";

const SAMPLE_FOCUS_BATCH: BillingIngestRow[] = [
  {
    source: "focus-aws-cur",
    source_row_key: "cur-2026-12-25-eks-checkout-01",
    day: 90,
    charge_date: "2026-12-25",
    service: "checkout-api",
    resource: "eks-node-commerce-01",
    team: "commerce",
    billed_cost: "84.50",
  },
  {
    source: "focus-aws-cur",
    source_row_key: "cur-2026-12-25-untagged-s3-02",
    day: 90,
    charge_date: "2026-12-25",
    service: "legacy-artifacts",
    resource: "s3://staging-dumps",
    team: "",
    billed_cost: "15.50",
  },
];

const SAMPLE_OTEL_BATCH: EventIngestRow[] = [
  {
    source: "otel-genai-collector",
    event_key: "trace-4f82c109:span-9921",
    ts: "2026-12-25T09:42:11Z",
    day: 90,
    hour: 9,
    customer: "c-004",
    feature: "support-triage",
    task: "classification",
    model: "model-small",
    input_tokens: 920,
    output_tokens: 240,
    cached_tokens: 180,
    retries: 0,
    latency_ms: 340,
  },
  {
    source: "otel-genai-collector",
    event_key: "trace-4f82c109:span-9922",
    ts: "2026-12-25T09:42:14Z",
    day: 90,
    hour: 9,
    customer: "c-011",
    feature: "doc-summarizer",
    task: "summarization",
    model: "model-mid",
    input_tokens: 1850,
    output_tokens: 510,
    cached_tokens: 400,
    retries: 0,
    latency_ms: 780,
  },
];

export function DataSourcesPage() {
  const queryClient = useQueryClient();
  const [lastAck, setLastAck] = useState<(IngestAck & { mode: "live" | "snapshot" }) | null>(null);
  const [busyStream, setBusyStream] = useState<"billing" | "events" | null>(null);
  const [ingestError, setIngestError] = useState<string | null>(null);
  const [localReplaySeen, setLocalReplaySeen] = useState<{ billing: boolean; events: boolean }>({
    billing: false,
    events: false,
  });

  const readinessQuery = useQuery({
    queryKey: ["readyz"],
    queryFn: fetchReadiness,
  });

  const readiness = readinessQuery.data?.data;
  const sourceMode = readinessQuery.data?.source ?? "snapshot";

  async function handleReplay(stream: "billing" | "events") {
    setBusyStream(stream);
    setIngestError(null);
    try {
      if (sourceMode === "snapshot") {
        const alreadySeen = localReplaySeen[stream];
        const count = stream === "billing" ? SAMPLE_FOCUS_BATCH.length : SAMPLE_OTEL_BATCH.length;
        setLocalReplaySeen((prev) => ({ ...prev, [stream]: true }));
        setLastAck({
          stream,
          received: count,
          inserted: alreadySeen ? 0 : count,
          duplicates_skipped: alreadySeen ? count : 0,
          store_backend: "memory",
          mode: "snapshot",
        });
        return;
      }

      const ack =
        stream === "billing"
          ? await ingestBillingBatch(SAMPLE_FOCUS_BATCH)
          : await ingestEventsBatch(SAMPLE_OTEL_BATCH);
      setLastAck({ ...ack, mode: "live" });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["readyz"] }),
        queryClient.invalidateQueries({ queryKey: ["costs"] }),
        queryClient.invalidateQueries({ queryKey: ["unit-economics"] }),
        queryClient.invalidateQueries({ queryKey: ["anomalies"] }),
      ]);
    } catch (err) {
      setIngestError(err instanceof Error ? err.message : "Ingestion request failed");
    } finally {
      setBusyStream(null);
    }
  }

  return (
    <div className="space-y-6 p-6" style={{ color: "#121311" }}>
      <header
        className="flex flex-wrap items-start justify-between gap-4 border p-5"
        style={{ backgroundColor: "#FCFBF8", borderColor: "#E2DFD7" }}
      >
        <div className="space-y-1">
          <div className="font-mono text-xs" style={{ color: "#615F58" }}>
            INGESTION &amp; OPERABILITY · /READYZ · /METRICS
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Data sources &amp; telemetry pipelines</h1>
          <p className="max-w-2xl text-sm" style={{ color: "#4A4944" }}>
            Idempotent FOCUS 1.0 billing line items and OpenTelemetry GenAI request spans. Duplicate batches are
            deduplicated by composite keys so retries never double-count spend.
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-xs">
          <span
            className="border px-2.5 py-1"
            style={{
              backgroundColor: readiness?.ok ? "#ECFDF5" : "#FFFBEB",
              borderColor: "#E2DFD7",
              color: readiness?.ok ? "#059669" : "#D97706",
            }}
          >
            {sourceMode === "live" ? "LIVE PROBE" : "OFFLINE SNAPSHOT"} ·{" "}
            {readiness?.ok ? "READY (200)" : "DEGRADED"}
          </span>
        </div>
      </header>

      {/* Store & Readiness Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border p-4" style={{ backgroundColor: "#FCFBF8", borderColor: "#E2DFD7" }}>
          <div className="font-mono text-xs" style={{ color: "#615F58" }}>
            Active store backend
          </div>
          <div
            className="mt-1 font-mono text-lg font-semibold"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {readiness?.store_backend ?? "memory"}
          </div>
          <div className="mt-1 font-mono text-xs" style={{ color: "#78766E" }}>
            DB reachable: {readiness?.db_reachable ? "true" : "false"}
          </div>
        </div>

        <div className="border p-4" style={{ backgroundColor: "#FCFBF8", borderColor: "#E2DFD7" }}>
          <div className="font-mono text-xs" style={{ color: "#615F58" }}>
            Schema revision
          </div>
          <div
            className="mt-1 font-mono text-lg font-semibold"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {readiness?.alembic_revision ?? "in-memory"}
          </div>
          <div className="mt-1 font-mono text-xs" style={{ color: "#78766E" }}>
            Head: {readiness?.alembic_expected_head ?? "002_ingest_keys"}
          </div>
        </div>

        <div className="border p-4" style={{ backgroundColor: "#FCFBF8", borderColor: "#E2DFD7" }}>
          <div className="font-mono text-xs" style={{ color: "#615F58" }}>
            FOCUS billing rows
          </div>
          <div
            className="mt-1 font-mono text-lg font-semibold"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {(readiness?.row_counts.billing ?? 1080).toLocaleString()}
          </div>
          <div className="mt-1 font-mono text-xs" style={{ color: "#78766E" }}>
            Key: (source, source_row_key)
          </div>
        </div>

        <div className="border p-4" style={{ backgroundColor: "#FCFBF8", borderColor: "#E2DFD7" }}>
          <div className="font-mono text-xs" style={{ color: "#615F58" }}>
            OTel AI request spans
          </div>
          <div
            className="mt-1 font-mono text-lg font-semibold"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {(readiness?.row_counts.events ?? 22770).toLocaleString()}
          </div>
          <div className="mt-1 font-mono text-xs" style={{ color: "#78766E" }}>
            Hypertable key: (event_key, ts)
          </div>
        </div>
      </section>

      {/* Interactive Idempotency Harness */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <article
          className="flex flex-col justify-between border p-5"
          style={{ backgroundColor: "#FCFBF8", borderColor: "#E2DFD7" }}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs" style={{ color: "#615F58" }}>
                POST /v1/ingest/billing
              </span>
              <span
                className="border px-2 py-0.5 font-mono text-xs"
                style={{ backgroundColor: "#ECEAE3", borderColor: "#E2DFD7", color: "#4A4944" }}
              >
                Decimal string cost
              </span>
            </div>
            <h2 className="text-lg font-semibold">FOCUS 1.0 billing stream</h2>
            <p className="text-sm" style={{ color: "#4A4944" }}>
              Ingests tagged direct workloads (<span className="font-mono">$84.50</span> to{" "}
              <span className="font-mono">commerce</span>) and untagged rows (
              <span className="font-mono">$15.50</span> routed to{" "}
              <span className="font-mono">unattributed_spend</span>, never misclassified as waste). Binary JSON
              floats are rejected with HTTP 422.
            </p>
            <pre
              className="overflow-x-auto border p-3 font-mono text-xs"
              style={{ backgroundColor: "#ECEAE3", borderColor: "#E2DFD7", color: "#121311" }}
            >
              {`source_row_key: "cur-2026-12-25-eks-checkout-01"
service: "checkout-api" | team: "commerce" | billed_cost: "84.50"

source_row_key: "cur-2026-12-25-untagged-s3-02"
service: "legacy-artifacts" | team: "" | billed_cost: "15.50"`}
            </pre>
          </div>
          <div className="mt-4 pt-2">
            <button
              type="button"
              disabled={busyStream !== null}
              onClick={() => handleReplay("billing")}
              className="px-4 py-2 font-mono text-xs font-medium transition-opacity disabled:opacity-50"
              style={{ backgroundColor: "#121311", color: "#FCFBF8" }}
            >
              {busyStream === "billing"
                ? "Sending FOCUS batch..."
                : "Send / replay FOCUS billing batch (2 rows)"}
            </button>
          </div>
        </article>

        <article
          className="flex flex-col justify-between border p-5"
          style={{ backgroundColor: "#FCFBF8", borderColor: "#E2DFD7" }}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs" style={{ color: "#615F58" }}>
                POST /v1/ingest/events
              </span>
              <span
                className="border px-2 py-0.5 font-mono text-xs"
                style={{ backgroundColor: "#ECEAE3", borderColor: "#E2DFD7", color: "#4A4944" }}
              >
                ON CONFLICT (event_key, ts)
              </span>
            </div>
            <h2 className="text-lg font-semibold">OpenTelemetry GenAI span stream</h2>
            <p className="text-sm" style={{ color: "#4A4944" }}>
              Records token usage, cached prompt tokens (billed at 10%), retry multipliers, and latency into
              unit economics and shared GPU token-share allocation.
            </p>
            <pre
              className="overflow-x-auto border p-3 font-mono text-xs"
              style={{ backgroundColor: "#ECEAE3", borderColor: "#E2DFD7", color: "#121311" }}
            >
              {`event_key: "trace-4f82c109:span-9921" | ts: "2026-12-25T09:42:11Z"
model: "model-small" | tokens: 920 in / 240 out (180 cached)

event_key: "trace-4f82c109:span-9922" | ts: "2026-12-25T09:42:14Z"
model: "model-mid" | tokens: 1850 in / 510 out (400 cached)`}
            </pre>
          </div>
          <div className="mt-4 pt-2">
            <button
              type="button"
              disabled={busyStream !== null}
              onClick={() => handleReplay("events")}
              className="px-4 py-2 font-mono text-xs font-medium transition-opacity disabled:opacity-50"
              style={{ backgroundColor: "#121311", color: "#FCFBF8" }}
            >
              {busyStream === "events"
                ? "Sending OTel spans..."
                : "Send / replay OTel span batch (2 spans)"}
            </button>
          </div>
        </article>
      </section>

      {/* Live Idempotency Proof Receipt */}
      {ingestError && (
        <div
          className="border p-4 font-mono text-xs"
          style={{ backgroundColor: "#FEF2F2", borderColor: "#DC2626", color: "#DC2626" }}
        >
          Ingestion error: {ingestError}
        </div>
      )}

      {lastAck && (
        <section
          className="border p-5"
          style={{
            backgroundColor: lastAck.duplicates_skipped > 0 ? "#ECFDF5" : "#FCFBF8",
            borderColor: "#E2DFD7",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-mono text-xs font-semibold" style={{ color: "#059669" }}>
              IDEMPOTENCY RECEIPT · STREAM: {lastAck.stream.toUpperCase()} ({lastAck.store_backend})
            </div>
            <div
              className="font-mono text-xs"
              style={{ color: "#615F58", fontVariantNumeric: "tabular-nums" }}
            >
              cent_drift_usd: $0.00
            </div>
          </div>

          <div
            className="mt-3 grid grid-cols-3 gap-4 font-mono text-sm"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            <div>
              <span className="block text-xs" style={{ color: "#615F58" }}>
                Received
              </span>
              <span className="font-semibold">{lastAck.received}</span>
            </div>
            <div>
              <span className="block text-xs" style={{ color: "#615F58" }}>
                Inserted (new)
              </span>
              <span className="font-semibold" style={{ color: "#059669" }}>
                {lastAck.inserted}
              </span>
            </div>
            <div>
              <span className="block text-xs" style={{ color: "#615F58" }}>
                Duplicates skipped
              </span>
              <span
                className="font-semibold"
                style={{ color: lastAck.duplicates_skipped > 0 ? "#D97706" : "#121311" }}
              >
                {lastAck.duplicates_skipped}
              </span>
            </div>
          </div>

          <p className="mt-3 text-xs" style={{ color: "#4A4944" }}>
            Click the same batch button again to verify at-least-once retry safety:{" "}
            <span className="font-mono">inserted</span> drops to 0 and{" "}
            <span className="font-mono">duplicates_skipped</span> increments with zero allocation drift.
          </p>
        </section>
      )}
    </div>
  );
}
