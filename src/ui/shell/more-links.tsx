"use client";

import { usePathname } from "next/navigation";
import { MORE_LINKS, isCurrent } from "./nav-items";

/**
 * Enlaces de página de Más (D-037): Favoritos y Configuración. No es una hoja, un
 * panel ni un desplegable, y no es una segunda navegación principal (no es `nav`).
 */
export function MoreLinks() {
  const pathname = usePathname();
  return (
    <ul className="mt-6 flex flex-col gap-2">
      {MORE_LINKS.map((item) => (
        <li key={item.href}>
          <a
            href={item.href}
            className="shell-link shell-more-link"
            aria-current={isCurrent(pathname, item.href) ? "page" : undefined}
          >
            {item.label}
          </a>
        </li>
      ))}
    </ul>
  );
}
