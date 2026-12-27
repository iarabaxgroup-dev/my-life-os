import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import {
  ACCENT_COOKIE,
  APPEARANCE_STYLE_COOKIE,
  REDUCED_TRANSPARENCY_COOKIE,
  parseReducedTransparency,
  THEME_COOKIE,
  parseAppearance,
} from "@/ui/appearance";
import { ToastProvider } from "@/ui/components/toast";
import { appearanceStyleAttr } from "@/ui/tokens";
import "./globals.css";

export const metadata: Metadata = {
  title: "MY LIFE OS",
  description: "Tu vida, en un solo lugar.",
};

/**
 * El tema y el acento se pintan en servidor desde cookies (sin script inline → compatible
 * con la CSP y sin parpadeo). "system" lo resuelve CSS con `prefers-color-scheme`.
 * Nota (CR, BAJO): leer cookies aquí hace dinámicas todas las páginas. Es aceptable porque
 * la app será entera con sesión desde F1-04 (también dinámica); no se reestructura.
 */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const jar = await cookies();
  const { theme, accent, appearanceStyle } = parseAppearance(
    jar.get(THEME_COOKIE)?.value,
    jar.get(ACCENT_COOKIE)?.value,
    jar.get(APPEARANCE_STYLE_COOKIE)?.value,
  );
  // D-039: los atributos los pinta F1-12; F1-17 les da estilo en globals.css (clases `glass-*`).
  return (
    <html
      lang="es"
      data-theme={theme}
      data-accent={accent}
      data-appearance-style={appearanceStyleAttr(appearanceStyle)}
      data-reduced-transparency={
        parseReducedTransparency(jar.get(REDUCED_TRANSPARENCY_COOKIE)?.value) ? "true" : "false"
      }
    >
      <body className="min-h-screen bg-bg text-fg antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
