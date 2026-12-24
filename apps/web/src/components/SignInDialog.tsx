import { Ambulance, Building2, RadioTower, ShieldAlert, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { SessionRole } from "../lib/operational-types";
import { useOperationalStore } from "../lib/operational-store";
import { cn } from "../lib/utils";
import { StatusBadge } from "./StatusBadge";

interface SignInDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: (role: SessionRole) => void;
}

const ROLE_OPTIONS: ReadonlyArray<{
  role: SessionRole;
  label: string;
  description: string;
  defaultName: string;
  defaultUnit: string;
  icon: ReactNode;
}> = [
  {
    role: "PARAMEDIC",
    label: "Paramedic",
    description:
      "Route view, flood detours, 1-tap override, and bed soft-locks",
    defaultName: "Dr. A. Kulkarni",
    defaultUnit: "AMB-MH01-108",
    icon: <Ambulance className="h-5 w-5" />,
  },
  {
    role: "ER_COORDINATOR",
    label: "ER Coordinator",
    description: "Inbound pre-alerts, bay checklist, and lock confirmation",
    defaultName: "S. Deshmukh",
    defaultUnit: "KEM-ER-BAY1",
    icon: <Building2 className="h-5 w-5" />,
  },
  {
    role: "DISPATCH_OPERATOR",
    label: "Dispatch Operator",
    description:
      "Corridor oversight, readiness rankings, and transfer handoffs",
    defaultName: "R. Nair",
    defaultUnit: "DISP-MUM-CENTRAL",
    icon: <RadioTower className="h-5 w-5" />,
  },
];

function focusIfPossible(element: Element | null): void {
  if (element === null) {
    return;
  }
  const candidate = element.ownerDocument.defaultView?.HTMLElement;
  if (
    candidate &&
    element.matches(":is(button,a,input,select,textarea,[tabindex])")
  ) {
    const id = element.id;
    if (id) {
      element.ownerDocument.getElementById(id)?.focus();
      return;
    }
    const target = [
      ...element.ownerDocument.querySelectorAll<HTMLElement>(
        ":is(button,a,input,select,textarea,[tabindex])",
      ),
    ].find((node) => node === element);
    target?.focus();
  }
}

export function SignInDialog({ open, onClose, onSuccess }: SignInDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const nameInputId = useId();
  const unitInputId = useId();
  const signIn = useOperationalStore((s) => s.signIn);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<Element | null>(null);

  const [selectedRole, setSelectedRole] = useState<SessionRole>("PARAMEDIC");
  const [displayName, setDisplayName] = useState("Dr. A. Kulkarni");
  const [unitId, setUnitId] = useState("AMB-MH01-108");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    previousFocusRef.current = document.activeElement;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === "Tab" && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) {
          return;
        }
        const first = focusable.item(0);
        const last = focusable.item(focusable.length - 1);
        if (!first || !last) {
          return;
        }
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      focusIfPossible(previousFocusRef.current);
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const handleRoleSelect = (role: SessionRole) => {
    setSelectedRole(role);
    const preset = ROLE_OPTIONS.find((opt) => opt.role === role);
    if (preset) {
      setDisplayName(preset.defaultName);
      setUnitId(preset.defaultUnit);
    }
    setError(null);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = signIn({
      role: selectedRole,
      displayName,
      unitId,
    });
    if (!result.ok) {
      setError(result.error ?? "Could not start preview session.");
      return;
    }
    setError(null);
    onClose();
    onSuccess?.(selectedRole);
  };

  return (
    <div
      className="cz-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="max-h-[calc(100vh-2rem)] w-full max-w-lg overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--outline)] bg-[var(--surface-container)] p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <StatusBadge
              tone="ochre"
              icon={<ShieldAlert className="h-3.5 w-3.5" />}
            >
              Preview auth (live RBAC arrives in M2)
            </StatusBadge>
            <h2
              id={titleId}
              className="mt-3 text-xl font-semibold tracking-tight text-[var(--on-surface)]"
            >
              Sign in to Operations
            </h2>
            <p
              id={descriptionId}
              className="mt-1.5 text-sm leading-relaxed text-[var(--muted-mineral)]"
            >
              Choose a clinical role to open the shared workspace in preview
              mode. No credentials are transmitted to a live server yet.
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close sign-in dialog"
            className="cz-press inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface-elevated)] text-[var(--muted-mineral)] hover:text-[var(--on-surface)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          <fieldset className="space-y-2.5">
            <legend className="text-sm font-medium text-[var(--on-surface)]">
              Operational role
            </legend>
            {ROLE_OPTIONS.map((option) => {
              const active = selectedRole === option.role;
              return (
                <button
                  key={option.role}
                  type="button"
                  onClick={() => handleRoleSelect(option.role)}
                  aria-pressed={active}
                  className={cn(
                    "cz-press flex w-full min-h-[56px] items-start gap-3 rounded-[var(--radius-md)] border px-3.5 py-3 text-left",
                    active
                      ? "border-[var(--surgical-emerald)] bg-[var(--surface-elevated)] text-[var(--on-surface)]"
                      : "border-[var(--outline)] bg-[var(--surface)] text-[var(--muted-mineral)] hover:border-[var(--recessed-slate)] hover:text-[var(--on-surface)]",
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 inline-flex shrink-0 items-center",
                      active
                        ? "text-[var(--surgical-emerald)]"
                        : "text-[var(--muted-mineral)]",
                    )}
                    aria-hidden="true"
                  >
                    {option.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-[var(--on-surface)]">
                      {option.label}
                    </span>
                    <span className="mt-0.5 block text-xs text-[var(--muted-mineral)]">
                      {option.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor={nameInputId}
                className="block text-sm font-medium text-[var(--on-surface)]"
              >
                Display name
              </label>
              <input
                id={nameInputId}
                type="text"
                value={displayName}
                onChange={(event) => {
                  setDisplayName(event.target.value);
                  if (error) {
                    setError(null);
                  }
                }}
                autoComplete="name"
                required
                className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] px-3 text-sm text-[var(--on-surface)] placeholder:text-[var(--muted-mineral)]"
              />
            </div>

            <div>
              <label
                htmlFor={unitInputId}
                className="block text-sm font-medium text-[var(--on-surface)]"
              >
                Unit or station ID
              </label>
              <input
                id={unitInputId}
                type="text"
                value={unitId}
                onChange={(event) => setUnitId(event.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] px-3 font-mono text-sm text-[var(--on-surface)] placeholder:text-[var(--muted-mineral)]"
              />
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="cz-surface-tint-crimson rounded-[var(--radius-sm)] border px-3 py-2 text-sm text-[var(--on-surface)]"
            >
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="cz-press inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--on-surface)] hover:bg-[var(--surface-elevated)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="cz-press inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-sm)] bg-[var(--signal-vermilion)] px-5 text-sm font-semibold text-[var(--surface)] hover:opacity-92"
            >
              Enter preview session
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
