import { APP_NAME, APP_SLOGAN } from "@/core/app-info";

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8 text-center">
      <h1 className="text-5xl font-bold tracking-tight text-fg">{APP_NAME}</h1>
      <p className="mt-4 text-lg text-muted">{APP_SLOGAN}</p>
    </main>
  );
}
