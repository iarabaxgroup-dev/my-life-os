# MY LIFE OS — Plan técnico conjunto (respuesta a §26 del encargo)
Borrador de Product Manager para revisión interna · 2 nov 2026

> **Estado al cierre documental del 9 nov 2026.** Este plan no se reescribe. El estado vigente está en [`HANDOFF.md`](HANDOFF.md): el 23 nov 2026, a las 08:13 UTC, Nacho reanudó el trabajo en paralelo y F1-06 sigue sin integrar. El registro del 9 nov está en [`cierre/2026-11-09/REGISTRO.md`](cierre/2026-11-09/REGISTRO.md). `docs/OPERATIONS.md` de esta rama sigue siendo el del 4 nov. La entrega de DevOps, pendiente de integración, es el [PR #51](https://github.com/iarabaxgroup-dev/my-life-os/pull/51) (`7b2f93f`).

1. **Viabilidad**: viable a coste cero en local. Ver ARCHITECTURE §1 (riesgos y mitigaciones).
2. **Arquitectura propuesta**: ARCHITECTURE §2, §5-§11.
3. **Stack definitivo**: ARCHITECTURE §3 (cambios justificados sobre el propuesto: react-grid-layout para la rejilla, auth propia, exceljs, FullCalendar, Tiptap, pnpm).
4. **Estructura de carpetas**: ARCHITECTURE §4.
5. **Base de datos**: DATABASE_SCHEMA.md.
6. **Plan por fases**: TASKS.md (Fases 0-2 detalladas con criterios de aceptación; 3-9 se detallan al cerrar la anterior).
7. **Dependencias y riesgos**:
   - Cadena crítica: repo (P0-02) → esqueleto (P0-07) → Compose/BD (P0-08) → auth (F1-04) → aislamiento (F1-05) → escritorios (F2-02) → spike grid (F2-01) → resto de F2 → widgets de módulos.
   - Riesgos: alcance (alto), rejilla táctil multi-breakpoint (alto), Docker ausente en el entorno (medio, P0-03), protección de `main` (medio, D-016), deriva de dependencias (bajo, CI con audit), rendimiento de búsqueda (bajo).
8. **Herramientas necesarias**: Docker + Compose (bloqueado en el ordenador compartido: el paquete no está disponible, P0-03; probado solo en CI), PostgreSQL 18 (Docker en Compose/CI, embedded-postgres en local, D-018), Node 22 LTS (D-017; fijado en `.nvmrc` y en CI; el ordenador compartido tiene Node 24), pnpm 10 ✔, git ✔, gh autenticado ✔, Playwright + Chromium ✔ (QA), Vitest ✔, ESLint 9 ✔, gitleaks ✔ (CR), `npm/pnpm audit` ✔. Firefox/WebKit para Playwright: a instalar en CI.
9. **Plan de pruebas**: lo prepara QA (P0-05) en TEST_REPORT.md. Base acordada: unit (servicios y utilidades, ≥80 % en `modules/*/service.ts`), integración con PostgreSQL real (API + autorización entre usuarios), e2e Playwright en 1440×900, 820×1180 y 390×844, regresión al cierre de cada fase, prueba de instalación desde cero y de copia/restauración.
10. **Estrategia de GitHub**: ARCHITECTURE §12.

Pendiente de Nacho (auditoría 2 nov 2026, ver `docs/AUDIT_2026-11-02.md` §4): retirar el permiso `gist` del token y confirmar 2FA, activar alertas de Dependabot, borrar ramas fusionadas, decidir PR #4 y #9-#12, cómo probar Docker, tema por defecto y librerías de ARCHITECTURE §3. D-016 resuelta: `main` sin protección técnica (GitHub Free), regla de convención.
