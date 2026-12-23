import { Navigate, Route, Routes } from "react-router-dom";
import { Sidebar } from "./components/layout/Sidebar";
import { AiSpend } from "./pages/AiSpend";
import { Allocations } from "./pages/Allocations";
import { ModelAdvisor } from "./pages/ModelAdvisor";
import { Overview } from "./pages/Overview";
import { PlannedPage } from "./pages/PlannedPage";

export default function App() {
  return <div className="app"><Sidebar />
    <Routes><Route path="/" element={<Navigate to="/overview" replace />} />
      <Route path="/overview" element={<Overview />} /><Route path="/ai-spend" element={<AiSpend />} />
      <Route path="/allocations" element={<Allocations />} /><Route path="/model-advisor" element={<ModelAdvisor />} />
      <Route path="/cloud-costs" element={<PlannedPage title="Cloud costs" needs="a billing-by-service/account endpoint with dates and trends (only daily and per-service totals exist today)" />} />
      <Route path="/budgets" element={<PlannedPage title="Budgets" needs="budget, threshold and forecast endpoints (not built)" />} />
      <Route path="/anomalies" element={<PlannedPage title="Anomalies" needs="an endpoint exposing the detectors in app/detectors.py (they exist as code, not as API)" />} />
      <Route path="/data-sources" element={<PlannedPage title="Data sources" needs="OTLP and billing ingestion with health/validation status (not built)" />} />
      <Route path="*" element={<Navigate to="/overview" replace />} /></Routes></div>;
}
