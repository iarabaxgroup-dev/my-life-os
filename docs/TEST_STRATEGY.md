# MY LIFE OS — Estrategia de pruebas

QA Engineer · v1.0 · 4 nov 2026 · alineada con `main` en `7dd078b`. Sustituye al borrador v0.2 del PR #4 (P0-05).

Leyenda de estado: **ACTIVO** (existe y se ejecuta), **DISEÑADO, NO PROBABLE AÚN** (el código todavía no existe), **PENDIENTE** (existe pero falta la prueba).

## 1. Principios

- Una funcionalidad solo está validada si sus pruebas se han ejecutado y superado. Lo que no se ejecuta se marca como **NO EJECUTADO** en `TEST_REPORT.md`.
- Las pruebas usan siempre bases de datos aisladas que se crean y destruyen en cada ejecución. **Nunca datos reales.**
- QA no modifica código de producción. Los fallos se devuelven a Senior Developer como incidencias.
- Ningún secreto real en tests, fixtures ni evidencias.

## 2. Herramientas (ACTIVO)

| Nivel | Herramienta | Dónde |
| --- | --- | --- |
| Unitario | Vitest | `tests/unit/` |
| Integración | Vitest + PostgreSQL 18 real embebido (`embedded-postgres`, `tests/helpers/embedded-pg.ts`) | `tests/integration/` |
| E2E | Playwright (Chromium) contra `scripts/e2e-server.mts`, que levanta una BD aislada y la borra al parar | `tests/e2e/` |
| Accesibilidad | `@axe-core/playwright` | `tests/e2e/design-system.spec.ts` |
| Dependencias | `pnpm audit` (CI: `--audit-level=high`) | CI |
| Secretos | gitleaks sobre todo el historial | CI (job `Secret scan`) |
| Contenedores | Job Docker Compose del CI: build, arranque, solo `127.0.0.1`, BD no publicada (D-015), usuarios de los contenedores | CI |
| Formato y tipos | prettier, ESLint, `tsc` | CI |

Copias de seguridad (F1-15): prueba real de `scripts/backup.sh` y `scripts/restore.sh` con restauración en una instancia limpia y comparación por tabla (recuentos y md5), restricciones, índices, extensiones y sha256 de los archivos subidos.

## 3. Niveles de prueba

- **Unitario:** validaciones Zod, logger y redacción de secretos, tokens de diseño, cabeceras de seguridad, entorno.
- **Integración:** esquema y restricciones de la BD, registro (servicio y ruta), apariencia.
- **E2E:** smoke, registro, design system (con axe) y cabeceras de seguridad.
- **Regresión:** la suite completa se ejecuta en CI en cada PR y en `main`.
- **Accesibilidad:** axe sin violaciones en las pantallas existentes, temas claro y oscuro, navegación con teclado. Se ampliará a cada pantalla nueva.

## 4. Regla de fusión

Un PR solo se fusiona si, **sobre el mismo SHA**:

1. el CI está en verde,
2. Code Reviewer ha dado **APROBADO**, y
3. QA ha dado **VALIDADO**.

Si llega un commit nuevo, las tres condiciones se vuelven a cumplir sobre el nuevo SHA.

## 5. Formato de incidencia

Cada incidencia (comentario de PR o issue) incluye:

- ID (p. ej. `QA-28-5`), módulo, PR/commit y SHA.
- Pasos para reproducirla.
- Resultado esperado y resultado real.
- Evidencia: comando, salida, traza de Playwright o captura (sin secretos).
- Gravedad: **CRÍTICO / ALTO / MEDIO / BAJO**.

Tras la corrección se vuelve a probar y se ejecuta la regresión.

## 6. Criterios de salida por fase

- 100 % de los escenarios CRÍTICOS y ALTOS ejecutados y superados.
- Ninguna incidencia CRÍTICA ni ALTA abierta.
- Regresión en verde en CI.
- `TEST_REPORT.md` actualizado con lo ejecutado, superado, fallido y no ejecutado.

## 7. Plan de QA para F1-04 (login y sesiones) — histórico, ya fusionado

F1-04 está fusionado en `main` (`8382abf`, head `3fa2d76`, CI run 42646589060). CR lo aprobó con observaciones y QA lo validó sobre ese head (420 tests, 25 e2e; QA no ejecutó Docker en local). El texto de abajo se conserva: describe lo que QA exigió y los rechazos de `a66cbcf` y `812b2c0`, y el fallo e2e de CI en `a2e4cd2`. No se reescribe como si aquellos SHA hubieran quedado validados.

