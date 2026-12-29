"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, Input } from "@/ui/components";

type FieldErrors = Partial<Record<"email" | "recoveryCode" | "newPassword", string>>;
type State =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "done" }
  | { kind: "error"; message: string; fields: FieldErrors };

export function RecoverForm() {
  const [state, setState] = useState<State>({ kind: "idle" });
  // Mismo criterio que LoginForm: method="post" y action="/recuperar" en el HTML
  // evitan que un envío sin JS degrade a GET exponiendo el código o la contraseña en la URL.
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
      const res = await fetch("/api/v1/auth/recover", {
        method: "POST",
        headers: { "content-type": "application/json", "x-requested-with": "myos" },
        body: JSON.stringify({
          email: form.get("email"),
          recoveryCode: form.get("recoveryCode"),
          newPassword: form.get("newPassword"),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: { message: string; details?: { path: string[]; message: string }[] };
      };
      if (res.ok && json.ok) {
        formEl.reset();
        setState({ kind: "done" });
        return;
      }
      const fields: FieldErrors = {};
      for (const d of json.error?.details ?? []) {
        const k = d.path[0];
        if (k === "email" && !fields.email) fields.email = d.message;
        else if (k === "recoveryCode" && !fields.recoveryCode) fields.recoveryCode = d.message;
        else if (k === "newPassword" && !fields.newPassword) fields.newPassword = d.message;
      }
      setState({ kind: "error", message: json.error?.message ?? "Error", fields });
    } catch {
      setState({ kind: "error", message: "No se pudo conectar con el servidor", fields: {} });
    }
  }

  if (state.kind === "done") {
    return (
      <Card className="w-full max-w-md">
        <h1 className="text-2xl font-bold">Contraseña restablecida</h1>
        <p className="mt-2 text-sm text-muted" role="status">
          Tu contraseña se ha actualizado y se han cerrado todas las sesiones anteriores. Ya puedes
          entrar con tu nueva contraseña.
        </p>
        <div className="mt-6">
          <Link
            href="/login"
            className="inline-flex h-10 w-full items-center justify-center rounded-md bg-accent px-4 text-sm font-medium text-accent-fg hover:opacity-90"
          >
            Ir a iniciar sesión
          </Link>
        </div>
      </Card>
    );
  }

  const fields = state.kind === "error" ? state.fields : {};
  return (
    <Card className="w-full max-w-md">
      <h1 className="text-2xl font-bold">Recuperar acceso</h1>
      <p className="mt-1 text-sm text-muted">
        Introduce tu correo, uno de tus códigos de recuperación de un solo uso y una contraseña
        nueva.
      </p>
      <form
        className="mt-6 flex flex-col gap-4"
        method="post"
        action="/recuperar"
        onSubmit={onSubmit}
        noValidate
      >
        <Input
          label="Correo"
          name="email"
          type="email"
          autoComplete="username"
          required
          error={fields.email}
        />
        <Input
          label="Código de recuperación"
          name="recoveryCode"
          type="text"
          autoComplete="one-time-code"
          spellCheck={false}
          placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
          required
          error={fields.recoveryCode}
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
        {state.kind === "error" && (
          <p role="alert" className="text-sm text-danger">
            {state.message}
          </p>
        )}
        <Button type="submit" disabled={!ready || state.kind === "sending"}>
          {state.kind === "sending" ? "Restableciendo…" : "Restablecer contraseña"}
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-muted">
        <Link href="/login" className="underline hover:text-fg">
          Volver a iniciar sesión
        </Link>
      </p>
    </Card>
  );
}
