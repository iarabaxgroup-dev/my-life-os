# Propuesta QA-28-5 — normalización de contraseñas

Para PM. **No es una decisión aceptada.** El código de F1-04 no la aplica.

Fecha: 9 nov 2026. Relacionado con el comentario de QA en el PR #28 (`9841a3a`) y con `docs/TEST_STRATEGY.md` §7.

## Qué hace el código hoy

La contraseña se valida y se hashea **con los bytes exactos** que llegan en el JSON (UTF-8). No hay `.trim()`, ni `normalize("NFC")`, ni un segundo intento.

| Sitio | Qué pasa |
| --- | --- |
| `src/server/auth/register.ts` (`passwordSchema`) | Longitud 12–128 y sin caracteres de control (`\p{Cc}`). Nada más. |
| `src/server/auth/login.ts` | Usa el mismo `passwordSchema`. |
| `src/server/auth/password.ts` | Argon2id `m=19456,t=2,p=1`. El hash es de esa cadena, no de otra forma Unicode. |
| D-031 | 12–128 sin reglas de composición. Doce espacios siguen siendo válidos. |
| Issue #30 / QA-28-5 | Pregunta abierta: ¿NFC igual en el registro y en el login? |

Una «é» precompuesta (`U+00E9`) y la misma «é» en NFD (`e` + `U+0301`) son contraseñas distintas. Quien se registró con una no entra con la otra.

Pruebas que fijan esto (tienen que seguir en rojo si alguien mete NFC o un segundo intento sin cambiarlas a propósito):

- `tests/unit/register-schema.test.ts` — el schema devuelve la misma cadena.
- `tests/integration/auth.test.ts` — «QA-28-5 sin decidir: NFC y NFD no entran la una por la otra».

## Qué pide QA

`TEST_STRATEGY.md` §7: una contraseña registrada en NFC tiene que servir en NFD, y al revés, **de forma coherente con el registro**.

Eso solo es verdad si registro y login aplican **la misma** función antes de hashear o de verificar. No vale normalizar solo en uno de los dos.

QA también apuntó que doce espacios pasan. Eso **no** se cambia aquí: D-031 prohíbe reglas de composición. Si esa cadena está en un corpus de filtraciones, la rechaza la comprobación por prefijo; si no, se acepta.

## Por qué no está hecho en este PR

No hay usuarios reales (no se han metido datos). El seed (`prisma/seed.ts`) no tiene un hash Argon2. Aun así, en cuanto se registre la primera cuenta, su hash queda atado a la forma que se usó ese día.

Un cambio silencioso a NFC **después** de ese registro rompe la entrada si el teclado mandó NFD. Un fallback que pruebe la cadena tal cual y también su NFC acepta **dos contraseñas distintas** sin una política. Este PR no hace ni lo uno ni lo otro.

## Opciones

### A — Dejar los bytes exactos

No se toca el hash. NFC y NFD siguen siendo distintas. No hay migración.

Cumple D-031 y el código actual. **No** cumple el criterio de `TEST_STRATEGY.md` §7. El riesgo es de uso: macOS y algunos teclados mandan NFD y un formulario web suele mandar NFC, así que la misma persona puede no poder entrar.

### B — NFC solo en hashes nuevos, con una marca (recomendada si PM quiere cerrar QA-28-5)

1. Columna nueva en `User`, por ejemplo `passwordNormalization`, con valores `raw` o `nfc`. Default `raw`. Migración de Prisma, sin tocar hashes ya guardados.
2. Una sola función, usada en el registro y en el login (y, cuando exista, en F1-08 al cambiar la contraseña):
   - `raw`: verificar solo la cadena recibida.
   - `nfc`: verificar solo `password.normalize("NFC")`.
3. **No** probar las dos. Si la marca es `nfc`, una cadena NFD entra porque se normaliza a la misma NFC antes de Argon2. Si la marca es `raw`, solo entra la forma original.
4. Cuentas que ya existan se quedan en `raw` hasta que cambien la contraseña (F1-08), y ese cambio las pasa a `nfc`.
5. Si PM aprueba esto **antes** de que Nacho se registre, el primer alta puede nacer ya en `nfc` y no hace falta convivir con hashes `raw` de personas reales. Hoy el único hash no válido es el del seed.

Archivos a tocar cuando esté aceptada: `prisma/schema.prisma` y una migración, `src/server/auth/register.ts`, `src/server/auth/login.ts`, `src/server/auth/password.ts` (la función compartida), `docs/DECISIONS.md` (la decisión, la escribe PM), `docs/API_SPEC.md` y `docs/DATABASE_SCHEMA.md`. La prueba de `auth.test.ts` se invierte para el caso `nfc` y se añade otra que, con marca `raw`, sigue rechazando la otra forma.

### C — Probar la cadena y, si falla, la NFC

No la recomiendo. Acepta dos secretos distintos para la misma cuenta y no es lo que pide «de forma coherente con el registro»: el registro solo guardó una.

## Qué hace falta de PM

Elegir A o B y escribirlo en `docs/DECISIONS.md`. Hasta entonces F1-04 no puede pasar a COMPLETED por este criterio, aunque el resto del login esté implementado. La rama no debe declararse terminada mientras esta línea siga abierta.
