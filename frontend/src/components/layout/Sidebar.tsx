import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Cloud,
  Cpu,
  Database,
  GitBranch,
  Layers,
  LayoutGrid,
  Menu,
  Wallet,
  X,
} from "lucide-react";
import { BrandMark } from "../BrandMark";

const NAV_GROUPS = [
  {
    label: "Available",
    links: [
      { to: "/overview", label: "Overview", icon: LayoutGrid },
      { to: "/ai-spend", label: "AI spend", icon: Cpu },
      { to: "/allocations", label: "Allocations", icon: Layers },
      { to: "/model-advisor", label: "Model advisor", icon: GitBranch },
      { to: "/anomalies", label: "Anomalies", icon: AlertTriangle },
      { to: "/data-sources", label: "Data sources", icon: Database },
    ],
  },
  {
    label: "Planned",
    links: [
      { to: "/cloud-costs", label: "Cloud costs", icon: Cloud },
      { to: "/budgets", label: "Budgets", icon: Wallet },
    ],
  },
] as const;

export function Sidebar() {
  const [navigationOpen, setNavigationOpen] = useState(false);

  return (
    <nav className="side" aria-label="Primary">
      <div className="nav-header">
        <Link to="/" className="brand">
          <BrandMark size={18} />
          <span>Alloc8</span>
        </Link>
        <button
          className="nav-toggle"
          type="button"
          aria-expanded={navigationOpen}
          aria-controls="primary-navigation"
          onClick={() => setNavigationOpen((open) => !open)}
        >
          {navigationOpen ? <X size={16} strokeWidth={1.5} /> : <Menu size={16} strokeWidth={1.5} />}
          <span>{navigationOpen ? "Close" : "Menu"}</span>
        </button>
      </div>

      <div id="primary-navigation" className={`nav-content${navigationOpen ? " open" : ""}`}>
        {NAV_GROUPS.map((group) => (
          <div className="nav-group" role="group" aria-label={group.label} key={group.label}>
            <span className="nav-group-title">{group.label}</span>
            <div className="nav-links">
              {group.links.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className="nav-link"
                  onClick={() => setNavigationOpen(false)}
                >
                  <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        ))}

        <div className="nav-group" role="group" aria-label="Navigation">
          <div className="nav-links">
            <Link to="/" className="nav-link" onClick={() => setNavigationOpen(false)}>
              <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>Story overview</span>
            </Link>
            <span className="nav-meta">
              <Activity size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>Shadow mode</span>
            </span>
          </div>
        </div>
      </div>
    </nav>
  );
}
