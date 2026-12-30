"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button, Input } from "@/ui/components";

type FieldErrors = Partial<Record<"currentPassword" | "newPassword", string>>;
type State =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "saved" }
  | { kind: "error"; message: string; fields: FieldErrors };

export function PasswordPanel() {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
  }, []);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    setState({ kind: "sending" });
    try {
      const res = await fetch("/api/v1/auth/password", {
        method: "POST",
        headers: { "content-type": "application/json", "x-requested-with": "myos" },
        body: JSON.stringify({
          currentPassword: form.get("currentPassword"),
          newPassword: form.get("newPassword"),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: { message: string; details?: { path: string[]; message: string }[] };
      };
      if (res.ok && json.ok) {
        formEl.reset();
        setState({ kind: "saved" });
        return;
      }
      const fields: FieldErrors = {};
      for (const d of json.error?.details ?? []) {
        const k = d.path[0];
        if (k === "currentPassword" && !fields.currentPassword) fields.currentPassword = d.message;
        else if (k === "newPassword" && !fields.newPassword) fields.newPassword = d.message;
      }
      setState({
        kind: "error",
        message: json.error?.message ?? "No se pudo cambiar la contraseña",
        fields,
      });
    } catch {
      setState({ kind: "error", message: "No se pudo conectar con el servidor", fields: {} });
    }
  }

  const fields = state.kind === "error" ? state.fields : {};
  return (
    <form
      className="flex flex-col gap-4"
      method="post"
      action="/configuracion"
      onSubmit={onSubmit}
      noValidate
      data-testid="password-change-form"
    >
      <p className="text-sm text-muted">
        Al cambiar la contraseña se cerrarán las demás sesiones y se renovará la sesión actual.
      </p>
      <Input
        label="Contraseña actual"
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        required
        error={fields.currentPassword}
      />
      <Input
        label="Nueva contraseña"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        maxLength={128}
        error={fields.newPassword}
      />
      <div>
        <Button type="submit" disabled={!ready || state.kind === "sending"}>
          {state.kind === "sending" ? "Actualizando…" : "Cambiar contraseña"}
        </Button>
      </div>
      {state.kind === "saved" && (
        <p role="status" className="text-sm text-muted">
          Contraseña actualizada. Se han cerrado las demás sesiones.
        </p>
      )}
      {state.kind === "error" && (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      )}
    </form>
  );
}
