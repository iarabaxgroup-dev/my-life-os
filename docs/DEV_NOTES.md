# Notas de desarrollo: código a medias y TODOs

Estado al cierre documental del 9 nov 2026 sobre `main` (`862e7e1`). T-1 está fusionado en `bc5a31e`. F1-04 está fusionado por squash en `8382abf`. F1-05 está en `main` (squash `862e7e1`) y CR-49-1 sigue en BAJO. F1-06 no está en este árbol: el PR #50 sigue abierto y su código no se copia aquí. La fotografía del 4 nov sobre `7dd078b` queda como antecedente.
Formato de los comentarios: `TODO(<tarea>): <qué falta> — ver docs/TASKS.md`.

Las filas de F1-06 describen `main`. No describen el árbol del PR #50.

El 9 nov 2026 se quitó la fila de `tests/integration/register.test.ts` (T-1, issue #32): el test ya no construye el token «incorrecto» con `slice(0, -1) + "A"`. Esa corrección está en `main` (PR #47).

| Archivo | Línea / símbolo | Qué falta | Tarea |
| --- | --- | --- | --- |
| `src/server/http/same-origin.ts` | `assertSameOrigin` | Registro, login y logout ya exigen Origin=`APP_URL` + `X-Requested-With`. Falta el middleware CSRF común y el 415. La protección de rutas no es este archivo | F1-06 |
| `src/core/security-headers.ts` | `buildCsp` | CSP con `'unsafe-inline'` en script-src y style-src; falta nonce por petición. Las cabeceras base siguen con test | F1-06 |
| `src/app/actions/appearance.ts` | `setAppearance` | Sigue sin leer la sesión y solo guarda cookies. El esquema estricto rechaza `userId`, `spaceId` y `role`. No persiste en BD | F1-12 |
| `src/server/preferences/appearance.ts` | `saveAppearance`, lectura | Sin llamar todavía desde la acción (`userId` tiene que salir de la sesión) | F1-12 |
| `src/server/auth/register.ts` | invitaciones | El alta ya guarda la IP y comprueba filtraciones. La invitación sigue en 403 | F1-09 |
| `src/app/login/page.tsx` | escritorio | Tras entrar no hay app shell al que ir. D-037 fija el destino en `/inicio` cuando se implemente F1-11. La página de login sigue siendo pública. El TODO se queda hasta esa implementación | F1-11 |
| `src/middleware.ts` | `middleware` | Edge: sin cookie válida redirige o responde 401. Con forma de token reescribe a la puerta Node. No usa Prisma | F1-05, en `main` |
| `src/app/acceso-interno/route.ts` | puerta | Node: `readSession`. No es un endpoint de producto y no devuelve datos de cuenta | F1-05, en `main` |
| `src/server/auth/access.ts` | `requireSpaceAccess` | Membresía, rol de la base, 404 o 403. `assertSameSpace` para `space`, `file` y `notification` | F1-05, en `main` |
| `src/server/auth/account-state.ts` | transiciones | Funciones internas, sin ruta ni script. D-035 acepta ese alcance; la operación de producto queda diferida y no es de F1-08 | D-035 |
| `prisma/migrations/20261109180000_revoke_sessions_on_account_transition` | trigger | No está en el modelo de Prisma. `migrate diff` de la base ya migrada hacia el esquema sale vacío y no propone borrarlo. No hace falta otra migración | F1-05 |
| `src/server/db/index.ts` | cabecera | No hay listados de dominio. El conteo del registro NO filtra `deletedAt` (D-031). El 23001 ya lo traduce `toHttpError` | Hecho en lo que existe |
| `src/server/auth/login.ts` | carrera con la baja | Relee la cuenta con `FOR UPDATE` antes de crear la sesión. El Space personal borrado no se audita. CR-49-1, el helper `createSession`, sigue en BAJO | F1-05, en `main` |
| `src/server/auth/password-policy.ts` | F1-08 | El login no cambia una marca `raw`. Al cambiar la contraseña hay que guardarla como `nfc` (D-033) | F1-08 |
| `src/server/auth/session.ts` | `readSession` | Sigue revocando si observa una cuenta inactiva (F1-04). No cubre, por sí solo, la transición que nadie lee | Conservado |
| `prisma/schema.prisma` | `UserPreference.startDesktopId` | Sin FK hasta que exista `Desktop` | Fase 2 |
| `prisma/schema.prisma` | `AuditLog` | Sigue siendo modificable; falta REVOKE UPDATE/DELETE | F1-16 |

F1-04 está fusionado (`8382abf`). F1-05 está en `main` (`862e7e1`). No metáis datos reales: F1-06 no está integrado. No se borra la rama de T-1 desde aquí: ya está en `main`. La rama de F1-05 queda en `2c3b78c`. La de F1-06 (`cursor/f1-06-csrf-csp-6a9c`) no se toca desde este cierre. El 23 nov 2026, a las 08:13 UTC, Nacho reanudó el trabajo en paralelo: el CI de F1-06 es de DevOps, el fix de CR-49-1 es de Senior Developer, y F1-11 se implementa después, sobre `main`, cuando F1-06 esté integrado.
