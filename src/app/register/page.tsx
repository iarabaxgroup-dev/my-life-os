import { Card } from "@/ui/components";
import { prisma } from "@/server/db";
import { RegisterForm } from "./register-form";

export const metadata = { title: "Crear cuenta · MY LIFE OS" };
export const dynamic = "force-dynamic";

async function registrationOpen(): Promise<boolean> {
  try {
    return (await prisma.user.count()) === 0;
  } catch {
    // Sin BD se muestra el formulario; el servidor decide al enviarlo.
    return true;
  }
}

export default async function RegisterPage() {
  const open = await registrationOpen();
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      {open ? (
        <RegisterForm />
      ) : (
        // QA-28-6: con el registro cerrado no se muestra el formulario.
        // TODO(F1-04): enlazar a /login.
        <Card className="w-full max-w-md">
          <h1 className="text-2xl font-bold">Registro cerrado</h1>
          <p className="mt-2 text-muted">El registro está cerrado. Necesitas una invitación.</p>
        </Card>
      )}
    </main>
  );
}
