# Notas de desarrollo: código a medias y TODOs

Estado al cierre documental del 9 nov 2026 sobre `main` (`862e7e1`). T-1 está fusionado en `bc5a31e`. F1-04 está fusionado por squash en `8382abf`. F1-05 está en `main` (squash `862e7e1`) y CR-49-1 sigue en BAJO. La fotografía del 4 nov sobre `7dd078b` queda como antecedente. Este merge incorpora F1-06 desde `main` (`f74c717`, squash del PR #50).
Formato de los comentarios: `TODO(<tarea>): <qué falta> — ver docs/TASKS.md`.

Las filas de F1-06 describen `main`. No describen el árbol del PR #50.

El 9 nov 2026 se quitó la fila de `tests/integration/register.test.ts` (T-1, issue #32): el test ya no construye el token «incorrecto» con `slice(0, -1) + "A"`. Esa corrección está en `main` (PR #47).

| Archivo | Línea / símbolo | Qué falta | Tarea |
| --- | --- | --- | --- |
| `src/server/http/mutation-guard.ts` | `evaluateApiMutation`, `evaluateActionMutation` | La API JSON exige Origin, Host, `X-Requested-With` y JSON. La acción nativa exige el mismo Origin y Host antes de mutar, sin JSON ni `X-Requested-With` (D-036, 18:11). `Next-Action` no autoriza. La verificación de CR/QA sigue pendiente | F1-06, en revisión |
| `src/core/security-headers.ts` | `buildCsp` | `script-src` con nonce y sin `unsafe-inline`. `style-src` sigue con `'unsafe-inline'` (el atributo style no admite nonce; Chromium lo aplicaba en desarrollo). El nonce lo genera el middleware | F1-06, en revisión |
| `src/app/actions/appearance.ts` | `setAppearance`, `savePreferences` | F1-12 (PR pendiente de CR y QA): con sesión, `setAppearance` guarda primero en `UserPreference` con el `userId` de la sesión y luego rehace las cookies; sin sesión (catálogo público `/dev/ui`) solo cookies. `savePreferences` exige sesión y, sin ella, devuelve `{ ok: false, code: "UNAUTHENTICATED" }` (CR59-1; el 401 HTTP sigue en la API). Las cookies llevan `Secure` si `APP_URL` es https (CR59-2). Las dos pasan antes `assertActionMutation` | F1-12 |
| `src/server/preferences/preferences.ts` | `countDesktops` | Devuelve 0 porque el modelo `Desktop` no existe todavía. Cuando exista, contar en la misma transacción con la fila de `UserPreference` bloqueada (el 409 de DSK-3 ya está probado con un contador inyectado). `LOCALES` solo acepta `es-ES` hasta que haya traducciones | F2-02, i18n |
| `src/server/auth/register.ts` | invitaciones | El alta ya guarda la IP y comprueba filtraciones. La invitación sigue en 403 | F1-09 |
| `src/app/(app)/layout.tsx`, `src/middleware.ts` | app shell | F1-11 en revisión (PR en borrador, rama `feature/f1-11-app-shell` sobre F1-06). Las siete páginas del shell son placeholders. Con forma de token, el middleware deja pasar solo esas rutas exactas y el layout llama a `readSession` antes de pintar. El login con sesión va a `/inicio`; el TODO de la página de login queda cerrado | F1-11, en revisión |
| `src/middleware.ts` | `middleware` | Edge: sin cookie válida redirige o responde 401. Con forma de token reescribe a la puerta Node, salvo las siete rutas exactas del shell (F1-11), que pasan a su layout con `Cache-Control: private, no-store`. Genera el nonce y no se fía del que mande el cliente. En la segunda pasada de `/acceso-interno` conserva `x-mylifeos-path`; un cliente que llame a la puerta directo todavía puede mandarlo, y la puerta no devuelve datos de cuenta | F1-05, en `main`; nonce de F1-06 |
| `src/app/acceso-interno/route.ts` | puerta | Node: `readSession`. No es un endpoint de producto y no devuelve datos de cuenta | F1-05, en `main` |
| `src/server/auth/access.ts` | `requireSpaceAccess` | Membresía, rol de la base, 404 o 403. `assertSameSpace` para `space`, `file` y `notification` | F1-05, en `main` |
| `src/server/auth/account-state.ts` | transiciones | Funciones internas, sin ruta ni script. D-035 acepta ese alcance; la operación de producto queda diferida y no es de F1-08 | D-035 |
| `prisma/migrations/20261109180000_revoke_sessions_on_account_transition` | trigger | No está en el modelo de Prisma. `migrate diff` de la base ya migrada hacia el esquema sale vacío y no propone borrarlo. No hace falta otra migración | F1-05 |
| `src/server/db/index.ts` | cabecera | No hay listados de dominio. El conteo del registro NO filtra `deletedAt` (D-031). El 23001 ya lo traduce `toHttpError` | Hecho en lo que existe |
| `src/server/auth/login.ts` | carrera con la baja | Reutiliza el bloqueo de `createSession`. El 401 genérico no cambia. El Space personal borrado no se audita. CR-49-1 quedó fusionado en `main` (`87bba98`, PR #54) | F1-05, en `main`; CR-49-1 integrado |
| `src/server/auth/password-policy.ts` | F1-08 | El login no cambia una marca `raw`. Al cambiar la contraseña hay que guardarla como `nfc` (D-033) | F1-08 |
| `src/server/auth/session.ts` | `readSession` | Sigue revocando si observa una cuenta inactiva (F1-04). No cubre, por sí solo, la transición que nadie lee | Conservado |
| `src/server/auth/session.ts` | `createSession` | Bloquea la fila y relee `status`/`deletedAt` en la misma transacción. No inserta si la cuenta no admite sesión. CR-49-1 quedó fusionado en `main` (`87bba98`, PR #54) | CR-49-1, integrado |
| `src/server/auth/account-row.ts` | `lockAccountRow` | Única lectura `FOR UPDATE` de la cuenta para el login, `createSession` y las transiciones internas | CR-49-1 |
| `prisma/schema.prisma` | `UserPreference.startDesktopId` | Sin FK hasta que exista `Desktop` | Fase 2 |
| `prisma/schema.prisma` | `AuditLog` | Sigue siendo modificable; falta REVOKE UPDATE/DELETE | F1-16 |

F1-04 está fusionado (`8382abf`). F1-05 está en `main` (`862e7e1`, PR #49) y no se reabre. F1-06 quedó fusionado en `main` (`f74c717`) el 23 nov 2026, 10:09 (hora de Londres). Este merge incorpora CR-49-1 desde `main` (`87bba98`, squash del PR #54), 23 nov 2026, 10:32 (hora de Londres). No se borra la rama de T-1 desde aquí: ya está en `main`. La rama de F1-05 queda en `2c3b78c`. La de F1-06 es `cursor/f1-06-csrf-csp-6a9c` porque el entorno no acepta `feature/*`; no se reutiliza la del PR #49. La de CR-49-1 es `cursor/cr-49-1-create-session-lock-fc8f` porque el entorno no acepta `fix/cr-49-1-create-session-lock`; se restauró a `d4d004a`. **Errata (9 nov 2026):** la proporción del fallo T-1 es 1/16, no 1/64. F1-11 está en el PR #57, en borrador, con base en `main`.
