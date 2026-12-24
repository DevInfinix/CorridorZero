import { X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import type { FormEvent } from "react";
import { useOperationalStore } from "../lib/operational-store";
import type { SessionRole } from "../lib/operational-types";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated?: () => void;
}

const ROLE_OPTIONS: ReadonlyArray<{
  value: SessionRole;
  label: string;
  hint: string;
  defaultUnit: string;
}> = [
  {
    value: "PARAMEDIC",
    label: "Paramedic",
    hint: "Live routing & soft-lock requests",
    defaultUnit: "AMB-MH01-108",
  },
  {
    value: "ER_COORDINATOR",
    label: "ER Coordinator",
    hint: "Inbound alerts & bay readiness",
    defaultUnit: "KEM-ER-DESK",
  },
  {
    value: "DISPATCH_OPERATOR",
    label: "Dispatch Operator",
    hint: "Corridor oversight & overrides",
    defaultUnit: "MUM-108-CTRL",
  },
];

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const titleId = useId();
  const nameId = useId();
  const unitId = useId();
  const session = useOperationalStore((s) => s.session);
  const signIn = useOperationalStore((s) => s.signIn);
  const signOut = useOperationalStore((s) => s.signOut);

  const [role, setRole] = useState<SessionRole>(session?.role ?? "PARAMEDIC");
  const [displayName, setDisplayName] = useState(
    session?.displayName ?? "Dr. A. Deshmukh",
  );
  const [unit, setUnit] = useState(session?.unitId ?? "AMB-MH01-108");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  function handleRoleSelect(next: SessionRole) {
    setRole(next);
    const meta = ROLE_OPTIONS.find((item) => item.value === next);
    if (meta && !session) {
      setUnit(meta.defaultUnit);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = signIn({ role, displayName, unitId: unit });
    if (!result.ok) {
      setError(result.error ?? "Unable to start preview session.");
      return;
    }
    setError(null);
    onClose();
    onAuthenticated?.();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="liquid-glass w-full max-w-md rounded-3xl p-5 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.09em] text-muted-mineral">
              Preview Auth · Role-based API lands in M2
            </p>
            <h2
              id={titleId}
              className="mt-1 text-lg font-medium tracking-tight text-on-surface"
            >
              {session ? "Active Preview Session" : "Sign In to Operations"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in dialog"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-on-surface transition-colors hover:bg-white/[0.12]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <fieldset className="flex flex-col gap-1.5">
            <legend className="font-mono text-[10px] uppercase tracking-[0.09em] text-muted-mineral">
              Operational Role
            </legend>
            {ROLE_OPTIONS.map((option) => {
              const selected = role === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => handleRoleSelect(option.value)}
                  aria-pressed={selected}
                  className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-[10px] border px-3 py-2 text-left transition-colors ${
                    selected
                      ? "border-surgical-emerald/50 bg-surgical-emerald/12 text-on-surface"
                      : "border-white/[0.07] bg-surface-container text-muted-mineral hover:bg-surface-elevated hover:text-on-surface"
                  }`}
                >
                  <span className="flex flex-col">
                    <span className="text-[13px] font-medium text-on-surface">
                      {option.label}
                    </span>
                    <span className="text-[11px] text-muted-mineral">
                      {option.hint}
                    </span>
                  </span>
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      selected ? "bg-surgical-emerald" : "bg-recessed-slate"
                    }`}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </fieldset>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label htmlFor={nameId} className="flex flex-col gap-1">
              <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-muted-mineral">
                Display Name
              </span>
              <input
                id={nameId}
                type="text"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                required
                className="min-h-11 rounded-[10px] border border-outline bg-surface-container px-3 text-[13px] text-on-surface placeholder:text-recessed-slate focus-visible:border-surgical-emerald"
              />
            </label>
            <label htmlFor={unitId} className="flex flex-col gap-1">
              <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-muted-mineral">
                Unit / Desk
              </span>
              <input
                id={unitId}
                type="text"
                value={unit}
                onChange={(event) => setUnit(event.target.value)}
                className="min-h-11 rounded-[10px] border border-outline bg-surface-container px-3 font-mono text-[12px] text-on-surface placeholder:text-recessed-slate focus-visible:border-surgical-emerald"
              />
            </label>
          </div>

          {error ? (
            <p
              role="alert"
              className="rounded-[10px] border border-arterial-crimson/40 bg-arterial-crimson/12 px-3 py-2 text-[12px] text-on-surface"
            >
              {error}
            </p>
          ) : null}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              className="liquid-cta flex min-h-11 flex-1 items-center justify-center rounded-full px-4 text-[13px] font-semibold"
            >
              {session ? "Update Session" : "Enter Operations Preview"}
            </button>
            {session ? (
              <button
                type="button"
                onClick={() => {
                  signOut();
                  onClose();
                }}
                className="flex min-h-11 items-center justify-center rounded-full border border-arterial-crimson/40 bg-arterial-crimson/12 px-4 text-[12px] font-medium text-on-surface transition-colors hover:bg-arterial-crimson/20"
              >
                Sign Out
              </button>
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}
