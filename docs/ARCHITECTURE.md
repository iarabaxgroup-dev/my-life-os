# MY LIFE OS — ARCHITECTURE.md
Versión 0.1 · 2 nov 2026 · Product Manager & Software Architect

## 1. Informe de viabilidad
**Viable con coste cero.** Todo el stack es software libre y corre en local con Docker Compose. Riesgos principales:
1. **Alcance muy grande** (7 módulos + núcleo). Mitigación: fases cerradas, cada una utilizable por sí sola; el núcleo de escritorios se termina y prueba antes de crear widgets de módulos.
2. **Grid de widgets con drag & resize por breakpoint** es lo más complejo de UI. Mitigación: librería probada (react-grid-layout) + spike técnico en Fase 2 antes de construir encima.
3. **Entorno del ordenador compartido sin Docker ni PostgreSQL** (comprobado hoy). Mitigación: `embedded-postgres` 18 para desarrollo y tests ya (verificado por QA); DevOps instala Docker con apt (hay sudo); CI usa servicio PostgreSQL 18.
7. **Memoria libre limitada** (~2 GB libres de 15 GB con varios agentes). Mitigación: builds de Next.js de uno en uno, `NODE_OPTIONS=--max-old-space-size=2048`, e2e pesados en CI.
4. **Sin compiladores para módulos nativos** (comprobado por QA). Mitigación: solo dependencias con binarios precompilados o JS puro (p. ej. `@node-rs/argon2` precompilado; `sharp` precompilado).
5. **GitHub gratuito no protege `main` en repos privados** y con una sola cuenta no hay aprobaciones formales. Mitigación: CI obligatorio por convención + decisión pendiente de Nacho (ver DECISIONS D-016).
6. **Bitwarden**: no existe API oficial para que una web lea o rellene credenciales; solo la extensión. Diseño limitado a abrir URLs y enlazar la bóveda (es lo que pide el encargo).

## 2. Visión general
Monolito modular en **Next.js (App Router)** que sirve UI y API, más un **worker** ligero para tareas programadas, sobre **PostgreSQL**. Todo en Docker Compose.

```mermaid
flowchart LR
  B[Navegador: ordenador / tablet / móvil en la LAN] -->|localhost, o HTTPS LAN vía Caddy (D-015)| W[web: Next.js]
  W -->|Prisma| DB[(PostgreSQL 18)]
  W --> FS[[Volumen ./data/uploads]]
  K[worker: Node + cron] -->|Prisma| DB
  K --> FS
  BK[backup: pg_dump + tar] --> DB
  BK --> FS
  B -. abre URL de la cuenta .-> X[Web del servicio + extensión Bitwarden]
```

Servicios Compose: `db` (postgres:18-alpine, volumen persistente), `web` (Next.js standalone), `worker` (mismo código, entrypoint distinto: notificaciones, recordatorios, recurrencias, limpieza de sesiones, copias programadas), `backup` (perfil opcional, script pg_dump + archivos). `caddy` opcional (perfil `lan-https`) para HTTPS en la LAN con certificado local.

