import type { ReactNode } from "react";

export function Page({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return <main><h1>{title}</h1><p className="sub">{sub}</p>{children}</main>;
}
