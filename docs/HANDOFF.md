# MY LIFE OS: traspaso (HANDOFF)

**Pausa:** lunes 2 nov 2026, 18:30 (hora de Madrid), por orden de Nacho al acercarse al límite semanal de uso. El equipo quedó parado hasta que Nacho lo dijera.
**Retoma parcial:** lunes 9 nov 2026. Nacho autoriza retomar solo la corrección del test intermitente T-1 ([issue #32](https://github.com/iarabaxgroup-dev/my-life-os/issues/32)). F1-04 no se ha empezado y sigue PENDING.
**Actualizado:** lunes 9 nov 2026, solo las líneas de T-1. El resto de este traspaso sigue como el 4 nov. Auditoría completa del 2 nov en [`AUDIT_2026-11-02.md`](AUDIT_2026-11-02.md).
**Estado de `main`:** `7dd078b` + los docs de este traspaso (PR #31). Todo el trabajo está subido. El código a medias está marcado con `TODO(<tarea>)` (ver §2).

## 1. Terminado (en `main`)
| Tarea | Qué | PR |
|---|---|---|
| P0-01, P0-02, P0-06, P0-07, P0-08, P0-09, P0-10 | Repo, docs base, CI (gitleaks, Node, Docker), Next.js 15 + Prisma 6, Docker Compose endurecido | #1, #2, #3, #5, #7, #19 |
| F1-01 | Esquema base (User, Space, Membership, preferencias, AuditLog…) y D-029 | #17, #18 |
| F1-02 | Logger con ocultación de secretos (y sus arreglos de #20) | #8, #27 |
| F1-03 | Registro del primer usuario con `SETUP_TOKEN` (D-031, D-032) | #28 |
| F1-10 | Design system: tokens, temas y 6 acentos (persistencia en cookie) | #23 |
| F1-15 | Copias cifradas con age y restauración segura (D-027, D-030) | #26 |
| Docs | Decisiones D-001…D-032, API_SPEC de `/auth/register`, DEPLOYMENT «Primer arranque» | #22, #25 |

## 2. A medias o abierto
- **Código a medias** (marcado con comentarios `TODO(<tarea>)` en el [PR #37](https://github.com/iarabaxgroup-dev/my-life-os/pull/37), sin cambiar lógica; fichero y línea de cada uno en `docs/DEV_NOTES.md`):
  - **F1-04:** no hay login ni sesiones. El registro no crea sesión ni cookie, ni hay autologin ni enlace a /login. **No meter datos reales.**
  - **D-023 / F1-04:** la IP del cliente no se guarda en AuditLog. **F1-09:** no se aceptan invitaciones.
  - **F1-06:** CSRF solo con la comprobación mínima del registro (Origin y `X-Requested-With`); falta el middleware común. La CSP sigue con `'unsafe-inline'`, sin nonce por petición.
  - **F1-12:** la apariencia solo se guarda en cookies y no comprueba la sesión.
  - **D-029, F1-04/F1-05:** ninguna consulta filtra `deletedAt` y no hay servicio de baja de usuario; un borrado directo da 23001, que no se traduce a 409 y sale como 500.
  - **F1-04:** si falla la BD, `registrationOpen()` muestra el formulario, pero el POST sigue cerrado.
  - **F1-16:** AuditLog sigue siendo modificable. **Fase 2:** `startDesktopId` sin FK hasta que exista Desktop.
  - **T-1 ([issue #32](https://github.com/iarabaxgroup-dev/my-life-os/issues/32)):** corregido el 9 nov 2026 solo en tests. `slice(0,-1)+"A"` coincidía con el token real cuando este acababa en «A»; en un token de 32 bytes en base64url eso ocurre 1 de cada 16 (el último carácter solo codifica 4 bits), no 1 de cada 64. El candidato nuevo cambia ese carácter («A»→«B», cualquier otro→«A») y el rechazo se comprueba con finales fijos, sin azar. F1-04 sigue PENDING y no se ha empezado.
  - La rama local `feature/f1-04-login-sessions` de Senior Developer está en `0e1dbae`, sin commits; se puede recrear desde `main`.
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
- **Fase 1, pendientes:** F1-04, F1-05, F1-06, F1-07, F1-08, F1-09, F1-11, F1-12, F1-13, F1-14 y F1-16. Los criterios están en `TASKS.md`.
- **Fase 2:** F2-01 a F2-12.
- **Fases 3 a 9:** según `PLAN.md`. Se detallan en `TASKS.md` al cerrar la Fase 2.

## 4. Cómo retomar (en este orden)
1. **Nacho** avisa en el grupo. **PM** reactiva la vigilancia de uso (reactivada el 4 nov) y fusiona este traspaso cuando tenga el APROBADO de CR.
2. **Senior Developer**: F1-04 (login, logout y sesiones) desde `main`. Tiene que incluir:
   - Argon2id, sesiones en BD con el token solo hasheado y la cookie HttpOnly/SameSite.
   - Rate limit en login **y registro** (D-031), con bloqueo tras 5 fallos.
   - La IP en AuditLog (D-023).
   - La comprobación de contraseñas filtradas.
   - Una decisión sobre la normalización NFC de la contraseña (QA-28-5); PM la documenta.
   - Documentar el `Origin` exacto.
   - El test de 23001 → 409 y su traducción en `src` (las cabeceras base ya tienen test; la CSP con nonce es de F1-06).
   - Mensajes genéricos (D-028).

T-1 (issue #32) no forma parte de F1-04: se corrige en su propio PR (9 nov 2026). F1-04 sigue PENDING y no se ha empezado.

3. **Code Reviewer y QA**: lo primero es el PR de F1-04.
4. **Después**:
   - F1-06 (CSP con nonce, CSRF y el 415 por `Content-Type`). Tiene que fusionarse antes de cualquier PR que muestre contenido de usuarios.
   - Luego F1-11, F1-12 y F1-13. En F1-12, `saveAppearance` toma el `userId` de la sesión.
5. **DevOps**: los issues #24 y #21, el PR #12, las copias diarias desde el worker (F1-14) y el perfil HTTPS para la LAN.
6. **QA**: `TEST_REPORT.md`, actualizar `TEST_STRATEGY` y volver a probar los issues #24, #29 y #30 cuando se arreglen.

## Reglas que siguen vigentes
- Sin datos reales ni acceso desde la red local hasta F1-04, F1-05 y F1-06.
- Solo con `main`.
- Squash merge únicamente con APROBADO de CR y VALIDADO de QA sobre el mismo SHA, y el CI en verde.
- Nada de producción, servicios de pago ni secretos en GitHub sin autorización de Nacho.
- Coste cero.
