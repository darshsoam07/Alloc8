import type { UnitRow } from "../../api";
import { ml } from "../../lib/numbers";

export function UnitTable({ data, label }: { data: Record<string, UnitRow>; label: string }) {
  const rows = Object.entries(data).sort((a, b) => ml(b[1].cost) - ml(a[1].cost));
  return (
    <div className="table-scroll" role="region" aria-label={`Unit economics by ${label}`} tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th>{label}</th>
            <th className="num">Requests</th>
            <th className="num">Cost (USD)</th>
            <th className="num">Cost / request</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td className="mono-num text-ink">{k}</td>
              <td className="num text-ink-secondary">{v.requests.toLocaleString("en-US")}</td>
              <td className="num text-ink">${v.cost}</td>
              <td className="num text-accent-ink">${v.cost_per_request}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
