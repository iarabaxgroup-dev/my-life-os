# MY LIFE OS — API_SPEC.md
Versión 0.1 (contrato inicial Fases 1-2; se amplía por módulo)
Base: `/api/v1` · JSON · Auth por cookie de sesión · Validación Zod · Errores `{error:{code,message,details?}}` con 400/401/403/404/409/413/422/429.
Mutaciones: exigen `Origin` igual a `APP_URL` y cabecera `X-Requested-With: myos`. Paginación por cursor `?cursor=&limit=` (máx. 100).
Regla de autorización: recurso de otro Space o usuario → **404** (no revela existencia).

## Auth
| Método | Ruta | Descripción |
|---|---|---|
| POST | /auth/register | Primer usuario (owner) o con `invitationToken`. |

`POST /auth/register` (F1-03, D-031). Recibe `{email, password, displayName, setupToken?, invitationToken?}`. El primer registro exige `setupToken`, que aparece en el log del servidor (D-032). Cualquier campo desconocido da 400.
- **201:** `{user:{id,email,displayName}}` y cookie `myos_session` (`HttpOnly`, `SameSite=Lax`, `Secure` solo si `APP_URL` es https).
- **429:** demasiados intentos desde la misma IP (30 por cada 15 minutos, D-033).
- **403:** `{error:{code:"FORBIDDEN",message:"El registro está cerrado. Necesitas una invitación"}}`. Es la misma respuesta para cualquier rechazo: ya existe un usuario (aunque esté borrado con soft-delete), carrera con otro registro, `setupToken` ausente o incorrecto, o `invitationToken` antes de F1-09.
- **400:** validación. Nunca devuelve la contraseña.
- **413:** `PAYLOAD_TOO_LARGE` si el cuerpo pasa de 16 KB, comprobando tanto `Content-Length` como los bytes que llegan.
- Los emails con dominio internacional (IDN) se aceptan en punycode (`xn--…`), no en Unicode.
- Que el `Content-Type` no sea JSON (415) se comprobará en el middleware común de F1-06 para todas las mutaciones.
| POST | /auth/login | `{email, password}` → `{user}` y cookie. Mismo 401 si el correo no existe o la contraseña no vale. 5 fallos / 15 min → 429 (D-033). |
| POST | /auth/logout | Cierra la sesión de la cookie. 204 aunque no hubiera sesión. |
| POST | /auth/recover | email + código de recuperación + nueva contraseña. |
| GET | /auth/me | Usuario de la cookie y sus spaces. Sin sesión → 401. Preferencias: F1-12. |
| GET/DELETE | /auth/sessions[/:id] | Listar / cerrar sesiones. |
| POST | /auth/password | Cambiar contraseña (invalida otras sesiones). |
| POST | /auth/recovery-codes | Regenerar códigos (se muestran una vez). |
| POST | /admin/invitations | Crear invitación (admin). |

## Preferencias y archivos
| Método | Ruta | Descripción |
|---|---|---|
| GET/PATCH | /preferences | Tema, acento, zona, `maxDesktops` (1-10). Bajar el límite por debajo de los escritorios existentes → 409. |
| POST | /files | Subida multipart (tipo y tamaño verificados) → FileObject. |
| GET | /files/:id | Descarga con control de permisos. |

## Escritorios y widgets
| Método | Ruta | Descripción |
|---|---|---|
| GET | /desktops | Lista ordenada con fondo y metadatos. |
| POST | /desktops | Crear (`name`, `templateId?`). 409 `DESKTOP_LIMIT_REACHED`. |
| GET | /desktops/:id | Escritorio + widgets. |
| PATCH | /desktops/:id | Nombre, fondo, `isStart`. |
| DELETE | /desktops/:id | Elimina (no se permite el último). Crea instantánea previa. |
| POST | /desktops/:id/duplicate | Duplica con widgets (respeta límite). |
| PUT | /desktops/order | `[ids]` en orden nuevo. |
| PATCH | /desktops/:id/layout | `{layoutVersion, widgets:[{id, layouts}]}` → 409 si versión obsoleta (el cliente recarga). |
| GET/POST | /desktops/:id/snapshots | Listar / crear instantánea. |
| POST | /desktops/:id/snapshots/:sid/restore | Restaurar. |
| POST | /desktops/:id/widgets | Añadir `{type, size, config?}`; posición calculada sin solape. |
| PATCH | /widgets/:id | config, appearance, hidden. |
| POST | /widgets/:id/duplicate · /widgets/:id/reset | Duplicar / restaurar config. |
| DELETE | /widgets/:id | Eliminar. |
| GET | /widget-types | Catálogo del registro (tamaños, schema de config). |
| GET/POST | /templates · POST /templates/:id/apply | Plantillas. |

## Notificaciones y búsqueda
| Método | Ruta | Descripción |
|---|---|---|
| GET | /notifications?unread= | Bandeja. |
| POST | /notifications/:id/read · /notifications/read-all | Marcar leídas. |
| GET | /search?q=&types= | Búsqueda global (desde Fase 4). |

## Módulos (se especifican al iniciar cada fase)
`/tasks`, `/projects`, `/events`, `/habits`, `/goals`, `/notes`, `/documents`, `/links`, `/relations`, `/recipes`, `/meal-plan`, `/shopping-lists`, `/pantry`, `/finance/accounts`, `/finance/transactions`, `/finance/budgets`, `/finance/imports` (subir → `/:batchId/rows` → `/:batchId/rows/:rowId/resolve` → `/:batchId/commit`), `/subscriptions`, `/identity/services`, `/identity/assets`, `/launcher`, `/export`, `/backup`.
