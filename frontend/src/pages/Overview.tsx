import { Data } from "../components/ui/Data";
import { Demo } from "../components/ui/Demo";
import { Page } from "../components/ui/Page";
import { CostTable } from "../components/ui/CostTable";
import { UnitTable } from "../components/ui/UnitTable";
import { useCosts } from "../hooks/useCosts";
import { useUnitEconomics } from "../hooks/useUnitEconomics";

export function Overview() {
  const team = useCosts("team");
  const cust = useUnitEconomics("customer");
  return (
    <Page title="Overview" sub="Where spend lands, and what each request costs.">
      <Demo />
      <h2 className="section-heading">Allocated cost by team</h2>
      <Data q={team}>{(d) => <CostTable data={d} label="Team" flag="unallocated" />}</Data>
      <h2 className="section-heading">Unit economics by customer</h2>
      <Data q={cust}>{(d) => <UnitTable data={d} label="Customer" />}</Data>
    </Page>
  );
}
