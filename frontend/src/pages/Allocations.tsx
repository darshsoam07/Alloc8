import { Data } from "../components/ui/Data";
import { Demo } from "../components/ui/Demo";
import { Page } from "../components/ui/Page";
import { CostTable } from "../components/ui/CostTable";
import { useCosts } from "../hooks/useCosts";

export function Allocations() {
  const q = useCosts("team");
  return (
    <Page
      title="Allocations"
      sub="Tagged cost direct, untagged cost in 'unallocated' (unattributed, not waste), shared GPU split by token share."
    >
      <Demo />
      <Data q={q}>{(d) => <CostTable data={d} label="Team" flag="unallocated" />}</Data>
      <h2 className="section-heading">Not yet available</h2>
      <div className="state">
        Allocation rules, reconciliation status, and source-line drilldown need backend explain endpoints (not yet wired in API).
      </div>
    </Page>
  );
}
