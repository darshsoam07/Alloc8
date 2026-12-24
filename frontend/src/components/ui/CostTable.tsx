import type { Costs } from "../../api";
import { formatDecimalUsd, ml } from "../../lib/numbers";

export function CostTable({ data, label, flag }: { data: Costs; label: string; flag?: string }) {
  const rows = Object.entries(data).sort((a, b) => ml(b[1]) - ml(a[1]));
  const max = Math.max(1, ml(rows[0]?.[1] ?? "1"));

  return (
    <div className="table-scroll" role="region" aria-label={`Costs by ${label}`} tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th>{label}</th>
            <th className="num">Cost (USD)</th>
            <th style={{ width: "36%" }} aria-hidden="true" />
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td>
                <span className="font-medium text-ink">{k}</span>
                {k === flag && <span className="ml-2 badge badge-warn">Unattributed</span>}
              </td>
              <td className="num text-ink">${formatDecimalUsd(v)}</td>
              <td>
                <div className="bar-track" aria-hidden="true">
                  <div
                    className={`bar-fill${k === flag ? " warn" : ""}`}
                    style={{ transform: `scaleX(${Math.max(0.02, ml(v) / max).toFixed(4)})` }}
                  />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
