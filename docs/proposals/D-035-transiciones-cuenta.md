# D-035 — Baja, reactivación y restauración de cuenta

**Borrador para el Product Manager. No está aceptada. F1-05 no inventa la API.**

D-034 exige revocar todas las sesiones al dar de baja, reactivar o restaurar, aunque nadie presente la cookie. El esquema ya tiene `User.status` (`active` | `disabled`) y `User.deletedAt`. No hay contrato de ruta, de rol ni de auditoría para esas operaciones. F1-04 no añadió esa API, y F1-05 tampoco.

## Qué queda hecho, sin API nueva

- Un `UPDATE` que **cambia** `status` o `deletedAt` borra las sesiones de esa cuenta en la misma transacción (trigger `user_account_transition_revoke_sessions`). Un no-op, o un `UPDATE` que solo toca `lastLoginAt`, no las borra.
- El login vuelve a leer la fila con `FOR UPDATE` y solo crea sesión si `status = active` y `deletedAt` es nulo. Si la transición gana la carrera, no queda sesión. Si el login gana, la transición borra esa sesión al confirmarse.
- Funciones internas `deactivateAccount`, `reactivateAccount`, `retireAccount` y `restoreAccount`. Bloquean la fila y cambian un solo campo. Reactivar no quita `deletedAt`. Restaurar no cambia `status`. No tienen ruta HTTP.
- `readSession` sigue revocando si observa una cuenta inactiva que todavía tiene una fila de sesión (garantía de F1-04, por ejemplo una fila insertada después de la baja). Eso no sustituye a la transición.

El login nuevo solo funciona cuando se cumplen las dos condiciones que ya tenía F1-04.

## Qué tiene que decidir el PM

1. **¿Hay operación pública en v1?** (a) ninguna, solo el invariante de base; (b) script local, como el de contraseña; (c) API autenticada. Hoy no hay ninguna de las tres.
2. **Si hay API, quién la llama.** El propio usuario con reautenticación (D-025), un `instanceRole = admin`, o ambos. El admin de instancia **no** lee Spaces ajenos (D-020): F1-05 no le da un atajo.
3. **Qué es «baja».** Solo `disabled`, solo `deletedAt`, o las dos a la vez. Hoy son transiciones separadas.
4. **Si reactivar exige `deletedAt` nulo y restaurar exige `status = active`**, o siguen siendo independientes, como ahora.
5. **Nombre de la acción de AuditLog**, si debe haberla. La transición no escribe auditoría para no inventar el nombre.
6. **Cuerpo HTTP, códigos e idempotencia** de esa operación, si se aprueba.
7. **Matriz de roles.** F1-05 solo aplica esto, porque los tres roles ya están en el esquema: miembro activo de un Space no borrado; `read` = viewer, editor u owner; `write` = editor u owner. Sin membresía, Space inexistente o borrado, o cuenta inactiva o borrada → 404 idéntico, sin escribir. Membresía con rol insuficiente → 403, sin nombrar el recurso. ¿Ese 403 se queda o también debe ser 404? La matriz por módulo (borrar miembros, invitar, exportar) no está hecha.
8. **`SpaceMember` no tiene `deletedAt`.** Quitar un miembro sería borrar la fila. No se ha implementado: encaja con F1-09, no con esta tarea.

Hasta esa decisión, F1-05 no expone la operación y no la marca como cerrada.
