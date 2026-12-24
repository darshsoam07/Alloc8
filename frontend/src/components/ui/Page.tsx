import type { ReactNode } from "react";

export function Page({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <main className="console-main">
      <h1 className="console-title">{title}</h1>
      <p className="sub">{sub}</p>
      {children}
    </main>
  );
}
