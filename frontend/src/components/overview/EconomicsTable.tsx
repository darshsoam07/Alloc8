import { useState } from "react";
import type { UnitRow } from "../../api";
import { ml } from "../../lib/numbers";
import { formatFigure as grouped } from "../../lib/format";

const COLS = [["cost", "Cost (USD)"], ["requests", "Requests"], ["cost_per_request", "Cost / request"]] as const;
type Key = "name" | typeof COLS[number][0];

export function EconomicsTable({ data, label }: { data: Record<string, UnitRow>; label: string }) {
  const [sort, setSort] = useState<{ key: Key; asc: boolean }>({ key: "cost", asc: false });
  const [query, setQuery] = useState("");
  const value = (row: UnitRow, k: Exclude<Key, "name">) => ml(String(row[k]));
  const rows = Object.entries(data).filter(([n]) => n.toLowerCase().includes(query.trim().toLowerCase()))
    .sort(([a, x], [b, y]) => (sort.key === "name" ? a.localeCompare(b) : value(x, sort.key) - value(y, sort.key)) * (sort.asc ? 1 : -1));
  const head = (key: Key, text: string, numeric: boolean) =>
    <th key={key} className={numeric ? "num" : undefined} aria-sort={sort.key === key ? (sort.asc ? "ascending" : "descending") : "none"}>
      <button type="button" className="th-btn" onClick={() => setSort(s => ({ key, asc: s.key === key ? !s.asc : key === "name" }))}>{text}{sort.key === key ? (sort.asc ? " ↑" : " ↓") : ""}</button></th>;
  return <>
    <input className="filter" type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={`Filter by ${label}`} aria-label={`Filter by ${label}`} />
    <div className="table-scroll" role="region" aria-label={`Unit economics by ${label}`} tabIndex={0}>
      <table><thead><tr>{head("name", label[0].toUpperCase() + label.slice(1), false)}{COLS.map(([k, t]) => head(k, t, true))}</tr></thead>
        <tbody>{rows.map(([n, v]) => <tr key={n}><td>{n}</td><td className="num">{grouped(v.cost)}</td><td className="num">{grouped(String(v.requests))}</td><td className="num">{v.cost_per_request}</td></tr>)}
          {!rows.length && <tr><td colSpan={4}>No {label} matches "{query}". Clear the filter to see all rows.</td></tr>}</tbody></table>
    </div></>;
}
