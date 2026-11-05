"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, Input } from "@/ui/components";

type State = { kind: "idle" } | { kind: "sending" } | { kind: "error"; message: string };

export function LoginForm() {
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<State>({ kind: "idle" });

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
      if (res.ok) {
        window.location.assign("/");
        return;
      }
      const json = (await res.json()) as { error?: { message?: string } };
      setState({
        kind: "error",
        message: json.error?.message ?? "No se pudo iniciar sesión",
      });
    } catch {
      setState({ kind: "error", message: "No se pudo conectar con el servidor" });
    }
  }

  return (
    <Card className="w-full max-w-md">
      <h1 className="text-2xl font-bold">Iniciar sesión</h1>
      <p className="mt-1 text-sm text-muted">Entra con el correo y la contraseña de tu cuenta.</p>
      <form className="mt-6 flex flex-col gap-4" onSubmit={onSubmit} noValidate>
        <Input label="Correo" name="email" type="email" autoComplete="username" required />
        <Input
          label="Contraseña"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
        />
        {state.kind === "error" && (
          <p role="alert" className="text-sm text-danger">
            {state.message}
          </p>
        )}
        <Button type="submit" disabled={!ready || state.kind === "sending"}>
          {state.kind === "sending" ? "Entrando…" : "Iniciar sesión"}
        </Button>
      </form>
    </Card>
  );
}
