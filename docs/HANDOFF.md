# MY LIFE OS: traspaso (HANDOFF)

**Pausa:** lunes 2 nov 2026, 18:30 (hora de Madrid), por orden de Nacho al acercarse al límite semanal de uso. El equipo está parado y **no se retoma hasta que Nacho lo diga**.
**Estado de `main`:** `0e1dbae` + los docs de este traspaso. Todo el trabajo está subido. **No hay código a medias.**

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
- **Código:** nada. La rama local `feature/f1-04-login-sessions` de Senior Developer está en `0e1dbae`, sin commits ni push. Se puede recrear desde `main`.
- **PR abiertos:**
  - #4: estrategia de QA (P0-05, en REVIEW).
  - #9 a #12: Dependabot de las GitHub Actions. El de `actions/checkout` falla; DevOps lo revisa.
  - El PR de este traspaso, pendiente de revisión.
- **Issues de hallazgos BAJO (ninguno bloquea):**
  - #21: F1-01.
  - #24: Docker y copias, incluidos los digests de imágenes, `read_only` en `web`, la firma del manifiesto, `--keep 08`, `schemaVersion` y `-i` sin valor.
  - #29: logger, incluidos `cvv`, `iban`, `mfa_code`, `seed`, `salt`, la URL con `/` y `bearer`.
  - #30: registro, incluidos `U+2028`/`U+2029` y el token con varias réplicas.
- **Otros pendientes:**
  - P0-03: instalar Docker en el ordenador compartido.
  - P0-04: revisión de seguridad de la arquitectura (IN_PROGRESS).
  - El placeholder `POSTGRES_PASSWORD` de `.env.example` debería quedar vacío.
- **Necesita a Nacho:** quitar el permiso `gist` de la cuenta del equipo, en su chat privado con DevOps.

## 3. Qué falta
- **Fase 1, pendientes:** F1-04, F1-05, F1-06, F1-07, F1-08, F1-09, F1-11, F1-12, F1-13, F1-14 y F1-16. Los criterios están en `TASKS.md`.
- **Fase 2:** F2-01 a F2-12.
- **Fases 3 a 9:** según `PLAN.md`. Se detallan en `TASKS.md` al cerrar la Fase 2.

## 4. Cómo retomar (en este orden)
1. **Nacho** avisa en el grupo. **PM** reactiva la vigilancia de uso y fusiona este traspaso cuando tenga el APROBADO de CR.
2. **Senior Developer**: F1-04 (login, logout y sesiones) desde `main`. Tiene que incluir:
   - Argon2id, sesiones en BD con el token solo hasheado y la cookie HttpOnly/SameSite.
   - Rate limit en login **y registro** (D-031), con bloqueo tras 5 fallos.
   - La IP en AuditLog (D-023).
   - La comprobación de contraseñas filtradas.
   - Una decisión sobre la normalización NFC de la contraseña (QA-28-5); PM la documenta.
   - Documentar el `Origin` exacto.
   - El test de cabeceras de seguridad y el test de 23001 → 409.
   - Mensajes genéricos (D-028).
3. **Code Reviewer y QA**: lo primero es el PR de F1-04.
4. **Después**:
   - F1-06 (CSP con nonce, CSRF y el 415 por `Content-Type`). Tiene que fusionarse antes de cualquier PR que muestre contenido de usuarios.
   - Luego F1-11, F1-12 y F1-13. En F1-12, `saveAppearance` toma el `userId` de la sesión.
5. **DevOps**: los issues #24 y #12, las copias diarias desde el worker (F1-14) y el perfil HTTPS para la LAN.
6. **QA**: `TEST_REPORT.md`, actualizar `TEST_STRATEGY` y volver a probar los issues #24, #29 y #30 cuando se arreglen.

## Reglas que siguen vigentes
- Solo con `main`.
- Squash merge únicamente con APROBADO de CR y VALIDADO de QA sobre el mismo SHA, y el CI en verde.
- Nada de producción, servicios de pago ni secretos en GitHub sin autorización de Nacho.
- Coste cero.
