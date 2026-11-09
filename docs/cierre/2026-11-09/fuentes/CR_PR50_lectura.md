# Lectura del informe de Code Reviewer — PR 50

Esta página solo hace legible el archivo `CR_PR50_canvas_da6f00ee.txt`. No es una revisión nueva, no es una prueba nueva y no es una aprobación. El texto, las tablas y el orden son los del JSX archivado. Autor: Code Reviewer. Origen: [Revisión PR 50 · F1-06](https://cursor.com/canvas/store-70a53a17-3ddb-4702-815e-14619046681f/da6f00ee-4755-4af4-9406-bb4c4015253a).

En la fuente, el informe dice «Informe preparado, no publicado». Esa frase se conserva aquí como estado histórico de cuando Code Reviewer lo escribió. Incorporarlo a este PR es un archivo documental de Product Manager. No hay comentario ni review de aprobación en el PR #50.

## PR 50 · F1-06

Integración bloqueada.

Informe preparado, no publicado. Base 862e7e184c7bf1ef9c17dc6db508741a76c5d075. Al cerrar, el head remoto es ef2f7ddca14288194494de9671b2ffffb4a09ee3. El dictamen del guardia y el estado de integración van separados. El rechazo de 26f592 no se traslada ni se reescribe.

| Dato | Lectura |
| --- | --- |
| Corregido | CR50-1 en este árbol |
| Bloqueada | Integración: CI del head no está verde |
| Idénticos | Árboles deed61a y ef2f7dd |
| 0 checks | Run 42673832574, sin jobs |

**Sin aprobación definitiva de integración.** El guardia queda demostrado en el árbol cc806b3b5511cb84ee9cf305f8a6f6d41bdeb821. No hay aprobación de integración: el CI del head final no está verde. El fallo sin jobs no se lee como tests rotos ni como defecto de código.

## Identidad de árbol, comprobada

deed61a0fd448bae5ca944cc9bcade9f6411edf0 y ef2f7ddca14288194494de9671b2ffffb4a09ee3 tienen el mismo tree cc806b3b5511cb84ee9cf305f8a6f6d41bdeb821. git diff entre ambos no tiene líneas. El commit ef2f7dd no cambia archivos. Eso está medido en el remoto, no dado por el mensaje del PM. Las sondas corrieron con el checkout en deed61a; el código en disco es ese árbol, así que la evidencia vale para los dos SHA y no se vuelve a ejecutar la suite. El verde de 26f592 no se usa.

## 26f592 · histórico · RECHAZADO

SHA 26f5921042a0584ac74da48f83a56b197e8f9188. next dev en 127.0.0.1:3104. CR50-1, MEDIO: un cliente HTTP directo, con el id real, Origin exacto, Host evil.example y X-Forwarded-Host igual al host de APP_URL, recibió 200 y escribió mlos-theme=dark. No era CSRF de navegador. La API JSON de ese SHA sí respondía 403. CI 42670159264 verde, no transferible.

| Caso en 26f592 | HTTP | Cookie | Lectura |
| --- | --- | --- | --- |
| UI hidratada, clic Oscuro | 200 | mlos-theme=dark | Positivo nativo |
| Reenvío, Origin y Host exactos | 200 | escribe dark | Positivo |
| Origin ajeno, ausente, null o prefijo | 500 | no Set-Cookie | Next aborta; no es nuestro guardia |
| Host evil, sin X-Forwarded-Host | 500 | no Set-Cookie | Next compara Host |
| Host evil y X-Forwarded-Host = APP_URL | 200 | escribe dark | Falla el criterio |

## Árbol cc806b3 · guardia de la acción real

setAppearance llama a assertActionMutation antes de cookies().set. El middleware, en un POST con Next-Action que no sea ruta JSON, aplica el mismo Origin y Host y responde 403. No lee el nombre de la acción ni X-Forwarded-*. La API sigue exigiendo además X-Requested-With y JSON.

next dev, APP_URL http://127.0.0.1:3106. Id y cuerpo tomados del clic hidratado y no impresos. Antes del clic no había cookies mlos-*. El reenvío negativo llevaba Cookie light e indigo; la respuesta no las sustituye.

| Caso en este árbol | HTTP | Cookies | Lectura |
| --- | --- | --- | --- |
| Clic hidratado Oscuro y Rosa | 200 | dark y rose | text/plain, sin X-Requested-With |
| Reenvío con el mismo cuerpo, Origin y Host exactos | 200 | dark y rose | El id de esta build funciona |
| Origin ausente, null, ajeno, prefijo o https | 403 | ninguna | JSON FORBIDDEN, no-store |
| Host evil, con o sin X-Forwarded-Host esperado | 403 | ninguna | El caso que en 26f592 escribía la cookie |
| Next-Action forjado, Origin y Host exactos | 404 | ninguna | Next rechaza el id; no es el guardia |
| Next-Action forjado y Origin ajeno | 403 | ninguna | El guardia va antes del id |

Host exacto con X-Forwarded-Host ajeno devolvió 500 y no escribió cookies. El guardia propio no usa esa cabecera: el 500 es el control complementario de Next, a la inversa del fallo anterior. El clic del navegador, que no envía esa cabecera, sigue en 200. No es un defecto nuevo ni CSRF de navegador.

### API y CSP, mismo árbol

En dev, login con Origin ajeno es 403; text/plain con precondiciones válidas es 415; Origin ajeno y text/plain es 403; Host evil con X-Forwarded-Host esperado y Next-Action forjado es 403; Host exacto llega a 401 de credencial; GET logout es 405. Ninguno escribe cookie de apariencia ni de sesión. En dev, /login lleva nonce de 22 caracteres, distinto entre dos respuestas, igual en HTML y CSP, sin reflejar un nonce forjado. script-src no tiene unsafe-inline. unsafe-eval y ws solo en desarrollo.

next build y next start locales, puerto 3108. /login y /register: script-src sin unsafe-inline, sin unsafe-eval y sin ws; nonce 22, coincide con el HTML, cambia entre peticiones; CSP y x-nonce forjados no mandan. Los scripts no quedan inline sin nonce. style-src unsafe-inline sigue fuera de criterio. El HTML de /login trae el botón disabled y el formulario method=post action=/login; tras hidratar, el botón queda habilitado. /dev/ui responde 404. Un POST a esa ruta con Next-Action forjado y Origin ajeno es 403 del middleware. No hay id real de setAppearance en producción: la página no se renderiza. La acción real queda demostrada en dev.

## Qué ejecuté en este árbol

- Vitest tests/unit/mutation-guard.test.ts: 27 tests en verde.
- Playwright y HTTP crudo sobre la acción real y la API, en dev. CSP de documento en dev y en next start.
- Servidores efímeros parados. Árbol de trabajo limpio. Nada publicado.

Esos 27 tests son la cuenta de Code Reviewer sobre el archivo del guardia. No son los 474 de Vitest que QA contó en el mismo árbol, en otra ejecución.

## CI observado, no investigado

- Run 42673832574, headSha ef2f7dd, completed failure. El PR muestra 0 checks. No hay jobs que leer.
- deed61a tiene el run 42673581721, también failure y sin jobs. No es un resultado de tests.
- No relancé el workflow ni miré permisos, costes ni secretos. DevOps sigue ese hilo.

## Fuera de este delta

CR49-1 sigue en BAJO y sin medir de nuevo. La errata T-1 a 1/16 sigue fechada, con la fila histórica. D-034, raw/nfc y los formularios POST no entran en el diff. setAppearance sigue sin base ni endpoint. D-036 documenta la decisión de las 18:11 y deja la verificación pendiente; no se presenta como aprobación técnica.
