import { notFound } from "next/navigation";
import { GridSpike } from "./grid-spike";

export const dynamic = "force-dynamic";
export const metadata = { title: "Spike Grid · MY LIFE OS" };

/** Demo técnica de F2-01 (`react-grid-layout`). Solo desarrollo/tests: 404 en producción. */
export default function GridSpikePage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-col gap-6 p-4 md:p-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Spike de cuadrícula (F2-01)</h1>
        <p className="mt-1 text-sm text-muted">
          Validación de <code>react-grid-layout</code> con 3 breakpoints (lg 12, md 8, sm 4),
          soporte táctil y modo edición.
        </p>
      </header>
      <GridSpike />
    </main>
  );
}
