# QA-28-5 — normalización de contraseñas

**Decidido el 9 nov 2026.** PM aceptó la opción B como [D-033](../DECISIONS.md). El código de F1-04 la aplica. F1-04 no está COMPLETED: faltan la revisión de CR, la de QA y el merge.

Nota de cierre del mismo día, sin cambiar la decisión: esa frase es del momento en que se aceptó. F1-04 quedó después COMPLETED en el PR #48.

## Decisión

Cada cuenta guarda solo el hash Argon2id y una marca:

| Marca | Qué se hashea | Quién la tiene |
| --- | --- | --- |
| `raw` | Los bytes UTF-8 exactos, sin trim, sin NFC, sin NFKC y sin casefold | Filas ya creadas. La migración pone este default y no recalcula el hash. |
| `nfc` | `password.normalize("NFC")`, y sobre esa forma la longitud 12–128, los controles, el prefijo de filtraciones y Argon2id | Altas nuevas. El registro escribe `nfc` explícitamente. |

La verificación usa **una** marca. Si falla, no se prueba la otra. Entrar no cambia la marca. F1-08, al cambiar la contraseña, la pasará a `nfc`.

Una marca ausente o que no sea `raw` ni `nfc` no autentica y no prueba las dos formas. La migración no deja nulos: el default es `raw`.

## Por qué no las otras opciones

- Dejar solo bytes exactos no cumplía QA-28-5 para las cuentas nuevas.
- Probar la cadena y también su NFC aceptaría dos contraseñas. No se hace.

Doce espacios siguen siendo válidos (D-031). No es una regla de composición.

## Dónde está

- `src/server/auth/password-policy.ts` — forma canónica, validación y la comprobación de un solo hash.
- `prisma/migrations/20261109143000_password_normalization/migration.sql` — `ADD COLUMN … DEFAULT 'raw'`.
- Pruebas: `tests/unit/password-policy.test.ts`, `tests/integration/auth.test.ts`, `tests/integration/password-migration.test.ts`.

## Copias

`scripts/backup.sh` hace `pg_dump -Fc` de toda la base. QA, sobre `a66cbcf`, ejecutó `backup.sh` (exit 0) y un `pg_restore` real con un shim de Compose, sin Docker: se conservaron marcas, hashes, relaciones, sesión y uploads. `restore.sh` salió 1 porque el shim no arranca `web`. Eso no es una restauración completa. El job Docker del CI, que sí usa Compose real, incluye ahora el `restore.sh` completo y el login raw/nfc. Hasta que ese job esté verde en el SHA nuevo, no se da por hecha.
