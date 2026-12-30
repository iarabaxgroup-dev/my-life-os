"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { InvitationSummary } from "@/server/auth/invitations";
import { Button, Input } from "@/ui/components";

type FieldErrors = Partial<Record<"email" | "role", string>>;

type CreateState =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "error"; message: string; fields: FieldErrors }
  | { kind: "created"; token: string; email: string };

const STATUS_LABEL: Record<InvitationSummary["status"], string> = {
  pending: "Pendiente",
  accepted: "Aceptada",
  expired: "Caducada",
};

const ROLE_LABEL: Record<InvitationSummary["role"], string> = {
  admin: "Administrador",
  user: "Usuario",
};

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-ES", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function InvitationsPanel({
  initialInvitations,
}: {
  initialInvitations: InvitationSummary[];
}) {
  const [invitations, setInvitations] = useState<InvitationSummary[]>(initialInvitations);
  const [createState, setCreateState] = useState<CreateState>({ kind: "idle" });
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
  }, []);

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    setCreateState({ kind: "sending" });
    setCopied(false);
    setRevokeError(null);
    try {
      const res = await fetch("/api/v1/admin/invitations", {
        method: "POST",
        headers: { "content-type": "application/json", "x-requested-with": "myos" },
        body: JSON.stringify({
          email: form.get("email"),
          role: form.get("role"),
        }),
      });
      const json = (await res.json()) as {
        invitation?: InvitationSummary;
        token?: string;
        error?: { message: string; details?: { path: string[]; message: string }[] };
      };
      if (res.ok && json.invitation && typeof json.token === "string") {
        formEl.reset();
        setInvitations((prev) => [json.invitation!, ...prev]);
        setCreateState({
          kind: "created",
          token: json.token,
          email: json.invitation.email,
        });
        return;
      }
      const fields: FieldErrors = {};
      for (const d of json.error?.details ?? []) {
        const k = d.path[0];
        if (k === "email" && !fields.email) fields.email = d.message;
        else if (k === "role" && !fields.role) fields.role = d.message;
      }
      setCreateState({
        kind: "error",
        message: json.error?.message ?? "No se pudo crear la invitación",
        fields,
      });
    } catch {
      setCreateState({
        kind: "error",
        message: "No se pudo conectar con el servidor",
        fields: {},
      });
    }
  }

  async function onRevoke(id: string) {
    setRevokingId(id);
    setRevokeError(null);
    try {
      const res = await fetch(`/api/v1/admin/invitations/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { "content-type": "application/json", "x-requested-with": "myos" },
      });
      if (res.ok) {
        setInvitations((prev) => prev.filter((inv) => inv.id !== id));
        return;
      }
      const json = (await res.json()) as { error?: { message: string } };
      setRevokeError(json.error?.message ?? "No se pudo revocar la invitación");
    } catch {
      setRevokeError("No se pudo conectar con el servidor");
    } finally {
      setRevokingId(null);
    }
  }

  async function copyToken(token: string) {
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const fields = createState.kind === "error" ? createState.fields : {};

  return (
    <div className="flex flex-col gap-4" data-testid="invitations-panel">
      <p className="text-sm text-muted">
        Invita a nuevas personas a crear su cuenta. El código se muestra una sola vez y caduca a los
        7 días.
      </p>

      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        method="post"
        action="/configuracion"
        onSubmit={onCreate}
        noValidate
      >
        <div className="flex-1">
          <Input
            label="Correo del invitado"
            name="email"
            type="email"
            autoComplete="off"
            required
            error={fields.email}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="invitation-role" className="text-sm font-medium text-fg">
            Rol
          </label>
          <select
            id="invitation-role"
            name="role"
            defaultValue="user"
            className="min-h-10 rounded-lg border border-border bg-surface px-3 text-sm text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <option value="user">Usuario</option>
            <option value="admin">Administrador</option>
          </select>
          {fields.role && (
            <p role="alert" className="text-xs text-danger">
              {fields.role}
            </p>
          )}
        </div>
        <Button type="submit" disabled={!ready || createState.kind === "sending"}>
          {createState.kind === "sending" ? "Creando…" : "Crear invitación"}
        </Button>
      </form>

      {createState.kind === "error" && (
        <p role="alert" className="text-sm text-danger">
          {createState.message}
        </p>
      )}

      {createState.kind === "created" && (
        <div
          className="rounded-md border border-border bg-surface-muted p-4"
          role="region"
          aria-label="Código de invitación generado"
        >
          <p className="text-sm font-medium" role="status">
            Invitación creada para {createState.email}. Comparte este código por un canal seguro: no
            volverá a mostrarse al salir de esta página.
          </p>
          <p
            className="mt-2 break-all rounded border border-border bg-surface px-3 py-2 font-mono text-sm select-all"
            data-testid="invitation-token-output"
          >
            {createState.token}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button type="button" variant="secondary" onClick={() => copyToken(createState.token)}>
              {copied ? "Copiado" : "Copiar código"}
            </Button>
            <span className="text-xs text-muted">
              La persona invitada puede aceptarla en /register.
            </span>
          </div>
        </div>
      )}

      {revokeError && (
        <p role="alert" className="text-sm text-danger">
          {revokeError}
        </p>
      )}

      {invitations.length === 0 ? (
        <p className="text-sm text-muted">No hay invitaciones registradas.</p>
      ) : (
        <ul
          className="divide-y divide-border rounded-md border border-border"
          data-testid="invitations-list"
        >
          {invitations.map((inv) => (
            <li
              key={inv.id}
              className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-fg">{inv.email}</p>
                <p className="text-xs text-muted">
                  {ROLE_LABEL[inv.role]} · {STATUS_LABEL[inv.status]} · Caduca:{" "}
                  {formatDate(inv.expiresAt)}
                </p>
              </div>
              {inv.acceptedAt === null && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!ready || revokingId === inv.id}
                  onClick={() => onRevoke(inv.id)}
                >
                  {revokingId === inv.id ? "Revocando…" : "Revocar"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
