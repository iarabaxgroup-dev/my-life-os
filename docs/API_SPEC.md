# MY LIFE OS — API_SPEC.md
Versión 0.1 (contrato inicial Fases 1-2; se amplía por módulo)
Base: `/api/v1` · JSON · Auth por cookie de sesión · Validación Zod · Errores `{error:{code,message,details?}}` con 400/401/403/404/408/409/413/422/429.
Mutaciones: exigen `Origin` igual a `APP_URL` y cabecera `X-Requested-With: myos`. Paginación por cursor `?cursor=&limit=` (máx. 100).
Regla de autorización: recurso de otro Space o usuario → **404** (no revela existencia).

## Auth
| Método | Ruta | Descripción |
|---|---|---|
| POST | /auth/register | Primer usuario (owner) o con `invitationToken`. |

| POST | /auth/login | email + contraseña → cookie. Rate limit. |
| POST | /auth/logout | Cierra la sesión actual. |
| POST | /auth/recover | email + código de recuperación + nueva contraseña. |
| GET | /auth/me | Usuario, preferencias, spaces. |
| GET/DELETE | /auth/sessions[/:id] | Listar / cerrar sesiones. |
| POST | /auth/password | Cambiar contraseña (invalida otras sesiones). |
| POST | /auth/recovery-codes | Regenerar códigos (se muestran una vez). |
| POST | /admin/invitations | Crear invitación (admin). |

### Detalle de `POST /auth/register`
`POST /auth/register` (F1-03, D-031). Recibe `{email, password, displayName, setupToken?, invitationToken?}`. El primer registro exige `setupToken`, que aparece en el log del servidor (D-032). Cualquier campo desconocido da 400.
- **201:** `{user:{id,email,displayName}}` y cookie `mlos_session` (F1-04). El token no va en el JSON.
- **429:** `RATE_LIMITED` tras 5 peticiones ya validadas en 15 minutos, por IP (D-023). El cuerpo no dice si el registro está abierto.
- **403:** `{error:{code:"FORBIDDEN",message:"El registro está cerrado. Necesitas una invitación"}}`. Es la misma respuesta para cualquier rechazo: ya existe un usuario (aunque esté borrado con soft-delete), carrera con otro registro, `setupToken` ausente o incorrecto, o `invitationToken` antes de F1-09.
- **400:** validación. Nunca devuelve la contraseña.
- **413:** `PAYLOAD_TOO_LARGE` si el cuerpo pasa de 16 KB, comprobando tanto `Content-Length` como los bytes que llegan. La capa HTTP de Node lo aplica antes de que Next reciba el cuerpo: también cuenta los bytes de cuerpos `chunked` o con `Content-Length` falso y corta la conexión al pasar 16 KB en las mutaciones JSON (1 MB en cualquier otra petición con cuerpo; una ruta de subida puede fijar el suyo). Con Origin, Host, `X-Requested-With` o `Content-Type` incorrectos, ese exceso da el 403/415 del guardia de F1-06.
- **408:** `REQUEST_TIMEOUT` (`El cuerpo de la petición no llegó a tiempo`) si el cuerpo no llega entero en 10 s: `Content-Length` mayor que lo enviado, cliente lento o socket abierto sin datos (OBS-1). La respuesta lleva `Connection: close` y no incluye tiempos ni detalles internos. Aplica a toda petición con cuerpo, y la corta la capa HTTP de Node antes de que Next llame al handler; `readJsonBody` repite el plazo en el handler como segunda barrera. En las mutaciones JSON, un `Content-Length` mayor de 16 KB que ya cumple Origin, Host, `X-Requested-With` y `Content-Type` JSON da 413 sin esperar el cuerpo; si el criterio de F1-06 falla, manda su 403/415 (o el 408 si el cuerpo no llega). Estos códigos valen para `login`, `register` y cualquier mutación JSON futura.
- Los emails con dominio internacional (IDN) se aceptan en punycode (`xn--…`), no en Unicode.
- Que el `Content-Type` no sea JSON (415) lo comprueba el guardia común de F1-06 en `POST /auth/login`, `POST /auth/register` y `POST /auth/logout`, después de Origin, `X-Requested-With` y Host. El código es `UNSUPPORTED_MEDIA_TYPE` y el mensaje no repite el tipo recibido. `POST /files` es multipart y no está en ese guardia. Las acciones de servidor tampoco: ver `docs/proposals/F1-06-acciones-servidor.md`.

