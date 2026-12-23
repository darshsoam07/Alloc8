import type { Costs } from "../../api";
import { ml } from "../../lib/numbers";

export function CostTable({ data, label, flag }: { data: Costs; label: string; flag?: string }) {
  const rows = Object.entries(data).sort((a, b) => ml(b[1]) - ml(a[1])); const max = ml(rows[0][1]);
  return <div className="table-scroll" role="region" aria-label={`Costs by ${label}`} tabIndex={0}>
    <table><thead><tr><th>{label}</th><th className="num">Cost (USD)</th><th style={{width:"35%"}} aria-hidden /></tr></thead><tbody>
    {rows.map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{v}</td><td><div className={`bar${k === flag ? " crit" : ""}`} style={{ width: `${(ml(v) / max) * 100}%` }} /></td></tr>)}</tbody></table>
  </div>;
}
