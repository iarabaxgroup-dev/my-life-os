# MY LIFE OS

> Tu vida, en un solo lugar.

Sistema operativo personal: escritorios personalizables con widgets y módulos de organización, finanzas, segundo cerebro, alimentación e identidad digital. Funciona 100 % en local y a coste cero.

## Estado

Fase 0 (preparación). La arquitectura, el stack definitivo y el plan de tareas los define Product Manager en `PROJECT_SPEC.md`, `ARCHITECTURE.md` y `TASKS.md`.

## Stack propuesto

Next.js, React, TypeScript, Tailwind CSS, Prisma, PostgreSQL, Vitest, Playwright, Docker Compose y GitHub Actions.

## Flujo de trabajo

- No se trabaja directamente en `main`: todo entra por Pull Request desde ramas `feature/*`, `fix/*` o `hotfix/*`.
- Cada PR necesita la revisión de Code Reviewer y el CI en verde.
- Nunca se suben secretos al repositorio: van en `.env` local (ignorado) o en GitHub Secrets.

## Instalación

Pendiente: se documentará en `DEPLOYMENT.md` con arranque mediante `docker compose up -d`.
