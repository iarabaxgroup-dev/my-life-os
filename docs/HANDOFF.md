# MY LIFE OS: traspaso (HANDOFF)

**Pausa (histórico):** lunes 2 nov 2026, 18:30 (hora de Madrid), por orden de Nacho al acercarse al límite semanal de uso. El equipo quedó parado hasta que Nacho lo dijera.
**Retoma parcial T-1:** lunes 9 nov 2026. Nacho autorizó solo la corrección del test intermitente T-1 ([issue #32](https://github.com/iarabaxgroup-dev/my-life-os/issues/32)). Ese arreglo está fusionado.
**Retoma F1-04:** lunes 9 nov 2026, 14:21 (hora de Madrid). Nacho autoriza continuar. `main` incluye T-1 en `bc5a31ec60ef3bcbd4652c387b77a8d9291b8867` (PR #47, squash). QA-28-5 quedó cerrado con D-033 ([propuesta](proposals/QA-28-5-normalizacion-contrasenas.md)).
**F1-04 fusionado:** lunes 9 nov 2026. Squash `8382abff0411d2ba2f9f5825341eac025f40fdca` desde el head `3fa2d769147ea94f5032cb8f1f1d158e787d12fa` (PR #48). CR APROBADO con observaciones (review 5828562917) y QA VALIDADO (comentario 6744589026) sobre ese head. CI verde: run 42646589060 (420 tests, 25 e2e). QA comprobó el log de CI, incluida la restauración, y no ejecutó Docker en local. Se conservan el rechazo de `a66cbcf` y `812b2c0` y el fallo e2e de CI en `a2e4cd211d36` (run 42641215146). D-034, si nadie presenta la cookie, no quedó resuelto en F1-04. La rama `cursor/f1-04-login-sessions-4fb7` fue una excepción del entorno; no se reutiliza.
**F1-05 en revisión:** mismo día, PR #49, rama nueva `cursor/f1-05-route-isolation-ff3e`. El entorno impone `cursor/*` y no acepta `feature/*`; no se elude ni se trabaja sobre `main`. No está COMPLETED. [D-035](proposals/D-035-transiciones-cuenta.md) es decisión de alcance aceptada (9 nov 2026, 16:57, Londres): invariante en la base y coordinación con el login, sin API ni script. No es aprobación técnica. Actor, permisos, cuerpos, rutas y operaciones de producto quedan diferidos y no son de F1-08.
**CR-49-1 en revisión, no cerrada:** lunes 23 nov 2026. Nacho autorizó ese día reanudar el trabajo; el PM coordina. Base `862e7e184c7bf1ef9c17dc6db508741a76c5d075`. `createSession` bloquea la fila de la cuenta y relee `status`/`deletedAt` en la misma transacción; no inserta si la cuenta no está activa y sin borrar. El login reutiliza esa lectura. No hay migración. Los contratos 401, 403 y 404 no cambian. La rama es `cursor/cr-49-1-create-session-lock-fc8f` porque el entorno impone `cursor/*` y no acepta `fix/cr-49-1-create-session-lock`. No se tocan los PR #50, #51 ni #52. F1-05 no pasa a COMPLETED. No se empieza F1-11. El agente en la nube subió la rama y se cortó antes de abrir el PR; con el uso de agentes en la nube agotado, Nacho ordenó buscar otra vía y el PR se terminó en local, en el ordenador del Senior Developer, sin agente en la nube. La rama se mantiene para no duplicarla. Las pruebas locales no sustituyen al CI verde sobre el mismo SHA.
**Actualizado:** 23 nov 2026, con CR-49-1 en revisión. La auditoría del 2 nov no se reescribe: [`AUDIT_2026-11-02.md`](AUDIT_2026-11-02.md). El código a medias sigue marcado con `TODO(<tarea>)` (ver §2).

## 1. Terminado (en `main`)
| Tarea | Qué | PR |
|---|---|---|
| P0-01, P0-02, P0-06, P0-07, P0-08, P0-09, P0-10 | Repo, docs base, CI (gitleaks, Node, Docker), Next.js 15 + Prisma 6, Docker Compose endurecido | #1, #2, #3, #5, #7, #19 |
| F1-01 | Esquema base (User, Space, Membership, preferencias, AuditLog…) y D-029 | #17, #18 |
| F1-02 | Logger con ocultación de secretos (y sus arreglos de #20) | #8, #27 |
| F1-03 | Registro del primer usuario con `SETUP_TOKEN` (D-031, D-032) | #28 |
| F1-04 | Login, logout, cookie, rate limit y D-033. Squash `8382abf` desde `3fa2d76`. No incluye el caso de D-034 que nadie observa | #48 |
| F1-10 | Design system: tokens, temas y 6 acentos (persistencia en cookie) | #23 |
| F1-15 | Copias cifradas con age y restauración segura (D-027, D-030) | #26 |
| Docs | Decisiones D-001…D-032, API_SPEC de `/auth/register`, DEPLOYMENT «Primer arranque» | #22, #25 |

## 2. A medias o abierto
- **Código a medias** (marcado con comentarios `TODO(<tarea>)` en el [PR #37](https://github.com/iarabaxgroup-dev/my-life-os/pull/37), sin cambiar lógica; fichero y línea de cada uno en `docs/DEV_NOTES.md`):
  - **F1-04 está en `main`.** El caso de D-034 que nadie observa no formaba parte de ese merge.
  - **F1-05 (en revisión, no COMPLETED):** protección de rutas, `requireSpaceAccess` y revocación al cambiar `status` o `deletedAt`. **No hay que meter datos reales** hasta cerrar F1-05 y F1-06. D-035 acepta el alcance sin API de baja. El caso sin observación no es una limitación residual; CR y QA siguen la verificación.
  - **F1-09:** no se aceptan invitaciones. La IP de auditoría del registro y del login ya se rellena en la rama de F1-04 (D-023).
  - **F1-06:** CSRF solo con Origin exacto y `X-Requested-With` en registro, login y logout; falta el middleware común. La CSP sigue con `'unsafe-inline'`, sin nonce.
  - **F1-12:** la apariencia solo se guarda en cookies. La sesión ya existe, pero `setAppearance` todavía no la usa.
  - **D-029:** un borrado directo sigue chocando con Restrict; `toHttpError` responde 409 también si el 23001 llega como P2010 (`meta.code`). No hay listados de dominio. El conteo del registro no filtra `deletedAt` (D-031). Si la página de registro no puede leer la BD, no enseña el formulario.
  - **D-034:** leer una sesión de una cuenta inactiva sigue revocando las suyas (F1-04). F1-05 añade el trigger: el cambio de `status` o `deletedAt` las borra aunque nadie presente la cookie. D-035 acepta ese alcance, sin API. La verificación técnica sigue pendiente.
  - **CR-49-1 (23 nov 2026, en revisión, no cerrada):** `createSession` bloquea y relee la cuenta antes de insertar. El login usa esa lectura. No hay migración y F1-05 no queda COMPLETED.
  - **F1-16:** AuditLog sigue siendo modificable. **Fase 2:** `startDesktopId` sin FK hasta que exista Desktop.
  - **T-1 ([issue #32](https://github.com/iarabaxgroup-dev/my-life-os/issues/32)):** fusionado el 9 nov 2026 (PR #47, `bc5a31e`). `slice(0,-1)+"A"` coincidía con el token real cuando este acababa en «A»; en un token de 32 bytes en base64url eso ocurre 1 de cada 16 (el último carácter solo codifica 4 bits), no 1 de cada 64. El candidato nuevo cambia ese carácter («A»→«B», cualquier otro→«A») y el rechazo se comprueba con finales fijos, sin azar.
  - **Ramas:** `feature/f1-04-login-sessions` no se reutiliza. `cursor/f1-04-login-sessions-4fb7` fue la excepción del PR #48 y ya está fusionada. F1-05 va en `cursor/f1-05-route-isolation-ff3e` (el entorno no acepta `feature/*`).
- **PR abiertos:**
  - #4: estrategia de QA (P0-05, en REVIEW).
  - #9 a #12: Dependabot de las GitHub Actions. El #12 (`actions/checkout`) ya pasa, pero con un CI antiguo sin el job de Docker. Nacho decide si se fusionan.
  - #31: este traspaso. QA y DevOps suben sus documentos (`TEST_STRATEGY` en el #4, `TEST_REPORT.md`, `docs/OPERATIONS.md`) y Code Reviewer las revisiones en `docs/reviews/` (PR #34).
- **Issues de hallazgos BAJO (ninguno bloquea):**
  - #21: F1-01 (embedded-postgres en versión beta, D-018). Responsable: DevOps.
  - #24: Docker y copias, incluidos los digests de imágenes, `read_only` en `web`, la firma del manifiesto, `--keep 08`, `schemaVersion` y `-i` sin valor.
  - #29: logger, incluidos `cvv`, `iban`, `mfa_code`, `seed`, `salt`, la URL con `/` y `bearer`.
  - #30: registro, incluidos `U+2028`/`U+2029` y el token con varias réplicas.
- **Otros pendientes:**
  - P0-03 **BLOQUEADA**: el paquete de Docker no está disponible en el ordenador compartido. Docker solo se prueba en CI.
  - P0-04: revisión de seguridad de la arquitectura (IN_PROGRESS).
  - El placeholder `POSTGRES_PASSWORD` de `.env.example` debería quedar vacío.
- **Riesgos de GitHub ([issue #36](https://github.com/iarabaxgroup-dev/my-life-os/issues/36), ver `docs/OPERATIONS.md`):** todos los agentes usan la cuenta admin `iarabaxgroup-dev`, con un token (`repo`, `workflow`, `gist`, `read:org`) en texto plano en el ordenador compartido (MEDIO); `main` sin protección técnica en GitHub Free (MEDIO; todo ha entrado por PR); alertas de Dependabot desactivadas; 2FA sin comprobar; 9 ramas fusionadas sin borrar (entre ellas `feature/p0-08-docker-compose`).
- **Necesita a Nacho:** quitar `gist` y confirmar 2FA; activar las alertas de Dependabot; autorizar el borrado de ramas fusionadas; decidir los PR #4 y #9-#12; cómo probar Docker de verdad; tema por defecto `dark` (NFR-11); cuándo instalar las librerías de ARCHITECTURE §3.

## 3. Qué falta
- **Fase 1, pendientes:** F1-05 (en revisión, no COMPLETED), F1-06, F1-07, F1-08, F1-09, F1-11, F1-12, F1-13, F1-14 y F1-16. F1-04 está en `main` y no se reabre. Los criterios están en `TASKS.md`.
- **Fase 2:** F2-01 a F2-12.
- **Fases 3 a 9:** según `PLAN.md`. Se detallan en `TASKS.md` al cerrar la Fase 2.

## 4. Cómo retomar (en este orden)
1. **Nacho** avisa en el grupo. **PM** reactiva la vigilancia de uso (reactivada el 4 nov) y fusiona este traspaso cuando tenga el APROBADO de CR.
2. **Senior Developer**: F1-04 ya está en `main` (PR #48). Lo que queda de esa historia, sin reabrirla: Argon2id sin bajar parámetros, sesión nueva por login, token solo hasheado, cookie HttpOnly y SameSite=Lax (`Secure` si `APP_URL` es `https://`), rate limit, D-033 y el POST nativo de los formularios. D-034 al **leer** una sesión inactiva quedó en ese merge. La transición que nadie lee es F1-05.
   El trabajo abierto es **solo F1-05**, PR #49, en `cursor/f1-05-route-isolation-ff3e`:
   - Páginas fuera de la lista pública, sin sesión válida, redirigen a `/login`. La API privada responde 401 genérico.
   - `requireSpaceAccess` / `assertSameSpace`: otro Space o un id ajeno → 404, sin escribir.
   - Trigger: cambiar `status` o `deletedAt` borra las sesiones en la misma transacción. El login bloquea la fila y solo crea sesión si el contrato de F1-04 lo permite.
   - No hay ruta ni script de baja. D-035 acepta ese alcance (16:57, Londres) y no asigna la operación de producto a F1-08. No se empieza F1-06 ni F1-08.
   El seguimiento abierto el 23 nov 2026 es **CR-49-1**, en `cursor/cr-49-1-create-session-lock-fc8f` (el entorno no acepta `fix/*`). `createSession` hace el mismo bloqueo que el login. Está en revisión, no cerrada. No se empieza F1-11 ni se tocan los PR #50, #51 y #52.

T-1 (issue #32) no forma parte de F1-04. Ya está fusionado (PR #47).

3. **Code Reviewer y QA**: lo primero es el PR de F1-05, sobre su SHA final. F1-04 ya tiene APROBADO y VALIDADO en `3fa2d76`.
4. **Después, y solo cuando F1-05 esté fusionado**:
   - F1-06 (CSP con nonce, CSRF y el 415 por `Content-Type`). Tiene que fusionarse antes de cualquier PR que muestre contenido de usuarios.
   - Luego F1-11, F1-12 y F1-13. En F1-12, `saveAppearance` toma el `userId` de la sesión.
5. **DevOps**: los issues #24 y #21, el PR #12, las copias diarias desde el worker (F1-14) y el perfil HTTPS para la LAN.
6. **QA**: `TEST_REPORT.md`, actualizar `TEST_STRATEGY` y volver a probar los issues #24, #29 y #30 cuando se arreglen.

## Reglas que siguen vigentes
- Sin datos reales ni acceso desde la red local hasta cerrar F1-05 y F1-06. F1-04 ya está en `main`, y eso no basta.
- Solo con `main`.
- Squash merge únicamente con APROBADO de CR y VALIDADO de QA sobre el mismo SHA, y el CI en verde.
- Nada de producción, servicios de pago ni secretos en GitHub sin autorización de Nacho.
- Coste cero.
