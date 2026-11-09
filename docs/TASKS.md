# MY LIFE OS — TASKS.md
Estados: PENDING · IN_PROGRESS · REVIEW · TESTING · BLOCKED · COMPLETED
Responsables: PM (Product Manager) · DEV (Senior Developer) · CR (Code Reviewer) · QA (QA Engineer) · OPS (DevOps)
Regla: una tarea pasa a COMPLETED solo con PR fusionado, CI verde, comentario APROBADO de CR y VALIDADO de QA.

## FASE 0 — Preparación
| ID | Tarea | Resp. | Estado | Depende de | Criterios de aceptación |
|---|---|---|---|---|---|
| P0-01 | Plan técnico: SPEC, ARCHITECTURE, DB, API, TASKS, DECISIONS (APROBADO por CR; BAJO en D-028) | PM | COMPLETED | — | Documentos en `docs/`; revisados por CR (seguridad) y QA (testabilidad). |
| P0-02 | Crear repo privado `iarabaxgroup-dev/my-life-os` con README y .gitignore Node | OPS | COMPLETED | — | URL compartida; `git clone` y push de rama de prueba funcionan desde el ordenador compartido. |
| P0-03 | Instalar Docker y build-essential con apt en el ordenador compartido (mientras, embedded-postgres 18) | OPS | BLOCKED | — | **Bloqueada (4 nov):** el paquete de Docker no está disponible en el ordenador compartido; Compose solo se prueba en CI. `docker compose version` o `psql --version` y conexión a una BD de prueba demostradas. |
| P0-04 | Revisión de seguridad de la arquitectura (base: SECURITY_BASELINE) | CR | IN_PROGRESS | P0-01 | `SECURITY_REPORT.md` aún no existe; los hallazgos están en `docs/reviews/` (PR #34) y en `docs/AUDIT_2026-11-02.md`. Hallazgos con gravedad añadidos a SECURITY_REPORT.md; críticos/altos resueltos en los docs. |
| P0-05 | Estrategia y plan de pruebas (borrador en TEST_STRATEGY.md) | QA | REVIEW | P0-01 | Borrador en el PR #4 (sin fusionar); QA lo actualiza y añade `TEST_REPORT.md`. Casos derivados de §20 del encargo, por fase, con niveles unit/integración/e2e y dispositivos. |
| P0-06 | Subir docs al repo vía PR `docs/initial-plan` | PM | COMPLETED | P0-02, P0-04, P0-05 | PR fusionado; docs en `main`. Nota: se fusionó sin esperar a P0-04/P0-05, que siguen abiertas (excepción detectada en la auditoría). |
| P0-07 | Esqueleto: Node 22 + Next.js 15 + TS estricto + Prisma 6 + embedded-postgres para dev/tests + Tailwind 4 + ESLint/Prettier + pnpm + Vitest + Playwright, estructura de carpetas de ARCHITECTURE §4 | DEV | COMPLETED | P0-02 | `pnpm dev`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e` (1 prueba humo) pasan. |
| P0-08 | Docker Compose (`db`, `web`, `worker`), Dockerfile multi-stage, `.env.example` | OPS | COMPLETED | P0-07, P0-03 | `docker compose up -d` levanta la app y la BD; datos persisten tras `down`/`up`. PR #19 (sustituye al #13); fusionado con servicio `migrate`. Nota: verificado solo en CI (run 41491981235) porque P0-03 está bloqueada. |
| P0-09 | CI GitHub Actions (lint, typecheck, unit, integración con Postgres, build, e2e, gitleaks, audit) | OPS | COMPLETED | P0-07 | Workflow verde en un PR real; falla si se mete un secreto falso o un test roto. PR #5 fusionado; VALIDADO por QA con secreto falso (PR #15) y test roto (PR #16). |
| P0-10 | Decisión sobre protección de `main` (D-016) | Nacho | COMPLETED | — | Nacho elige opción; OPS la aplica. Mientras tanto, regla de convención. |

## FASE 1 — Fundamentos
| ID | Tarea | Resp. | Estado | Depende de | Criterios de aceptación |
|---|---|---|---|---|---|
| F1-01 | Prisma + migración inicial (User, Session, RecoveryCode, Invitation, Space, SpaceMember, UserPreference, AuditLog, RateLimit, FileObject, Notification, NotificationPreference) | DEV | COMPLETED | P0-08 | `prisma migrate deploy` limpio en BD vacía; seed idempotente. |
| F1-02 | `core/env` (validación Zod de variables), `core/errors`, `core/logger` | DEV | COMPLETED | P0-07 | Arranque falla con mensaje claro si falta una variable obligatoria. PR #8. |
| F1-03 | Registro del primer usuario (owner + Space personal + preferencias) y bloqueo del registro abierto después | DEV | COMPLETED (PR #28) | F1-01 | Segundo registro sin invitación → 403. Primer registro sin `setupToken` válido → 403 (D-032). Test de integración. T-1 (issue #32) está fusionado (PR #47, 9 nov 2026). F1-04 está en curso desde ese día y no está COMPLETED. |
| F1-04 | Login/logout con sesiones en BD, Argon2id, cookie segura, rate limiting | DEV | REVIEW (PR #48; CR/QA rechazaron `a66cbcf` y `812b2c0`; no COMPLETED) | F1-03 | 5 fallos → bloqueo temporal de 15 minutos (IP según D-023); rate limit también en `POST /auth/register` y IP en AuditLog (D-031); mensajes genéricos (D-028); cookie HttpOnly/SameSite y Secure si hay HTTPS; token solo hasheado en BD; las cabeceras base ya existen y tienen test (`src/core/security-headers.ts`, `tests/unit/` y `tests/e2e/security-headers.spec.ts`); la CSP con nonce sin `unsafe-inline` es de F1-06; 23001 → 409 en `toHttpError` (D-029). Pruebas de seguridad exigidas por CR (PR #4): cookie `HttpOnly`, `SameSite` y `Secure`; id de sesión nuevo en cada login; logout que invalida la sesión en el servidor; rechazo de contraseñas filtradas por prefijo; ni contraseña ni token en respuestas ni logs. QA-28-5 cerrado por D-033 (marca `raw`/`nfc`; altas nuevas en NFC; sin fallback). F1-05 y F1-06 no se dan por hechos. El HTML de login y registro es POST a la propia página (CR-48-6): `submit()` no deja la contraseña ni el código de instalación en la URL. D-034 cubre la revocación al observar la cuenta; la transición no observada es criterio de F1-05 y no está corregida. No pasa a COMPLETED hasta el merge con CR, QA y CI sobre el mismo SHA. |
| F1-05 | Middleware de protección de rutas + `requireSpaceAccess` + tests de aislamiento entre usuarios | DEV | PENDING | F1-04 | Usuario B no puede leer/escribir nada de A (404) en ningún endpoint existente; existe `assertSameSpace` y se usa para todo id recibido (D-022). D-034: al dar de baja, reactivar o restaurar una cuenta, revocar todas sus sesiones en esa transición aunque nadie haya presentado la cookie. El caso no observado no está corregido en F1-04. |
| F1-06 | CSRF para route handlers, cabeceras de seguridad y CSP con nonce | DEV | PENDING | F1-04 | **A medias (4 nov):** cabeceras base hechas; la CSP aún usa `unsafe-inline` (TODO(F1-06) en el código) y falta el CSRF general. Petición mutante con Origin ajeno → 403; cabeceras presentes; `script-src` sin `unsafe-inline` (nonce); mutaciones con `Content-Type` distinto de JSON → 415 (QA-28-3); el TODO del PR #3 queda cerrado. Condición de CR: fusionada antes de cualquier PR que muestre contenido de usuarios. |
| F1-07 | Recuperación: códigos de un uso + `scripts/reset-password.ts` | DEV | PENDING | F1-04 | Código usado no vuelve a valer; reset invalida sesiones. |
| F1-08 | Perfil, cambio de contraseña, sesiones activas (cerrar una / todas) | DEV | PENDING | F1-04 | Funciona y queda en AuditLog. Al cambiar la contraseña la marca pasa a `nfc` (D-033); el login no la cambia. |
| F1-09 | Invitaciones y roles (admin invita usuarios) | DEV | PENDING | F1-05 | Invitación caducada o usada → rechazada. |
| F1-10 | Design system: tokens (azul marino/índigo), tarjeta translúcida, botones, inputs, diálogos, toasts; temas oscuro/claro/sistema; color de acento | DEV | COMPLETED (PR #23) | P0-07 | Cambio de tema persiste en cookie y respeta `prefers-color-scheme`; contraste AA en ambos temas y los 6 acentos (la persistencia en BD es de F1-12). |
| F1-11 | App shell: barra lateral (≥768 px) y barra inferior táctil (<768 px), accesos a módulos, favoritos, configuración | DEV | PENDING | F1-10 | e2e en 1440×900, 820×1180 y 390×844. |
| F1-12 | Preferencias de usuario (tema, acento, zona horaria, idioma, límite de escritorios 1-10, movimiento reducido) | DEV | PENDING | F1-10 | **A medias (4 nov):** `saveAppearance` guarda solo en cookie, sin sesión ni BD (TODO(F1-12) en el código). Límite fuera de rango rechazado en servidor; bajar `maxDesktops` por debajo de los escritorios existentes → 409, con test (DSK-3, el límite vive en el servicio); tema y acento se guardan en `UserPreference` con `saveAppearance`/`loadAppearance` (TODO de F1-10) y la cookie queda como caché; acento fuera de la lista → 400. |
| F1-13 | Subida de archivos segura (`core/files`) | DEV | PENDING | F1-05 | Tipo verificado por magic bytes, límite de tamaño, `sharp` con `limitInputPixels` (D-028), fuera de `public/`, descarga solo con permiso. |
| F1-14 | Centro de notificaciones (bandeja, leído, preferencias) + worker con cron vacío | DEV | PENDING | F1-01 | Notificación de prueba creada por el worker aparece en la UI. |
| F1-16 | AuditLog solo inserción: rol de BD de la app sin UPDATE/DELETE sobre `AuditLog` | DEV | PENDING | F1-01 | Intento de UPDATE/DELETE desde la app falla (test de integración) (D-028). |
| F1-15 | Copia y restauración (`scripts/backup.sh`, `restore.sh`) | OPS | COMPLETED (PR #26) | P0-08 | Copia cifrada con age (D-027); restaurar por script exige clave privada `age` y confirmar escribiendo el nombre de la copia (D-030) y en instancia limpia recupera usuarios, datos y archivos (verificado por QA). |

## FASE 2 — Escritorios y widgets (prioritaria)
| ID | Tarea | Resp. | Estado | Depende de | Criterios de aceptación |
|---|---|---|---|---|---|
| F2-01 | Spike: react-grid-layout con 3 breakpoints, táctil y modo edición; informe en DECISIONS | DEV | PENDING | F1-11 | Demo con drag/resize sin solapes en ratón y táctil (Playwright móvil); decisión confirmada o alternativa. |
| F2-02 | Modelo y API de escritorios (CRUD, duplicar, reordenar, inicio) con límite en servidor | DEV | PENDING | F1-05 | 3 escritorios por defecto al registrarse; crear el nº límite+1 → 409; prueba de concurrencia. |
| F2-03 | Registro de widgets (`widgets/registry.ts`) y `WidgetFrame` (tamaños S/M/L/XL, config Zod, ocultar, apariencia, restaurar) | DEV | PENDING | F2-01 | Widget de tipo desconocido o config inválida → 400. |
| F2-04 | Cuadrícula + modo edición (límites, mover, redimensionar, eliminar, configurar, salir) | DEV | PENDING | F2-03 | Fuera de modo edición no se mueve nada; en edición todo funciona en los 3 tamaños de pantalla. |
| F2-05 | Guardado automático con debounce y `layoutVersion` | DEV | PENDING | F2-04 | Tras recargar o entrar desde otro "dispositivo" (otro contexto de navegador) el diseño es idéntico. |
| F2-06 | Fondos por escritorio (incluidos, imagen, color, gradiente, oscurecimiento, encuadre) | DEV | PENDING | F2-02, F1-13 | Cada escritorio conserva su fondo; imagen subida servida con permisos; usar un `fileId` de otro usuario → 404 (D-022). |
| F2-07 | Navegación entre escritorios (barra, indicador activo, deslizar en móvil, atajos de teclado) | DEV | PENDING | F2-02 | e2e en escritorio y móvil. |
| F2-08 | Catálogo "Añadir widget" con búsqueda y vista previa | DEV | PENDING | F2-03 | Añadir cualquier widget del registro a cualquier escritorio. |
| F2-09 | Instantáneas e historial (restaurar configuración anterior) | DEV | PENDING | F2-05 | Restaurar devuelve exactamente el estado guardado; se conservan 20. |
| F2-10 | Plantillas (guardar como, aplicar, desde cero) + plantillas de sistema | DEV | PENDING | F2-09 | Aplicar plantilla crea instantánea previa. |
| F2-11 | Widgets base sin módulo: reloj/fecha, notas rápidas (provisional en `Note`), lanzador de accesos rápidos | DEV | PENDING | F2-08 | Validan el sistema antes de los widgets de módulos. |
| F2-12 | Regresión completa del sistema de escritorios | QA | PENDING | F2-01..11 | Todos los criterios "Escritorios" de §20 superados con evidencias. |

## FASES 3-9 (se detallan al cerrar la fase anterior)
- **F3 Organización**: tareas y subtareas, proyectos, etiquetas/categorías, recordatorios, calendario (FullCalendar + rrule), hábitos y rachas, objetivos; widgets de organización.
- **F4 Segundo cerebro**: notas Tiptap, documentos y previsualización, enlaces, relaciones genéricas, búsqueda global full-text; widgets.
- **F5 Alimentación**: recetas, unidades y conversión, planificador semanal con dnd-kit, listas (combinación de ingredientes), despensa con avisos, costes; widgets.
- **F6 Finanzas**: cuentas, movimientos, presupuestos, ahorro, suscripciones, importación CSV/XLSX en 8 pasos, motor de duplicados configurable, resolución de conflictos, estadísticas; widgets.
- **F7 Identidad digital**: servicios, categorías iniciales, activos digitales (licencias, WiFi, dominios…) sin secretos, accesos a Bitwarden, lanzador; widgets.
- **F8 Hogar y viajes**.
- **F4 nota**: previsualización PDF con `pdfjs-dist` ≥ 4.2.67 (D-028). **F6/F9 nota**: exportaciones con anti-inyección de fórmulas (D-028).
- **F9 Pulido y entrega**: regresión total, auditoría de seguridad, rendimiento, responsive, exportaciones JSON/CSV/XLSX/PDF, documentación de instalación desde cero, DEPLOYMENT.md, CONTRIBUTING.md.
