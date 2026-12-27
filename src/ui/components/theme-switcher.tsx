"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setAppearance } from "@/app/actions/appearance";
import {
  ACCENTS,
  ACCENT_NAMES,
  DEFAULT_APPEARANCE_STYLE,
  appearanceStyleAttr,
  type AccentName,
  type AppearanceStyle,
  type ThemePreference,
} from "../tokens";
import { cn } from "./cn";
import { useToast } from "./toast";

const THEME_LABELS: Record<ThemePreference, string> = {
  light: "Claro",
  dark: "Oscuro",
  system: "Sistema",
};

const STYLE_LABELS: Record<AppearanceStyle, string> = {
  standard: "Estándar",
  liquidGlass: "Liquid Glass",
};

interface Local {
  theme: ThemePreference;
  accent: AccentName;
  appearanceStyle: AppearanceStyle;
  reducedTransparency: boolean;
}

export interface ThemeSwitcherProps {
  theme: ThemePreference;
  accent: AccentName;
  /** D-039. Por defecto `standard`. */
  appearanceStyle?: AppearanceStyle;
  /** D-039. Por defecto `false`. */
  reducedTransparency?: boolean;
}

export function ThemeSwitcher(props: ThemeSwitcherProps) {
  const [{ theme, accent, appearanceStyle, reducedTransparency }, setLocal] = useState<Local>({
    theme: props.theme,
    accent: props.accent,
    appearanceStyle: props.appearanceStyle ?? DEFAULT_APPEARANCE_STYLE,
    reducedTransparency: props.reducedTransparency ?? false,
  });
  const router = useRouter();
  const { toast } = useToast();
  const [pending, start] = useTransition();

  function paint(a: Local) {
    setLocal(a);
    const root = document.documentElement.dataset;
    root.theme = a.theme;
    root.accent = a.accent;
    root.appearanceStyle = appearanceStyleAttr(a.appearanceStyle);
    root.reducedTransparency = a.reducedTransparency ? "true" : "false";
  }

  function apply(next: Local) {
    const prev: Local = { theme, accent, appearanceStyle, reducedTransparency };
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

  const current: Local = { theme, accent, appearanceStyle, reducedTransparency };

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
              onChange={() => apply({ ...current, theme: t })}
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
              onChange={() => apply({ ...current, accent: a })}
              className="accent-accent"
            />
            <span aria-hidden className="size-3 rounded-full bg-accent" />
            {ACCENTS[a].label}
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-2 text-sm font-medium">Estilo</legend>
        {(Object.keys(STYLE_LABELS) as AppearanceStyle[]).map((st) => (
          <label
            key={st}
            className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm has-[:checked]:border-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
          >
            <input
              type="radio"
              name="appearance-style"
              value={st}
              checked={appearanceStyle === st}
              onChange={() => apply({ ...current, appearanceStyle: st })}
              className="accent-accent"
            />
            {STYLE_LABELS[st]}
          </label>
        ))}
      </fieldset>
      <label className="flex cursor-pointer items-center gap-2 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent">
        <input
          type="checkbox"
          role="switch"
          name="reduced-transparency"
          checked={reducedTransparency}
          onChange={(e) => apply({ ...current, reducedTransparency: e.target.checked })}
          className="accent-accent"
        />
        Reducir transparencia
      </label>
    </div>
  );
}
