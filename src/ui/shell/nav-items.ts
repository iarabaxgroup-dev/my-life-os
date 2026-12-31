/**
 * Navegación del app shell (D-037). Orden fijo y cinco entradas como máximo:
 * Inicio, Finanzas, Escritorios, Segundo cerebro y Más. Favoritos y Configuración
 * solo se enlazan desde Más y no ocupan un sexto hueco.
 */
export interface ShellLink {
  href: string;
  label: string;
}

export const PRIMARY_NAV: readonly ShellLink[] = [
  { href: "/inicio", label: "Inicio" },
  { href: "/finanzas", label: "Finanzas" },
  { href: "/escritorios", label: "Escritorios" },
  { href: "/segundo-cerebro", label: "Segundo cerebro" },
  { href: "/mas", label: "Más" },
];

export const MORE_LINKS: readonly ShellLink[] = [
  { href: "/favoritos", label: "Favoritos" },
  { href: "/configuracion", label: "Configuración" },
  { href: "/organizacion", label: "Organización" },
];

/** Solo la coincidencia exacta lleva `aria-current="page"`. */
export function isCurrent(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  const path = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  return path === href;
}