## 3. Stack definitivo
| Capa | Elección | Motivo |
|---|---|---|
| Runtime | Node 22 LTS (D-017) | Con soporte de seguridad. |
| Lenguaje | TypeScript estricto | Un solo lenguaje front/back; stack de Nacho (React/Node). |
| Framework | Next.js 15 (App Router, Server Components, Route Handlers, Server Actions) | Pedido en el encargo; UI + API en un despliegue. |
| UI | React 19, Tailwind CSS 4, componentes propios basados en Radix UI primitives (accesibles), Lucide Icons, Framer Motion (animaciones discretas) | Estética premium sin librería de pago. |
| Grid de escritorios | **react-grid-layout** (drag, resize, compactación sin solapes, layouts por breakpoint) | dnd-kit no trae cuadrícula con redimensionado; RGL lo resuelve probado. |
| Drag & drop de listas | **dnd-kit** (reordenar escritorios, planificador semanal, subtareas, lanzador) | Pedido en el encargo; táctil y accesible. |
| Gráficos | Recharts | Pedido. |
| Calendario | FullCalendar (núcleo MIT: daygrid, timegrid, interaction) + `rrule` | Vistas mes/semana/día y recurrencia estándar. |
| Editor de notas | Tiptap (núcleo MIT) guardado como JSON + texto plano para búsqueda | Editor moderno, extensible. |
| Estado cliente | TanStack Query (cache/optimistic updates) + Zustand (estado UI del modo edición) | Sincroniza widgets y módulos sobre la misma fuente. |
| Validación | Zod compartido cliente/servidor | Pedido. |
| ORM / BD | Prisma 6 + PostgreSQL 18; extensiones `pg_trgm` y `unaccent`; búsqueda full-text config `spanish` | Integridad, migraciones, búsqueda sin servicios externos. |
| Auth | Propia, basada en sesiones en BD (patrón Lucia/Copenhagen): Argon2id (`@node-rs/argon2`), cookie `HttpOnly; SameSite=Lax; Secure` cuando hay HTTPS, token aleatorio de 256 bits, hash SHA-256 del token en BD, rotación y expiración | Control total, sin JWT revocables a medias, sin dependencias externas. |
| Importación | `papaparse` (CSV), `exceljs` (XLSX) | `exceljs` evita la versión npm de SheetJS con vulnerabilidades conocidas. |
| Exportación | JSON nativo, CSV (papaparse), XLSX (exceljs), PDF (`pdfkit`) | JS puro. |
| Imágenes | `sharp` (precompilado) para miniaturas de fondos, recetas y portadas | |
| Previsualización | PDF con `pdfjs-dist`, imágenes, TXT/Markdown renderizados con sanitizado; DOCX/XLSX: descarga + metadatos (v1) | Sin conversores externos. |
| Tareas programadas | `node-cron` en el worker | |
| Testing | Vitest (unit + integración con BD real), Testing Library, Playwright (e2e: escritorio, tablet, móvil) | Pedido; QA ya verificó Vitest y Playwright. |
| Calidad | ESLint 9 + eslint-plugin-security, Prettier, `tsc --noEmit`, gitleaks, `npm audit` | Requisitos de Code Reviewer. |
| Paquetes | pnpm (verificado en el entorno) | Rápido, lockfile estricto. |
| Infra | Docker Compose, GitHub, GitHub Actions | Pedido. |

> **Estado (4 nov 2026):** Radix UI, Lucide, Framer Motion, TanStack Query, Zustand, react-grid-layout y dnd-kit todavía no están instaladas; cada una se añade en la tarea que la necesite (hoy `Dialog` usa `<dialog>` nativo).

## 4. Estructura de carpetas
```
my-life-os/
├─ docker-compose.yml            # db, web, worker, backup (perfil), caddy (perfil)
├─ Dockerfile                    # multi-stage: deps → build → runner (standalone)
├─ .env.example                  # sin secretos reales
├─ prisma/
│  ├─ schema.prisma
│  ├─ migrations/
│  └─ seed.ts                    # escritorios por defecto, plantillas, categorías, fondos
├─ public/backgrounds/           # solo fondos incluidos (nada de usuario aquí)
├─ data/                         # (gitignored) uploads/, backups/
├─ scripts/                      # backup.sh, restore.sh, reset-password.ts, create-owner.ts
├─ src/
│  ├─ app/
│  │  ├─ (auth)/login, register, recover
│  │  ├─ (app)/layout.tsx        # shell F1-11 (D-037): sidebar ≥768 px, barra inferior por debajo; sin hamburguesa
│  │  ├─ (app)/desktop/[id]/     # escritorios
│  │  ├─ (app)/tasks, calendar, habits, goals, finance, knowledge, food, identity, settings, notifications, search
│  │  └─ api/                    # route handlers REST (v1) → /api/v1/...
│  ├─ core/                      # transversal: auth, authz, csrf, rate-limit, audit, files, errors, logger, env
│  ├─ modules/                   # un directorio por dominio con la misma forma:
│  │  └─ <modulo>/
│  │     ├─ schema.ts            # Zod
│  │     ├─ service.ts           # lógica de negocio (sin HTTP), siempre recibe ctx {userId, spaceId}
│  │     ├─ repository.ts        # acceso Prisma
│  │     ├─ api.ts               # handlers que usan service
│  │     ├─ components/
│  │     └─ widgets/             # widgets que aporta el módulo
│  │   (desktops, tasks, calendar, habits, goals, finance, knowledge, food, identity, notifications, search, home*, trips*)
│  ├─ widgets/
│  │  ├─ registry.ts             # catálogo: tipo → {módulo, tamaños min/max, schema config, componente}
│  │  └─ WidgetFrame.tsx
│  ├─ ui/                        # design system (botón, tarjeta translúcida, diálogo, tema)
│  └─ worker/                    # jobs cron
├─ tests/ unit/ integration/ e2e/
├─ .github/workflows/ci.yml
└─ docs/ PROJECT_SPEC.md ARCHITECTURE.md DATABASE_SCHEMA.md API_SPEC.md TASKS.md DECISIONS.md TEST_REPORT.md SECURITY_REPORT.md DEPLOYMENT.md CONTRIBUTING.md
```
README.md en la raíz.

