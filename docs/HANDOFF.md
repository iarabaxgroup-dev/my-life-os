# MY LIFE OS: traspaso (HANDOFF)

**Pausa (histórico):** lunes 2 nov 2026, 18:30 (hora de Madrid), por orden de Nacho al acercarse al límite semanal de uso. El equipo quedó parado hasta que Nacho lo dijera.
**Retoma parcial T-1:** lunes 9 nov 2026. Nacho autorizó solo la corrección del test intermitente T-1 ([issue #32](https://github.com/iarabaxgroup-dev/my-life-os/issues/32)). Ese arreglo está fusionado.
**Retoma F1-04:** lunes 9 nov 2026, 14:21 (hora de Madrid). Nacho autoriza continuar. `main` incluye T-1 en `bc5a31e` (PR #47, squash). QA-28-5 quedó cerrado con D-033 ([propuesta](proposals/QA-28-5-normalizacion-contrasenas.md)).
**F1-04 fusionado:** lunes 9 nov 2026. Squash `8382abf` desde el head `3fa2d76` (PR #48). CR APROBADO con observaciones (review 5828562917) y QA VALIDADO (comentario 6744589026) sobre ese head. CI verde: run 42646589060 (420 tests, 25 e2e). QA comprobó el log de CI, incluida la restauración, y no ejecutó Docker en local. Se conservan el rechazo de `a66cbcf` y `812b2c0` y el fallo e2e de CI en `a2e4cd211d36` (run 42641215146). D-034, si nadie presenta la cookie, no quedó resuelto en F1-04. La rama `cursor/f1-04-login-sessions-4fb7` fue una excepción del entorno; no se reutiliza.
**F1-05 fusionado:** mismo día, PR #49. Squash `862e7e1`, que es `main`. Head `2c3b78c`. La rama se restauró a ese SHA tras el borrado automático; la política no se cambia. [D-035](proposals/D-035-transiciones-cuenta.md) sigue siendo la decisión de alcance: invariante en la base y coordinación con el login, sin API ni script. CR APROBADO con observaciones ([comentario](https://github.com/iarabaxgroup-dev/my-life-os/pull/49#issuecomment-6746613642)) y QA VALIDADO ([comentario](https://github.com/iarabaxgroup-dev/my-life-os/pull/49#issuecomment-6746616077)). CI [42660262496](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/42660262496), tres jobs en verde, sobre ese head. CR-49-1 queda BAJO: `createSession` no tiene bloqueo de fila propio, no hay bypass demostrado y el login sí coordina. No es seguridad total ni aptitud para datos reales. Actor, permisos, cuerpos, rutas y operaciones de producto siguen diferidos y no son de F1-08.
**Cierre y parada (9 nov 2026, tarde, Madrid):** Nacho ordenó parar y PM lo registró. F1-06 no se fusiona con el CI sin jobs. El detalle de aquella tarde, las fuentes y lo contrastado en remoto están en [`cierre/2026-11-09/REGISTRO.md`](cierre/2026-11-09/REGISTRO.md). `docs/OPERATIONS.md` no se modifica en el PR de PM. La entrega de DevOps, subida y pendiente de integración, es el [PR #51](https://github.com/iarabaxgroup-dev/my-life-os/pull/51), commit `7b2f93f`.
**Entregas del 9 nov 2026, a Nacho:** 37 PNG y 2 manifiestos, en un ZIP cuyo SHA-256 empieza por `640381cb`. La auditoría final, un PDF de 12 páginas, también; su SHA-256 empieza por `e6049265`. El encargo no transcribe el resto de esos digest y no se completa aquí. La revisión independiente nueva de CR quedó pendiente. Las capturas y el PDF del 2 nov siguen siendo historia. La auditoría del 2 nov no se reescribe: [`AUDIT_2026-11-02.md`](AUDIT_2026-11-02.md).
**Reanudación (23 nov 2026, 08:13 UTC):** Nacho ordenó reanudar en paralelo. DevOps se encarga del CI de F1-06. Code Reviewer, de la revisión del PR #50. QA, de la validación. Senior Developer, del fix de CR-49-1. F1-11 va después, sobre `main`, cuando F1-06 esté integrado. F1-06 sigue sin integrar. El workflow de gitleaks lo corrige DevOps en una PR aparte; este cierre no lo toca. El PR #52 sigue abierto y conserva su rama.
**Actualizado:** 23 nov 2026. El código a medias de `main` sigue marcado con `TODO(<tarea>)` (ver §2). El código del PR #50 no está en este árbol.

## 1. Terminado (en `main`)
| Tarea | Qué | PR |
|---|---|---|
| P0-01, P0-02, P0-06, P0-07, P0-08, P0-09, P0-10 | Repo, docs base, CI (gitleaks, Node, Docker), Next.js 15 + Prisma 6, Docker Compose endurecido | #1, #2, #3, #5, #7, #19 |
| F1-01 | Esquema base (User, Space, Membership, preferencias, AuditLog…) y D-029 | #17, #18 |
| F1-02 | Logger con ocultación de secretos (y sus arreglos de #20) | #8, #27 |
| F1-03 | Registro del primer usuario con `SETUP_TOKEN` (D-031, D-032) | #28 |
| F1-04 | Login, logout, cookie, rate limit y D-033. Squash `8382abf` desde `3fa2d76`. No incluye el caso de D-034 que nadie observa | #48 |
| F1-05 | Protección de rutas, acceso al Space y revocación al cambiar `status` o `deletedAt`. Squash `862e7e1` desde `2c3b78c`. CR-49-1 sigue en BAJO | #49 |
| F1-10 | Design system: tokens, temas y 6 acentos (persistencia en cookie) | #23 |
| F1-15 | Copias cifradas con age y restauración segura (D-027, D-030) | #26 |
| Docs | Decisiones D-001…D-032, API_SPEC de `/auth/register`, DEPLOYMENT «Primer arranque» | #22, #25 |

## 2. A medias o abierto
- **Código a medias** (marcado con comentarios `TODO(<tarea>)` en el [PR #37](https://github.com/iarabaxgroup-dev/my-life-os/pull/37), sin cambiar lógica; fichero y línea de cada uno en `docs/DEV_NOTES.md`):
  - **F1-04 está en `main`.** El caso de D-034 que nadie observa no formaba parte de ese merge.
  - **F1-05 está en `main`.** Sigue pendiente CR-49-1, en BAJO, sin bypass demostrado. **No hay que meter datos reales:** F1-06 no está integrado.
  - **F1-09:** no se aceptan invitaciones. La IP de auditoría del registro y del login ya se rellena en la rama de F1-04 (D-023).
  - **F1-06 no está en `main`.** Aquí el CSRF sigue solo en registro, login y logout, y la CSP sigue con `'unsafe-inline'`, sin nonce. La implementación abierta, sin aprobación final y sin integrar, es el [PR #50](https://github.com/iarabaxgroup-dev/my-life-os/pull/50) (`ef2f7dd`; el código está en `deed61a`, mismo árbol). Su CI no llegó a crear jobs. El 23 nov Nacho encargó a DevOps el CI de ese PR. Esta rama no lo fusiona.
  - **F1-12:** la apariencia solo se guarda en cookies. La sesión ya existe, pero `setAppearance` todavía no la usa. La acción de tema del PR #50 no cierra esta tarea y no añade persistencia ni endpoints.
  - **D-029:** un borrado directo sigue chocando con Restrict; `toHttpError` responde 409 también si el 23001 llega como P2010 (`meta.code`). No hay listados de dominio. El conteo del registro no filtra `deletedAt` (D-031). Si la página de registro no puede leer la BD, no enseña el formulario.
  - **D-034:** leer una sesión de una cuenta inactiva sigue revocando las suyas (F1-04). En `main`, el trigger de F1-05 borra las sesiones si cambia `status` o `deletedAt`, aunque nadie presente la cookie. D-035 acepta ese alcance, sin API. CR-49-1 no cierra el helper `createSession`.
  - **F1-16:** AuditLog sigue siendo modificable. **Fase 2:** `startDesktopId` sin FK hasta que exista Desktop.
  - **T-1 ([issue #32](https://github.com/iarabaxgroup-dev/my-life-os/issues/32)):** fusionado el 9 nov 2026 (PR #47, `bc5a31e`). `slice(0,-1)+"A"` coincidía con el token real cuando este acababa en «A»; en un token de 32 bytes en base64url eso ocurre 1 de cada 16 (el último carácter solo codifica 4 bits), no 1 de cada 64. El candidato nuevo cambia ese carácter («A»→«B», cualquier otro→«A») y el rechazo se comprueba con finales fijos, sin azar.
  - **Ramas:** `feature/f1-04-login-sessions` no se reutiliza. `cursor/f1-04-login-sessions-4fb7` fue la excepción del PR #48 y ya está fusionada. `cursor/f1-05-route-isolation-ff3e` apunta a `2c3b78c`. F1-06 está en `cursor/f1-06-csrf-csp-6a9c` y no se toca. La de DevOps es `cursor/ops-parada-9nov-4f13`.
- **PR, lectura de la API el 9 nov 2026 por la tarde, más la orden del 23 nov:**
  - #50, F1-06: abierto, sin fusionar. Sigue así. DevOps retoma su CI; esta rama no lo fusiona.
  - #51, operaciones: abierto, sin fusionar. Es la entrega de DevOps de `docs/OPERATIONS.md`. Este PR de PM no edita ese archivo.
  - #52, cierre del 9 nov: sigue abierto y conserva la rama `docs/cierre-documental-2026-11-09`. El PR de esta rama lo sustituye. No se cierra aquí y no se borra esa rama.
  - #4 y #31: fusionados. #9: cerrado. #10, #11 y #12 siguen abiertos, igual que los de Dependabot #41 a #46. No se deciden ni se cierran aquí.
  - El PR que publica este registro queda abierto y sin fusionar. No queda aprobado por ser documentación.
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
- **Necesita a Nacho:** quitar `gist` y confirmar 2FA; activar las alertas de Dependabot; autorizar el borrado de ramas fusionadas; decidir los PR que siguen abiertos (#10, #11, #12 y los Dependabot #41 a #46). #4 ya está fusionado y #9 cerrado, según la API de la tarde del 9 nov. Siguen pendientes cómo probar Docker de verdad, el tema por defecto `dark` (NFR-11) y cuándo instalar las librerías de ARCHITECTURE §3. No se deciden en este cierre.

## 3. Qué falta
- **Fase 1, pendientes:** F1-06 (PR #50, no COMPLETED y no integrado), F1-07, F1-08, F1-09, F1-11 (especificado en D-037, sin implementar; va después de integrar F1-06), F1-12, F1-13, F1-14 y F1-16. F1-04 y F1-05 están en `main` y no se reabren. CR-49-1 sigue en seguimiento y el 23 nov queda encargado a Senior Developer. Los criterios están en `TASKS.md`.
- **Fase 2:** F2-01 a F2-12.
- **Fases 3 a 9:** según `PLAN.md`. Se detallan en `TASKS.md` al cerrar la Fase 2.

## 4. Orden vigente (23 nov 2026, 08:13 UTC)

La parada del 9 nov por la tarde queda como antecedente. Las capturas y el PDF de ese día ya se entregaron a Nacho (ver la cabecera). Nacho reanudó el trabajo en paralelo. F1-06 sigue sin integrar:

1. **DevOps:** CI de F1-06, PR #50. El workflow de gitleaks lo corrige en una PR aparte. Este cierre no cambia workflows.
2. **Code Reviewer:** revisión del PR #50. La revisión independiente nueva seguía pendiente cuando se entregaron las capturas y el PDF.
3. **QA:** validación.
4. **Senior Developer:** fix de CR-49-1, en BAJO, en `createSession`.
5. **Después**, sobre `main` y solo con F1-06 ya integrado: F1-11, según [D-037](DECISIONS.md) y [`proposals/F1-11-app-shell.md`](proposals/F1-11-app-shell.md).

F1-06 existe como PR #50, sin aprobación final, sin validación global y sin CI ejecutado en su HEAD. El PR #51 sigue sin integrar. T-1 (issue #32) ya estaba fusionado (PR #47) y no forma parte de F1-04. La errata de la proporción, 1/16, está en `TEST_REPORT.md`.

## Reglas que siguen vigentes
- Sin datos reales ni acceso desde la red local. F1-04 y F1-05 en `main` no bastan mientras F1-06 no esté integrado y su CI no haya ejecutado el SHA que se vaya a fusionar.
- Squash merge únicamente con APROBADO de CR y VALIDADO de QA sobre el mismo SHA, y el CI en verde. Este cierre documental no queda aprobado por ser documentación.
- Nada de producción, servicios de pago ni secretos en GitHub sin autorización de Nacho.
- Coste cero. No se relanza el CI a mano y no se cambia el workflow.
