interface BrandMarkProps {
  className?: string;
}

export function BrandMark({ className = "h-7 w-7" }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="28"
        height="28"
        rx="7"
        fill="var(--surface-elevated)"
        stroke="var(--outline)"
        strokeWidth="1.5"
      />
      <path
        d="M8 21.5L13.5 16H18.5L24 10.5"
        stroke="var(--surgical-emerald)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="8" cy="21.5" r="2.2" fill="var(--on-surface)" />
      <circle cx="24" cy="10.5" r="2.4" fill="var(--signal-vermilion)" />
    </svg>
  );
}