F1-11 (D-037) añade solo las páginas placeholder `/inicio`, `/finanzas`, `/escritorios`, `/segundo-cerebro`, `/mas`, `/favoritos` y `/configuracion`. El mapa de carpetas de arriba sigue siendo el de los módulos posteriores. F1-11 no crea esas carpetas de dominio, ni endpoints, ni modelos.

## 5. Principios de diseño
1. **Una sola fuente de datos.** Los widgets son vistas: llaman al `service` del módulo (mismas consultas y mutaciones que la página del módulo) y comparten caché de TanStack Query por clave. Completar una tarea en un widget invalida `['tasks']` y se refleja en todas partes.
2. **Módulos desacoplados.** Un módulo solo depende de `core/` y de los servicios públicos de otro módulo, nunca de su repositorio. Hogar y Viajes se añaden como un módulo más + registro de widgets.
3. **Todo dato de dominio pertenece a un Space.** Cada usuario tiene un Space personal creado al registrarse; compartir = crear un Space compartido y añadir miembros con rol. Ninguna consulta se ejecuta sin `spaceId` comprobado (ver §6).
4. **Servidor como autoridad.** Límite de escritorios, tamaños de widget, permisos y validaciones se comprueban en servidor aunque la UI ya los aplique.
5. **Sin borrados destructivos silenciosos.** Borrado lógico (`deletedAt`) en entidades de usuario principales con papelera de 30 días; importaciones nunca sobrescriben sin decisión explícita.

