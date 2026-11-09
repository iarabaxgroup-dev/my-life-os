# QA50 — consolidado

[PR #50](https://github.com/iarabaxgroup-dev/my-life-os/pull/50), abierto y sin fusionar. Borrador. No se publica y no modifica el repositorio.

**QA conforme a las pruebas propias. Cierre de CI pendiente.**

No es un VALIDADO global. Los scripts de la suite pueden pasar y el gate de F1-06 no se cierra: el CI de este HEAD no llegó a crear jobs. La restauración Docker y la readiness de este SHA siguen sin ejecutarse. No se usa el verde antiguo de `26f5921`.

## SHA

| Papel | Valor |
| --- | --- |
| HEAD remoto y local al ejecutar y al cerrar | `ef2f7ddca14288194494de9671b2ffffb4a09ee3` |
| Árbol | `cc806b3b5511cb84ee9cf305f8a6f6d41bdeb821` |
| Mismo árbol que `deed61a0fd448bae5ca944cc9bcade9f6411edf0` | sí. El commit solo repite el workflow. No se reejecutó Vitest ni la sonda D-036 por ese vacío |
| `26f5921` | historia. Su NO VALIDADO no es este HEAD |

`git diff` contra `deed61a` no tiene archivos. `git status` limpio. El puerto 3100 estaba libre antes de la suite de desarrollo, así que no reutilizó un servidor de otro SHA.

## Playwright de este árbol

Reintentos locales 0. Timeout de la config, 5 s, sin subirlo. Primer intento de cada suite.

| Suite | Comando | Resultado |
| --- | --- | --- |
| Desarrollo, la de `pnpm exec playwright test` | servidor nuevo `next dev` | **37 passed**, 54,2 s, 0 fallos, 0 skip |
| Producción, `tests/e2e/csp-nonce.spec.ts` y `tests/e2e/csrf.spec.ts` con `E2E_PRODUCTION=1` | `next start` sobre el build ya existente de este árbol (`BUILD_ID` `n5m8XUs1_9IXoCO55skc5`) | **8 passed**, **1 skipped**, 3,8 s |

El 35 y el 7 del SHA `26f5921` no son esta ejecución. El archivo de la acción y un caso nuevo de CSRF suben la cuenta.

El skip es `csp-nonce.spec.ts`: la acción de apariencia no se sirve porque `/dev/ui` hace `notFound()` en producción. No se cuenta como pase y no se añadió una ruta para invocarla.

La suite de desarrollo incluye, y pasaron en esta corrida, los ocho casos de `native-form.spec.ts`: `submit()` de login y de registro antes de hidratar y con el botón ya habilitado (POST a la página, sin query), click, Enter y `requestSubmit` hacia la API, y Enter sin JavaScript, que no envía. Ese es el fallback de formulario de este árbol. No se repitió una sonda aparte.

## Regresiones que la suite no cubre

Playwright no ejerce el trigger de `status` / `deletedAt` ni la marca raw/nfc. Se reejecutó en este árbol el probe ya escrito `/tmp/qa50/probe-db.mts`. Código de salida **0**. Salida: `fallos` vacío, `diffExit` 0, baja 0, reactivación 0, residual 0, escritura denegada 0.

Eso, en una base efímera de este checkout, es:

- `UPDATE` SQL de `status` a `disabled` sin `readSession`: sesiones a 0 y el token antiguo null; reactivar no las revive.
- Lo mismo con `deletedAt` y su restauración.
- Rollback: dentro de la transacción el conteo es 0; al revertir, `status` vuelve a `active` y el conteo anterior regresa.
- 4 carreras `loginUser` contra el `UPDATE` a `disabled`, sin barrera fina. Si la cuenta queda `disabled`, no queda sesión. Residual 0.
- `checkStoredPassword`: raw solo acepta la forma exacta; nfc acepta las dos; la cuenta raw llama al verificador una vez.
- `migrate diff` con código 0.
- De paso, en el mismo archivo: viewer sin permiso 403 sin el id, Space ajeno 404 sin escritura, DELETE del dueño 409 sin filtrar el SQL, y un duplicado 500 sin filtrar el SQLSTATE.

No es la suite entera de QA49. Es esta corrida.

## Lo que no se repitió

Vitest **474/474** y la sonda de D-036 (Origin ausente, `null`, ajeno, Host ajeno, `X-Forwarded-Host`, positivo `text/plain` sin `X-Requested-With`) siguen siendo la ejecución de `deed61a` sobre este mismo árbol. No se volvieron a lanzar. El build de producción tampoco: el artefacto coincidía con el árbol.

## CI

Un chequeo al cerrar, sin bucle. Sigue el mismo run, sin otro más nuevo.

| Run | SHA | Qué hay |
| --- | --- | --- |
| [42673832574](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/42673832574) | `ef2f7dd` | `failure`, 0 jobs, sin logs |
| [42673581721](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/42673581721) | `deed61a` | `failure`, 0 jobs, sin logs |

No se relanzó el workflow ni se hizo otro commit vacío. No se diagnosticó la causa. Docker propio no está y no se instaló. No hay copia, restauración, readiness ni login raw/nfc de CI para este HEAD. El run verde de `26f5921` no se traslada.

## Lectura

Las pruebas propias de este árbol —Playwright de desarrollo 37/37, Playwright de producción 8 pasados y 1 skip que no es un pase, y el probe de D-034 y raw/nfc— cuadran con lo que se les pidió. D-036 queda en la ejecución anterior del mismo árbol. El cierre de F1-06 no. Falta el CI de este SHA, y con él la restauración. La app no está en condiciones de datos reales.


---

# Anexo: detalle focal D-036 anterior, sobre el mismo árbol

El informe siguiente conserva su fecha, SHA de ejecución y límites; no añade nuevas ejecuciones.

# QA50 — borrador del árbol con la guardia de acciones

PR #50, abierto y sin fusionar. Borrador. No se publica y no modifica el repositorio. El NO VALIDADO de `26f5921042a0584ac74da48f83a56b197e8f9188` queda histórico. No es el HEAD de este informe.

## SHA

| Papel | SHA |
| --- | --- |
| Ejecución de Vitest, de la sonda de la acción y de la CSP de producción | `deed61a0fd448bae5ca944cc9bcade9f6411edf0` |
| Árbol de ese commit | `cc806b3b5511cb84ee9cf305f8a6f6d41bdeb821` |
| HEAD remoto al cerrar | `ef2f7ddca14288194494de9671b2ffffb4a09ee3` |
| Árbol de ese HEAD | el mismo `cc806b3` |

`ef2f7dd` es un commit vacío, `ci: repetir el workflow que no creó jobs`, padre `deed61a`. `git diff` entre los dos no tiene archivos. El comportamiento medido en `deed61a` es el de este HEAD. No se relanzó la sonda por ese commit vacío. `git status` limpio.

## Decisión

D-036 está en `DECISIONS.md` de este árbol, estado **Aceptada con esas condiciones**. El texto fija la hora 18:11 (Londres). Las condiciones son las comunicadas a las 18:12: la API JSON conserva Origin, Host y `X-Requested-With`; la acción nativa no recibe JSON ni esa cabecera; antes de mutar hay una comprobación común y explícita de Origin exacto y Host; `X-Forwarded-*` no cuenta; Next no sustituye al guardia; `Next-Action` no autoriza; `setAppearance` sigue en cookie y no es F1-12; `style-src 'unsafe-inline'` queda fuera del criterio de `script-src`.

La propuesta íntegra anterior no es esta decisión. El archivo `docs/proposals/F1-06-acciones-servidor.md` lo dice.

## Veredicto

**VALIDADO** el contrato medido de D-036 en el árbol `cc806b3`, ejecutado en `deed61a` y vigente en `ef2f7dd`.

No se transfiere el veredicto de `26f592`. Ese SHA fallaba la acción sin Origin y, en un reenvío, el Host ajeno. Aquí esos reenvíos responden 403 y no escriben la cookie.

El CI de este HEAD no está verde. Los dos runs de estos SHA concluyeron `failure` con cero jobs y sin logs. La restauración Docker y la readiness de este HEAD no quedan evidenciadas. No se hereda el verde de `26f592` (run 42670159264). La app no está en condiciones de datos reales.

## Acción real, en `next dev`

Click en Oscuro dentro de `/dev/ui`. La cookie queda `dark`. El POST es `text/plain`, sin `X-Requested-With`, con `Next-Action` (42 caracteres; el valor no se copia). El mismo cuerpo se reenvió:

| Caso | Estado | Código | Cookie de tema |
| --- | --- | --- | --- |
| Origin exacto y Host de `APP_URL`, sin `X-Requested-With` | 200 | | sí |
| Sin Origin | 403 | FORBIDDEN | no |
| Origin `null` | 403 | FORBIDDEN | no |
| Origin ajeno | 403 | FORBIDDEN | no |
| Host `evil.example` | 403 | FORBIDDEN | no |
| Host `evil.example` y `X-Forwarded-Host` el de la app | 403 | FORBIDDEN | no |
| `Next-Action` sustituido, Origin y Host válidos | 404 | | no |

El 403 trae `Petición no permitida`. El positivo no. El 404 del id falso no escribe cookie: el header no autoriza. El número de usuarios no cambia. El guardia está en el middleware, para un POST con `Next-Action` que no sea ruta JSON, y otra vez en `setAppearance` antes de `cookies().set`. No lee el nombre de la acción.

En el arranque local de producción, `GET /dev/ui` responde 404. No hay otra entrada legítima. No se añadió una ruta ni se inventó un id para llamar la acción en ese build. Esa limitación se queda. No se cuenta como pase.

## API JSON y CSP, de este árbol

Recorte sobre el servidor de `deed61a`, no el recuento de `26f592`:

- Login con Origin ajeno, `Next-Action` presente y cuerpo `{`: 403 `FORBIDDEN`.
- Precondiciones válidas y `Content-Type: text/plain`: 415 `UNSUPPORTED_MEDIA_TYPE`.
- Origin y Host válidos, JSON, `Next-Action` presente y sin `X-Requested-With`: 403. El header no exime.
- `GET /api/v1/auth/logout`: 405.
- `GET /zona-privada` sin cookie: 303.

CSP de desarrollo: el nonce del header y el del HTML de la misma respuesta coinciden, dos respuestas no lo repiten, el valor del cliente no reaparece, `script-src` no lleva `unsafe-inline` y sí `unsafe-eval`. Un script con el nonce de la página se ejecuta. Uno sin nonce, no.

Producción local, después de `next build` y `next start`: `script-src` sin `unsafe-eval` y sin `unsafe-inline`, `connect-src 'self'`, home visible, botón Entrar habilitado, cero mensajes de CSP en consola, 403 y 415 de login como arriba. Código de salida de esa sonda: 0. Typecheck 0. Build 0.

## Qué se volvió a contar y qué no

Vitest de este SHA: **474/474**, 29 archivos, 9,85 s. No es el 465 de `26f592`: el delta añade tests del guardia.

No se repitieron en este SHA la suite Playwright de 35, el D-034, el raw/nfc ni los formularios. El delta no toca esas rutas ni el esquema. Siguen como historia del SHA en que se ejecutaron, no como resultado de `deed61a`.

## CI de estos SHA

Una lectura cada uno. Los dos tienen `headSha` exacto y conclusión `failure`. Los dos tienen `total_count` de jobs 0 y el log fallido vacío.

| Run | SHA | Conclusión |
| --- | --- | --- |
| [42673581721](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/42673581721) | `deed61a` | failure, sin jobs |
| [42673832574](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/42673832574) | `ef2f7dd` | failure, sin jobs |

No hay línea de restauración, ni de readiness, ni de login raw/nfc que se pueda leer. Docker propio no está instalado y no se instaló. Esa evidencia no se simula.
