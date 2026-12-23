import { Page } from "../components/ui/Page";

export function PlannedPage({ title, needs }: { title: string; needs: string }) {
  return <Page title={title} sub="Not implemented in the backend yet."><div className="state"><strong>Needs:</strong> {needs}. This page intentionally shows no numbers until that exists.</div></Page>;
}
