import type { ButtonHTMLAttributes } from "react";
import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

// `glass-surface` (solo el secundario) es el hook del Liquid Glass (D-039, F1-17): sin ese estilo
// activo no hace nada. Primario y peligro conservan el color sólido para mantener el AA.
const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-accent text-on-accent hover:opacity-90",
  secondary: "glass-surface border border-border bg-surface text-fg hover:bg-bg",
  ghost: "text-fg hover:bg-surface",
  danger: "bg-danger text-on-danger hover:opacity-90",
};

export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

export function Button({ variant = "primary", type = "button", className, ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "glass-button inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50",
        focusRing,
        VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}
