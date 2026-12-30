import { listNotificationPreferences, listNotifications } from "@/modules/notifications";
import { getProfile, listActiveSessions } from "@/server/auth/account";
import { listInvitations } from "@/server/auth/invitations";
import { countUnusedRecoveryCodes } from "@/server/auth/recovery";
import { requireShellSession } from "@/server/auth/shell-session";
import { prisma } from "@/server/db";
import { Card } from "@/ui/components/card";
import { ThemeSwitcher } from "@/ui/components/theme-switcher";
import { MoreLinks } from "@/ui/shell/more-links";
import { InvitationsPanel } from "./invitations-panel";
import { NotificationsPanel } from "./notifications-panel";
import { PasswordPanel } from "./password-panel";
import { ProfilePanel } from "./profile-panel";
import { RecoveryCodesPanel } from "./recovery-codes-panel";
import { SessionsPanel } from "./sessions-panel";

export const metadata = { title: "Configuración · MY LIFE OS" };

export default async function ConfiguracionPage() {
  // El layout y la página se pintan en paralelo: la página también exige la sesión
  // para no adelantar su contenido en una respuesta que redirige a /login.
  const session = await requireShellSession();
  const isAdmin = session.instanceRole === "admin";
  const [
    profile,
    activeSessions,
    unusedRecoveryCodes,
    invitations,
    notificationInbox,
    notificationPreferences,
  ] = await Promise.all([
    getProfile(prisma, session.userId),
    listActiveSessions(prisma, session.userId, session.sessionId),
    countUnusedRecoveryCodes(prisma, session.userId),
    // F1-09: nunca consultar ni serializar invitaciones en SSR para cuentas no admin.
    isAdmin ? listInvitations(prisma) : Promise.resolve(null),
    listNotifications(prisma, session.userId),
    listNotificationPreferences(prisma, session.userId),
  ]);
  const prefs = profile.preferences;
  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Configuración</h1>
        <p className="mt-2 text-muted">Ajustes personales de tu espacio.</p>
      </header>
      <Card>
        <h2 className="mb-4 text-lg font-semibold">Notificaciones</h2>
        <NotificationsPanel
          initialInbox={notificationInbox}
          initialPreferences={notificationPreferences}
        />
      </Card>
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
        <h2 className="mb-4 text-lg font-semibold">Perfil</h2>
        <ProfilePanel email={profile.user.email} initialDisplayName={profile.user.displayName} />
      </Card>
      <Card>
        <h2 className="mb-4 text-lg font-semibold">Cambiar contraseña</h2>
        <PasswordPanel />
      </Card>
      <Card>
        <h2 className="mb-4 text-lg font-semibold">Sesiones activas</h2>
        <SessionsPanel initialSessions={activeSessions} />
      </Card>
      <Card>
        <h2 className="mb-4 text-lg font-semibold">Códigos de recuperación</h2>
        <RecoveryCodesPanel initialUnusedCount={unusedRecoveryCodes} />
      </Card>
      {isAdmin && invitations !== null && (
        <Card>
          <h2 className="mb-4 text-lg font-semibold">Invitaciones</h2>
          <InvitationsPanel initialInvitations={invitations} />
        </Card>
      )}
      <MoreLinks />
    </section>
  );
}