## 6. Seguridad
- **Autenticación**: Argon2id (m=19 MiB, t=2, p=1 según OWASP), sesiones en BD con token opaco (solo su hash en BD), expiración 30 días deslizante, invalidación al cambiar contraseña, lista de sesiones activas. D-033: cada cuenta tiene marca `raw` o `nfc`; solo se hashea esa forma, sin fallback. D-034: observar una cuenta inactiva o borrada revoca sus sesiones (F1-04). F1-05 revoca también la transición que nadie observa: el trigger borra las sesiones si cambia `status` o `deletedAt`. `createSession` bloquea la fila y relee `status`/`deletedAt` antes de insertar; el login usa esa misma lectura (CR-49-1, en revisión, no cerrada).
- **Autorización**: `requireSpaceAccess(ctx, spaceId, permission)` con el `userId` de la sesión y el rol de `SpaceMember`. `read` admite viewer, editor y owner; `write`, editor y owner. Sin membresía vigente, o con Space o cuenta borrados, la respuesta es 404. El rol de instancia `admin` no salta esa comprobación. D-035 acepta el alcance de F1-05 sin API ni script de baja; actor, permisos, cuerpos, rutas y operaciones de producto quedan diferidos y no son de F1-08. El 404 de arriba, y el 403 cuando el rol de la membresía no alcanza para escribir, no cambian. `assertSameSpace(ctx, refs)` rechaza un id que no sea de ese Space.
- **Ids anidados (D-022)**: tablas hijas siempre a través del padre; todo id recibido (`fileId`, `categoryId`, `entityId`…) se valida como del mismo Space antes de escribir; tipos polimórficos en lista cerrada. Ayudante único `assertSameSpace(ctx, refs)`.
- **IP de cliente (D-023)**: `X-Forwarded-For` solo desde `TRUSTED_PROXY`.
- **URLs (D-024)**: solo `http(s)`. **SSRF (D-026)**: el servidor no descarga URLs en v1.
- **Reautenticación (D-025)** para exportar, copias, permisos y códigos.
- **Endurecimiento (D-028)**: anti-inyección de fórmulas en exportaciones, `pdfjs-dist` ≥ 4.2.67, `sharp` con `limitInputPixels`, mensajes de auth genéricos, AuditLog solo inserción.
- **CSRF** (D-036, 9 nov 2026, 18:11, Londres; no es aprobación técnica): login, registro y logout exigen `Origin` exacto de `APP_URL`, `Host` igual al de esa URL (sin fiarse de `X-Forwarded-*`) y `X-Requested-With: myos`, con la cookie `SameSite=Lax`. El `Content-Type` que no es JSON responde 415 solo después de ese 403. `Next-Action` no exime a esas rutas. La acción nativa conserva su `Content-Type` y, antes de mutar, pasa la misma comprobación explícita de Origin y Host; la de Next la complementa y no la sustituye. Sin GET mutantes. El criterio corre en el middleware y, en la acción, otra vez antes de escribir.
- **XSS**: React escapa por defecto; contenido enriquecido (Tiptap JSON → HTML) y Markdown sanitizados con DOMPurify; CSP con nonce por petición en `script-src`, sin `unsafe-inline` en scripts. `style-src` mantiene `'unsafe-inline'` porque un atributo `style` no admite nonce. SVG subido no se sirve inline.
- **Inyección**: solo Prisma parametrizado; `$queryRaw` solo con plantillas etiquetadas (búsqueda full-text) revisadas.
- **Rate limiting**: login, registro, recuperación y subida de archivos (tabla en BD). Concreción F1-04 (9 nov 2026): 5 fallos de login por IP y por la identidad del correo ya normalizado (se cuenta igual si no hay fila; la clave es un hash) y 5 altas ya validadas por IP, en una ventana fija de 15 minutos. El contador sube en una sola sentencia. No hay penalización exponencial porque no hay más cifras escritas. Recuperación y subidas siguen pendientes.
- **Archivos**: guardados en `data/uploads/<spaceId>/<uuid>` fuera de `public/`, servidos por `/api/v1/files/:id` tras comprobar permisos, con `Content-Disposition` y tipo verificado por *magic bytes*; límite de tamaño configurable.
- **Secretos**: solo en `.env` (gitignored); `.env.example` sin valores reales; gitleaks en CI.
- **Bitwarden**: la app guarda URL, usuario/correo (no secreto) y, opcionalmente, el nombre del elemento en Bitwarden. Los enlaces se abren con `target=_blank rel="noopener noreferrer"`. Sin acceso a contraseñas desde JS.
- **Auditoría**: tabla `AuditLog` (login, fallos, cambios de contraseña, sesiones, exportaciones, restauraciones, cambios de permisos, borrados masivos, importaciones).
- **Red**: Compose publica `web` solo en `127.0.0.1:3000`; con `LAN_ACCESS=true` el acceso LAN pasa obligatoriamente por Caddy con HTTPS local y cookies `Secure` (D-015). `db` no publica puertos. Nada se expone a Internet.
- **Cabeceras**: HSTS (`max-age=31536000`, sin includeSubDomains ni preload) solo si `APP_URL` es `https://`; `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy` y CSP con nonce. También en errores y en la puerta reescrita. El nonce lo genera el middleware; no se acepta el que mande el cliente.

