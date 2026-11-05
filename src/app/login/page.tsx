import Link from "next/link";
import { Card } from "@/ui/components";
import { getRequestSession } from "@/server/auth/current-session";
import { LoginForm } from "./login-form";

export const metadata = { title: "Iniciar sesión · MY LIFE OS" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const session = await getRequestSession();
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      {session ? (
        <Card className="w-full max-w-md">
          <h1 className="text-2xl font-bold">Ya has iniciado sesión</h1>
          <p className="mt-2 text-muted">Hola, {session.user.displayName}.</p>
          <Link href="/" className="mt-6 inline-block text-sm font-medium text-accent hover:underline">
            Ir al inicio
          </Link>
        </Card>
      ) : (
        <LoginForm />
      )}
    </main>
  );
}
