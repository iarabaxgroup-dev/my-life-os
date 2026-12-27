import type { ReactNode } from "react";
import { LogoutButton } from "@/app/login/logout-button";
import { APP_NAME } from "@/core/app-info";
import { requireShellSession } from "@/server/auth/shell-session";
import { prisma } from "@/server/db";
import { activeSpaceName } from "@/server/spaces/active-space";
import { ShellNav } from "@/ui/shell/shell-nav";

// Cada respuesta lleva el nombre de la cuenta y el nonce de la CSP: nunca estática.
export const dynamic = "force-dynamic";

/**
 * App shell de F1-11 (D-037). Solo envuelve las rutas de `(app)`; `/login` y
 * `/register` quedan fuera. La sesión se comprueba con `readSession` antes de pintar
 * y el nombre del Space sale solo del `userId` de esa sesión, como texto.
 */
export default async function AppShellLayout({ children }: { children: ReactNode }) {
  const session = await requireShellSession();
  const spaceName = await activeSpaceName(prisma, session.userId);
  return (
    <div className="shell">
      <a href="#contenido" className="shell-skip">
        Saltar al contenido
      </a>
      <header className="shell-header glass-surface">
        <p className="shell-brand">{APP_NAME}</p>
        <p className="shell-space">
          <span className="sr-only">Espacio: </span>
          <span data-space-name="">{spaceName}</span>
        </p>
        <div className="shell-header-actions">
          <LogoutButton />
        </div>
      </header>
      <ShellNav />
      <main id="contenido" tabIndex={-1} className="shell-main">
        {children}
      </main>
    </div>
  );
}
