import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { POST_LOGIN_PATH } from "@/server/auth/route-policy";
import { readSession, SESSION_COOKIE } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { LoginForm } from "./login-form";

export const metadata = { title: "Iniciar sesión · MY LIFE OS" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  // Si la BD no responde, se muestra el formulario: el POST sigue decidiendo.
  let active = false;
  try {
    const token = (await cookies()).get(SESSION_COOKIE)?.value ?? null;
    active = (await readSession(prisma, token)) !== null;
  } catch {
    active = false;
  }
  // F1-11: con sesión vigente, el login va siempre a /inicio. Destino fijo, sin
  // `next` ni `returnTo` (D-037, requisito 4 de CR). Fuera del try: redirect lanza.
  if (active) redirect(POST_LOGIN_PATH);

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <LoginForm />
    </main>
  );
}
