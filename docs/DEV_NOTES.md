# Notas de desarrollo: código a medias y TODOs

Estado a 4 nov 2026 sobre `main` (`7dd078b`), con la actualización del 9 nov 2026 (T-1 fusionado en `bc5a31e`; F1-04 en curso y **no** COMPLETED).
Formato de los comentarios: `TODO(<tarea>): <qué falta> — ver docs/TASKS.md`.

El 9 nov 2026 se quitó la fila de `tests/integration/register.test.ts` (T-1, issue #32): el test ya no construye el token «incorrecto» con `slice(0, -1) + "A"`. Esa corrección está en `main` (PR #47).

| Archivo | Línea / símbolo | Qué falta | Tarea |
| --- | --- | --- | --- |
| `src/server/http/same-origin.ts` | `assertSameOrigin` | Registro, login y logout ya exigen Origin=`APP_URL` + `X-Requested-With`. Falta el middleware CSRF común y el 415 | F1-06 |
| `src/core/security-headers.ts` | `buildCsp` | CSP con `'unsafe-inline'` en script-src y style-src; falta nonce por petición. Las cabeceras base siguen con test | F1-06 |
| `src/app/actions/appearance.ts` | `setAppearance` | La sesión ya existe, pero la acción no la lee y solo guarda cookies | F1-12 |
| `src/server/preferences/appearance.ts` | `saveAppearance`, lectura | Sin llamar todavía desde la acción (`userId` tiene que salir de la sesión) | F1-12 |
| `src/server/auth/register.ts` | invitaciones | El alta ya guarda la IP y comprueba filtraciones. La invitación sigue en 403 | F1-09 |
| `src/app/login/page.tsx` | escritorio | Tras entrar no hay app shell al que ir | F1-11 |
| `src/server/db/index.ts` | cabecera | Los listados no filtran `deletedAt` y no hay servicio de baja. El 23001 ya lo traduce `toHttpError`. El conteo del registro NO filtra `deletedAt` (D-031) | F1-05 |
| `src/server/auth/login.ts` | rutas privadas | Una sesión caducada no se lee; nadie redirige todavía las páginas privadas | F1-05 |
| `src/server/auth/password-policy.ts` | F1-08 | El login no cambia una marca `raw`. Al cambiar la contraseña hay que guardarla como `nfc` (D-033) | F1-08 |
| `src/server/auth/session.ts` | `readSession` | D-034: al observar una cuenta inactiva o borrada revoca todas sus sesiones. La transición que nadie observa no está corregida: F1-05 tiene que revocarlas en la baja, reactivación o restauración aunque no haya cookie. No hay API de baja | F1-05 |
| `prisma/schema.prisma` | `UserPreference.startDesktopId` | Sin FK hasta que exista `Desktop` | Fase 2 |
| `prisma/schema.prisma` | `AuditLog` | Sigue siendo modificable; falta REVOKE UPDATE/DELETE | F1-16 |

F1-04 no está fusionado. No metáis datos reales hasta F1-05 y F1-06. No se borra la rama de T-1 desde aquí: ya está en `main`.
