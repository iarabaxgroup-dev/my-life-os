# MY LIFE OS

> Tu vida, en un solo lugar.

Sistema operativo personal: escritorios personalizables con widgets y módulos de organización, finanzas, segundo cerebro, alimentación e identidad digital. Funciona 100 % en local y a coste cero.

## Estado (23 nov 2026, 09:20, hora de Londres)

Fase 1 en curso. Nacho pidió parar al 50 % del límite semanal de uso; a las 09:19 el uso estaba en el 57,7 %. El equipo queda parado hasta que Nacho diga que se reanuda. En `main` (`862e7e1`) están el registro, el login y las sesiones (F1-04) y la protección de rutas (F1-05). **No uses la app con datos reales ni la abras a la red local:** F1-06 no está integrado. Su implementación sigue en el [PR #50](https://github.com/iarabaxgroup-dev/my-life-os/pull/50) (`ef2f7dd`), abierto y pendiente de actualizar con `main`. El [PR #55](https://github.com/iarabaxgroup-dev/my-life-os/pull/55) (`6843cac`) corrige el CI (gitleaks por alcance y override de `effect`, D-038): su CI está en verde y faltan CR y QA. El fix de CR-49-1 está en el [PR #54](https://github.com/iarabaxgroup-dev/my-life-os/pull/54) (`7fe0d7b`). La entrega de operaciones de DevOps sigue en el [PR #51](https://github.com/iarabaxgroup-dev/my-life-os/pull/51), con decisión pendiente. El PR #52 sigue abierto; se cerrará y se borrará su rama cuando este cierre (PR #53) esté en `main`.

- Estado, parada y cómo queda el trabajo: [`docs/HANDOFF.md`](docs/HANDOFF.md)
- Registro de este cierre, fuentes y SHA: [`docs/cierre/2026-11-09/REGISTRO.md`](docs/cierre/2026-11-09/REGISTRO.md)
- Auditoría del 2 nov 2026, histórica: [`docs/AUDIT_2026-11-02.md`](docs/AUDIT_2026-11-02.md)
- Tareas: [`docs/TASKS.md`](docs/TASKS.md) · Decisiones: [`docs/DECISIONS.md`](docs/DECISIONS.md)

## Stack

Node 22, Next.js 15, React, TypeScript, Tailwind CSS 4, Prisma 6, PostgreSQL 18, pnpm 10, Vitest, Playwright, Docker Compose y GitHub Actions (detalle en `docs/ARCHITECTURE.md` §3).

## Flujo de trabajo

- No se trabaja directamente en `main`: todo entra por Pull Request desde ramas `feature/*`, `fix/*`, `docs/*` o `chore/*`.
- Squash merge solo con APROBADO de Code Reviewer, VALIDADO de QA sobre el mismo SHA y el CI en verde.
- Nunca se suben secretos al repositorio: van en `.env` local (ignorado).
- El código a medias se marca con comentarios `TODO(<tarea>)` y se lista en `docs/HANDOFF.md`.

## Instalación

Ver [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md): arranque con `docker compose up -d`, primer arranque con `SETUP_TOKEN`, copias y restauración. Para desarrollo sin Docker: `pnpm install` y `pnpm dev` (usa embedded-postgres).
