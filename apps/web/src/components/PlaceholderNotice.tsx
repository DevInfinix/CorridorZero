import type { ReactNode } from "react";
import { StatusBadge } from "./StatusBadge";

interface ShellHeaderProps {
  title: string;
  description: string;
  milestoneLabel: string;
  actions?: ReactNode;
}

export function ShellHeader({
  title,
  description,
  milestoneLabel,
  actions,
}: ShellHeaderProps) {
  return (
    <section className="flex flex-col gap-4 border-b border-[var(--outline)] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 max-w-2xl">
        <StatusBadge tone="neutral">{milestoneLabel}</StatusBadge>
        <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-[var(--on-surface)] sm:text-3xl">
          {title}
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted-mineral)]">
          {description}
        </p>
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>
      )}
    </section>
  );
}
