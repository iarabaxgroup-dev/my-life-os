import { listDesktopsWithWidgets } from "@/modules/desktops";
import { requireShellSession } from "@/server/auth/shell-session";
import { prisma } from "@/server/db";
import { DesktopWorkspace } from "@/ui/desktops";

export const metadata = { title: "Inicio · MY LIFE OS" };

export default async function InicioPage() {
  // El layout y la página se pintan en paralelo: la página también exige la sesión
  // para no adelantar su contenido en una respuesta que redirige a /login.
  const session = await requireShellSession();
  const data = await listDesktopsWithWidgets(prisma, { userId: session.userId });

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Inicio</h1>
      {data ? (
        <DesktopWorkspace
          initialDesktops={data.desktops}
          initialDesktopId={data.initialDesktopId}
        />
      ) : (
        <p className="text-sm text-muted">
          No tienes ningún escritorio activo todavía. Crea uno desde Escritorios para añadir
          widgets.
        </p>
      )}
    </div>
  );
}
