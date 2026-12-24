export function BrandMark({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="7" height="7" rx="1.2" stroke="var(--ink)" strokeWidth="1.5" />
      <rect x="11" y="2" width="7" height="7" rx="1.2" stroke="var(--accent)" strokeWidth="1.5" />
      <rect x="2" y="11" width="7" height="7" rx="1.2" stroke="var(--warn)" strokeWidth="1.5" />
      <rect x="11" y="11" width="7" height="7" rx="1.2" stroke="var(--muted-mono)" strokeWidth="1.5" />
    </svg>
  );
}
