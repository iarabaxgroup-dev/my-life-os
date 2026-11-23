# D-035 — Alcance de la baja de cuenta en F1-05

**Decisión de alcance aceptada.** Product Manager, 9 nov 2026, 16:57 (Londres). No es una prueba ni una aprobación técnica. Code Reviewer y QA tienen que verificar, sobre el SHA final del PR #49, las transiciones, el rollback y las carreras.

D-034 exige revocar todas las sesiones al dar de baja, reactivar o restaurar, aunque nadie presente la cookie. No exige una API de gestión de cuentas. F1-04 no cubría la transición que nadie observa y no añadió esa API. Ese caso no es una limitación residual aceptable de F1-05.

## Alcance aceptado para F1-05

- Invariante transaccional en la base: un `UPDATE` que cambia `status` o `deletedAt` borra las sesiones de esa cuenta en la misma transacción (trigger `user_account_transition_revoke_sessions`). Un no-op, o un `UPDATE` que solo toca `lastLoginAt`, no las borra.
- Coordinación con el login: relee la fila con `FOR UPDATE` y solo crea sesión si `status = active` y `deletedAt` es nulo. Si la transición gana la carrera, no queda sesión. Si el login gana, la transición borra esa sesión al confirmarse.
- `readSession` sigue revocando si observa una cuenta inactiva que todavía tiene una fila de sesión. Es la garantía de F1-04 y no sustituye a la transición.
- No hay API ni script operativo en este PR.
- Los contratos que ya están no cambian: otro Space, membresía ausente, cuenta inactiva o borrada, Space o archivo borrado → 404, sin escribir. Membresía con rol insuficiente para `write` → 403, sin nombrar el recurso. `read` sigue siendo viewer, editor u owner; `write`, editor u owner.

La verificación técnica de ese alcance sigue pendiente de CR y QA. Aceptar el alcance no la da por hecha.

**Cierre documental (9 nov 2026).** El PR #49 se fusionó por squash `862e7e1` desde `2c3b78c`. CR APROBADO con observaciones y QA VALIDADO quedaron publicados por PM en los comentarios 6746613642 y 6746616077. Son informes coordinados, no revisiones del usuario. El párrafo de arriba se conserva: era el estado de la decisión cuando se aceptó el alcance. No convierte esta nota en aptitud para datos reales. CR-49-1 permanece como observación BAJO. El detalle está en [`../cierre/2026-11-09/REGISTRO.md`](../cierre/2026-11-09/REGISTRO.md).

## Actualización 23 nov 2026

CR-49-1 está en revisión y no está cerrada. El helper que inserta la sesión hace la misma relectura con `FOR UPDATE` que el login, en la misma transacción, y no inserta si la cuenta no está activa o tiene `deletedAt`. El login reutiliza esa lectura. No añade API, no cambia los contratos 401, 403 y 404, y no es una aprobación técnica.

## Diferido, sin asignar

Actor, permisos, cuerpos, rutas y operaciones de producto. No se asignan a F1-08. No se decide si estarán disponibles en toda la v1. Las dos columnas (`status` y `deletedAt`) siguen siendo transiciones separadas: reactivar no quita `deletedAt` y restaurar no cambia `status`. El nombre de una acción de AuditLog para una operación de producto tampoco se decide aquí. `SpaceMember` no tiene `deletedAt`; quitar un miembro no forma parte de esta decisión.