### `Origin` exacto
Toda mutación JSON que ya existe (`register`, `login`, `logout`) exige que la cabecera `Origin` sea **exactamente** el origen de `APP_URL`: esquema, host y puerto. `http://localhost:3000` no vale si `APP_URL` es `http://127.0.0.1:3000`. Tampoco vale otro esquema (`http` frente a `https`) ni un puerto explícito que la URL no lleva. Hace falta `X-Requested-With: myos`. El `Host` tiene que ser el de esa misma URL; `X-Forwarded-Host` y `X-Forwarded-Proto` no lo sustituyen, ni un sello de socket enviado por el cliente. Si falla Origin, la cabecera propia o el Host, la respuesta es 403 `Petición no permitida` y no se crea ni se borra una sesión. El mismo criterio está en el middleware y en el handler. Un 403 no llega al 415 ni al cuerpo. Una mutación JSON nueva tiene que entrar en el mismo guardia. `Next-Action` no cambia este contrato. No es aptitud para datos reales.

### Acciones de servidor (D-036)

Decisión de PM del 9 nov 2026, 18:11 (Londres): no es la propuesta íntegra ni una aprobación técnica. La acción conserva el `Content-Type` nativo (`text/plain` en la medición de `setAppearance`) y no se le pide `X-Requested-With: myos` ni JSON. Antes de escribir tiene que cumplir el mismo Origin exacto y el mismo Host. Origin ausente, el literal `null`, ajeno o malformado, o un Host que no es el de `APP_URL`, responden 403 y no hay `Set-Cookie`. `Next-Action` elige ese protocolo; no autoriza. La verificación de CR y QA sigue pendiente. `setAppearance` solo escribe cookies. El catálogo `/dev/ui` no existe en producción.

### Detalle de `POST /auth/login`
`POST /auth/login` (F1-04, D-028, D-033). Recibe `{email, password}`. Cualquier campo desconocido da 400. El correo se recorta y se pasa a minúsculas. La contraseña no se recorta. Se comprueba con la marca de esa cuenta, una sola vez: `raw` es el UTF-8 exacto y `nfc` es la forma NFC. No hay fallback. La respuesta no dice cuál es la marca ni si el correo existe.
- **200:** `{user:{id,email,displayName}}` y `Set-Cookie: mlos_session=…; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000`. `Secure` solo cuando `APP_URL` empieza por `https://` (D-015: la LAN ya obliga a HTTPS). Sin atributo `Domain` (solo el host). Cada login crea una fila `Session` nueva; el valor de la cookie es un token de 256 bits que **no** se guarda: en BD está su SHA-256. La sesión dura 30 días y se alarga como mucho una vez por hora mientras se usa.
- **401:** `{error:{code:"UNAUTHENTICATED",message:"Credenciales no válidas"}}`. Es el mismo cuerpo si el correo no existe, la contraseña no coincide, el usuario está desactivado o borrado con soft-delete. No crea cookie.
- **400:** la cadena recibida pasa de 2048 caracteres, o es ilegal para `raw` y para `nfc` a la vez (menos de 12, más de 128 tras la forma canónica, o controles). No repite la contraseña. Doce espacios cumplen D-031.
- **429:** a la petición siguiente al 5.º fallo, en una ventana fija de 15 minutos, por IP **o** por la identidad del correo. La identidad es el correo ya normalizado (recortado y en minúsculas, el mismo criterio que el campo) y se cuenta igual si la fila no existe; en la tabla solo se guarda su SHA-256, no el correo. `Retry-After` y el cuerpo son los mismos en los dos casos. Un acierto no cuenta como fallo. No hay castigo exponencial. La IP es la de D-023. Las ventanas ya cerradas se borran. La comprobación de filtraciones no se repite en el login. Cambiar la contraseña y listar sesiones son F1-08.
- **Cache-Control:** `no-store` en el éxito y en el error de login, logout y registro.
- La caducidad deja la sesión inservible. D-034: si al leer una sesión la cuenta está desactivada o borrada, se revocan todas las sesiones de esa cuenta y no vuelven al reactivar. F1-05, además, las revoca en el mismo `UPDATE` que cambia `status` o `deletedAt`, aunque nadie presente la cookie. D-035 (9 nov 2026, 16:57, Londres) acepta que F1-05 no lleve API ni script de baja, reactivación o restauración. Actor, permisos, cuerpos, rutas y operaciones de producto quedan diferidos y no son de F1-08. No se decide si estarán en toda la v1. Una página que no está en la lista pública (`/`, `/login`, `/register`, `/dev/ui`) y no tiene sesión válida redirige a `/login` sin parámetro `next`. Una API que no es login, registro o logout responde 401 `UNAUTHENTICATED` y `Cache-Control: no-store`, el mismo cuerpo si falta la cookie, es inválida, está caducada o está revocada. Con sesión válida, una URL que no es un recurso de esa cuenta responde 404 y no devuelve datos de otra.
- El HTML de `/login` y de `/register` envía `method="post"` a su propia ruta. El click, Enter y `requestSubmit` los intercepta el navegador y salen como `fetch` POST a la API. `HTMLFormElement.submit()` no dispara ese manejador: el navegador hace POST a la página, sin query. Un GET con la contraseña o el `setupToken` en la URL no es un camino válido. Sin JS el botón no llega a enviar; si el envío nativo ocurriera, seguiría siendo POST y no autenticaría.

