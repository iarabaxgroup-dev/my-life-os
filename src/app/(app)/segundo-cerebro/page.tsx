import { requireShellSession } from "@/server/auth/shell-session";
import { ShellPlaceholder } from "@/ui/shell/placeholder";

export const metadata = { title: "Segundo cerebro · MY LIFE OS" };

export default async function SegundoCerebroPage() {
  // El layout y la página se pintan en paralelo: la página también exige la sesión
  // para no adelantar su contenido en una respuesta que redirige a /login.
  await requireShellSession();
  return <ShellPlaceholder title="Segundo cerebro" />;
}
