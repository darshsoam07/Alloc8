import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { Sidebar } from "./components/layout/Sidebar";
import { AiSpend } from "./pages/AiSpend";
import { Allocations } from "./pages/Allocations";
import { AnomaliesPage } from "./pages/AnomaliesPage";
import { LandingPage } from "./pages/LandingPage";
import { ModelAdvisor } from "./pages/ModelAdvisor";
import { Overview } from "./pages/Overview";
import { PlannedPage } from "./pages/PlannedPage";

function ConsoleShell() {
  return (
    <div className="app">
      <Sidebar />
      <div className="console-shell-body">
        <Outlet />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route element={<ConsoleShell />}>
        <Route path="/overview" element={<Overview />} />
        <Route path="/ai-spend" element={<AiSpend />} />
        <Route path="/allocations" element={<Allocations />} />
        <Route path="/model-advisor" element={<ModelAdvisor />} />
        <Route path="/anomalies" element={<AnomaliesPage />} />
        <Route
          path="/cloud-costs"
          element={
            <PlannedPage
              title="Cloud costs"
              needs="a billing-by-service/account endpoint with dates and trends (only daily and per-service totals exist today)"
            />
          }
        />
        <Route
          path="/budgets"
          element={
            <PlannedPage
              title="Budgets"
              needs="budget, threshold and forecast endpoints (not built)"
            />
          }
        />
        <Route
          path="/data-sources"
          element={
            <PlannedPage
              title="Data sources"
              needs="OTLP and billing ingestion with health/validation status (not built)"
            />
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
