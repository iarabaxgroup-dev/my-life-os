# MY LIFE OS

> Tu vida, en un solo lugar.

Sistema operativo personal: escritorios personalizables con widgets y módulos de organización, finanzas, segundo cerebro, alimentación e identidad digital. Funciona 100 % en local y a coste cero.

## Estado (6 dic 2026, 22:48, hora de Madrid)

Fase 1 en curso. El 23 nov 2026, a las 10:47 (hora de Londres; 11:47, hora de Madrid), el equipo se paró por orden de Nacho al llegar el uso semanal al 46,6 %. Nacho ordenó reanudar el 6 dic 2026 a las 22:34 (hora de Madrid). En `main` están el registro, el login y las sesiones (F1-04), la protección de rutas (F1-05), el arreglo de CI del [PR #55](https://github.com/iarabaxgroup-dev/my-life-os/pull/55) (gitleaks por alcance y override de `effect`, D-038; squash `b490e57` desde `6843cac`), F1-06 (CSRF común y CSP con nonce, D-036; squash `f74c717` desde `d7fe67e`), CR-49-1 (squash `87bba98` desde `d4d004a`), el [PR #58](https://github.com/iarabaxgroup-dev/my-life-os/pull/58) (squash `67747c5` desde `ca08682`) y el cierre documental del [PR #53](https://github.com/iarabaxgroup-dev/my-life-os/pull/53) (squash `dc0aeaf` desde `d6a3f60`, con CR APROBADO con observaciones, QA VALIDADO como docs y CI verde sobre ese head). El [PR #52](https://github.com/iarabaxgroup-dev/my-life-os/pull/52) está cerrado. El [PR #57](https://github.com/iarabaxgroup-dev/my-life-os/pull/57) (F1-11) ya no está en borrador: en curso a 6 dic, HEAD `c8f3f25` al escribir esta foto (merge de `main` `dc0aeaf`), con el gate de CR y QA pendiente sobre ese SHA; no está fusionado. El [PR #59](https://github.com/iarabaxgroup-dev/my-life-os/pull/59) (F1-12) está en revisión (HEAD `4a723dc` al escribir esta foto) y tampoco está fusionado. D-039 (Liquid Glass, aprobado por Nacho el 23 nov 2026) y la tarea F1-17 se documentan en este PR. Sigue sin haber autorización de Nacho para datos reales, producción ni acceso desde la red local. La entrega de operaciones de DevOps sigue en el [PR #51](https://github.com/iarabaxgroup-dev/my-life-os/pull/51), con decisión pendiente.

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
