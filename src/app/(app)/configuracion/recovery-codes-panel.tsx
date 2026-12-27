"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button, Input } from "@/ui/components";

type State =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "error"; message: string; passwordError?: string }
  | { kind: "generated"; codes: string[] };

export function RecoveryCodesPanel({ initialUnusedCount }: { initialUnusedCount: number }) {
  const [unusedCount, setUnusedCount] = useState(initialUnusedCount);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [copied, setCopied] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
  }, []);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    setState({ kind: "sending" });
    setCopied(false);
    try {
      const res = await fetch("/api/v1/auth/recovery-codes", {
        method: "POST",
        headers: { "content-type": "application/json", "x-requested-with": "myos" },
        body: JSON.stringify({ currentPassword: form.get("currentPassword") }),
      });
      const json = (await res.json()) as {
        codes?: string[];
        count?: number;
        error?: { message: string; details?: { path: string[]; message: string }[] };
      };
      if (res.ok && Array.isArray(json.codes)) {
        formEl.reset();
        setUnusedCount(json.count ?? json.codes.length);
        setState({ kind: "generated", codes: json.codes });
        return;
      }
      const passwordError = json.error?.details?.find(
        (d) => d.path[0] === "currentPassword",
      )?.message;
      setState({
        kind: "error",
        message: json.error?.message ?? "No se pudieron generar los códigos",
        passwordError,
      });
    } catch {
      setState({ kind: "error", message: "No se pudo conectar con el servidor" });
    }
  }

  async function copyCodes(codes: string[]) {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const passwordError = state.kind === "error" ? state.passwordError : undefined;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        {unusedCount > 0
          ? `Tienes ${unusedCount} códigos de recuperación sin usar. Generar nuevos códigos invalidará los anteriores.`
          : "Todavía no tienes códigos de recuperación activos. Genera un lote de 10 códigos de un solo uso para recuperar tu cuenta sin correo externo."}
      </p>

      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        method="post"
        action="/configuracion"
        onSubmit={onSubmit}
        noValidate
      >
        <div className="flex-1">
          <Input
            label="Contraseña actual"
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
            error={passwordError}
          />
        </div>
        <Button type="submit" disabled={!ready || state.kind === "sending"}>
          {state.kind === "sending"
            ? "Generando…"
            : unusedCount > 0
              ? "Regenerar códigos"
              : "Generar códigos"}
        </Button>
      </form>

      {state.kind === "error" && (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      )}

      {state.kind === "generated" && (
        <div
          className="rounded-md border border-border bg-surface-muted p-4"
          role="region"
          aria-label="Códigos de recuperación"
        >
          <p className="text-sm font-medium" role="status">
            Guarda estos 10 códigos ahora en un lugar seguro. No volverán a mostrarse al salir de
            esta página.
          </p>
          <ul
            className="mt-3 grid grid-cols-1 gap-2 font-mono text-sm sm:grid-cols-2"
            data-testid="recovery-codes-list"
          >
            {state.codes.map((code) => (
              <li
                key={code}
                className="rounded border border-border bg-surface px-3 py-1.5 text-center select-all"
              >
                {code}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-center gap-3">
            <Button type="button" variant="secondary" onClick={() => copyCodes(state.codes)}>
              {copied ? "Copiados" : "Copiar códigos"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
