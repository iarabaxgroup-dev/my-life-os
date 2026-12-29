"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button, Input } from "@/ui/components";

type State =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "saved" }
  | { kind: "error"; message: string; displayNameError?: string };

export function ProfilePanel({
  email,
  initialDisplayName,
}: {
  email: string;
  initialDisplayName: string;
}) {
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
  }, []);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState({ kind: "sending" });
    try {
      const res = await fetch("/api/v1/auth/me", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-requested-with": "myos" },
        body: JSON.stringify({ displayName }),
      });
      const json = (await res.json()) as {
        user?: { displayName: string };
        error?: { message: string; details?: { path: string[]; message: string }[] };
      };
      if (res.ok && json.user) {
        setDisplayName(json.user.displayName);
        setState({ kind: "saved" });
        return;
      }
      const displayNameError = json.error?.details?.find(
        (d) => d.path[0] === "displayName",
      )?.message;
      setState({
        kind: "error",
        message: json.error?.message ?? "No se pudo actualizar el perfil",
        displayNameError,
      });
    } catch {
      setState({ kind: "error", message: "No se pudo conectar con el servidor" });
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      method="post"
      action="/configuracion"
      onSubmit={onSubmit}
      noValidate
    >
      <p className="text-sm text-muted">
        Correo de la cuenta: <span className="font-medium text-fg">{email}</span>
      </p>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Input
            label="Nombre visible"
            name="displayName"
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={80}
            required
            error={state.kind === "error" ? state.displayNameError : undefined}
          />
        </div>
        <Button type="submit" disabled={!ready || state.kind === "sending"}>
          {state.kind === "sending" ? "Guardando…" : "Guardar nombre"}
        </Button>
      </div>
      {state.kind === "saved" && (
        <p role="status" className="text-sm text-muted">
          Perfil actualizado.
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
