import { useState } from "react";
import { Data } from "../components/ui/Data";
import { Demo } from "../components/ui/Demo";
import { Page } from "../components/ui/Page";
import { UnitTable } from "../components/ui/UnitTable";
import { useUnitEconomics } from "../hooks/useUnitEconomics";

export function AiSpend() {
  const [by, setBy] = useState("model"); const q = useUnitEconomics(by);
  return <Page title="AI spend" sub="Request cost computed by the backend from versioned placeholder prices."><Demo />
    <label style={{display:"grid",gap:4,maxWidth:200,marginBottom:16}}>Group by<select value={by} onChange={e => setBy(e.target.value)}><option value="model">Model</option><option value="feature">Feature</option><option value="customer">Customer</option></select></label>
    <Data q={q}>{d => <UnitTable data={d} label={by} />}</Data></Page>;
}
