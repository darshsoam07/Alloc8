import { Info } from "lucide-react";

export const Demo = () => (
  <div className="banner">
    <Info size={16} strokeWidth={1.5} className="text-warn-ink shrink-0" aria-hidden="true" />
    <span>
      Synthetic demo data from the backend generator (seed 42). Not real financial information.
    </span>
  </div>
);
