"use client";

import { useEffect, useState, type FormEvent } from "react";
import { LogoutButton } from "@/app/login/logout-button";
import { POST_LOGIN_PATH } from "@/server/auth/route-policy";
import { Button, Card, Input } from "@/ui/components";

type FieldErrors = Partial<
  Record<"email" | "password" | "displayName" | "invitationToken", string>
>;
type State =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "done"; displayName: string }
  | { kind: "error"; message: string; fields: FieldErrors };

/**
 * F1-09: mantiene intacto el estado inicial "Registro cerrado" (QA-28-6) cuando ya hay
 * usuarios, y permite desplegar el formulario POST para aceptar una invitación sin
 * pasar nunca el token por query string.
 */
export function InvitationRegisterCard() {
  const [showForm, setShowForm] = useState(false);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
    if (window.location.hash === "#invitacion") {
      setShowForm(true);
    }
  }, []);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setState({ kind: "sending" });
    try {
      const res = await fetch("/api/v1/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json", "x-requested-with": "myos" },
        body: JSON.stringify({
          email: form.get("email"),
          password: form.get("password"),
          displayName: form.get("displayName"),
          invitationToken: form.get("invitationToken"),
        }),
      });
      const json = (await res.json()) as {
        user?: { displayName: string };
        error?: { message: string; details?: { path: string[]; message: string }[] };
      };
      if (res.ok && json.user) {
        setState({ kind: "done", displayName: json.user.displayName });
        return;
      }
      const fields: FieldErrors = {};
      for (const d of json.error?.details ?? []) {
        const k = d.path[0];
        if (k === "email" && !fields.email) fields.email = d.message;
        else if (k === "password" && !fields.password) fields.password = d.message;
        else if (k === "displayName" && !fields.displayName) fields.displayName = d.message;
        else if (k === "invitationToken" && !fields.invitationToken) {
          fields.invitationToken = d.message;
        }
      }
      setState({ kind: "error", message: json.error?.message ?? "Error", fields });
    } catch {
      setState({ kind: "error", message: "No se pudo conectar con el servidor", fields: {} });
    }
  }

  if (state.kind === "done") {
    return (
      <Card className="w-full max-w-md" role="status">
        <h1 className="text-2xl font-bold">Cuenta creada</h1>
        <p className="mt-2 text-muted">
          Hola, {state.displayName}. Tu cuenta y tu espacio personal están listos, y ya has iniciado
          sesión en este navegador.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <a
            href={POST_LOGIN_PATH}
            className="inline-flex min-h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-on-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Ir a Inicio
          </a>
          <LogoutButton />
        </div>
      </Card>
    );
  }

  if (!showForm) {
    return (
      <Card className="w-full max-w-md">
        <h1 className="text-2xl font-bold">Registro cerrado</h1>
        <p className="mt-2 text-muted">El registro está cerrado. Necesitas una invitación.</p>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <a
            href="/login"
            className="inline-flex min-h-10 items-center text-sm font-medium text-accent"
          >
            Iniciar sesión
          </a>
          <Button
            type="button"
            variant="secondary"
            disabled={!ready}
            onClick={() => setShowForm(true)}
          >
            Tengo un código de invitación
          </Button>
        </div>
      </Card>
    );
  }

  const fields = state.kind === "error" ? state.fields : {};
  return (
    <Card className="w-full max-w-md">
      <h1 className="text-2xl font-bold">Aceptar invitación</h1>
      <p className="mt-1 text-sm text-muted">
        Introduce el correo al que te invitaron y el código de invitación de un solo uso.
      </p>
      <form
        className="mt-6 flex flex-col gap-4"
        method="post"
        action="/register"
        onSubmit={onSubmit}
        noValidate
      >
        <Input
          label="Nombre"
          name="displayName"
          autoComplete="name"
          required
          maxLength={80}
          error={fields.displayName}
        />
        <Input
          label="Correo"
          name="email"
          type="email"
          autoComplete="email"
          required
          error={fields.email}
        />
        <Input
          label="Contraseña"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={12}
          maxLength={128}
          hint="Mínimo 12 caracteres"
          error={fields.password}
        />
        <Input
          label="Código de invitación"
          name="invitationToken"
          type="password"
          autoComplete="off"
          spellCheck={false}
          required
          maxLength={512}
          error={fields.invitationToken}
        />
        {state.kind === "error" && (
          <p role="alert" className="text-sm text-danger">
            {state.message}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={!ready || state.kind === "sending"}>
            {state.kind === "sending" ? "Creando…" : "Crear cuenta"}
          </Button>
          <a
            href="/login"
            className="inline-flex min-h-10 items-center text-sm font-medium text-accent"
          >
            Iniciar sesión
          </a>
        </div>
      </form>
    </Card>
  );
}
