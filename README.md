# MY LIFE OS

> Tu vida, en un solo lugar.

Sistema operativo personal: escritorios personalizables con widgets y módulos de organización, finanzas, segundo cerebro, alimentación e identidad digital. Funciona 100 % en local y a coste cero.

## Estado

Fase 1 en curso. Hay esqueleto, base de datos, registro del primer usuario, sistema de diseño y login con sesión en base de datos (F1-04, en revisión). Aún no hay protección de rutas, recuperación de contraseña, escritorios ni módulos. El detalle vivo está en `docs/TASKS.md`.

`main` de referencia al abrir esta nota: `cf38a441b0f424ebc039a9819ee211ebea28c69e` (4 nov 2026, 17:15 Europe/Madrid). El PR #31 (documentación de la auditoría) sigue abierto, aprobado y con el CI en verde.

## Stack propuesto

Next.js, React, TypeScript, Tailwind CSS, Prisma, PostgreSQL, Vitest, Playwright, Docker Compose y GitHub Actions.

## Flujo de trabajo

- No se trabaja directamente en `main`: todo entra por Pull Request desde ramas `feature/*`, `fix/*` o `hotfix/*`.
- Cada PR necesita la revisión de Code Reviewer y el CI en verde.
- Nunca se suben secretos al repositorio: van en `.env` local (ignorado) o en GitHub Secrets.

## Instalación

Pendiente: se documentará en `DEPLOYMENT.md` con arranque mediante `docker compose up -d`.
