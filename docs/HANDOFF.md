# MY LIFE OS: traspaso (HANDOFF)

**Pausa (histórico):** lunes 2 nov 2026, 18:30 (hora de Madrid), por orden de Nacho al acercarse al límite semanal de uso. El equipo quedó parado hasta que Nacho lo dijera.
**Retoma parcial T-1:** lunes 9 nov 2026. Nacho autorizó solo la corrección del test intermitente T-1 ([issue #32](https://github.com/iarabaxgroup-dev/my-life-os/issues/32)). Ese arreglo está fusionado.
**Retoma F1-04:** lunes 9 nov 2026, 14:21 (hora de Madrid). Nacho autoriza continuar. `main` incluye T-1 en `bc5a31ec60ef3bcbd4652c387b77a8d9291b8867` (PR #47, squash). QA-28-5 quedó cerrado con D-033 ([propuesta](proposals/QA-28-5-normalizacion-contrasenas.md)).
**F1-04 fusionado:** lunes 9 nov 2026. Squash `8382abff0411d2ba2f9f5825341eac025f40fdca` desde el head `3fa2d769147ea94f5032cb8f1f1d158e787d12fa` (PR #48). CR APROBADO con observaciones (review 5828562917) y QA VALIDADO (comentario 6744589026) sobre ese head. CI verde: run 42646589060 (420 tests, 25 e2e). QA comprobó el log de CI, incluida la restauración, y no ejecutó Docker en local. Se conservan el rechazo de `a66cbcf` y `812b2c0` y el fallo e2e de CI en `a2e4cd211d36` (run 42641215146). D-034, si nadie presenta la cookie, no quedó resuelto en F1-04. La rama `cursor/f1-04-login-sessions-4fb7` fue una excepción del entorno; no se reutiliza.
**F1-05 en revisión:** mismo día, PR #49, rama nueva `cursor/f1-05-route-isolation-ff3e`. El entorno impone `cursor/*` y no acepta `feature/*`; no se elude ni se trabaja sobre `main`. [D-035](proposals/D-035-transiciones-cuenta.md) es decisión de alcance aceptada (9 nov 2026, 16:57, Londres): invariante en la base y coordinación con el login, sin API ni script. No es aprobación técnica. Actor, permisos, cuerpos, rutas y operaciones de producto quedan diferidos y no son de F1-08.
**F1-05 COMPLETED:** 9 nov 2026, 17:21 UTC. Squash `862e7e184c7bf1ef9c17dc6db508741a76c5d075` desde el head `2c3b78c679d81357d287eed8148b5fb6680a6b3f` (PR #49). CR APROBADO con observaciones ([comentario](https://github.com/iarabaxgroup-dev/my-life-os/pull/49#issuecomment-6746613642)) y QA VALIDADO ([comentario](https://github.com/iarabaxgroup-dev/my-life-os/pull/49#issuecomment-6746616077)) son informes coordinados publicados por PM, no revisiones del usuario. CI [42660262496](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/42660262496), tres jobs en verde, sobre `2c3b78c`. QA corrió 442 tests y 27 e2e dos veces en `118f462` y contrastó el delta documental al head final. Sonda nativa `pg_dump`/`pg_restore` sí; Docker propio no; la evidencia de restauración del head final es la de CI. CR-49-1 queda en seguimiento (BAJO), sin cambio funcional: `createSession` puede insertar una fila durante el UPDATE de inactividad; `readSession` y la reactivación la invalidan, así que no es un bypass. No es aptitud para datos reales. La rama del PR #49 no se reabre ni se reutiliza.
**F1-06 en revisión, no COMPLETED:** rama `cursor/f1-06-csrf-csp-6a9c` porque el entorno impone `cursor/*` y no acepta `feature/*`. Excepción documentada, no un atajo. No se trabaja sobre `main`. CSRF y CSP con nonce están en el PR #50. D-036 (PM, 9 nov 2026, 18:11, Londres) acepta el alcance separado de las acciones de servidor, no la propuesta íntegra y no es aprobación técnica: Origin y Host explícitos antes de mutar; el JSON y `X-Requested-With` siguen solo en la API. La verificación de CR y QA queda pendiente del SHA de ese cambio. El CI de `26f5921` (run 42670159264) y el fallo de format de `5e4d39d` (run 42669469940) son historia de sus SHA. CR rechazó `26f5921` (CR50-1, MEDIO), transmitido por PM el 9 nov 2026 a las 18:20 (Londres): no es una revisión publicada desde aquí. Ese veredicto no se arrastra a otro SHA. Detalle: [F1-06-acciones-servidor](proposals/F1-06-acciones-servidor.md).
**CR-49-1 en revisión, no cerrada:** lunes 23 nov 2026. Nacho autorizó ese día reanudar el trabajo; el PM coordina. Base `862e7e184c7bf1ef9c17dc6db508741a76c5d075`, con `main` metido después (`b490e57`, `f74c717`) por commits de merge. `createSession` bloquea la fila de la cuenta y relee `status`/`deletedAt` en la misma transacción; no inserta si la cuenta no está activa y sin borrar. El login reutiliza esa lectura. No hay migración. Los contratos 401, 403 y 404 no cambian. La rama es `cursor/cr-49-1-create-session-lock-fc8f` porque el entorno impone `cursor/*` y no acepta `fix/cr-49-1-create-session-lock`. Es un seguimiento de F1-05, que sigue COMPLETED y no se reabre. El agente en la nube subió la rama y se cortó antes de abrir el PR; con el uso de agentes en la nube agotado, Nacho ordenó buscar otra vía y el PR se terminó en local, en el ordenador del Senior Developer, sin agente en la nube. Las pruebas locales no sustituyen al CI verde sobre el mismo SHA.
**F1-11 en revisión, no COMPLETED:** 23 nov 2026. Hecho en un clon local propio del ordenador compartido (`/workspace/repos/my-life-os-f111`), con la autorización de Nacho de ese día para trabajar en local, cada agente en su directorio. Rama `feature/f1-11-app-shell` desde `ef2f7dd` (HEAD del PR #50, F1-06); la base del PR fue `cursor/f1-06-csrf-csp-6a9c` hasta que F1-06 entró en `main` (`f74c717`); desde entonces la base es `main`. Spec usada: PR #53 en `a0736aa` (D-037 y los 7 requisitos de CR), leída sin mezclar esa rama. `main` se mete en la rama con commits de merge, sin rebase ni force-push (`f74c717`, F1-06; `87bba98`, CR-49-1; `67747c5`, PR #58, en el merge `ef6ac7b`), y CR y QA verifican el SHA que se vaya a fusionar. Sin datos reales, sin producción, sin endpoints, modelos, migraciones ni acciones nuevas. D-033 no se toca.

**Parada del 23 nov 2026 (10:47, hora de Londres), por orden de Nacho (uso semanal 46,6 %, umbral 40 %):** F1-11 queda en REVIEW, no COMPLETED, y sin fusionar. CR dio APROBADO con observaciones y CI verde en `078f473`, y QA tenía pendiente el delta `a8d29bf..078f473`. El merge de `main` `67747c5` (`ef6ac7b`) se subió a las 10:44, antes de la orden de parada, y no se deshace porque haría falta un force-push. Contra `078f473` solo trae los 3 ficheros del #58; el remerge-diff está vacío y en local lint, tipos, formato, build y Vitest 513/513 pasan. Para fusionar, CR y QA tienen que validar el HEAD final, y la CI debe salir verde en ese mismo SHA. Sigue abierto como seguimiento CR57-1 (BAJO: el 308 de `/inicio/` sale sin CSP ni Cache-Control). No queda trabajo a medias ni ningún `TODO(F1-11)`.
**Actualizado:** 9 nov 2026, con el cierre de F1-05 y el estado de F1-06. La auditoría del 2 nov no se reescribe: [`AUDIT_2026-11-02.md`](AUDIT_2026-11-02.md). El código a medias sigue marcado con `TODO(<tarea>)` (ver §2).

## 1. Terminado (en `main`)
| Tarea | Qué | PR |
|---|---|---|
| P0-01, P0-02, P0-06, P0-07, P0-08, P0-09, P0-10 | Repo, docs base, CI (gitleaks, Node, Docker), Next.js 15 + Prisma 6, Docker Compose endurecido | #1, #2, #3, #5, #7, #19 |
| F1-01 | Esquema base (User, Space, Membership, preferencias, AuditLog…) y D-029 | #17, #18 |
| F1-02 | Logger con ocultación de secretos (y sus arreglos de #20) | #8, #27 |
| F1-03 | Registro del primer usuario con `SETUP_TOKEN` (D-031, D-032) | #28 |
| F1-04 | Login, logout, cookie, rate limit y D-033. Squash `8382abf` desde `3fa2d76`. No incluye el caso de D-034 que nadie observa | #48 |
| F1-05 | Rutas, aislamiento y revocación al cambiar la cuenta. Squash `862e7e1` desde `2c3b78c`. Sin API de baja (D-035). No es aptitud para datos reales | #49 |
| F1-10 | Design system: tokens, temas y 6 acentos (persistencia en cookie) | #23 |
| F1-15 | Copias cifradas con age y restauración segura (D-027, D-030) | #26 |
| Docs | Decisiones D-001…D-032, API_SPEC de `/auth/register`, DEPLOYMENT «Primer arranque» | #22, #25 |

## 2. A medias o abierto
- **Código a medias** (marcado con comentarios `TODO(<tarea>)` en el [PR #37](https://github.com/iarabaxgroup-dev/my-life-os/pull/37), sin cambiar lógica; fichero y línea de cada uno en `docs/DEV_NOTES.md`):
  - **F1-04 está en `main`.** El caso de D-034 que nadie observa no formaba parte de ese merge.
  - **F1-05 está en `main`.** Protección de rutas, `requireSpaceAccess` y revocación al cambiar `status` o `deletedAt`. D-035 acepta el alcance sin API de baja. **No hay que meter datos reales** hasta cerrar también F1-06 (CR y QA del SHA final, no solo el código).
  - **F1-09:** no se aceptan invitaciones. La IP de auditoría del registro y del login ya se rellena (D-023).
  - **F1-06 (en revisión, no COMPLETED):** el guardia de la API cubre login, registro y logout (Origin exacto, Host de `APP_URL`, `X-Requested-With: myos`, 415 si el cuerpo no es JSON). `Next-Action` no lo exime. La acción nativa, antes de escribir, pasa el mismo Origin y Host (D-036, 18:11) y conserva su `Content-Type`. `script-src` lleva nonce y no lleva `unsafe-inline`. `style-src` sigue con `'unsafe-inline'`, fuera de ese criterio de scripts. CR y QA no han verificado el SHA de D-036.
  - **F1-12:** la apariencia solo se guarda en cookies. La sesión ya existe, pero `setAppearance` todavía no la usa.
  - **D-029:** un borrado directo sigue chocando con Restrict; `toHttpError` responde 409 también si el 23001 llega como P2010 (`meta.code`). No hay listados de dominio. El conteo del registro no filtra `deletedAt` (D-031). Si la página de registro no puede leer la BD, no enseña el formulario.
  - **D-034:** leer una sesión de una cuenta inactiva sigue revocando las suyas (F1-04). F1-05 añade el trigger: el cambio de `status` o `deletedAt` las borra aunque nadie presente la cookie. D-035 acepta ese alcance, sin API. La verificación técnica sigue pendiente.
  - **CR-49-1 (23 nov 2026, en revisión, no cerrada):** `createSession` bloquea y relee la cuenta antes de insertar. El login usa esa lectura. No hay migración y F1-05 no queda COMPLETED.
  - **F1-16:** AuditLog sigue siendo modificable. **Fase 2:** `startDesktopId` sin FK hasta que exista Desktop.
  - **T-1 ([issue #32](https://github.com/iarabaxgroup-dev/my-life-os/issues/32)):** fusionado el 9 nov 2026 (PR #47, `bc5a31e`). `slice(0,-1)+"A"` coincidía con el token real cuando este acababa en «A»; en un token de 32 bytes en base64url eso ocurre 1 de cada 16 (el último carácter solo codifica 4 bits), no 1 de cada 64. **Errata (9 nov 2026):** `TEST_REPORT` conservaba «~1 de cada 64»; la proporción correcta es 1/16. El candidato nuevo cambia ese carácter («A»→«B», cualquier otro→«A») y el rechazo se comprueba con finales fijos, sin azar.
  - **CR-49-1 (BAJO, solo seguimiento):** `createSession` puede insertar una fila nueva mientras `readSession` actualiza la inactividad. No es un bypass: la lectura y la reactivación invalidan esa fila. El endurecimiento del helper no entra en F1-06.
  - **Ramas:** `feature/f1-04-login-sessions` no se reutiliza. `cursor/f1-04-login-sessions-4fb7` fue la excepción del PR #48 y ya está fusionada. `cursor/f1-05-route-isolation-ff3e` fue la del PR #49 y no se reabre. F1-06 va en `cursor/f1-06-csrf-csp-6a9c` (el entorno no acepta `feature/*`).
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
- **Fase 1, pendientes:** F1-06 (en revisión, no COMPLETED), F1-07, F1-08, F1-09, F1-11, F1-12, F1-13, F1-14 y F1-16. F1-04 y F1-05 están en `main` y no se reabren. Los criterios están en `TASKS.md`.
- **Fase 2:** F2-01 a F2-12.
- **Fases 3 a 9:** según `PLAN.md`. Se detallan en `TASKS.md` al cerrar la Fase 2.

## 4. Cómo retomar (en este orden)
1. **Nacho** avisa en el grupo. **PM** reactiva la vigilancia de uso (reactivada el 4 nov) y fusiona este traspaso cuando tenga el APROBADO de CR.
2. **Senior Developer**: F1-04 y F1-05 ya están en `main` (PR #48 y PR #49). No se reabren. Lo que queda de esa historia: Argon2id sin bajar parámetros, sesión nueva por login, token solo hasheado, cookie HttpOnly y SameSite=Lax (`Secure` si `APP_URL` es `https://`), rate limit, D-033, el POST nativo de los formularios, el aislamiento y el trigger de D-034. No hay ruta ni script de baja. D-035 acepta ese alcance (16:57, Londres) y no asigna la operación de producto a F1-08.
   El trabajo abierto es **F1-06**, en `cursor/f1-06-csrf-csp-6a9c` (excepción `cursor/*`; no se reutiliza la rama del PR #49):
   - CSRF común de login, registro y logout, y CSP con nonce en `script-src`.
   - No está COMPLETED hasta el APROBADO de CR y el VALIDADO de QA sobre el SHA final, con el CI de ese SHA.
   - No se empieza F1-08 ni otro módulo. CR-49-1 no se toca.
   El seguimiento abierto el 23 nov 2026 es **CR-49-1**, en `cursor/cr-49-1-create-session-lock-fc8f` (el entorno no acepta `fix/*`). `createSession` hace el mismo bloqueo que el login. Está en revisión, no cerrada, y no reabre F1-05.

T-1 (issue #32) no forma parte de F1-04. Ya está fusionado (PR #47).

3. **Code Reviewer y QA**: lo primero es el PR de F1-06, sobre su SHA final. F1-05 ya tiene los informes coordinados de PM en `2c3b78c`. No se publican borradores ajenos.
4. **Después, y solo cuando F1-06 esté fusionado** (tiene que estarlo antes de cualquier PR que muestre contenido de usuarios):
   - F1-11, F1-12 y F1-13. En F1-12, `saveAppearance` toma el `userId` de la sesión. La propuesta de acciones de servidor no adelanta ese trabajo.
5. **DevOps**: los issues #24 y #21, el PR #12, las copias diarias desde el worker (F1-14) y el perfil HTTPS para la LAN.
6. **QA**: `TEST_REPORT.md`, actualizar `TEST_STRATEGY` y volver a probar los issues #24, #29 y #30 cuando se arreglen.

## Reglas que siguen vigentes
- Sin datos reales ni acceso desde la red local hasta cerrar F1-06 con CR y QA. F1-04 y F1-05 ya están en `main`, y eso no basta.
- Solo con `main`.
- Squash merge únicamente con APROBADO de CR y VALIDADO de QA sobre el mismo SHA, y el CI en verde.
- Nada de producción, servicios de pago ni secretos en GitHub sin autorización de Nacho.
- Coste cero.