**Actualización 9 nov 2026, cierre documental.** F1-05 está COMPLETED: squash `862e7e1` desde el head `2c3b78c`, PR #49. CR APROBADO con observaciones y QA VALIDADO son informes coordinados por PM (comentarios 6746613642 y 6746616077), no revisiones del usuario. CI 42660262496, tres jobs en verde, sobre `2c3b78c`. QA corrió 442 tests y 27 e2e dos veces en `118f462` y contrastó el delta documental al head final. Sonda nativa `pg_dump`/`pg_restore` sí; Docker propio no; la restauración cifrada del head final es la evidencia de CI. CR-49-1 sigue BAJO. No es aptitud para datos reales. F1-06 está en el PR #50, sin aprobación final, sin validación global y sin integrar. PM no ha repetido esas pruebas al escribir esta frase. El detalle está en [`cierre/2026-11-09/REGISTRO.md`](cierre/2026-11-09/REGISTRO.md).

Actualización que estaba vigente antes del merge (9 nov 2026, PR #48): CR rechazó `a66cbcf` y QA no lo validó. Hay login, logout, cookie, rate limit por IP y por identidad de correo, IP, comprobación por prefijo y D-033 (`raw`/`nfc`). Cuando se revisó el SHA nuevo, QA exigió:

- **Login y cierre de sesión:** credenciales correctas, incorrectas, usuario inexistente (mismo mensaje y tiempo similar).
- **Traducción 23001 → 409 (D-029):** test que demuestre que borrar un usuario/Space con dependencias no devuelve un 500 ni un error en bruto de PostgreSQL, sino 409.
- **Limitación de intentos:** N fallos bloquean; el contador se reinicia como indique la especificación.
- **Contraseñas Unicode (QA-28-5, D-033):** un alta nueva (NFC) entra igual en NFC o en NFD. Una cuenta `raw` solo entra con la forma exacta, sin fallback y sin cambiar de marca al iniciar sesión.
- **Caducidad de sesión:** la sesión caducada redirige al login y no da acceso a la API.
- **Protección de rutas:** sin sesión no se accede a nada privado, ni en la UI ni en la API.
- **Aislamiento entre usuarios (IDOR):** el usuario B no puede leer, editar ni borrar nada de A cambiando IDs; esperado 404 y BD sin cambios.
- **Limitación de intentos también en el registro**, y la IP del intento guardada en `AuditLog`.
- **Cookie de sesión** con `HttpOnly`, `SameSite` y `Secure`; en la BD solo se guarda el hash del token, nunca el token en claro.
- **Rotación de sesión:** cada login genera un id de sesión nuevo (sin fijación de sesión) y el logout la invalida en el servidor (la cookie antigua deja de valer).
- **Contraseñas filtradas:** se rechazan las contraseñas conocidas como comprometidas, según defina la especificación.
- **Sin filtraciones:** ni la contraseña ni el token aparecen en respuestas, errores ni logs.
- Pendientes BAJO del issue #30 que dependen de F1-04.

## 8. Pendiente

- Docker no se puede ejecutar en el equipo de QA; la parte Docker solo la cubre el CI.
- T-1 (issue #32) quedó corregido y fusionado el 9 nov 2026 (PR #47, `bc5a31e`). **Errata (9 nov 2026):** la nota histórica de `TEST_REPORT` decía «~1 de cada 64». La proporción correcta es 1 de cada 16. Esa fila del informe no se borra. No se inventan métricas. La nota de PostgreSQL temporal y de Docker no ejecutado en local sigue en la sección 6 del informe.
- QA, PR #48, SHA `a66cbcf`: la primera ejecución e2e fue 15 pasadas, 1 fallida y 1 no ejecutada (el segundo login tras logout no cambió de pantalla en 5 s). La segunda fue 17/17. El CI de `a2e4cd2` lo repitió: el mismo `toBeVisible` de 5 s falló y Playwright reintentó el archivo; ese reintento chocó con «Crear cuenta» porque la base ya tenía el usuario. No se sube el timeout. El botón espera al manejador; eso no cubre `HTMLFormElement.submit()`.
- QA no validó `812b2c0` (CR-48-6): `submit()` hace GET y la query lleva la contraseña y, en el registro, el código de instalación. Click, Enter y `requestSubmit` ya eran POST. No es un ataque remoto por sí solo: hace falta script en la página. El CI verde y la restauración de ese SHA son solo de ese SHA.
- Escenarios de fases 2 a 7 (escritorios, organización, segundo cerebro, alimentación, finanzas, identidad digital): **DISEÑADOS, NO PROBABLES AÚN**. Se mantienen los del borrador del PR #4 como base y se detallarán al especificar cada tarea.
- Seed: no ejecutado en la auditoría.
