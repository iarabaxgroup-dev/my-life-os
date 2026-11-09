import { Card } from "@/ui/components";
import { prisma } from "@/server/db";
import { RegisterForm } from "./register-form";

export const metadata = { title: "Crear cuenta · MY LIFE OS" };
export const dynamic = "force-dynamic";

async function registrationOpen(): Promise<"open" | "closed" | "unknown"> {
  try {
    return (await prisma.user.count()) === 0 ? "open" : "closed";
  } catch {
    // Si no se puede leer la BD, no se enseña el formulario (el POST seguiría cerrado o fallaría).
    return "unknown";
  }
}

export default async function RegisterPage() {
  const open = await registrationOpen();
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      {open === "open" ? (
        <RegisterForm />
      ) : open === "closed" ? (
        // QA-28-6: con el registro cerrado no se muestra el formulario.
        <Card className="w-full max-w-md">
          <h1 className="text-2xl font-bold">Registro cerrado</h1>
          <p className="mt-2 text-muted">El registro está cerrado. Necesitas una invitación.</p>
          <a
            href="/login"
            className="mt-6 inline-flex min-h-10 items-center text-sm font-medium text-accent"
          >
            Iniciar sesión
          </a>
        </Card>
      ) : (
        <Card className="w-full max-w-md" role="alert">
          <h1 className="text-2xl font-bold">Registro no disponible</h1>
          <p className="mt-2 text-muted">
            No se ha podido comprobar el registro. Inténtalo más tarde.
          </p>
        </Card>
      )}
    </main>
  );
}
