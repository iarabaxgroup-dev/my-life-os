# MY LIFE OS

> Tu vida, en un solo lugar.

Sistema operativo personal: escritorios personalizables con widgets y módulos de organización, finanzas, segundo cerebro, alimentación e identidad digital. Funciona 100 % en local y a coste cero.

## Estado (7 dic 2026, 00:40, hora de Madrid)

Fase 1 en curso. El 23 nov 2026, a las 10:47 (hora de Londres; 11:47, hora de Madrid), el equipo se paró por orden de Nacho al llegar el uso semanal al 46,6 % (umbral 40 %). Nacho ordenó reanudar el 6 dic 2026 a las 22:34 (hora de Madrid). En `main` (`de94c34`) están el registro, el login y las sesiones (F1-04), la protección de rutas (F1-05), el arreglo de CI del [PR #55](https://github.com/iarabaxgroup-dev/my-life-os/pull/55), F1-06, CR-49-1, el [PR #58](https://github.com/iarabaxgroup-dev/my-life-os/pull/58), el cierre documental del [PR #53](https://github.com/iarabaxgroup-dev/my-life-os/pull/53) (squash `dc0aeaf`), el [PR #60](https://github.com/iarabaxgroup-dev/my-life-os/pull/60) (squash `9d7ae6c`), F1-11 ([PR #57](https://github.com/iarabaxgroup-dev/my-life-os/pull/57), squash `039562b`), Next 15.5.29 ([PR #62](https://github.com/iarabaxgroup-dev/my-life-os/pull/62), squash `f74ae2e`, 6 dic 2026, 23:55 hora de Madrid) y F1-12 ([PR #59](https://github.com/iarabaxgroup-dev/my-life-os/pull/59), squash `de94c34`, 7 dic 2026, 00:30 hora de Madrid). El [PR #52](https://github.com/iarabaxgroup-dev/my-life-os/pull/52) está cerrado. En cola, sin fusionar: el [PR #63](https://github.com/iarabaxgroup-dev/my-life-os/pull/63) (OBS-1, con CR63-1, CR63-3 y CR63-8), este [PR #61](https://github.com/iarabaxgroup-dev/my-life-os/pull/61) (docs), el [PR #64](https://github.com/iarabaxgroup-dev/my-life-os/pull/64) (OBS-3, `ci.yml`) y las Actions #12, #11, #10 y #41. F1-17 está en curso en local (Senior Developer); su PR se abrirá desde main y se fusionará después del #61. Sigue sin haber autorización de Nacho para datos reales, producción ni acceso desde la red local. La entrega de operaciones de DevOps sigue en el [PR #51](https://github.com/iarabaxgroup-dev/my-life-os/pull/51), con decisión pendiente.

- Estado, reanudación y cómo queda el trabajo: [`docs/HANDOFF.md`](docs/HANDOFF.md)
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
