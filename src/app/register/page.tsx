import { RegisterForm } from "./register-form";

export const metadata = { title: "Crear cuenta · MY LIFE OS" };

export default function RegisterPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <RegisterForm />
    </main>
  );
}
