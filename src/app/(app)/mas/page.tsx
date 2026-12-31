import { MoreLinks } from "@/ui/shell/more-links";
import { requireShellSession } from "@/server/auth/shell-session";
import { ShellPlaceholder } from "@/ui/shell/placeholder";

export const metadata = { title: "Más · MY LIFE OS" };

/** Más es solo esta página (D-037): enlaza a Favoritos, Configuración y módulos secundarios. */
export default async function MasPage() {
  // El layout y la página se pintan en paralelo: la página también exige la sesión
  // para no adelantar su contenido en una respuesta que redirige a /login.
  await requireShellSession();
  return (
    <ShellPlaceholder title="Más" text="Próximamente. Aquí estarán el resto de secciones.">
      <MoreLinks />
    </ShellPlaceholder>
  );
}
