import { MoreLinks } from "@/ui/shell/more-links";
import { requireShellSession } from "@/server/auth/shell-session";
import { ShellPlaceholder } from "@/ui/shell/placeholder";

export const metadata = { title: "Configuración · MY LIFE OS" };

export default async function ConfiguracionPage() {
  // El layout y la página se pintan en paralelo: la página también exige la sesión
  // para no adelantar su contenido en una respuesta que redirige a /login.
  await requireShellSession();
  return (
    <ShellPlaceholder title="Configuración">
      <MoreLinks />
    </ShellPlaceholder>
  );
}
