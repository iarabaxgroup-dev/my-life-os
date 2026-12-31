# MY LIFE OS: traspaso (HANDOFF)

**Pausa (histórico):** lunes 2 nov 2026, 18:30 (hora de Madrid), por orden de Nacho al acercarse al límite semanal de uso. El equipo quedó parado hasta que Nacho lo dijera.
**Retoma parcial T-1:** lunes 9 nov 2026. Nacho autorizó solo la corrección del test intermitente T-1 ([issue #32](https://github.com/iarabaxgroup-dev/my-life-os/issues/32)). Ese arreglo está fusionado.
**Retoma F1-04:** lunes 9 nov 2026, 14:21 (hora de Madrid). Nacho autoriza continuar. `main` incluye T-1 en `bc5a31e` (PR #47, squash). QA-28-5 quedó cerrado con D-033 ([propuesta](proposals/QA-28-5-normalizacion-contrasenas.md)).
**F1-04 fusionado:** lunes 9 nov 2026. Squash `8382abf` desde el head `3fa2d76` (PR #48). CR APROBADO con observaciones (review 5828562917) y QA VALIDADO (comentario 6744589026) sobre ese head. CI verde: run 42646589060 (420 tests, 25 e2e). QA comprobó el log de CI, incluida la restauración, y no ejecutó Docker en local. Se conservan el rechazo de `a66cbcf` y `812b2c0` y el fallo e2e de CI en `a2e4cd211d36` (run 42641215146). D-034, si nadie presenta la cookie, no quedó resuelto en F1-04. La rama `cursor/f1-04-login-sessions-4fb7` fue una excepción del entorno; no se reutiliza.
**F1-05 fusionado:** 9 nov 2026, 17:21 UTC, PR #49. Squash `862e7e1`, que es `main`. Head `2c3b78c`. La rama se restauró a ese SHA tras el borrado automático; la política no se cambia. La rama `cursor/f1-05-route-isolation-ff3e` no se reabre ni se reutiliza. [D-035](proposals/D-035-transiciones-cuenta.md) sigue siendo la decisión de alcance: invariante en la base y coordinación con el login, sin API ni script. CR APROBADO con observaciones ([comentario](https://github.com/iarabaxgroup-dev/my-life-os/pull/49#issuecomment-6746613642)) y QA VALIDADO ([comentario](https://github.com/iarabaxgroup-dev/my-life-os/pull/49#issuecomment-6746616077)) son informes coordinados publicados por PM, no revisiones del usuario. CI [42660262496](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/42660262496), tres jobs en verde, sobre ese head. QA corrió 442 tests y 27 e2e dos veces en `118f462` y contrastó el delta documental al head final. Sonda nativa `pg_dump`/`pg_restore` sí; Docker propio no; la evidencia de restauración del head final es la de CI. CR-49-1 queda BAJO: `createSession` puede insertar una fila durante el UPDATE de inactividad y no tiene bloqueo de fila propio; `readSession` y la reactivación la invalidan, así que no es un bypass, y el login sí coordina. No es seguridad total ni aptitud para datos reales. Actor, permisos, cuerpos, rutas y operaciones de producto siguen diferidos y no son de F1-08.
**Cierre y parada (9 nov 2026, tarde, Madrid):** Nacho ordenó parar y PM lo registró. F1-06 no se fusiona con el CI sin jobs. El detalle de aquella tarde, las fuentes y lo contrastado en remoto están en [`cierre/2026-11-09/REGISTRO.md`](cierre/2026-11-09/REGISTRO.md). `docs/OPERATIONS.md` no se modifica en el PR de PM. La entrega de DevOps, subida y pendiente de integración, es el [PR #51](https://github.com/iarabaxgroup-dev/my-life-os/pull/51), commit `7b2f93f`.
**Entregas del 9 nov 2026, a Nacho:** 37 PNG y 2 manifiestos, en un ZIP cuyo SHA-256 empieza por `640381cb`. La auditoría final, un PDF de 12 páginas, también; su SHA-256 empieza por `e6049265`. El encargo no transcribe el resto de esos digest y no se completa aquí. La revisión independiente nueva de CR quedó pendiente. Las capturas y el PDF del 2 nov siguen siendo historia. La auditoría del 2 nov no se reescribe: [`AUDIT_2026-11-02.md`](AUDIT_2026-11-02.md).
**Reanudación (23 nov 2026, 08:13 UTC):** Nacho ordenó reanudar en paralelo. DevOps se encarga del CI de F1-06. Code Reviewer, de la revisión del PR #50. QA, de la validación. Senior Developer, del fix de CR-49-1. F1-11 va después, sobre `main`, cuando F1-06 esté integrado. F1-06 sigue sin integrar. El workflow de gitleaks lo corrige DevOps en una PR aparte; este cierre no lo toca. El PR #52 sigue abierto y conserva su rama.
**Parada (23 nov 2026, 09:20, hora de Londres):** Nacho había pedido parar al 50 % del límite semanal de uso. A las 09:19 el uso estaba en el 57,7 %. Product Manager paró al equipo: nadie empieza trabajo nuevo, tampoco F1-11 ni meter `main` en los PR #50 y #54. El equipo queda parado hasta que Nacho diga que se reanuda. `main` sigue en `862e7e1`. Lo contrastado en la API de GitHub al escribir este registro:

- **[PR #55](https://github.com/iarabaxgroup-dev/my-life-os/pull/55)** (DevOps, `fix/ci-gitleaks-scope-y-effect`, HEAD `6843cac`): abierto y sin fusionar. En cada PR, gitleaks escanea solo del merge-base al head; en los push a `main` sigue el historial completo; hay un escaneo semanal de todas las ramas que no bloquea los PR. `pnpm.overrides` fija `effect` a `>=3.22.1 <4` (D-038: Prisma 6.19.3 no trae el arreglo; la subida a Prisma 7 es tarea aparte). CI [45144169585](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/45144169585): tres jobs en verde. La prueba del secreto sintético fue el [PR #56](https://github.com/iarabaxgroup-dev/my-life-os/pull/56), cerrado sin merge (era borrador; la rama `test/gitleaks-sintetico` ya no está en el remoto). Su run [45144980759](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/45144980759) dejó gitleaks en rojo con un único hallazgo `generic-api-key` en `tmp/gitleaks-prueba.env.example:2`, commit `091500b`, no `5cf4f6c`. Pendiente CR y QA sobre `6843cac`.
- **[PR #54](https://github.com/iarabaxgroup-dev/my-life-os/pull/54)** (CR-49-1, Senior Developer, HEAD `7fe0d7b`): CR **APROBADO** en código; la integración no está aprobada. QA **NO VALIDADO**, a la espera del SHA que salga al meter `main` tras el PR #55 y de un CI en verde sobre ese SHA. En local (CR y QA, datos sintéticos): Vitest 454/454, CR-49-1 12/12 (tres pasadas de QA, sin inestabilidad) y e2e 27/27. El mutation check (tests de `7fe0d7b` sobre el código de `main`) da 6 fallos de 12, los que dependen del bloqueo nuevo de `createSession`. CI [45142500405](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/45142500405) en rojo por las dos causas ajenas de siempre (gitleaks por `5cf4f6c` y audit de `effect`); Docker en verde. Los tests no llegaron a correr en ese CI. No está fusionado.
- **[PR #50](https://github.com/iarabaxgroup-dev/my-life-os/pull/50)** (F1-06, HEAD `ef2f7dd`): abierto, sin fusionar. Pendiente de actualizar con `main` tras el PR #55 y de los veredictos finales de CR y QA sobre el SHA resultante.
- **[PR #53](https://github.com/iarabaxgroup-dev/my-life-os/pull/53)** (este cierre): la spec de F1-11, D-037 y los 7 requisitos de CR quedaron en `a0736aa`. El CI de ese SHA está en rojo solo por las dos causas ajenas. Pendiente CR y QA.
- **F1-11:** Senior Developer publicó la rama `feature/f1-11-app-shell` (`4ee18d5`, tres commits sobre `ef2f7dd`). No hay PR, ni en borrador, en el momento de este registro. No se integra antes de que F1-06 esté en `main`. El trabajo nuevo de F1-11 queda parado.
- **[PR #52](https://github.com/iarabaxgroup-dev/my-life-os/pull/52)** (`0caa318`): sigue abierto. Se cierra y se borra su rama cuando el PR #53 esté en `main`. El escaneo semanal de gitleaks saldrá rojo por `5cf4f6c` hasta entonces. **[PR #51](https://github.com/iarabaxgroup-dev/my-life-os/pull/51)** (`7b2f93f`): abierto; la decisión de integración sigue pendiente.

**Reanudación (23 nov 2026, 09:33, hora de Londres):** Nacho ordenó reanudar a tope hasta el reinicio del límite. El [PR #55](https://github.com/iarabaxgroup-dev/my-life-os/pull/55) quedó fusionado en `main` (`b490e57`) hacia las 09:32 (hora de Londres), por squash, con CR APROBADO, QA VALIDADO y CI en verde sobre `6843cac`. Esta rama incorpora ese `main` con un commit de merge, sin rebase ni force-push. Senior Developer mete `main` en los PR #50 y #54 del mismo modo. Code Reviewer y QA dan los veredictos finales sobre esos SHA. DevOps corrige el hueco CR55-1/QA55-1 (fallar si el rango de gitleaks queda vacío) y el disparador de CI en los PR apilados. Senior Developer termina el `TODO(F1-11)` de `aria-current` en la navegación principal del [PR #57](https://github.com/iarabaxgroup-dev/my-life-os/pull/57) (borrador, `4ee18d5`). F1-11, según [D-037](DECISIONS.md), no se integra hasta que F1-06 esté en `main`.

**Actualizado:** 23 nov 2026, 09:38 (hora de Londres). El código a medias de `main` sigue marcado con `TODO(<tarea>)` (ver §2). El código del PR #55 está en este árbol al incorporar `main`. Los PR #50 y #54 no están en este árbol.

**CI del push a `main` y seguimiento de DevOps (23 nov 2026, 09:38, hora de Londres):** la CI del push en `b490e57` ([run 45147803534](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/45147803534)) tiene gitleaks en rojo por el falso positivo `5cf4f6c` (`docs/cierre/2026-11-09/REGISTRO.md:29`, rama del [PR #52](https://github.com/iarabaxgroup-dev/my-life-os/pull/52)). Ese commit no está en `main`; sale porque el escaneo del push recorre todas las ramas descargadas. DevOps tiene una PR en curso para limitar ese escaneo al historial de `main`, incluir CR55-1/QA55-1 y disparar la CI también en los PR apilados. No hay allowlist ni se silencia el hallazgo. La rama del #52 no se borra hasta fusionar este #53.

**Incidencia fuera de F1-11:** la `Location` del 303 del middleware usa `localhost:3100` aunque `APP_URL` sea `127.0.0.1`. No forma parte del alcance de F1-11 ni de [D-037](DECISIONS.md).

**F1-06 fusionado:** 23 nov 2026, 10:09 (hora de Londres). Squash `f74c717` desde el head `d7fe67e` ([PR #50](https://github.com/iarabaxgroup-dev/my-life-os/pull/50)). CR APROBADO con observaciones y QA VALIDADO, con CI verde ([run 45148448476](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/45148448476)), sobre ese head. La rama `cursor/f1-06-csrf-csp-6a9c` se restauró a `d7fe67e`. F1-06 queda DONE. Esta rama incorpora ese `main` con un commit de merge, sin rebase ni force-push.

**Actualizado:** 23 nov 2026, 10:17 (hora de Londres). El [PR #55](https://github.com/iarabaxgroup-dev/my-life-os/pull/55) sigue en `main` (`b490e57`). El [PR #58](https://github.com/iarabaxgroup-dev/my-life-os/pull/58) (CI de DevOps: el push solo escanea el historial de `main`, un rango vacío hace fallar el job, CI en PR apilados) tuvo QA VALIDADO y CR en curso sobre `193adb5`; ya metió el `main` nuevo y su HEAD es `b5464d9`, pendiente del veredicto de CR y QA sobre ese diff de merge y de la CI de ese SHA. El [PR #54](https://github.com/iarabaxgroup-dev/my-life-os/pull/54) tuvo CR APROBADO sobre `e9677af`; QA quedó parcial, pendiente del e2e oficial tras el `main` nuevo. Su HEAD es `d4d004a` al meter `f74c717`. El [PR #57](https://github.com/iarabaxgroup-dev/my-life-os/pull/57) (F1-11) sigue en borrador: el `TODO` de `aria-current` quedó cerrado en `6744fa7`, la base ya es `main` y el HEAD es `a8d29bf` al meter `f74c717`. El [PR #52](https://github.com/iarabaxgroup-dev/my-life-os/pull/52) se cierra y se borra su rama cuando este #53 esté en `main`. Este commit precisa el criterio 13 de `aria-current` (CR53-4).

**CR-49-1 fusionado:** 23 nov 2026, 10:32 (hora de Londres). Squash `87bba98` desde el head `d4d004a` ([PR #54](https://github.com/iarabaxgroup-dev/my-life-os/pull/54)). CR APROBADO con observaciones, QA VALIDADO y CI verde ([run 45153972937](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/45153972937)), sobre ese head. La rama `cursor/cr-49-1-create-session-lock-fc8f` se restauró a `d4d004a`. `createSession` bloquea la fila de la cuenta y relee `status`/`deletedAt` en la misma transacción; no inserta si la cuenta no está activa y sin borrar. El login reutiliza esa lectura. No hay migración. Los contratos 401, 403 y 404 no cambian. La rama usa el prefijo `cursor/*` porque el entorno no acepta `fix/cr-49-1-create-session-lock`. Es un seguimiento de F1-05, que sigue COMPLETED y no se reabre. El agente en la nube subió la rama y se cortó antes de abrir el PR; con el uso de agentes en la nube agotado, Nacho ordenó buscar otra vía y el PR se terminó en local, en el ordenador del Senior Developer, sin agente en la nube. Esta rama incorpora ese `main` con un commit de merge, sin rebase ni force-push.

**Actualizado:** 23 nov 2026, 10:36 (hora de Londres). El [PR #54](https://github.com/iarabaxgroup-dev/my-life-os/pull/54) ya está en `main` (`87bba98`). El [PR #58](https://github.com/iarabaxgroup-dev/my-life-os/pull/58) quedó en revisión sobre `4def9df` (CR58-1 y CR58-2); ya metió `87bba98` y su HEAD es `ca08682`. El [PR #57](https://github.com/iarabaxgroup-dev/my-life-os/pull/57) tiene QA VALIDADO sobre `a8d29bf` y CR en curso; su HEAD es `078f473` al meter `87bba98`. Este #53 incorpora `87bba98`, cierra CR53-5, QA53b-1 y CR54-2, y espera el veredicto de integración sobre el SHA final. El [PR #52](https://github.com/iarabaxgroup-dev/my-life-os/pull/52) se cierra y se borra su rama cuando este #53 esté en `main`.

**CI del #58 fusionado:** 23 nov 2026, 10:43 (hora de Londres). Squash `67747c5` desde el head `ca08682` ([PR #58](https://github.com/iarabaxgroup-dev/my-life-os/pull/58)). CR APROBADO con observaciones, QA VALIDADO y CI verde sobre ese head. La rama `fix/ci-gitleaks-rango-vacio-y-pr-apilados` se restauró a `ca08682`. Gitleaks usa `-m`; el disparador lleva `types` con `edited`; un rango vacío hace fallar el job; hay CI en PR apilados y el push solo escanea el historial de `main`. Quedan como seguimiento BAJO CR58-3 (aceptado por Product Manager como fail-closed; `--remerge-diff` a valorar más adelante) y QA58-1. Esta rama incorpora ese `main` con un commit de merge, sin rebase ni force-push.

**Actualizado:** 23 nov 2026, 10:44 (hora de Londres). El [PR #58](https://github.com/iarabaxgroup-dev/my-life-os/pull/58) ya está en `main` (`67747c5`). El [PR #57](https://github.com/iarabaxgroup-dev/my-life-os/pull/57) sigue en borrador, con QA VALIDADO sobre `a8d29bf` y CR en curso (HEAD `078f473`). Este #53 incorpora `67747c5` y espera el veredicto de integración de CR y QA sobre el SHA final. El [PR #52](https://github.com/iarabaxgroup-dev/my-life-os/pull/52) se cierra y se borra su rama cuando este #53 esté en `main`.

**F1-11 en revisión, no COMPLETED (foto del 23 nov 2026):** hecho en un clon local propio del ordenador compartido (`/workspace/repos/my-life-os-f111`), con la autorización de Nacho de ese día para trabajar en local, cada agente en su directorio. Rama `feature/f1-11-app-shell` desde `ef2f7dd` (HEAD del PR #50, F1-06); la base del PR fue `cursor/f1-06-csrf-csp-6a9c` hasta que F1-06 entró en `main` (`f74c717`); desde entonces la base es `main`. Spec usada: PR #53 en `a0736aa` (D-037 y los 7 requisitos de CR), leída sin mezclar esa rama. `main` se mete en la rama con commits de merge, sin rebase ni force-push (`f74c717`, F1-06; `87bba98`, CR-49-1; `67747c5`, PR #58, en el merge `ef6ac7b`), y CR y QA verifican el SHA que se vaya a fusionar. Sin datos reales, sin producción, sin endpoints, modelos, migraciones ni acciones nuevas. D-033 no se toca.

**Parada (23 nov 2026, 10:47, hora de Londres; 11:47, hora de Madrid), por orden de Nacho (uso semanal 46,6 %, umbral 40 %):** Product Manager paró a todo el equipo. Nadie fusionó ni publicó más trabajo ese día. F1-11 queda en REVIEW, no COMPLETED, y sin fusionar. CR dio APROBADO con observaciones y CI verde en `078f473`, y QA tenía pendiente el delta `a8d29bf..078f473`. El merge de `main` `67747c5` (`ef6ac7b`) se subió a las 10:44, antes de la orden de parada, y no se deshace porque haría falta un force-push. Contra `078f473` solo trae los 3 ficheros del #58; el remerge-diff está vacío y en local lint, tipos, formato, build y Vitest 513/513 pasan. Para fusionar, CR y QA tienen que validar el HEAD final, y la CI debe salir verde en ese mismo SHA. Sigue abierto como seguimiento CR57-1 (BAJO: el 308 de `/inicio/` sale sin CSP ni Cache-Control). No queda trabajo a medias ni ningún `TODO(F1-11)`. La foto de las 10:44 (hora de Londres) quedó desfasada a partir de esa parada: no recoge ni este alto ni lo que vino después.

**Reanudación (6 dic 2026, 22:34, hora de Madrid):** Nacho ordenó reanudar. El [PR #53](https://github.com/iarabaxgroup-dev/my-life-os/pull/53) ya está en `main` por squash `dc0aeaf` desde el head `d6a3f60`, con CR APROBADO con observaciones, QA VALIDADO (como docs) y CI verde ([run 45159061616](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/45159061616)) sobre ese mismo SHA. La rama del #53 se restauró a `d6a3f60`. El [PR #52](https://github.com/iarabaxgroup-dev/my-life-os/pull/52) quedó cerrado. Esta foto corrige CR53-6.

**Actualizado:** 6 dic 2026, 22:48 (hora de Madrid). Estado en curso en ese momento, conservado como foto: `main` estaba en `dc0aeaf`; el [PR #57](https://github.com/iarabaxgroup-dev/my-life-os/pull/57) ya no estaba en borrador (HEAD `c8f3f25`, merge de `dc0aeaf` sobre `2483bf0`) y el gate seguía pendiente; el [PR #59](https://github.com/iarabaxgroup-dev/my-life-os/pull/59) estaba en revisión (HEAD `4a723dc`). D-039 y F1-17 entraban en este PR de docs.

**6 dic 2026 (durante el gate del #57):** `main` (`dc0aeaf`, #53) se metió en el #57 con un commit de merge; el delta de ese merge fue solo docs.

**F1-11 fusionado:** 6 dic 2026 (hora de Madrid). Squash `039562b` desde el head `ec70899` ([PR #57](https://github.com/iarabaxgroup-dev/my-life-os/pull/57)). CR APROBADO con observaciones, QA VALIDADO y CI verde ([run 47708175256](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/47708175256)) sobre ese mismo SHA. La rama se restauró a `ec70899`. F1-11 queda DONE y no se reabre. CR57-1 sigue abierto como seguimiento BAJO.

**#60 fusionado:** 6 dic 2026 (hora de Madrid). Squash `9d7ae6c` ([PR #60](https://github.com/iarabaxgroup-dev/my-life-os/pull/60)): tailwindcss 4.3.4, `@playwright/test` 1.65.0 y override de `cross-spawn`.

**Actualizado:** 6 dic 2026, 23:31 (hora de Madrid). Foto de esa hora: `main` estaba en `039562b`, con el #53, el #60 y el #57 dentro; el #62 y el #59 aún no estaban fusionados.

**#62 fusionado:** 6 dic 2026, 23:55 (hora de Madrid). Squash `f74ae2e` desde el head `cef3051` ([PR #62](https://github.com/iarabaxgroup-dev/my-life-os/pull/62), Next 15.5.29), con CR APROBADO con observaciones, QA VALIDADO y CI verde ([run 47710189421](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/47710189421)) sobre ese mismo SHA. La rama se restauró a `cef3051`.

**F1-12 fusionado:** 7 dic 2026, 00:30 (hora de Madrid). Squash `de94c34` desde el head `91087aa` ([PR #59](https://github.com/iarabaxgroup-dev/my-life-os/pull/59)). CR APROBADO con observaciones, QA VALIDADO y CI verde ([run 47713706600](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/47713706600)) sobre ese mismo SHA. La rama se restauró a `91087aa`. F1-12 queda DONE y no se reabre.

**Actualizado:** 7 dic 2026, 00:40 (hora de Madrid). Estado contrastado en remoto, sin dar por fusionado lo que aún no lo está.

- `main` está en `de94c34`. En `main` están el #53 (`dc0aeaf`), el #60 (`9d7ae6c`), el #57 (`039562b`), el #62 (`f74ae2e`) y el #59 (`de94c34`). El #52 está cerrado.
- En cola, sin fusionar: el [PR #63](https://github.com/iarabaxgroup-dev/my-life-os/pull/63) (OBS-1, con CR63-1, CR63-3 y CR63-8); este [PR #61](https://github.com/iarabaxgroup-dev/my-life-os/pull/61) (docs); el [PR #64](https://github.com/iarabaxgroup-dev/my-life-os/pull/64) (OBS-3, arreglo de concurrencia en `ci.yml`); y las Actions #12, #11, #10 y #41, una a una.
- F1-17 (Liquid Glass) está en curso en local (Senior Developer); su PR se abrirá desde main y se fusionará después del #61.

## 1. Terminado (en `main`)
| Tarea | Qué | PR |
|---|---|---|
| P0-01, P0-02, P0-06, P0-07, P0-08, P0-09, P0-10 | Repo, docs base, CI (gitleaks, Node, Docker), Next.js 15 + Prisma 6, Docker Compose endurecido | #1, #2, #3, #5, #7, #19 |
| F1-01 | Esquema base (User, Space, Membership, preferencias, AuditLog…) y D-029 | #17, #18 |
| F1-02 | Logger con ocultación de secretos (y sus arreglos de #20) | #8, #27 |
| F1-03 | Registro del primer usuario con `SETUP_TOKEN` (D-031, D-032) | #28 |
| F1-04 | Login, logout, cookie, rate limit y D-033. Squash `8382abf` desde `3fa2d76`. No incluye el caso de D-034 que nadie observa | #48 |
| F1-05 | Protección de rutas, acceso al Space y revocación al cambiar `status` o `deletedAt`. Squash `862e7e1` desde `2c3b78c`. Sin API de baja (D-035). CR-49-1 quedó cerrado en el PR #54 (`87bba98`). No es aptitud para datos reales | #49 |
| F1-06 | CSRF común de login, registro y logout, y CSP con nonce (D-036). Squash `f74c717` desde `d7fe67e`. CR APROBADO con observaciones, QA VALIDADO y CI verde sobre ese head. La rama se restauró a `d7fe67e` | #50 |
| CR-49-1 | `createSession` bloquea y relee la cuenta. Squash `87bba98` desde `d4d004a`. CR APROBADO con observaciones, QA VALIDADO y CI verde sobre ese head. La rama se restauró a `d4d004a`. F1-05 no se reabre | #54 |
| F1-10 | Design system: tokens, temas y 6 acentos (persistencia en cookie) | #23 |
| F1-15 | Copias cifradas con age y restauración segura (D-027, D-030) | #26 |
| Docs | Decisiones D-001…D-032, API_SPEC de `/auth/register`, DEPLOYMENT «Primer arranque» | #22, #25 |
| CI / D-038 | Gitleaks por alcance de PR, escaneo semanal y override de `effect` a `>=3.22.1 <4`. Squash `b490e57` desde `6843cac`. CR APROBADO, QA VALIDADO y CI en verde sobre ese head. CR55-1/QA55-1 quedan cerrados en el #58 | #55 |
| CI / gitleaks | Rango vacío falla, CI en PR apilados, push solo sobre el historial de `main`, gitleaks con `-m`, `types` con `edited`. Squash `67747c5` desde `ca08682`. CR APROBADO con observaciones, QA VALIDADO y CI verde sobre ese head. La rama se restauró a `ca08682`. Seguimientos BAJO: CR58-3 (fail-closed; `--remerge-diff` a valorar) y QA58-1 | #58 |
| Docs / D-037 | Cierre documental limpio, especificación de F1-11 y decisiones asociadas. Squash `dc0aeaf` desde el head `d6a3f60`. CR APROBADO con observaciones, QA VALIDADO (como docs) y CI verde sobre ese head ([run 45159061616](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/45159061616)). El #52 quedó cerrado. | #53 |
| F1-11 | App shell (D-037): sidebar, barra inferior y siete rutas placeholder. Squash `039562b` desde el head `ec70899`. CR APROBADO con observaciones, QA VALIDADO y CI verde sobre ese head ([run 47708175256](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/47708175256)). La rama se restauró a `ec70899`. CR57-1 sigue como seguimiento BAJO. F1-11 no se reabre. | #57 |
| Deps | tailwindcss 4.3.4, `@playwright/test` 1.65.0 y override de `cross-spawn`. Squash `9d7ae6c`. | #60 |
| Deps | Next y `eslint-config-next` 15.5.29. Squash `f74ae2e` desde el head `cef3051`. CR APROBADO con observaciones, QA VALIDADO y CI verde sobre ese head ([run 47710189421](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/47710189421)). La rama se restauró a `cef3051`. | #62 |
| F1-12 | Preferencias en BD, API `/api/v1/preferences` y campos de D-039 (`appearanceStyle`, `reducedTransparency`). Squash `de94c34` desde el head `91087aa`. CR APROBADO con observaciones, QA VALIDADO y CI verde sobre ese head ([run 47713706600](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/47713706600)). La rama se restauró a `91087aa`. F1-12 no se reabre. | #59 |

## 2. A medias o abierto
- **Código a medias** (marcado con comentarios `TODO(<tarea>)` en el [PR #37](https://github.com/iarabaxgroup-dev/my-life-os/pull/37), sin cambiar lógica; fichero y línea de cada uno en `docs/DEV_NOTES.md`):
  - **F1-04 está en `main`.** El caso de D-034 que nadie observa no formaba parte de ese merge.
  - **F1-05 está en `main`.** Protección de rutas, `requireSpaceAccess` y revocación al cambiar `status` o `deletedAt`. D-035 acepta el alcance sin API de baja. CR-49-1 quedó fusionado en `main` (`87bba98`, PR #54). F1-05 sigue COMPLETED y no se reabre.
  - **F1-09:** no se aceptan invitaciones. La IP de auditoría del registro y del login ya se rellena en la rama de F1-04 (D-023).
  - **F1-06 está en `main`.** Squash `f74c717` desde `d7fe67e` (PR #50), 23 nov 2026, 10:09 (hora de Londres). El guardia de la API cubre login, registro y logout (Origin exacto, Host de `APP_URL`, `X-Requested-With: myos`, 415 si el cuerpo no es JSON). `Next-Action` no lo exime. La acción nativa, antes de escribir, pasa el mismo Origin y Host (D-036) y conserva su `Content-Type`. `script-src` lleva nonce y no lleva `unsafe-inline`. `style-src` sigue con `'unsafe-inline'`, fuera de ese criterio de scripts.
  - **F1-11 está en `main`** (PR #57, squash `039562b` sobre `ec70899`, 6 dic 2026; CR APROBADO con observaciones y QA VALIDADO sobre `ec70899`). El shell trae `SHELL_PAGES` en `route-policy.ts`, el bloque de shell del middleware y las siete páginas placeholder; `/configuracion` aún no tiene la pantalla de ajustes de F1-12 / F1-17.
  - **F1-12 está en `main`** (PR #59, squash `de94c34` sobre `91087aa`, 7 dic 2026, 00:30 hora de Madrid; CR APROBADO con observaciones, QA VALIDADO y CI verde ([run 47713706600](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/47713706600)) sobre ese head). Preferencias en BD con sesión, `GET`/`PATCH /api/v1/preferences` y, de D-039, `appearanceStyle` y `reducedTransparency` (solo los datos y los atributos `data-appearance-style` y `data-reduced-transparency`; los estilos son F1-17). Sin sesión, `setAppearance` sigue guardando solo cookies para el catálogo público `/dev/ui`. Las acciones devuelven un resultado discriminado (CR59-1). Las cookies de apariencia llevan `Secure` si `APP_URL` es https (CR59-2) y el logout las caduca (CR59-3). La pantalla de ajustes va en `/configuracion` (ruta ya en `main` con el #57) y queda para F1-17.
  - **OBS-1 (BAJO, hallazgo de QA en el #59) está en `main`** (PR #63, squash `5adce0e` sobre `4612971`, 26 dic 2026; CR APROBADO con observaciones, QA VALIDADO y CI verde ([run 47719823001](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/47719823001)) sobre ese head; rama `fix/obs-1-content-length-hang` conservada). Una petición JSON con `Content-Length` mayor que el cuerpo real colgaba para siempre, también en `login` y `register`. El corte está en la capa HTTP de Node (`src/server/http/body-deadline.ts`): 408 `REQUEST_TIMEOUT` a los 10 s, tope de bytes en la capa HTTP (16 KB en mutaciones JSON, 1 MB global, `ROUTE_BODY_POLICIES` y `middlewareClientMaxBodySize` = 1 MB; CR63-1), test que instala el parche real y e2e de socket crudo con 413 y 408 (CR63-3) y aviso de F1-13 en TASKS (CR63-8). Observaciones BAJO no bloqueantes: CR63-2/4/5/6/7 (en DEV_NOTES), CR63-9 (`middlewareClientMaxBodySize` al ampliar F1-13 >1 MB) y QA63-1 (chunked coalescido en la primera lectura TCP cierra en 408 a los 10 s).
  - **F1-17 (en revisión, no COMPLETED, [PR #67](https://github.com/iarabaxgroup-dev/my-life-os/pull/67)):** capa visual de Liquid Glass (D-039) en `feature/f1-17-liquid-glass` (con `main` `c5ccb9f` integrado). CSS propio sin dependencias: cristal solo con `data-appearance-style="liquid-glass"`, dentro de `@supports (backdrop-filter)` y con `-webkit-backdrop-filter` para Safari. «Reducir transparencia», `prefers-reduced-transparency`, `prefers-contrast: more` y `forced-colors` lo apagan (también el blur de la tarjeta estándar). La refracción SVG queda fuera de F1-17; el contraste de tarjetas sobre foto pasa a F2-06. `/configuracion` incluye la sección Apariencia (`ThemeSwitcher` conectado a `UserPreference`), `.shell-nav` usa `glass-surface glass-bar` y `.shell-header` usa `glass-surface`. Playwright admite `E2E_APP_PORT` (3100 por defecto) y `E2E_WEBKIT=1` (proyecto `webkit` opcional).

  - **D-029:** un borrado directo sigue chocando con Restrict; `toHttpError` responde 409 también si el 23001 llega como P2010 (`meta.code`). No hay listados de dominio. El conteo del registro no filtra `deletedAt` (D-031). Si la página de registro no puede leer la BD, no enseña el formulario.
  - **D-034:** leer una sesión de una cuenta inactiva sigue revocando las suyas (F1-04). En `main`, el trigger de F1-05 borra las sesiones si cambia `status` o `deletedAt`, aunque nadie presente la cookie. D-035 acepta ese alcance, sin API.
  - **CR-49-1:** `createSession` bloquea y relee la cuenta (`SELECT … FOR UPDATE` de `status`/`deletedAt`) antes de insertar. El login reutiliza esa lectura y conserva el 401 genérico. No hay migración. F1-05 sigue COMPLETED y no se reabre. Fusionado en `main` (`87bba98`, squash del PR #54) el 23 nov 2026, 10:32 (hora de Londres). La rama se restauró a `d4d004a`.
  - **F1-16:** AuditLog sigue siendo modificable. **Fase 2:** `startDesktopId` sin FK hasta que exista Desktop.
  - **T-1 ([issue #32](https://github.com/iarabaxgroup-dev/my-life-os/issues/32)):** fusionado el 9 nov 2026 (PR #47, `bc5a31e`). `slice(0,-1)+"A"` coincidía con el token real cuando este acababa en «A»; en un token de 32 bytes en base64url eso ocurre 1 de cada 16 (el último carácter solo codifica 4 bits), no 1 de cada 64. **Errata (9 nov 2026):** `TEST_REPORT` conservaba «~1 de cada 64»; la proporción correcta es 1/16. El candidato nuevo cambia ese carácter («A»→«B», cualquier otro→«A») y el rechazo se comprueba con finales fijos, sin azar.
  - **Ramas:** `feature/f1-04-login-sessions` no se reutiliza. `cursor/f1-04-login-sessions-4fb7` fue la excepción del PR #48 y ya está fusionada. `cursor/f1-05-route-isolation-ff3e` apunta a `2c3b78c` (PR #49) y no se reabre. F1-06 quedó fusionado: la rama `cursor/f1-06-csrf-csp-6a9c` se restauró a `d7fe67e`. CR-49-1 quedó fusionado: la rama `cursor/cr-49-1-create-session-lock-fc8f` se restauró a `d4d004a`. El arreglo de CI del #55 quedó fusionado en `main` (`b490e57`) desde `fix/ci-gitleaks-scope-y-effect` (`6843cac`). El #58 quedó fusionado: la rama `fix/ci-gitleaks-rango-vacio-y-pr-apilados` se restauró a `ca08682`. F1-11 está en `main` ([PR #57](https://github.com/iarabaxgroup-dev/my-life-os/pull/57), squash `039562b`). El #62 (Next 15.5.29) está en `main` (squash `f74ae2e`). F1-12 está en `main` ([PR #59](https://github.com/iarabaxgroup-dev/my-life-os/pull/59), squash `de94c34`; la rama se restauró a `91087aa`). El #53 está en `main` (`dc0aeaf`), el #60 en `9d7ae6c` y el #52 está cerrado. La entrega de operaciones de DevOps sigue en `cursor/ops-parada-9nov-4f13` (`7b2f93f`).
- **PR, lectura de la API el 23 nov 2026, hacia las 09:20 (hora de Londres):**
  - #55, CI (gitleaks por alcance y D-038): abierto, sin fusionar, HEAD `6843cac`. CI en verde (run 45144169585). Pendiente CR y QA. Es el primero en el orden de fusión cuando Nacho reanude.
  - #54, CR-49-1: abierto, HEAD `7fe0d7b`. CR APROBADO en código (integración no). QA NO VALIDADO, pendiente del SHA tras el #55. Esta rama no lo fusiona.
  - #50, F1-06: abierto, sin fusionar, HEAD `ef2f7dd`. Pendiente de meter `main` tras el #55 y de los veredictos finales. Esta rama no lo fusiona.
  - #53, este cierre: abierto, sin fusionar. La spec de F1-11 quedó en `a0736aa`. Pendiente CR y QA. No queda aprobado por ser documentación.
  - #51, operaciones: abierto, sin fusionar, HEAD `7b2f93f`. Decisión de integración pendiente. Este PR de PM no edita `docs/OPERATIONS.md`.
  - #52, cierre del 9 nov: sigue abierto, HEAD `0caa318`, rama `docs/cierre-documental-2026-11-09`. Se cierra y se borra esa rama cuando el #53 esté en `main`. No se cierra en este commit.
- **PR, actualización el 23 nov 2026, 09:33 (hora de Londres):**
  - #55: fusionado en `main` (`b490e57`) por squash, con CR APROBADO, QA VALIDADO y CI en verde sobre `6843cac`.
  - #54: abierto, HEAD `e9677af` tras meter `main` (`b490e57`) con un commit de merge. Pendientes los veredictos finales y un CI en verde sobre ese SHA.
  - #50: abierto, HEAD `d7fe67e` tras meter `main` (`b490e57`) con un commit de merge. Pendientes los veredictos finales sobre ese SHA.
  - #53, este cierre: incorpora `main` (`b490e57`) con un commit de merge y un commit posterior (CR53-1, CR53-2 y CR53-3). Pendiente el veredicto de integración de CR y QA. No queda aprobado por ser documentación.
  - #57, F1-11: abierto en borrador, rama `feature/f1-11-app-shell`, HEAD `4ee18d5`, con base en la rama del #50. Hay un `TODO(F1-11)` de `aria-current` en la navegación principal, en el cuerpo del PR, sin commit. No se integra hasta que F1-06 esté en `main`.
  - #51 y #52: sin cambio.
  - #56, prueba sintética de gitleaks: cerrado sin merge (era borrador). La rama ya no está en el remoto.
  - #4 y #31: fusionados. #9: cerrado. #10, #11 y #12 siguen abiertos, igual que los de Dependabot #41 a #46. No se deciden ni se cierran aquí.
- **PR, actualización el 23 nov 2026, 10:17 (hora de Londres):**
  - #55: sigue en `main` (`b490e57`) por squash, con CR APROBADO, QA VALIDADO y CI en verde sobre `6843cac`.
  - #50, F1-06: fusionado en `main` (`f74c717`) por squash, a las 10:09 (hora de Londres), con CR APROBADO con observaciones, QA VALIDADO y CI en verde sobre `d7fe67e`. La rama se restauró a ese SHA. F1-06 queda DONE.
  - #58, CI de DevOps: abierto, sin fusionar. QA VALIDADO y CR en curso sobre `193adb5`. Ya metió `main` (`f74c717`); HEAD `b5464d9`. Pendiente el veredicto de CR y QA sobre ese diff de merge y la CI de ese SHA.
  - #54, CR-49-1: abierto. CR APROBADO sobre `e9677af`. QA parcial, pendiente del e2e oficial tras el `main` nuevo. HEAD `d4d004a` al meter `f74c717`.
  - #53, este cierre: incorpora `main` (`f74c717`) con un commit de merge y este commit posterior (CR53-4 y foto de estado). Pendiente el veredicto de integración de CR y QA sobre el SHA final. No queda aprobado por ser documentación.
  - #57, F1-11: abierto en borrador, rama `feature/f1-11-app-shell`. El `TODO` de `aria-current` quedó cerrado en `6744fa7`. La base ya es `main`. HEAD `a8d29bf` al meter `f74c717`.
  - #52: sigue abierto, HEAD `0caa318`, rama `docs/cierre-documental-2026-11-09`. Se cierra y se borra esa rama cuando el #53 esté en `main`. No se cierra en este commit.
  - #51 y #56: sin cambio respecto de la foto de las 09:33.
  - #4 y #31: fusionados. #9: cerrado. #10, #11 y #12 siguen abiertos, igual que los de Dependabot #41 a #46. No se deciden ni se cierran aquí.
- **PR, actualización el 23 nov 2026, 10:36 (hora de Londres):**
  - #55: sigue en `main` (`b490e57`).
  - #50, F1-06: sigue en `main` (`f74c717`). F1-06 queda DONE.
  - #54, CR-49-1: fusionado en `main` (`87bba98`) por squash, a las 10:32 (hora de Londres), con CR APROBADO con observaciones, QA VALIDADO y CI en verde sobre `d4d004a`. La rama se restauró a ese SHA. F1-05 sigue COMPLETED y no se reabre.
  - #58, CI de DevOps: abierto, sin fusionar. CR58-1 y CR58-2 están en `4def9df`, en revisión. Ya metió `main` (`87bba98`); HEAD `ca08682`.
  - #57, F1-11: abierto en borrador. QA VALIDADO sobre `a8d29bf`; CR en curso. `aria-current` cerrado en `6744fa7`. HEAD `078f473` al meter `87bba98`.
  - #53, este cierre: incorpora `main` (`87bba98`) con un commit de merge y este commit posterior (CR54-2, CR53-5 y QA53b-1, más la foto de estado). Pendiente el veredicto de integración de CR y QA sobre el SHA final. No queda aprobado por ser documentación.
  - #52: sigue abierto, HEAD `0caa318`, rama `docs/cierre-documental-2026-11-09`. Se cierra y se borra esa rama cuando el #53 esté en `main`. No se cierra en este commit.
  - #51 y #56: sin cambio respecto de la foto de las 09:33.
  - #4 y #31: fusionados. #9: cerrado. #10, #11 y #12 siguen abiertos, igual que los de Dependabot #41 a #46. No se deciden ni se cierran aquí.
- **PR, actualización el 23 nov 2026, 10:44 (hora de Londres):**
  - #55: sigue en `main` (`b490e57`).
  - #50, F1-06: sigue en `main` (`f74c717`). F1-06 queda DONE.
  - #54, CR-49-1: sigue en `main` (`87bba98`). La rama se restauró a `d4d004a`.
  - #58, CI de DevOps: fusionado en `main` (`67747c5`) por squash, a las 10:43 (hora de Londres), con CR APROBADO con observaciones, QA VALIDADO y CI en verde sobre `ca08682`. La rama se restauró a ese SHA. Trae gitleaks con `-m` y `types` con `edited`. Quedan como seguimiento BAJO CR58-3 (fail-closed; `--remerge-diff` a valorar) y QA58-1.
  - #57, F1-11: abierto en borrador. QA VALIDADO sobre `a8d29bf`; CR en curso. `aria-current` cerrado en `6744fa7`. HEAD `078f473`. Tendrá que meter el `main` nuevo (`67747c5`).
  - #53, este cierre: incorpora `main` (`67747c5`) con un commit de merge y este commit posterior (foto de estado del #58). Pendiente el veredicto de integración de CR y QA sobre el SHA final. No queda aprobado por ser documentación.
  - #52: sigue abierto, HEAD `0caa318`, rama `docs/cierre-documental-2026-11-09`. Se cierra y se borra esa rama cuando el #53 esté en `main`. No se cierra en este commit.
  - #51 y #56: sin cambio respecto de la foto de las 09:33.
  - #4 y #31: fusionados. #9: cerrado. #10, #11 y #12 siguen abiertos, igual que los de Dependabot #41 a #46. No se deciden ni se cierran aquí.
- **PR, actualización el 6 dic 2026, 22:48 (hora de Madrid).** La lista del 23 nov a las 10:44 (hora de Londres) queda como foto histórica. Esta entra por CR53-6:
  - #53: fusionado en `main` (`dc0aeaf`) por squash desde `d6a3f60`, con CR APROBADO con observaciones, QA VALIDADO (como docs) y CI verde sobre ese head ([run 45159061616](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/45159061616)). La rama se restauró a `d6a3f60`.
  - #52: cerrado el 6 dic 2026. No se reabre.
  - #57, F1-11: abierto y ya no está en borrador. En curso a 6 dic. HEAD remoto `c8f3f25` (merge de `main` `dc0aeaf` sobre `2483bf0`, 22:47 hora de Madrid). El gate de CR y QA sobre `c8f3f25` está pendiente. No está fusionado.
  - #59, F1-12: abierto, en revisión. En curso a 6 dic. HEAD remoto `4a723dc` al escribir esta nota. No está fusionado.
  - #51: sigue abierto, sin decisión de integración.
  - #10, #11, #12 y los Dependabot #41 a #46 siguen abiertos. DevOps tiene en marcha la revisión de Actions (#10, #11, #12 y #41) y un PR conjunto para #43 y #44 (el [PR #60](https://github.com/iarabaxgroup-dev/my-life-os/pull/60)). No se deciden ni se fusionan aquí.
- **PR, actualización el 6 dic 2026, 23:31 (hora de Madrid).** La lista de las 22:48 queda como foto de esa hora:
  - #53: sigue en `main` (`dc0aeaf`).
  - #52: sigue cerrado.
  - #60: fusionado en `main` (`9d7ae6c`): tailwindcss 4.3.4, `@playwright/test` 1.65.0 y override de `cross-spawn`.
  - #57, F1-11: fusionado en `main` (`039562b`) por squash desde `ec70899`, con CR APROBADO con observaciones, QA VALIDADO y CI verde sobre ese head ([run 47708175256](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/47708175256)). La rama se restauró a `ec70899`. CR57-1 sigue como seguimiento BAJO.
  - En cola, no fusionados: #62 (Next 15.5.29, el siguiente), #59 (F1-12, en revisión), #63 (OBS-1), este #61 (docs), y las Actions #12, #11, #10 y #41.
  - F1-17 está en curso en local (Senior Developer). El PR saldrá después del #59 y de este #61.
  - #51: sigue abierto, sin decisión de integración.
- **PR, actualización el 7 dic 2026, 00:40 (hora de Madrid).** La lista de las 23:31 queda como foto de esa hora:
  - #53, #52, #60 y #57: sin cambio (el #53, el #60 y el #57 en `main`; el #52 cerrado).
  - #62: fusionado en `main` (`f74ae2e`) por squash desde `cef3051`, el 6 dic 2026 a las 23:55 (hora de Madrid), con CR APROBADO con observaciones, QA VALIDADO y CI verde sobre ese head ([run 47710189421](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/47710189421)). La rama se restauró a `cef3051`.
  - #59, F1-12: fusionado en `main` (`de94c34`) por squash desde `91087aa`, el 7 dic 2026 a las 00:30 (hora de Madrid), con CR APROBADO con observaciones, QA VALIDADO y CI verde sobre ese head ([run 47713706600](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/47713706600)). La rama se restauró a `91087aa`.
  - En cola, no fusionados: #63 (OBS-1, con CR63-1, CR63-3 y CR63-8), este #61 (docs), #64 (OBS-3, `ci.yml`) y las Actions #12, #11, #10 y #41.
  - F1-17 está en curso en local (Senior Developer); su PR se abrirá desde main y se fusionará después del #61.
  - #51: sigue abierto, sin decisión de integración.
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
- **Fase 1, pendientes:** F1-07, F1-08, F1-09, F1-13, F1-14, F1-16 y F1-17 (Liquid Glass, D-039, PENDING, depende de F1-11 y F1-12; en curso en local (Senior Developer); su PR se abrirá desde main y se fusionará después del #61). F1-04, F1-05, F1-06, F1-11 ([PR #57](https://github.com/iarabaxgroup-dev/my-life-os/pull/57), squash `039562b`), F1-12 ([PR #59](https://github.com/iarabaxgroup-dev/my-life-os/pull/59), squash `de94c34`), CR-49-1, el #58, el #53, el #60 y el #62 (squash `f74ae2e`, Next 15.5.29) están en `main` y no se reabren. Los criterios están en `TASKS.md`.
- **Fase 2:** F2-01 a F2-12.
- **Fases 3 a 9:** según `PLAN.md`. Se detallan en `TASKS.md` al cerrar la Fase 2.

## 4. Orden vigente (7 dic 2026, 00:40, hora de Madrid)

La parada del 23 nov a las 10:47 (hora de Londres; 11:47, hora de Madrid) por uso semanal del 46,6 % (umbral 40 %), con todo el equipo parado, y la reanudación del 6 dic 2026 a las 22:34 (hora de Madrid) quedan como antecedente. En `main` (`de94c34`) están, entre lo anterior, el #55 (`b490e57`), el #50 (`f74c717`), el #54 (`87bba98`), el #58 (`67747c5`), el #53 (`dc0aeaf`), el #60 (`9d7ae6c`), el #57 (`039562b`), el #62 (`f74ae2e`, Next 15.5.29, 6 dic 2026, 23:55 hora de Madrid) y el #59 (`de94c34`, F1-12, 7 dic 2026, 00:30 hora de Madrid). El #52 está cerrado.

1. El #53, el #60, el #57, el #62 y el #59 ya están en `main`. El #52 está cerrado y no se reabre.
2. El [PR #63](https://github.com/iarabaxgroup-dev/my-life-os/pull/63) (OBS-1, cuelgue con `Content-Length`, con CR63-1, CR63-3 y CR63-8) es el siguiente. Debe meter `de94c34` con un commit de merge. No está fusionado.
3. Este [PR #61](https://github.com/iarabaxgroup-dev/my-life-os/pull/61) (docs: D-039, F1-17 y estado) mete `main` y no se fusiona sin CR, QA y CI sobre el mismo SHA.
4. El [PR #64](https://github.com/iarabaxgroup-dev/my-life-os/pull/64) (OBS-3, `ci.yml`: `cancel-in-progress` booleano en eventos `edited`) va después del #61. No está fusionado.
5. Las Actions van una a una, en este orden: #12, #11, #10 y #41. Cada una mete `main` justo antes de su turno.
6. F1-17 (Liquid Glass) está en curso en local (Senior Developer); su PR se abrirá desde `main` (`de94c34`) y se fusionará después del #61.
7. No se fusiona nada sin CR APROBADO, QA VALIDADO y CI en verde, los tres sobre el mismo SHA.
8. DevOps: los issues #24 y #21, el PR #12, las copias diarias desde el worker (F1-14) y el perfil HTTPS para la LAN. CR58-3 y QA58-1 quedan como seguimiento BAJO; `--remerge-diff` se valora más adelante. QA: `TEST_REPORT.md`, actualizar `TEST_STRATEGY` y volver a probar los issues #24, #29 y #30 cuando se arreglen.

El PR #51 sigue sin decisión de integración. T-1 (issue #32) ya estaba fusionado (PR #47) y no forma parte de F1-04. La errata de la proporción, 1/16, está en `TEST_REPORT.md`.

## Reglas que siguen vigentes
- El equipo está reanudado por orden de Nacho el 6 dic 2026 a las 22:34 (hora de Madrid). La reanudación de las 09:33 (hora de Londres) del 23 nov y la parada posterior de las 10:47 (hora de Londres) de ese mismo día quedan como antecedente.
- Solo con `main`.
- F1-06, el cierre documental del #53, el #60, F1-11, el #62 y F1-12 ya están en `main`. Sigue sin haber autorización de Nacho para datos reales, producción ni acceso desde la red local.
- Squash merge únicamente con APROBADO de CR y VALIDADO de QA sobre el mismo SHA, y el CI en verde. Este PR de docs no queda aprobado por ser documentación.
- Nada de producción, servicios de pago ni secretos en GitHub sin autorización de Nacho.
- Coste cero. No se relanza el CI a mano y no se cambia el workflow.

## Informes de CR y QA (fuera del repositorio)

Los informes de la parada y de esta reanudación están en el entorno de trabajo del equipo. Se mencionan solo por ruta y nombre de fichero; no se copian ni se publican en este PR.

- `/workspace/reviews/pr53-d6a3f60-2026-12-06.md`
- `/workspace/reviews/pr57-2483bf0-2026-12-06.md`
- `/workspace/qa-evidence/QA_PR53_d6a3f60.md`
- `/workspace/qa-evidence/QA_ESTADO_PARADA_2026-11-23_1047.md`

## F1-07 en revisión (27 dic 2026)
- Rama `feature/f1-07-recovery` sobre `main` (`0de39a5`): códigos de recuperación de un uso (`POST /api/v1/auth/recovery-codes`, `POST /api/v1/auth/recover`, `/recuperar`, panel en `/configuracion`) y CLI local `scripts/reset-password.ts` por `stdin`.

## F1-08 en revisión (29 dic 2026)
- Rama `feature/f1-08-profile-sessions` sobre `main` (`d2cd0f6`): perfil (`GET/PATCH /api/v1/auth/me`), cambio de contraseña con migración `raw → nfc` y rotación de sesión (`POST /api/v1/auth/password`), gestión de sesiones activas (`GET/DELETE /api/v1/auth/sessions`, `DELETE /api/v1/auth/sessions/:id`) y paneles en `/configuracion`.

## F1-09 en revisión (30 dic 2026)
- Rama `feature/f1-09-invitations-roles` sobre `main` (`8f60574`): API admin de invitaciones (`GET/POST /api/v1/admin/invitations`, `DELETE /api/v1/admin/invitations/[id]`, solo `admin`, sin migración), aceptación atómica en `POST /api/v1/auth/register` + `/register` (`method="post"`, `no-store`, rate limit IP+identidad D-023, D-033 antes de consumir `acceptedAt`, `User` + `Space` + `SpaceMember` + `UserPreference` + `Session` + `AuditLog` en una transacción) y panel de invitaciones en `/configuracion` visible solo para `admin`.

## F1-13 en revisión (30 dic 2026)
- Rama `feature/f1-13-core-files` sobre `main` (`a0f7430`): capa `src/core/files` (`FileStorageBackend` + `LocalFileStorage` en `data/uploads/<spaceId>/<uuid>` fuera de `public/` con validación de `storageKey`), detección real por magic bytes (PNG/JPEG/WebP/GIF/PDF/UTF-8 texto plano; SVG/HTML/XML rechazados), `sharp` con `limitInputPixels: 40_000_000` (D-028), `POST /api/v1/files` (multipart con D-036 y rate limit en BD) y `GET /api/v1/files/[id]` (aislamiento por Space D-022 → 404, `Content-Disposition: attachment`, `nosniff`, `private, no-store`), más política propia en `ROUTE_BODY_POLICIES` (`FILE_UPLOAD_BODY_LIMIT` 11 MB, 60 s) y `middlewareClientMaxBodySize` alineado.

## F1-14 — Centro de notificaciones + worker `node-cron` (30 dic 2026, rama `feature/f1-14-notifications-worker`)
- **Alcance:** módulo `src/modules/notifications`, 4 rutas `/api/v1/notifications/*`, panel en `/configuracion` y worker `node-cron` (`src/worker/`) con cron base vacío (`*/5 * * * *`, configurable vía `WORKER_CRON`) y generación de notificación de prueba (`--test-notification`).
- **Seguridad:** aislamiento estricto por `userId` y membresía activa en `Space` (D-022, otro usuario → `404`), mutaciones JSON bajo D-036 en middleware y handlers, Zod `.strict()` y `AuditLog` (`notification.preference.updated`).
- **Docker:** `Dockerfile` copia `.next/worker` + `node-cron` y crea `/app/worker.js`; `docker-compose.yml` activa el servicio `worker`.

## F1-16 — `AuditLog` solo inserción (D-028, 30 dic 2026, rama `feature/f1-16-auditlog-append-only`)
- **Migración y rol:** `20261230195500_auditlog_append_only` + `scripts/ensure-app-role.mjs` crean y configuran `mylifeos_app` (solo `SELECT, INSERT` en `"AuditLog"`, sin acceso a `"_prisma_migrations"`).
- **Entornos:** `web` y `worker` en `docker-compose.yml` y Next.js en `scripts/e2e-server.mts` usan `mylifeos_app`; `migrate`, copias/restauraciones y limpieza `afterAll` de tests usan el rol propietario.
- **Verificación:** `tests/integration/auditlog-append-only.test.ts` demuestra `INSERT`/`SELECT` OK, `UPDATE`/`DELETE`/`TRUNCATE`/`GRANT` → `42501`, CRUD normal en otras tablas y `ON DELETE SET NULL` intacto.

### F2-01 (2026-12-30)
- Rama `feature/f2-01-grid-layout-spike` desde `main` (`a0f7430`): spike de `react-grid-layout@3.1.0` con los 3 breakpoints (`lg` 12, `md` 8, `sm` 4), soporte táctil y modo edición en `/dev/grid` (404 en producción), helpers en `src/modules/desktops/grid-config.ts`, tests unitarios y Playwright escritorio/tablet/móvil táctil sin solapes, y decisión D-040 en `docs/DECISIONS.md`.

### F2-02 (2026-12-30)
- Rama `feature/f2-02-desktops-api` desde `main` (`a0f7430`): modelo `Desktop` + migración + FK `startDesktopId`, 3 escritorios por defecto al registrarse (primer usuario e invitado), CRUD + duplicar + reordenar + marcar inicio con límite en servidor (`409`), serialización con `pg_advisory_xact_lock` probada bajo concurrencia real, aislamiento D-022, CSRF D-036, `AuditLog` y tests unitarios, integración y Playwright E2E.

### F2-03 (2026-12-30)
- Rama `feature/f2-03-widget-registry-frame` desde `main` (`a0f7430`), aislada de #76/#77: registro tipado en `src/modules/widgets/registry.ts` (tamaños S/M/L/XL por breakpoint `lg/md/sm`, validación Zod estricta → 400, restaurar config por defecto), componente `WidgetFrame` en `src/ui/widgets/widget-frame.tsx` (ocultar, apariencia, restaurar, configurar, eliminar) y tests unitarios/de componente en verde.

### F2-04 (2026-12-31)
- Rama `feature/f2-04-desktop-grid-edit-mode` desde `main` (`e4a6dac`): modelo/migración `WidgetInstance`, endpoints `/api/v1/desktops/[id]/{widgets,layout}` y `/api/v1/widgets/[id]{,/reset}`, cuadrícula interactiva + modo edición en `/inicio` (mover, redimensionar dentro de límites, ocultar/mostrar, apariencia, configurar, restaurar, eliminar y salir) en los 3 breakpoints por ancho de contenedor, limpieza `CR76-1`/`QA76-1` en `grid-config.ts` y tests unitarios, integración y Playwright E2E bajo `mylifeos_app`.

### F2-05 (2026-12-31)
- Rama `feature/f2-05-desktop-autosave-version` desde `main` (`94e9485`): autoguardado con debounce (450 ms) y *flush* al salir de edición en `DesktopGridBoard`, resolución de conflictos `409 Conflict` por `layoutVersion` con recarga desde servidor sin sobrescribir cambios de otro dispositivo, cierre de `CR80-1` y `CR80-2`, y pruebas unitarias, integración y Playwright E2E multi-contexto bajo `mylifeos_app`.

### F2-06 (2026-12-31)
- Rama `feature/f2-06-desktop-backgrounds` desde `main` (`9fc72e2`): fondos por escritorio (`none`/`preset`/`solid`/`gradient`/`image` vía `/api/v1/files`), validación D-022 (`404` para `fileId` ajeno/inexistente y `400` para no-imagen), tinte Strong automático sobre foto (D-039) con test de contraste WCAG AA (`src/ui/contrast.ts`), selector `DesktopBackgroundDialog` en `/inicio`, y tests unitarios, integración y E2E bajo `mylifeos_app`.

### F2-07 (2026-12-31)
- Rama `feature/f2-07-desktop-navigation` desde `main` (`91d0db4`): cierre `CR82-1`/`CR82-2`/`QA82-1`/`QA82-2`, navegación entre escritorios en `/inicio` (`DesktopWorkspace`: barra, indicador activo, swipe móvil, atajos `Alt+1..9`/`Alt+←/→` con protección de inputs y *flush* de autoguardado al cambiar), y tests unitarios, integración y Playwright E2E en escritorio y móvil bajo `mylifeos_app`.

### F2-08 (2026-12-31)
- Rama `feature/f2-08-widget-catalog` desde `main` (`209994b`): catálogo accesible «Añadir widget» (`WidgetCatalogDialog`) con búsqueda sin tildes, categorías, vista previa real (D-039), selector de tamaño permitido y alta en el escritorio activo o en cualquier otro escritorio del espacio vía `POST /api/v1/desktops/:id/widgets` (D-022/D-036/Zod estricto), con unit, integración bajo `mylifeos_app` y Playwright E2E + axe AA.

### F2-09 (2026-12-31)
- Rama `feature/f2-09-desktop-snapshots` desde `main` (`42f1ddb`): modelo y migración `DesktopSnapshot`, poda automática a 20 instantáneas, APIs `GET/POST /api/v1/desktops/:id/snapshots` y `POST /api/v1/desktops/:id/snapshots/:sid/restore`, copia `pre_restore` y `pre_delete`, diálogo accesible `DesktopSnapshotsDialog` en `/inicio`, y tests unitarios, integración bajo `mylifeos_app` y Playwright E2E + axe AA.

### F2-10 (2026-12-31)
- Rama `feature/f2-10-desktop-templates` desde `main` (`5980730`): cierre de `CR85-1`/`CR85-2`/`QA85-1`/`CR85-3`, modelo `DesktopTemplate` + 5 plantillas de sistema idempotentes, APIs `/api/v1/templates{,/:id,/:id/apply}` + `templateId` en `POST /api/v1/desktops`, diálogo `DesktopTemplatesDialog` (guardar como, aplicar con copia `pre_template`, crear desde plantilla o desde cero), y tests unitarios, integración bajo `mylifeos_app` y Playwright E2E + axe AA.

### F2-11 (2026-12-31)
- Rama `feature/f2-11-base-widgets` desde `main` (`789c476`): cierre `CR86-1`, migración `Note`, API `/api/v1/notes{,/:id}`, reloj con zona horaria IANA, notas rápidas interactivas en `Note`, lanzador de accesos seguros y tests unitarios, integración bajo `mylifeos_app` y Playwright E2E + axe AA.

### F2-12 (2026-12-31)
- Rama `fix/f2-12-wcag21-webkit-regression` desde `main` (`6444ae4`): cierre de `QA-F212-1` (`aria-label="Borrar nota"` + `axe` WCAG 2.1 AA) y `QA-F212-2` (swipe compatible con WebKit en `desktop-navigation.spec.ts`).

## F3-01 — Categorías, Etiquetas y Proyectos (2026-12-31)
- **Rama:** `feature/f3-01-categories-tags-projects` (base `main` `354e2ff0e1a1a84079179a801d3199aff876dac2`, Fase 2 cerrada al 100 %).
- **Alcance entregado:** migración `20261231140000_organization_core_models` (`Category`, `Tag`, `Project` con `TIMESTAMPTZ(3)`), servicio `src/modules/organization/`, API REST CRUD (`/api/v1/categories`, `/api/v1/tags`, `/api/v1/projects` y `/:id`), vista `/organizacion` enlazada desde `/mas`, y suites unit + integración bajo `mylifeos_app` + Playwright E2E con `axe-core` WCAG 2.0 + 2.1 A/AA.

## F3-02 — Tareas y subtareas (`Task` + `TaskTag`) (2026-12-31)
- **Rama:** `feature/f3-02-tasks-subtasks` (base `main` `c8cb14e1f87c6830b77067dad8b4a5b41acba21f`).
- **Alcance entregado:** migración `20261231160000_tasks_subtasks_models`, servicio `src/modules/tasks/`, API REST `/api/v1/tasks{,/:id}`, pestaña Tareas en `/organizacion` y cobertura unit + integración bajo `mylifeos_app` + Playwright E2E con `axe-core` WCAG 2.0 + 2.1 A/AA.

## F3-03 · Recordatorios (`feature/f3-03-reminders`)
- **Qué se entrega:** modelo `Reminder` + migración `20261231173000_reminders_model`, regla `reminders.due` en `src/worker/`, API `/api/v1/reminders{,/:id}` y pestaña Recordatorios en `/organizacion`.
- **Qué revisar:** idempotencia del worker (`processDueReminders` con `dedupeKey = reminder:<id>` y respeto de `NotificationPreference`), D-022 en referencias cruzadas `entityType=task`, doble capa CSRF D-036 y accesibilidad WCAG 2.1 AA.
- **Siguiente paso tras F3-03:** F3-04 (Calendario `CalendarEvent` con `rrule` y `exdates`).

## F3-04 · Calendario (`feature/f3-04-calendar`)
- **Qué se entrega:** modelo `CalendarEvent` + migración `20261231193000_calendar_events_model`, expansión acotada de `rrule` + `exdates`, API `/api/v1/calendar/events{,/:id}`, pestaña Calendario (Mes/Semana/Día) en `/organizacion` y cierre de `CR91-1`/`CR91-2`.
- **Qué revisar:** acotamiento de expansión `rrule`, validación IANA de `timezone`, D-022 en `categoryId`/`taskId` y en recordatorios `entityType=event`, doble capa CSRF D-036 y accesibilidad WCAG 2.1 AA.
- **Siguiente paso tras F3-04:** F3-05 (Hábitos y rachas `Habit` + `HabitLog`).

## F3-05 · Hábitos y rachas (`feature/f3-05-habits-streaks`)
- **Qué se entrega:** modelos `Habit` + `HabitLog` (migración `20261231203000_habits_streaks_models`), motor determinista de rachas (`daily`, `weekly_count`, `specific_days`), API `/api/v1/habits{,/:id,/:id/logs}`, pestaña Hábitos en `/organizacion` y cierre de `CR92-1`.
- **Qué revisar:** cálculo de `currentStreak`/`bestStreak`/`rate30Days`, idempotencia de `POST /api/v1/habits/:id/logs`, D-022 en `categoryId` y hábitos ajenos, doble capa CSRF D-036 y accesibilidad WCAG 2.1 AA.
- **Siguiente paso tras F3-05:** F3-06 (Objetivos `Goal` + `GoalLink`).

## F3-06 · Objetivos (`feature/f3-06-goals`)
- **Qué se entrega:** modelos `Goal` + `GoalLink` (migración `20261231213000_goals_models`), motor determinista de progreso `MANUAL`/`AUTO` con deduplicación, API `/api/v1/goals{,/:id,/:id/links,/:id/links/:linkId}` y pestaña Objetivos en `/organizacion`.
- **Qué revisar:** deduplicación de tareas en modo `AUTO`, D-022 en `categoryId`/tareas/proyectos/objetivos ajenos, doble capa CSRF D-036 y accesibilidad WCAG 2.1 AA.
- **Siguiente paso tras F3-06:** F3-07 (Widgets de Organización para el escritorio — DSK-12).
