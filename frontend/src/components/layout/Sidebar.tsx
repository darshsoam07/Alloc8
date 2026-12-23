import { useState } from "react";
import { NavLink } from "react-router-dom";

const NAV_GROUPS = [
  { label: "Available", links: [["overview","Overview"],["ai-spend","AI spend"],["allocations","Allocations"],["model-advisor","Model advisor"]] },
  { label: "Planned", links: [["cloud-costs","Cloud costs"],["budgets","Budgets"],["anomalies","Anomalies"],["data-sources","Data sources"]] }
] as const;

export function Sidebar() {
  const [navigationOpen, setNavigationOpen] = useState(false);
  return <nav className="side" aria-label="Primary">
    <div className="nav-header">
      <div className="brand">Alloc<span>8</span></div>
      <button className="nav-toggle" type="button" aria-expanded={navigationOpen} aria-controls="primary-navigation" onClick={() => setNavigationOpen(open => !open)}>
        {navigationOpen ? "Close sections" : "Browse sections"}
      </button>
    </div>
    <div id="primary-navigation" className={`nav-content${navigationOpen ? " open" : ""}`}>
      {NAV_GROUPS.map(group => <div className="nav-group" role="group" aria-label={group.label} key={group.label}>
        <span className="nav-group-title">{group.label}</span>
        <div className="nav-links">{group.links.map(([p, l]) => <NavLink key={p} to={`/${p}`} onClick={() => setNavigationOpen(false)}>{l}</NavLink>)}</div>
      </div>)}
    </div>
  </nav>;
}
