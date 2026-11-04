import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { ACCENT_COOKIE, THEME_COOKIE, parseAppearance } from "@/ui/appearance";
import { ToastProvider } from "@/ui/components/toast";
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
  const { theme, accent } = parseAppearance(
    jar.get(THEME_COOKIE)?.value,
    jar.get(ACCENT_COOKIE)?.value,
  );
  return (
    <html lang="es" data-theme={theme} data-accent={accent}>
      <body className="min-h-screen bg-bg text-fg antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
