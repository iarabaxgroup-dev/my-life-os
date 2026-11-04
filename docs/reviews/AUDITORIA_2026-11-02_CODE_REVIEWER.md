# Auditoría Code Reviewer: MY LIFE OS, 2 nov 2026, 19:00 (hora de Madrid)

Alcance: main en 7dd078b y PR #31 en e46ab6d. Todo en solo lectura: no he cambiado nada ni en el código ni en GitHub.

## Pruebas ejecutadas en mi equipo (sin Docker)
- install --frozen-lockfile: OK
- lint: OK
- typecheck: OK
- prettier: OK
- next build: OK (5 rutas)
- Vitest:
  - 1.ª ejecución: 375/376, con 1 fallo en tests/integration/register.test.ts, «sin token, con token incorrecto…».
  - Siguientes ejecuciones: 376/376 en dos completas y 14/14 en tres del archivo suelto.
  - Causa: un fallo del test, no del código. Ver T-1.
- pnpm audit --prod: limpio.
- pnpm audit completo: 2 moderate en minimatch, que viene de @eslint/eslintrc y solo se usa en desarrollo.
- gitleaks: sin fugas, tanto en el historial completo de git como en el directorio de trabajo.

No ejecutado: Playwright, Docker, ni backup/restore real.

## Seguridad: implementado y revisado
- Contraseñas: Argon2id con m=19456, t=2, p=1; entre 12 y 128 caracteres; sin caracteres de control.
- Registro del primer usuario:
  - Usa un lock advisory dentro de una transacción.
  - Exige el SETUP_TOKEN de un solo uso: 256 bits, en memoria, con comparación en tiempo constante.
  - Cualquier rechazo da el mismo 403 genérico.
  - Comprueba el Origin y exige X-Requested-With.
  - Cuerpo limitado a 16 KB.
- Logger: oculta claves sensibles y credenciales en URL, con pruebas diferenciales y de ReDoS.
- Cabeceras: CSP base (todavía con 'unsafe-inline'), nosniff, X-Frame-Options DENY, frame-ancestors 'none', Referrer-Policy y Permissions-Policy.
- Secretos: no hay ninguno en el repositorio ni en GitHub Actions. Se guardan en Bitwarden.
- Copias: cifradas con age, rutas y tipos del tar validados, sumas comprobadas sobre una copia privada y sin escribir nada en claro.

## Seguridad: NO implementado (solo diseñado o documentado)
- Login, logout y sesiones (F1-04). La tabla Session existe, pero no hay código que la use.
- Protección de rutas y permisos por Space. No hay middleware.ts y no existe ningún endpoint autenticado.
- Aislamiento de datos entre usuarios. Está en el esquema (spaceId), pero aún no hay consultas que lo apliquen.
- Rate limit. La tabla RateLimit existe, pero no se usa.
- CSRF genérico y CSP con nonce (F1-06).
- Recuperación de cuenta, invitaciones, 2FA y auditoría inmutable.

Superficie expuesta hoy sin autenticación: /register, POST /api/v1/auth/register, la server action setAppearance (solo escribe cookies de tema) y /dev/ui (404 en producción).

## Base de datos (revisión estática)
- 12 modelos con uuid v7, timestamptz(3), email citext único, onDelete coherentes y 32 CHECK en las migraciones.
- Las 2 migraciones están en main. No las he aplicado desde mi equipo, pero el CI las aplica sobre PostgreSQL.
- Session.tokenHash e Invitation.tokenHash son únicos. Space.owner tiene onDelete Restrict.

## Hallazgos
- MEDIO GH-1: la cuenta de GitHub es una sola y compartida por todos (admin), y su token (repo, workflow, gist, read:org) está en texto plano en `/home/box/.config/gh/hosts.yml`.
  - El ordenador lo comparten todos los bots de Nacho, también los que no son del equipo.
  - No hay separación de funciones: cualquier agente puede hacer push o force-push a main.
  - Ya se aceptó con D-016 y la cuenta gratuita, pero es el mayor riesgo que queda abierto.
  - Mitigación sin coste, que necesita autorización de Nacho: un fine-grained PAT limitado a este repositorio (contents y pull_requests) en lugar del token clásico, y quitar gist.
- MEDIO GH-2: sin protección de main ni rulesets, porque GitHub Free no los permite en repositorios privados. La regla del squash con APROBADO, VALIDADO y CI se cumple solo por disciplina. Lo he comprobado: todos los commits de main desde el inicial vienen de PR.
- BAJO GH-3: las alertas de Dependabot están desactivadas, y son gratuitas en repositorios privados. Secret scanning no está disponible en el plan gratuito, pero gitleaks en el CI lo cubre. Activarlas necesita autorización.
- BAJO GH-4: está permitida cualquier Action (allowed_actions: all, sha_pinning_required: false). Las del CI están fijadas por SHA, pero GitHub no lo obliga.
- BAJO GH-5: ramas que sobran. La rama feature/p0-08-docker-compose ya está fusionada con squash en #19 y no se borró. Además siguen abiertos el PR #4 y los PR de Dependabot #9 a #12, que son subidas de versión mayor. No borro nada sin autorización.
- BAJO T-1: el test de register es intermitente. `token().slice(0,-1)+"A"` coincide con el token real cuando este ya termina en "A", lo que pasa en 1 de cada 64 casos, y entonces el registro sale bien. Es un fallo del test, no una vulnerabilidad, pero puede poner el CI en rojo al azar. Solución: cambiar el último carácter por otro distinto del que tiene.
- BAJO D-1: minimatch < 11.0.1 (moderate) en dependencias de desarrollo.
- BAJO: los pendientes de los issues #21, #24, #29 y #30, y el placeholder POSTGRES_PASSWORD.

## Documentación
- HANDOFF.md (PR #31) coincide con el código. Cosas que le faltan:
  - T-1, GH-1 y GH-3.
  - La rama feature/p0-08 sin borrar.
  - main está ahora en 7dd078b (la fusión de #25).
- D-001 a D-032: no veo ninguna que contradiga el código.
  - D-032 se cumple y además documenta el caso de las réplicas.
  - El BAJO del «(nonce)» en TASKS ya está corregido.

## Recomendación
1. Nacho decide sobre GH-1 y GH-3. Esto sí necesita su autorización.
2. Arreglar T-1 en un PR pequeño antes de F1-04.
3. F1-04, y después F1-06, antes de cualquier uso fuera de 127.0.0.1 o de guardar datos reales.

Hoy MY LIFE OS no tiene login. No debe usarse con datos reales ni exponerse a la red local. Esta auditoría no garantiza que la aplicación sea segura.
