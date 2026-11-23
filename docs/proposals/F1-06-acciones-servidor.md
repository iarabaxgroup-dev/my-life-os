# F1-06 — Acciones de servidor y contrato JSON

## CR50-1 (transmitido por PM, 9 nov 2026, 18:20, Londres)

Hallazgo independiente de CR sobre el head `26f5921042a0584ac74da48f83a56b197e8f9188`: **RECHAZADO**, CR50-1, MEDIO. No es una revisión escrita aquí ni una ejecución de su `next start`. El CI de ese SHA no se transfiere.

Lo que CR reportó, sin ampliarlo a CSRF de navegador, a autenticación ni a la base: un replay HTTP a `setAppearance` con `Content-Type: text/plain`, `Next-Action` válido, sin `X-Requested-With`, Origin exacto de `APP_URL`, `Host: evil.example` y `X-Forwarded-Host` igual al host esperado respondió 200 y cambió `mlos-theme`. Con Origin malo, ausente o `null` observó 500 y la cookie no cambió. En el código de Next, el manejador de la acción compara el Origin con `X-Forwarded-Host` si viene, y si no encaja responde 500 sin ejecutar la acción.

El guardia de este cambio responde 403 `Petición no permitida` antes de `cookies().set`, también en esa variante, y no escribe la cookie. `X-Forwarded-Host` y `X-Forwarded-Proto` no reparan el Host.

## Decisión de PM (9 nov 2026, 18:11, Londres)

Aceptada **solo con las condiciones de abajo**. No es la propuesta íntegra. No es una aprobación técnica. CR y QA tienen que verificar el SHA en el que se implementa. El CI verde de `26f5921` (run 42670159264) y el fallo de format de `5e4d39d` (run 42669469940) pertenecen a esos SHA y no se trasladan.

Condiciones:

- La API JSON conserva Origin exacto de `APP_URL`, Host de esa URL y `X-Requested-With: myos`. El 403 va antes del cuerpo. El 415 solo llega si esas precondiciones ya valen y el contrato pide JSON.
- `Next-Action` no es un bypass de la API, ni autenticación, ni una exención, ni prueba de que la petición es legítima.
- Ningún GET muta.
- La acción nativa de Next conserva su protocolo y su `Content-Type`. No se le imponen JSON ni `X-Requested-With`, incompatibles con lo medido.
- Antes de mutar, la acción pasa una comprobación común y explícita de Origin exacto y Host coherente. Se rechazan Origin ausente, el literal `null`, ajeno o malformado, y un Host que no es el de `APP_URL`.
- `X-Forwarded-Host` y `X-Forwarded-Proto` enviados por el cliente no cuentan.
- La comprobación de Origin que ya hace Next complementa esta. No la sustituye.
- El guardia no depende del nombre de la acción.
- `setAppearance` sigue escribiendo solo cookies. No hay base ni endpoint nuevo. No es F1-12.
- `style-src 'unsafe-inline'` queda fuera del criterio «`script-src` sin `unsafe-inline`». No se debilita ninguna otra directiva.

## Hecho medido (se conserva)

En Chromium, contra `next dev`, cambiar el tema en `/dev/ui` llama a `setAppearance`. La cookie `mlos-theme` pasa a `dark`. La petición es:

| Campo | Valor medido |
| --- | --- |
| Método y ruta | `POST /dev/ui` |
| `Content-Type` | `text/plain;charset=UTF-8` |
| `Origin` | el origen exacto de `APP_URL` en esa prueba (`http://127.0.0.1:3100`) |
| `X-Requested-With` | ausente |
| `Next-Action` | presente (identificador de la acción; no es un secreto de cuenta) |
| Cuerpo | protocolo de Next, no JSON de la API |

Imponerle el 415 o `X-Requested-With: myos` la rompe. Por eso el JSON no se extiende a la acción.

## Cómo queda implementado

- `evaluateApiMutation` sigue siendo el contrato JSON. Si la ruta es login, registro o logout, se aplica aunque venga `Next-Action`.
- `evaluateActionMutation` es el mismo Origin y el mismo Host, sin JSON y sin `X-Requested-With`. El middleware lo ejecuta en un POST con `Next-Action` que no sea una ruta JSON, antes de dejar seguir a Next. `setAppearance` lo vuelve a ejecutar antes de `cookies().set`. El id de la acción no se lee para decidir.
- Un id de `Next-Action` forjado, con Origin y Host correctos, no escribe la cookie: el header no autoriza. Next puede rechazar el id; eso no sustituye al guardia.
- `/dev/ui` en producción responde 404 (`NODE_ENV === "production"`). La acción real se prueba en desarrollo. No se añade una ruta para poder llamarla en el build de producción.

## Propuesta original (9 nov 2026, anterior a las 18:11)

La opción que se recomendó entonces era dejar la acción solo con la comprobación de Origin de Next. PM no la aceptó así. Las alternativas descartadas siguen descartadas: exigir JSON a la acción, saltarse el guardia cuando llega `Next-Action`, o inventar `POST /api/v1/preferences`.
