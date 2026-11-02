import { APP_NAME, APP_SLOGAN } from "@/core/app-info";

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 p-8 text-center">
      <h1 className="text-5xl font-bold tracking-tight text-indigo-100">{APP_NAME}</h1>
      <p className="mt-4 text-lg text-indigo-300">{APP_SLOGAN}</p>
    </main>
  );
}
