import type { ReactNode } from "react";

/** Pantalla placeholder de F1-11: nombra el destino y dice que aún no tiene función. */
export function ShellPlaceholder({
  title,
  text = "Próximamente. Este módulo todavía no tiene función.",
  children,
}: {
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <section className="mx-auto w-full max-w-3xl">
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      <p className="mt-3 text-muted">{text}</p>
      {children}
    </section>
  );
}
