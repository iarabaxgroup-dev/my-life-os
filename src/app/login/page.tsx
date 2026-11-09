import { cookies } from "next/headers";
import { Card } from "@/ui/components";
import { readSession, SESSION_COOKIE } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { LoginForm } from "./login-form";
import { LogoutButton } from "./logout-button";

export const metadata = { title: "Iniciar sesión · MY LIFE OS" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  // Si la BD no responde, se muestra el formulario: el POST sigue decidiendo.
  let displayName: string | null = null;
  try {
    const token = (await cookies()).get(SESSION_COOKIE)?.value ?? null;
    displayName = (await readSession(prisma, token))?.displayName ?? null;
  } catch {
    displayName = null;
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      {displayName ? (
        <Card className="w-full max-w-md" role="status">
          <h1 className="text-2xl font-bold">Sesión iniciada</h1>
          <p className="mt-2 text-muted">Hola, {displayName}.</p>
          {/* TODO(F1-11): cuando exista el app shell, esta pantalla puede ir al escritorio. */}
          <div className="mt-6">
            <LogoutButton />
          </div>
        </Card>
      ) : (
        <LoginForm />
      )}
    </main>
  );
}
