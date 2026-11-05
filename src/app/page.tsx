import Link from "next/link";
import { APP_NAME, APP_SLOGAN } from "@/core/app-info";
import { getRequestSession } from "@/server/auth/current-session";
import { LogoutButton } from "./logout-button";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getRequestSession();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8 text-center">
      <div>
        <h1 className="text-5xl font-bold tracking-tight text-fg">{APP_NAME}</h1>
        <p className="mt-4 text-lg text-muted">{APP_SLOGAN}</p>
      </div>
      {session ? (
        <div className="flex flex-col items-center gap-4">
          <p className="text-fg">Hola, {session.user.displayName}.</p>
          <LogoutButton />
        </div>
      ) : (
        <nav className="flex gap-4 text-sm font-medium">
          <Link href="/login" className="text-accent hover:underline">
            Iniciar sesión
          </Link>
          <Link href="/register" className="text-accent hover:underline">
            Crear cuenta
          </Link>
        </nav>
      )}
    </main>
  );
}
