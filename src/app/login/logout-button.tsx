"use client";

import { useState } from "react";
import { Button } from "@/ui/components";

/** Cierra la sesión de esta cookie y vuelve a /login. No envía la contraseña. */
export function LogoutButton() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function onClick() {
    setPending(true);
    setMessage(null);
    try {
      const res = await fetch("/api/v1/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", "x-requested-with": "myos" },
        body: "{}",
      });
      if (res.status === 204 || res.ok) {
        window.location.assign("/login");
        return;
      }
      setMessage("No se ha podido cerrar la sesión");
      setPending(false);
    } catch {
      setMessage("No se pudo conectar con el servidor");
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button type="button" variant="secondary" onClick={onClick} disabled={pending}>
        {pending ? "Cerrando…" : "Cerrar sesión"}
      </Button>
      {message && (
        <p role="alert" className="text-sm text-danger">
          {message}
        </p>
      )}
    </div>
  );
}
