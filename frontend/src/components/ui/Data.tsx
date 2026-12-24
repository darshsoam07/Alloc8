import type { ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";

export function Data<T>({ q, children }: { q: UseQueryResult<T>; children: (d: T) => ReactNode }) {
  if (q.isLoading) return <div className="skel" aria-busy="true" />;
  if (q.error) {
    return (
      <div className="state err" role="alert">
        <p>Unable to load this data. Check that the backend is running, then try again.</p>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            void q.refetch();
          }}
          disabled={q.isFetching}
        >
          {q.isFetching ? "Retrying" : "Retry"}
        </button>
      </div>
    );
  }
  return <>{q.data && Object.keys(q.data as object).length ? children(q.data) : <div className="state">No data returned.</div>}</>;
}
