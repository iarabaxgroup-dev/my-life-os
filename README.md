# MY LIFE OS

> Tu vida, en un solo lugar.

Sistema operativo personal: escritorios personalizables con widgets y módulos de organización, finanzas, segundo cerebro, alimentación e identidad digital. Funciona 100 % en local y a coste cero.

## Estado (23 nov 2026, 09:38, hora de Londres)

Fase 1 en curso. Nacho ordenó reanudar a tope a las 09:33 (hora de Londres), hasta el reinicio del límite semanal de uso. En `main` (`b490e57`) están el registro, el login y las sesiones (F1-04), la protección de rutas (F1-05) y el arreglo de CI del [PR #55](https://github.com/iarabaxgroup-dev/my-life-os/pull/55) (gitleaks por alcance y override de `effect`, D-038), fusionado hacia las 09:32 con CR APROBADO, QA VALIDADO y CI en verde sobre `6843cac`. La CI del push a ese `main` ([run 45147803534](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/45147803534)) tiene gitleaks en rojo por el falso positivo `5cf4f6c` de la rama del PR #52: el escaneo del push recorre todas las ramas descargadas. DevOps tiene una PR en curso para limitar ese escaneo al historial de `main`, incluir CR55-1 y disparar la CI en los PR apilados. **No uses la app con datos reales ni la abras a la red local:** F1-06 no está integrado. Su implementación sigue en el [PR #50](https://github.com/iarabaxgroup-dev/my-life-os/pull/50) (`d7fe67e`), que ya incorpora `main` con un commit de merge. El fix de CR-49-1 está en el [PR #54](https://github.com/iarabaxgroup-dev/my-life-os/pull/54) (`e9677af`), también con `main`. F1-11 está en el [PR #57](https://github.com/iarabaxgroup-dev/my-life-os/pull/57) (borrador, rama `feature/f1-11-app-shell`, `4ee18d5`, con base en la rama del #50), con un `TODO(F1-11)` de `aria-current` en la navegación principal. La entrega de operaciones de DevOps sigue en el [PR #51](https://github.com/iarabaxgroup-dev/my-life-os/pull/51), con decisión pendiente. El PR #52 sigue abierto; se cerrará y se borrará su rama cuando este cierre (PR #53) esté en `main`.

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
