import { useState } from "react";
import { Data } from "../components/ui/Data";
import { Demo } from "../components/ui/Demo";
import { Page } from "../components/ui/Page";
import { UnitTable } from "../components/ui/UnitTable";
import { useUnitEconomics } from "../hooks/useUnitEconomics";

export function AiSpend() {
  const [by, setBy] = useState("model");
  const q = useUnitEconomics(by);
  return (
    <Page title="AI spend" sub="Request cost computed by the backend from versioned placeholder prices.">
      <Demo />
      <div className="mb-4">
        <div className="seg-group" role="tablist" aria-label="Group AI spend by">
          {(["model", "feature", "customer"] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              role="tab"
              aria-selected={by === opt}
              onClick={() => setBy(opt)}
              className={`seg-btn${by === opt ? " active" : ""}`}
            >
              {opt === "model" ? "Model" : opt === "feature" ? "Feature" : "Customer"}
            </button>
          ))}
        </div>
      </div>
      <Data q={q}>{(d) => <UnitTable data={d} label={by} />}</Data>
    </Page>
  );
}
