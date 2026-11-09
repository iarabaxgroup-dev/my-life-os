# F1-06 — Las acciones de servidor no entran en el contrato JSON de la API

**Propuesta al Product Manager.** 9 nov 2026. No es una decisión de producto ni una aprobación técnica. No cambia `API_SPEC`. No completa F1-12.

## Hecho medido

En Chromium, contra `next dev` de esta rama, cambiar el tema en `/dev/ui` llama a `setAppearance`. La cookie `mlos-theme` pasa a `dark`. La petición que observa el navegador es:

| Campo | Valor medido |
| --- | --- |
| Método y ruta | `POST /dev/ui` |
| `Content-Type` | `text/plain;charset=UTF-8` |
| `Origin` | el origen exacto de `APP_URL` en esa prueba (`http://127.0.0.1:3100`) |
| `X-Requested-With` | ausente |
| `Next-Action` | presente (identificador de la acción; no es un secreto de cuenta) |
| Cuerpo | protocolo de Next, no JSON de la API |

No es una ruta de `/api/`. El guardia de F1-06 no la nombra y no la exime con un `if`.

## Choque si se le aplicara el contrato de la API

`API_SPEC` exige, en las mutaciones JSON, `Origin` exacto, `X-Requested-With: myos` y `Content-Type: application/json` (si no, 415). Esta petición cumple el Origin y falla las otras dos. Con ese criterio devolvería 403 o 415, la cookie no se guardaría y el catálogo de F1-10 dejaría de persistir el tema. Next no ofrece, en este código, un sitio donde añadir `X-Requested-With: myos` al protocolo de la acción sin sustituir el cliente.

La arquitectura ya separa las dos cosas: las acciones de servidor comprueban `Origin`; los route handlers mutantes exigen `Origin`, `Host` y `X-Requested-With`.

## Alternativas

1. **Dejar el límite donde está.** El guardia común cubre `POST /api/v1/auth/login`, `register` y `logout`. Las acciones siguen con la comprobación de Origin de Next. No se toca `API_SPEC`. Recomendado.
2. **Exigir JSON y `X-Requested-With` a toda acción.** Rompe `setAppearance` con el protocolo medido. Hace falta un cliente que Next no expone aquí, o reescribir la acción. Eso es F1-12 si se convierte en `PATCH /preferences`, y ese endpoint no existe.
3. **Saltarse el guardia cuando llega `Next-Action`.** Sería una excepción silenciosa para la acción de apariencia. No se hace.
4. **Inventar `POST /api/v1/preferences` en este PR.** Completaría parte de F1-12 y crearía un endpoint que el encargo no pide.

## Alcance que sigue

F1-06 implementa la opción 1. No pide a PM que cambie el contrato. Si más adelante las acciones tuvieran que cumplir el JSON de la API, eso es otra decisión de producto y no autoriza a rebajar login, registro o logout. F1-12 sigue pendiente: `setAppearance` no lee la sesión ni escribe en la base.
