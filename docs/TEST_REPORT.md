# MY LIFE OS — Informe de pruebas (QA)

Última actualización: 4 nov 2026 · Auditoría sobre `main` en `7dd078b` (2 nov 2026). Solo se recogen resultados ejecutados de verdad.

## 1. Validación de PR (2 nov 2026)

| PR | Tarea | Resultado QA | Fusionado |
| --- | --- | --- | --- |
| [#19](https://github.com/iarabaxgroup-dev/my-life-os/pull/19) | P0-08 Docker Compose + CI Docker | VALIDADO en `30d97dd` ([comentario](https://github.com/iarabaxgroup-dev/my-life-os/pull/19#issuecomment-6582038021)) | `826ddcd` |
| [#23](https://github.com/iarabaxgroup-dev/my-life-os/pull/23) | F1-10 design system | VALIDADO en `21114f0` ([comentario](https://github.com/iarabaxgroup-dev/my-life-os/pull/23#issuecomment-6582486133)) | `b9cf965` |
| [#26](https://github.com/iarabaxgroup-dev/my-life-os/pull/26) | F1-15 copia cifrada y restauración | NO VALIDADO en `2f221f4` ([comentario](https://github.com/iarabaxgroup-dev/my-life-os/pull/26#issuecomment-6583439371)); VALIDADO en `3ed94fc` ([comentario](https://github.com/iarabaxgroup-dev/my-life-os/pull/26#issuecomment-6583679522)) | `32c3edc` |
| [#27](https://github.com/iarabaxgroup-dev/my-life-os/pull/27) | Issue #20, redacción del logger | NO VALIDADO en `8724097`; VALIDADO en `ea1d0ac` ([comentario](https://github.com/iarabaxgroup-dev/my-life-os/pull/27#issuecomment-6583532770)) | `c224e84` |
| [#28](https://github.com/iarabaxgroup-dev/my-life-os/pull/28) | F1-03 registro del primer usuario | NO VALIDADO en `9841a3a` ([comentario](https://github.com/iarabaxgroup-dev/my-life-os/pull/28#issuecomment-6583370378)); VALIDADO en `83ec32d` ([comentario](https://github.com/iarabaxgroup-dev/my-life-os/pull/28#issuecomment-6583742573)) | `0e1dbae` |

## 2. Auditoría de `main` (`7dd078b`)

| Comprobación | Resultado |
| --- | --- |
| Lint | OK: 0 errores, 12 avisos |
| Typecheck | OK |
| Prettier | OK |
| Build | OK |
| Vitest | 376/376 en 18 archivos |
| Playwright | 13/13 |
| `pnpm audit --prod` | Sin vulnerabilidades conocidas |
| gitleaks (45 commits de las ramas) | Sin fugas |
| gitleaks en `refs/pull/15/head` | 1 coincidencia: el token `ghp_` **falso** creado a propósito por QA en el PR #15 (cerrado, NO FUSIONAR) para comprobar que el CI falla. No es un secreto real y no está en ninguna rama. |
| CI [41491981235](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/41491981235) | Éxito, incluido el job Docker |
| Docker en local | **NO EJECUTADO** (no hay Docker en el equipo de QA); solo lo cubre el CI |

## 3. Copia y restauración real (F1-15)

Con PostgreSQL 18 real y los scripts reales `scripts/backup.sh` y `scripts/restore.sh`. Un shim redirigió `docker compose exec` a los binarios reales de PG18; los scripts no se modificaron.

**Datos de origen:** un usuario registrado por la API, 2001 filas de AuditLog, 3 sesiones, una invitación, un FileObject con tamaño BigInt, una notificación de 100 KB con unicode, saltos de línea y emojis, JSON anidado y un RateLimit con el valor INT máximo. Archivos subidos: uno aleatorio de 5 MB, uno vacío y nombres con espacios y «ñ».

**Copia:** cifrada con age, sin contenido legible en claro; el manifest incluye el sha256 de cada archivo.

**Restauración en instancia limpia:** verifica sumas SHA-256 y descifra antes de tocar nada; termina con «Restauración completada: 1 usuario(s)».

**Resultado: BD idéntica.**

| Elemento | Antes = Después |
| --- | --- |
| Tablas (13, incl. `_prisma_migrations`) | mismos recuentos y md5 por tabla (p. ej. AuditLog 2001 filas) |
| Restricciones | 119 |
| Índices | 32 |
| Extensiones | citext, pg_trgm, plpgsql, unaccent |
| Archivos subidos | idénticos por sha256; el archivo antiguo del destino se eliminó |

**Límite:** no se ejecutó dentro de Docker real.

## 4. Restricciones de la BD verificadas

Las 9 rechazan el dato inválido contra la BD real:

| Caso | Resultado |
| --- | --- |
| Segundo Space personal del mismo owner | Rechazado (P2002) |
| `maxDesktops` = 0 | Rechazado (CHECK) |
| `maxDesktops` = 11 | Rechazado (CHECK) |
| `accentColor` inválido | Rechazado (CHECK) |
| Email duplicado con otras mayúsculas (citext) | Rechazado (P2002) |
| Borrar owner con Space (Restrict) | Rechazado |
| SpaceMember con usuario inexistente (FK) | Rechazado (P2003) |
| `dedupeKey` de notificación repetido | Rechazado (P2002) |
| sha256 de 65 caracteres | Rechazado (P2000) |

## 5. Incidencias abiertas

| Ref. | Gravedad | Descripción |
| --- | --- | --- |
| [#24](https://github.com/iarabaxgroup-dev/my-life-os/issues/24) | BAJO | Copias: `--keep 08`, `schemaVersion` vacío, `-i` sin valor, firma del manifest |
| [#29](https://github.com/iarabaxgroup-dev/my-life-os/issues/29) | BAJO | Logger: claves `cvv`, `iban`, `mfa_code`, `seed`, `salt`; contraseña en URL con `/` |
| [#30](https://github.com/iarabaxgroup-dev/my-life-os/issues/30) | BAJO | Registro: U+2028/U+2029, puntos para F1-04, token de instalación con varias réplicas |
| T-1 ([#32](https://github.com/iarabaxgroup-dev/my-life-os/issues/32)) | BAJO | Test de registro intermitente (encontrado por Code Reviewer): falla ~1 de cada 64 ejecuciones cuando el token real termina en «A» |

**Errata (9 nov 2026).** La fila T-1 de arriba se conserva tal cual se escribió. La proporción correcta es **1 de cada 16**, no 1 de cada 64: el último carácter de un token de 32 bytes en base64url solo codifica 4 bits, así que el final «A» ocurre 1/16. No se añaden métricas ni hechos nuevos. La corrección del test está fusionada (PR #47, `bc5a31e`). La nota de que el PostgreSQL de aquellas pruebas era temporal, y de que Docker no se ejecutó en local, sigue en la sección 6.

| Commit `7dd078b` | BAJO | El mensaje («F1-03 en curso») está desfasado |

## 6. No ejecutado / no posible

- Docker en local (solo CI). El PostgreSQL de las pruebas de esta auditoría era temporal; no hubo Docker propio.
- Login, sesiones, protección de rutas y aislamiento entre usuarios: en la fecha de esta sección, **F1-04 no tenía código**. Esa frase se conserva. El estado posterior está en la sección 8 y no reescribe esta.
- Seed.

## 7. Estado final de la auditoría del 2 nov, sobre `7dd078b`

- El código de `main` (`7dd078b`) quedó **VALIDADO** en aquella auditoría.
- Aquella conclusión no describe `main` al 9 nov 2026. Ver la sección 8.

## 8. Cierre documental del 9 nov 2026 (sin pruebas nuevas de PM)

PM no ha vuelto a ejecutar la suite. Lo que sigue remite a fuentes ya escritas.

- F1-04 y F1-05 están en `main` (`862e7e1`). Sus veredictos publicados son los de los PR #48 y #49. No se repiten aquí como una corrida nueva.
- F1-06, PR #50, no está integrado. QA conservó pruebas propias del árbol `cc806b3` y dejó el CI sin jobs. El informe y el paquete están en [`cierre/2026-11-09/fuentes/`](cierre/2026-11-09/fuentes/). El registro de hashes está en [`REGISTRO.md`](cierre/2026-11-09/REGISTRO.md). Esas cifras no son una ejecución de este cierre.
- La aplicación **no está en condiciones de datos reales**. Producción local de aquellas pruebas no es un despliegue. En el momento de esta sección, las capturas finales y la auditoría nueva seguían pendientes.
- Actualización registrada el 23 nov 2026, sin ejecución nueva: el 9 nov se entregaron a Nacho las capturas (37 PNG y 2 manifiestos; ZIP con SHA-256 que empieza por `640381cb`) y la auditoría final de 12 páginas en PDF (SHA-256 que empieza por `e6049265`). La revisión independiente nueva de CR quedó pendiente. El estado vivo está en `HANDOFF.md`.