## 7. Escritorios y widgets (diseño técnico)
- `Desktop` (por usuario): nombre, orden, fondo (JSON tipado), `isDefault`, `layoutVersion`.
- `WidgetInstance`: `type` (del registro), `config` (JSON validado por el Zod del tipo), `layouts` JSON `{lg:{x,y,w,h}, md:{…}, sm:{…}}`, `hidden`, `appearance`.
- Breakpoints: `lg ≥1200` (12 columnas), `md ≥768` (8 columnas), `sm <768` (4 columnas). Tamaños S/M/L/XL se traducen a `w×h` por breakpoint con `minW/maxW/minH/maxH` del registro.
- En móvil: un widget por fila o 2×2 pequeño, deslizamiento horizontal entre escritorios, modo edición con pulsación larga.
- Guardado: debounce 800 ms → `PATCH /api/v1/desktops/:id/layout` con `layoutVersion` (control optimista de concurrencia; si hay conflicto entre dispositivos, gana el último y se crea instantánea del anterior).
- Instantáneas (`DesktopSnapshot`) al salir del modo edición y antes de restaurar plantilla; se conservan las 20 últimas.
- Plantillas (`DesktopTemplate`): de sistema (seed) o del usuario; aplicar = copiar widgets con su config por defecto.

## 8. Notificaciones
El worker evalúa cada 5 minutos reglas por tipo (eventos/tareas/recordatorios con fecha, suscripciones y dominios a N días, caducidad de despensa, stock mínimo, hábitos del día) y crea `Notification` idempotentes (clave única por origen+fecha). La UI las consulta (polling 60 s; sin push). Preferencias por tipo en `NotificationPreference`.

## 9. Búsqueda global
Columna `searchVector tsvector` generada (config `spanish` + `unaccent`) en notas, documentos (nombre + texto extraído de TXT/MD), enlaces, proyectos, recetas, tareas; índices GIN + `pg_trgm` para coincidencias parciales. Endpoint único que hace UNION filtrado por `spaceId` y tipo.

## 10. Copias de seguridad
`scripts/backup.sh`: `pg_dump -Fc` + tar de `data/uploads` + manifiesto JSON, todo cifrado con `age` (D-027), (versión de esquema, fecha, sumas SHA-256) en `data/backups/AAAAMMDD-HHMMSS/`. `scripts/restore.sh` pide confirmación, restaura en BD vacía y verifica sumas. **Estado (4 nov 2026):** implementado en `scripts/` (F1-15). Programable desde el worker (diaria, retención 14). Exportaciones por módulo desde la UI.

## 11. Despliegue
v1: local con `docker compose up -d`. Futuro servidor: misma imagen; cambiar `DATABASE_URL`, `APP_URL`, almacenamiento (la capa `core/files` admite otro backend) y poner HTTPS delante. Detalle en DEPLOYMENT.md (DevOps).

## 12. Estrategia de GitHub
- Repo privado `iarabaxgroup-dev/my-life-os`; rama `main` siempre estable.
- Ramas `feature/<ID-tarea>-slug`, `fix/<ID>-slug`, `docs/…`, `chore/…`. Un PR por tarea de TASKS.md, pequeño. El entorno de algunos agentes solo acepta `cursor/<nombre>-<sufijo>`: si pasa, se documenta en el PR y no se abre otra rama para eludir la regla.
- Commits Conventional Commits (`feat(desktops): …`).
- CI en cada PR: install (pnpm, lockfile congelado) → lint → typecheck → unit → integración con PostgreSQL de servicio → build → e2e Playwright (Chromium; Firefox/WebKit en nightly) → gitleaks → `pnpm audit --audit-level=high`.
- Merge: squash, solo con CI verde + comentario **APROBADO** de Code Reviewer + comentario de QA **VALIDADO** (TESTING → COMPLETED). Protección de rama según decisión D-016.
- Etiquetas de versión al cerrar cada fase (`v0.1.0` = Fase 1, …).

## 13. Flujo de trabajo de cada tarea
PM define en TASKS.md (PENDING) → Senior Dev la toma (IN_PROGRESS) → PR (REVIEW) → Code Reviewer → QA (TESTING) → corrección si hace falta → COMPLETED tras merge. Bloqueos en estado BLOCKED con causa.
