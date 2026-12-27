import { countUnusedRecoveryCodes } from "@/server/auth/recovery";
import { requireShellSession } from "@/server/auth/shell-session";
import { prisma } from "@/server/db";
import { loadPreferences } from "@/server/preferences/preferences";
import { Card } from "@/ui/components/card";
import { ThemeSwitcher } from "@/ui/components/theme-switcher";
import { MoreLinks } from "@/ui/shell/more-links";
import { RecoveryCodesPanel } from "./recovery-codes-panel";

export const metadata = { title: "Configuración · MY LIFE OS" };

export default async function ConfiguracionPage() {
  // El layout y la página se pintan en paralelo: la página también exige la sesión
  // para no adelantar su contenido en una respuesta que redirige a /login.
  const session = await requireShellSession();
  const [prefs, unusedRecoveryCodes] = await Promise.all([
    loadPreferences(prisma, { userId: session.userId }),
    countUnusedRecoveryCodes(prisma, session.userId),
  ]);
  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Configuración</h1>
        <p className="mt-2 text-muted">Ajustes personales de tu espacio.</p>
      </header>
      <Card>
        <h2 className="mb-4 text-lg font-semibold">Apariencia</h2>
        <ThemeSwitcher
          theme={prefs.theme}
          accent={prefs.accent}
          appearanceStyle={prefs.appearanceStyle}
          reducedTransparency={prefs.reducedTransparency}
        />
      </Card>
      <Card>
        <h2 className="mb-4 text-lg font-semibold">Códigos de recuperación</h2>
        <RecoveryCodesPanel initialUnusedCount={unusedRecoveryCodes} />
      </Card>
      <MoreLinks />
    </section>
  );
}
