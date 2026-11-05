"use client";

import { useEffect, useState } from "react";
import { Button } from "@/ui/components";

/**
 * Cierra la sesión en el servidor y vuelve a pintar el inicio sin cookie.
 * Empieza desactivado hasta hidratar: un clic anterior no haría nada.
 */
export function LogoutButton() {
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setReady(true);
  }, []);

  async function onClick() {
    setPending(true);
    try {
      await fetch("/api/v1/auth/logout", {
        method: "POST",
        headers: { "content-type": "application/json", "x-requested-with": "myos" },
        body: "{}",
      });
    } finally {
      window.location.assign("/");
    }
  }

  return (
    <Button type="button" variant="secondary" onClick={onClick} disabled={!ready || pending}>
      {pending ? "Cerrando…" : "Cerrar sesión"}
    </Button>
  );
}
