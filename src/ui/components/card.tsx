import type { HTMLAttributes } from "react";
import { cn } from "./cn";

/** Tarjeta translúcida (NFR-11). El fondo mezcla `surface` al 85 % para mantener el contraste AA. */
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-border/40 bg-surface/85 p-6 text-fg shadow-lg backdrop-blur-md",
        className,
      )}
      {...props}
    />
  );
}
