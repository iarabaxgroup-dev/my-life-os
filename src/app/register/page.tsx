import { Card } from "@/ui/components";
import { prisma } from "@/server/db";
import { InvitationRegisterCard } from "./invitation-register-form";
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
        <InvitationRegisterCard />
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
