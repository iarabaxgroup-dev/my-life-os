# MY LIFE OS — Plan técnico conjunto (respuesta a §26 del encargo)
Borrador de Product Manager para revisión interna · 2 nov 2026

1. **Viabilidad**: viable a coste cero en local. Ver ARCHITECTURE §1 (riesgos y mitigaciones).
2. **Arquitectura propuesta**: ARCHITECTURE §2, §5-§11.
3. **Stack definitivo**: ARCHITECTURE §3 (cambios justificados sobre el propuesto: react-grid-layout para la rejilla, auth propia, exceljs, FullCalendar, Tiptap, pnpm).
4. **Estructura de carpetas**: ARCHITECTURE §4.
5. **Base de datos**: DATABASE_SCHEMA.md.
6. **Plan por fases**: TASKS.md (Fases 0-2 detalladas con criterios de aceptación; 3-9 se detallan al cerrar la anterior).
7. **Dependencias y riesgos**:
   - Cadena crítica: repo (P0-02) → esqueleto (P0-07) → Compose/BD (P0-08) → auth (F1-04) → aislamiento (F1-05) → escritorios (F2-02) → spike grid (F2-01) → resto de F2 → widgets de módulos.
   - Riesgos: alcance (alto), rejilla táctil multi-breakpoint (alto), Docker ausente en el entorno (medio, P0-03), protección de `main` (medio, D-016), deriva de dependencias (bajo, CI con audit), rendimiento de búsqueda (bajo).
8. **Herramientas necesarias**: Docker + Compose (pendiente de instalar, OPS), PostgreSQL 18 (Docker en Compose/CI, embedded-postgres en local, D-018), Node 22 LTS (D-017; el entorno tiene Node 20, a actualizar por OPS), pnpm 10 ✔, git ✔, gh autenticado ✔, Playwright + Chromium ✔ (QA), Vitest ✔, ESLint 9 ✔, gitleaks ✔ (CR), `npm/pnpm audit` ✔. Firefox/WebKit para Playwright: a instalar en CI.
9. **Plan de pruebas**: lo prepara QA (P0-05) en TEST_REPORT.md. Base acordada: unit (servicios y utilidades, ≥80 % en `modules/*/service.ts`), integración con PostgreSQL real (API + autorización entre usuarios), e2e Playwright en 1440×900, 820×1180 y 390×844, regresión al cierre de cada fase, prueba de instalación desde cero y de copia/restauración.
10. **Estrategia de GitHub**: ARCHITECTURE §12.

Pendiente de Nacho: D-016 (protección de `main`, posible gasto) y retirar el permiso `gist` del token.
