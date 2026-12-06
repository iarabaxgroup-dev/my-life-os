"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setAppearance } from "@/app/actions/appearance";
import { ACCENTS, ACCENT_NAMES, type AccentName, type ThemePreference } from "../tokens";
import { cn } from "./cn";
import { useToast } from "./toast";

const THEME_LABELS: Record<ThemePreference, string> = {
  light: "Claro",
  dark: "Oscuro",
  system: "Sistema",
};

export function ThemeSwitcher(props: { theme: ThemePreference; accent: AccentName }) {
  const [{ theme, accent }, setLocal] = useState(props);
  const router = useRouter();
  const { toast } = useToast();
  const [pending, start] = useTransition();

  function paint(a: { theme: ThemePreference; accent: AccentName }) {
    setLocal(a);
    document.documentElement.dataset.theme = a.theme;
    document.documentElement.dataset.accent = a.accent;
  }

  function apply(next: { theme: ThemePreference; accent: AccentName }) {
    const prev = { theme, accent };
    // Cambio inmediato en el cliente; la cookie hace que el siguiente render en servidor coincida.
    paint(next);
    start(async () => {
      try {
        const result = await setAppearance(next);
        if (!result.ok) {
          paint(prev); // no se guardó: revertir para no mostrar un tema que no persiste
          toast("No se pudo guardar la apariencia", "error");
          return;
        }
        router.refresh();
      } catch {
        paint(prev);
        toast("No se pudo guardar la apariencia", "error");
      }
    });
  }

  return (
    <div className="flex flex-col gap-4" aria-busy={pending}>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-2 text-sm font-medium">Tema</legend>
        {(Object.keys(THEME_LABELS) as ThemePreference[]).map((t) => (
          <label
            key={t}
            className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm has-[:checked]:border-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
          >
            <input
              type="radio"
              name="theme"
              value={t}
              checked={theme === t}
              onChange={() => apply({ theme: t, accent })}
              className="accent-accent"
            />
            {THEME_LABELS[t]}
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-2 text-sm font-medium">Color de acento</legend>
        {ACCENT_NAMES.map((a) => (
          <label
            key={a}
            data-accent={a}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm has-[:checked]:border-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent",
            )}
          >
            <input
              type="radio"
              name="accent"
              value={a}
              checked={accent === a}
              onChange={() => apply({ theme, accent: a })}
              className="accent-accent"
            />
            <span aria-hidden className="size-3 rounded-full bg-accent" />
            {ACCENTS[a].label}
          </label>
        ))}
      </fieldset>
    </div>
  );
}
