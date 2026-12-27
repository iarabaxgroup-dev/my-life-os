"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { POST_LOGIN_PATH } from "@/server/auth/route-policy";
import { Button, Card, Input } from "@/ui/components";

type FieldErrors = Partial<Record<"email" | "password", string>>;
type State =
  { kind: "idle" } | { kind: "sending" } | { kind: "error"; message: string; fields: FieldErrors };

export function LoginForm() {
  const [state, setState] = useState<State>({ kind: "idle" });
  // El botón espera al manejador para que el click use fetch. No basta:
  // HTMLFormElement.submit() no dispara el evento y, sin method, el navegador
  // hace GET. method y action van en el HTML para que ese envío sea POST a
  // esta página, sin query, también antes de hidratar y con JS apagado.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
  }, []);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setState({ kind: "sending" });
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", "x-requested-with": "myos" },
        body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
      });
      const json = (await res.json()) as {
        user?: { displayName: string };
        error?: { message: string; details?: { path: string[]; message: string }[] };
      };
      if (res.ok && json.user) {
        // Destino fijo (D-037, requisito 4 de CR): sin `next` ni `returnTo`.
        window.location.assign(POST_LOGIN_PATH);
        return;
      }
      const fields: FieldErrors = {};
      for (const d of json.error?.details ?? []) {
        const k = d.path[0];
        if (k === "email" && !fields.email) fields.email = d.message;
        else if (k === "password" && !fields.password) fields.password = d.message;
      }
      setState({ kind: "error", message: json.error?.message ?? "Error", fields });
    } catch {
      setState({ kind: "error", message: "No se pudo conectar con el servidor", fields: {} });
    }
  }

  const fields = state.kind === "error" ? state.fields : {};
  return (
    <Card className="w-full max-w-md">
      <h1 className="text-2xl font-bold">Iniciar sesión</h1>
      <p className="mt-1 text-sm text-muted">Usa el correo y la contraseña de tu cuenta.</p>
      <form
        className="mt-6 flex flex-col gap-4"
        method="post"
        action="/login"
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
          label="Contraseña"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          minLength={12}
          maxLength={128}
          error={fields.password}
        />
        {state.kind === "error" && (
          <p role="alert" className="text-sm text-danger">
            {state.message}
          </p>
        )}
        <Button type="submit" disabled={!ready || state.kind === "sending"}>
          {state.kind === "sending" ? "Entrando…" : "Entrar"}
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-muted">
        <Link href="/recuperar" className="underline hover:text-fg">
          ¿Has olvidado tu contraseña? Recuperar acceso
        </Link>
      </p>
    </Card>
  );
}