### Detalle de `POST /auth/logout`
`POST /auth/logout` borra la fila de la cookie actual y envía `Set-Cookie` con `Max-Age=0` y los mismos `HttpOnly` / `SameSite` / `Secure` para `mlos_session`. Además caduca las 4 cookies de preferencias `mlos-theme`, `mlos-accent`, `mlos-appearance-style` y `mlos-reduced-transparency` (`Max-Age=0`; CR59-3). **204** sin cuerpo, también si no había sesión (no dice si existía). Un `Origin` distinto da 403 y **no** borra la sesión ni caduca esas cookies. Otras sesiones del mismo usuario siguen vivas (cerrarlas una a una es F1-08).

### Contraseñas filtradas
Al registrarse la política es siempre `nfc` (se guarda explícita, no se fía solo del default `raw`). Orden: forma NFC, luego longitud 12–128 y controles sobre esa forma, luego la comprobación por prefijo y el Argon2id de esa misma forma. El tope de la cadena tal como llega es 2048, para no normalizar entradas enormes; el cuerpo sigue limitado a 16 KB. La consulta es k-anónima: SHA-1 local y solo los 5 primeros caracteres hexadecimales salen en la URL (`PWNED_RANGE_URL`, por defecto `https://api.pwnedpasswords.com/range`). No se envía la contraseña ni el hash completo, y no se sigue una redirección. Si el sufijo está en la respuesta con cuenta mayor que cero, **400** «Elige otra contraseña: es demasiado común o ha aparecido en una filtración» (el texto no incluye la contraseña). Si el servicio no responde, **400** «No se ha podido comprobar la contraseña. Inténtalo más tarde» (no se crea la cuenta). En tests el URL apunta a un doble en `127.0.0.1`; en producción solo se admite el host oficial. Entrar no cambia la marca. Cambiar la contraseña (F1-08) pasará la cuenta a `nfc`.

## Preferencias y archivos
| Método | Ruta | Descripción |
|---|---|---|
| GET/PATCH | /preferences | Tema, acento, `appearanceStyle` (`standard`/`liquidGlass`, D-039), idioma (`es-ES`), zona IANA, `maxDesktops` (1-10), `reducedMotion` y `reducedTransparency` (D-039). Con sesión (401 sin ella) y `no-store`. PATCH parcial con Zod estricto (clave extra o valor no válido → 400) y guardia D-036. Bajar el límite por debajo de los escritorios existentes → 409. |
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
