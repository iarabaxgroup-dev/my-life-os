# Notas de desarrollo: código a medias y TODOs

Estado a 4 nov 2026 sobre `main` (`7dd078b`), con la actualización del 9 nov 2026 (T-1 fusionado en `bc5a31e`; F1-04 fusionado por squash en `8382abf`; F1-05 fusionado por squash en `862e7e1`; F1-06 en revisión y **no** COMPLETED).
Formato de los comentarios: `TODO(<tarea>): <qué falta> — ver docs/TASKS.md`.

El 9 nov 2026 se quitó la fila de `tests/integration/register.test.ts` (T-1, issue #32): el test ya no construye el token «incorrecto» con `slice(0, -1) + "A"`. Esa corrección está en `main` (PR #47).

| Archivo | Línea / símbolo | Qué falta | Tarea |
| --- | --- | --- | --- |
| `src/server/http/mutation-guard.ts` | `evaluateApiMutation`, `evaluateActionMutation` | La API JSON exige Origin, Host, `X-Requested-With` y JSON. La acción nativa exige el mismo Origin y Host antes de mutar, sin JSON ni `X-Requested-With` (D-036, 18:11). `Next-Action` no autoriza. La verificación de CR/QA sigue pendiente | F1-06, en revisión |
| `src/core/security-headers.ts` | `buildCsp` | `script-src` con nonce y sin `unsafe-inline`. `style-src` sigue con `'unsafe-inline'` (el atributo style no admite nonce; Chromium lo aplicaba en desarrollo). El nonce lo genera el middleware | F1-06, en revisión |
| `src/app/actions/appearance.ts` | `setAppearance`, `savePreferences` | F1-12 (PR pendiente de CR y QA): con sesión, `setAppearance` guarda primero en `UserPreference` con el `userId` de la sesión y luego rehace las cookies; sin sesión (catálogo público `/dev/ui`) solo cookies. `savePreferences` exige sesión y, sin ella, devuelve `{ ok: false, code: "UNAUTHENTICATED" }` (CR59-1; el 401 HTTP sigue en la API). Las cookies llevan `Secure` si `APP_URL` es https (CR59-2). Las dos pasan antes `assertActionMutation` | F1-12 |
| `src/server/preferences/preferences.ts` | `countDesktops` | Devuelve 0 porque el modelo `Desktop` no existe todavía. Cuando exista, contar en la misma transacción con la fila de `UserPreference` bloqueada (el 409 de DSK-3 ya está probado con un contador inyectado). `LOCALES` solo acepta `es-ES` hasta que haya traducciones | F2-02, i18n |
| `src/server/auth/register.ts` | invitaciones | El alta ya guarda la IP y comprueba filtraciones. La invitación sigue en 403 | F1-09 |
| `src/app/login/page.tsx` | escritorio | Tras entrar no hay app shell al que ir. La página de login sigue siendo pública | F1-11 |
| `src/middleware.ts` | `middleware` | Edge: sin cookie válida redirige o responde 401. Con forma de token reescribe a la puerta Node. Genera el nonce y no se fía del que mande el cliente. En la segunda pasada de `/acceso-interno` conserva `x-mylifeos-path`; un cliente que llame a la puerta directo todavía puede mandarlo, y la puerta no devuelve datos de cuenta | F1-05 hecho; nonce en F1-06, en revisión |
| `src/app/acceso-interno/route.ts` | puerta | Node: `readSession`. No es un endpoint de producto y no devuelve datos de cuenta | F1-05 hecho |
| `src/server/auth/access.ts` | `requireSpaceAccess` | Membresía, rol de la base, 404 o 403. `assertSameSpace` para `space`, `file` y `notification` | F1-05 hecho |
| `src/server/auth/account-state.ts` | transiciones | Funciones internas, sin ruta ni script. D-035 acepta ese alcance; la operación de producto queda diferida y no es de F1-08 | D-035 |
| `prisma/migrations/20261109180000_revoke_sessions_on_account_transition` | trigger | No está en el modelo de Prisma. `migrate diff` de la base ya migrada hacia el esquema sale vacío y no propone borrarlo. No hace falta otra migración | F1-05 |
| `src/server/db/index.ts` | cabecera | No hay listados de dominio. El conteo del registro NO filtra `deletedAt` (D-031). El 23001 ya lo traduce `toHttpError` | Hecho en lo que existe |
| `src/server/auth/login.ts` | carrera con la baja | Reutiliza el bloqueo de `createSession`. El 401 genérico no cambia. El Space personal borrado no se audita | F1-05 hecho; CR-49-1 en revisión |
| `src/server/auth/password-policy.ts` | F1-08 | El login no cambia una marca `raw`. Al cambiar la contraseña hay que guardarla como `nfc` (D-033) | F1-08 |
| `src/server/auth/session.ts` | `readSession` | Sigue revocando si observa una cuenta inactiva (F1-04). No cubre, por sí solo, la transición que nadie lee | Conservado |
| `src/server/auth/session.ts` | `createSession` | Bloquea la fila y relee `status`/`deletedAt` en la misma transacción. No inserta si la cuenta no admite sesión. CR-49-1 en revisión, no cerrada | CR-49-1 |
| `src/server/auth/account-row.ts` | `lockAccountRow` | Única lectura `FOR UPDATE` de la cuenta para el login, `createSession` y las transiciones internas | CR-49-1 |
| `prisma/schema.prisma` | `UserPreference.startDesktopId` | Sin FK hasta que exista `Desktop` | Fase 2 |
| `prisma/schema.prisma` | `AuditLog` | Sigue siendo modificable; falta REVOKE UPDATE/DELETE | F1-16 |

F1-04 está fusionado (`8382abf`). F1-05 está fusionado (`862e7e1`, PR #49) y no se reabre. F1-06 no está COMPLETED. No metáis datos reales hasta cerrar F1-06 con CR y QA. No se borra la rama de T-1 desde aquí: ya está en `main`. La rama de F1-06 es `cursor/f1-06-csrf-csp-6a9c` porque el entorno no acepta `feature/*`; no se reutiliza la del PR #49. **Errata (9 nov 2026):** la proporción del fallo T-1 es 1/16, no 1/64. CR-49-1 (23 nov 2026, en revisión, no cerrada) va en `cursor/cr-49-1-create-session-lock-fc8f`: el entorno impone `cursor/*` y no acepta `fix/cr-49-1-create-session-lock`.
