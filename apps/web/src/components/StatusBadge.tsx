import type { ReactNode } from "react";
import { cn } from "../lib/utils";

export type BadgeTone =
  "neutral" | "emerald" | "ochre" | "vermilion" | "crimson";

interface StatusBadgeProps {
  tone?: BadgeTone;
  icon?: ReactNode;
  children: ReactNode;
  mono?: boolean;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral:
    "bg-[var(--surface-elevated)] border-[var(--outline)] text-[var(--muted-mineral)]",
  emerald: "cz-surface-tint-emerald text-[var(--surgical-emerald)]",
  ochre: "cz-surface-tint-ochre text-[var(--tactical-ochre)]",
  vermilion: "cz-surface-tint-vermilion text-[var(--signal-vermilion)]",
  crimson: "cz-surface-tint-crimson text-[var(--on-surface)]",
};

export function StatusBadge({
  tone = "neutral",
  icon,
  children,
  mono = false,
  className,
}: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs font-medium leading-none whitespace-nowrap",
        mono && "font-mono tabular-nums",
        TONE_CLASSES[tone],
        className,
      )}
    >
      {icon && (
        <span className="inline-flex shrink-0 items-center" aria-hidden="true">
          {icon}
        </span>
      )}
      <span>{children}</span>
    </span>
  );
}
