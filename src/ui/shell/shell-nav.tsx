"use client";

import { usePathname } from "next/navigation";
import { PRIMARY_NAV, isCurrent } from "./nav-items";

/**
 * Una sola navegación principal (D-037). Desde 768 px de viewport CSS es la sidebar
 * persistente; por debajo, la misma lista es la barra inferior fija. No hay control
 * que la muestre u oculte. Los enlaces son `a` con `href` (navegación de documento).
 */
export function ShellNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Principal" className="shell-nav glass-surface glass-bar" data-shell-nav="">
      <ul className="shell-nav-list">
        {PRIMARY_NAV.map((item) => {
          const current = isCurrent(pathname, item.href);
          return (
            <li key={item.href} className="shell-nav-item">
              <a
                href={item.href}
                className="shell-link shell-nav-link"
                aria-current={current ? "page" : undefined}
              >
                {item.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
