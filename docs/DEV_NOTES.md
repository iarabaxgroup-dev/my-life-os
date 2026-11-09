# Notas de desarrollo: código a medias y TODOs

Estado a 4 nov 2026 sobre `main` (`7dd078b`). Solo comentarios en el código; ningún cambio de comportamiento.
Formato de los comentarios: `TODO(<tarea>): <qué falta> — ver docs/TASKS.md`.

El 9 nov 2026 se quitó la fila de `tests/integration/register.test.ts` (T-1, issue #32): el test ya no construye el token «incorrecto» con `slice(0, -1) + "A"`. El resto de la tabla sigue igual.

| Archivo | Línea / símbolo | Qué falta | Tarea |
| --- | --- | --- | --- |
| `src/server/http/same-origin.ts` | `assertSameOrigin` | Solo Origin=`APP_URL` + `X-Requested-With`; falta el middleware CSRF común para todas las mutaciones | F1-06 |
| `src/core/security-headers.ts` | `buildCsp` | CSP con `'unsafe-inline'` en script-src y style-src; falta nonce por petición | F1-06 |
| `src/app/actions/appearance.ts` | `setAppearance` | No comprueba sesión y solo guarda cookies; «persiste en BD» pasó de F1-10 a F1-12 | F1-12 |
| `src/server/preferences/appearance.ts` | `saveAppearance`, lectura | Sin llamar todavía desde la acción (necesita `session.userId`) | F1-12 |
| `src/server/auth/register.ts` | `register` | No crea sesión; IP del cliente en AuditLog (D-023); invitaciones | F1-04, F1-09 |
| `src/app/api/v1/auth/register/route.ts` | `POST` | Crear sesión y devolver cookie | F1-04 |
| `src/app/register/page.tsx`, `register-form.tsx` | enlace / tras registro | Enlace a `/login` e inicio de sesión automático | F1-04 |
| `src/server/db/index.ts` | cabecera | Ninguna consulta filtra `deletedAt`; no hay servicio de baja de usuario (delete directo → 23001 por `Restrict`) | F1-04/F1-05 (el conteo del registro NO filtra `deletedAt`, D-031) |
| `src/core/errors/index.ts` | `toHttpError` | El 23001 de Postgres (FK `Restrict`) no se traduce a 409 CONFLICT (D-029) | F1-04/F1-05 |
| `src/app/register/page.tsx` | `registrationOpen` | Fail-open: si falla la consulta a BD devuelve `true` (el POST sigue cerrado) | F1-04 |
| `prisma/schema.prisma` | `UserPreference.startDesktopId` | Sin FK hasta que exista `Desktop` | Fase 2 |
| `prisma/schema.prisma` | `AuditLog` | Sigue siendo modificable; falta REVOKE UPDATE/DELETE | F1-16 |

Además, no hay login ni sesiones (F1-04): no metáis datos reales todavía.
