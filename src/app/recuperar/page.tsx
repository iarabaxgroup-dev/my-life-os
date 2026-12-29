import { RecoverForm } from "./recover-form";

export const metadata = { title: "Recuperar acceso · MY LIFE OS" };
export const dynamic = "force-dynamic";

export default function RecuperarPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <RecoverForm />
    </main>
  );
}
