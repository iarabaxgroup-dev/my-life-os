# Cierre documental del 9 nov 2026

Registro de Product Manager. Conserva el estado y las fuentes. No es una ejecución de pruebas, no es una auditoría y no integra ningún cambio de código.

La parada la ordenó Nacho el 9 nov 2026 (Madrid) y PM la registró. No hay más desarrollo. El equipo queda parado hasta una orden nueva.

Secuencia que queda, y que este documento no adelanta:

1. Documentación y subida de este PR, sin fusionarlo.
2. Capturas actuales de la aplicación, en privado y a cargo de PM. Siguen pendientes. Las capturas ya existentes y el PDF del 2 nov son historia, no esta entrega.
3. Una auditoría completa nueva, en un único PDF, solo al final y cuando se haya comprobado que lo subido está. No está iniciada ni entregada.
4. Equipo parado.

No se anotan aquí cifras de uso de herramientas, planes de reinicio ni identificadores de conversación.

## 1. Base de esta rama

Esta rama sale de `main` en `862e7e1`. No copia código del PR #50. No modifica código, esquema, configuración, tests ni workflows. `docs/OPERATIONS.md` no se edita aquí.

`PROJECT_SPEC.md`, `ARCHITECTURE.md` y `API_SPEC.md` se revisaron y se dejan como están: son contratos funcionales y lo que dicen de `main` sigue vigente. El estado de tareas está en `TASKS.md`, `HANDOFF.md` y este registro.

## 2. Registro de PR y SHA

La columna «Contraste de esta pasada» es lo que PM leyó por git o por la API, sin pruebas, sin relanzar CI y sin fusionar. Lo que no se reabrió queda dicho.

| Pieza | Dato de partida | Contraste de esta pasada |
| --- | --- | --- |
| `main` | `862e7e1` | Confirmado en `origin/main`. Mensaje: squash del PR #49. Fecha del commit: 2026-11-09 18:21:17 +0100. |
| PR #48 | Merge `8382abf`. CR, QA y CI sobre `3fa2d76`. | MERGED. `mergedAt` 2026-11-09T15:56:39Z. Head confirmado en [el commit](https://github.com/iarabaxgroup-dev/my-life-os/commit/3fa2d76). Ese objeto no está en este clon. El run 42646589060 no se ha vuelto a abrir; sigue como registro ya escrito en `HANDOFF.md`. |
| PR #49 | COMPLETED. Squash `862e7e1`. Head `2c3b78c`. | MERGED en ese squash. Head remoto de la rama restaurada: el mismo `2c3b78c`. La política de borrado al fusionar no se cambia. Comentarios existentes: [CR](https://github.com/iarabaxgroup-dev/my-life-os/pull/49#issuecomment-6746613642) y [QA](https://github.com/iarabaxgroup-dev/my-life-os/pull/49#issuecomment-6746616077). CI [42660262496](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/42660262496): `success`, tres jobs en verde, `headSha` `2c3b78c`. |
| PR #50 | Abierto, sin merge. HEAD `ef2f7dd`. Código en `deed61a`. | Sigue OPEN, base `862e7e1`, rama `cursor/f1-06-csrf-csp-6a9c`, mismo HEAD. Esta pasada no lo mueve. `git diff` entre `deed61a` y `ef2f7dd` no tiene archivos. Los dos árboles son `cc806b3`. Esa identidad no se extiende a ningún commit posterior. El árbol de `26f5921` es otro: `943442e`. La API del PR no tiene comentarios de issue, reviews ni comentarios de revisión. |
| PR #51 | DevOps afirma que solo cambia `docs/OPERATIONS.md`, que `git diff --check` no avisa y que no hay merge ni pruebas nuevas. PM no lo había contrastado. | Contrastado. OPEN, sin `mergedAt`. Un commit, padre `862e7e1`, SHA `7b2f93f`, rama `cursor/ops-parada-9nov-4f13`. `git diff --name-only` y la API de ficheros: solo `docs/OPERATIONS.md` (62 inserciones, 3 supresiones). `git diff --check`: salida vacía, código 0. No se ha fusionado ni se ha editado desde aquí. Queda subido y pendiente de integración. |
| PR #4, #9, #31 | El HANDOFF de `main` aún los citaba como abiertos. | API de esta pasada: #4 MERGED, #9 CLOSED, #31 MERGED. #10, #11 y #12 siguen abiertos. También aparecen abiertos los PR de Dependabot #41 a #46. No se trian ni se cierran. |

## 3. `main` y el PR #50

En `main` están F1-04 y F1-05. F1-05 cumple la regla de COMPLETED de `TASKS.md`: PR fusionado, CI verde del head y comentarios APROBADO y VALIDADO sobre ese cierre. Eso no autoriza datos reales.

CR-49-1 sigue pendiente, en BAJO. El informe de CR publicado en el PR #49 lo sitúa en `createSession`: el helper no tiene su propio bloqueo de fila. No hay un bypass demostrado. El login sí coordina con la relectura bloqueada. No se asegura con eso la seguridad total de la aplicación.

F1-06 está solo en el PR #50. La implementación queda, según CR y QA, técnicamente conforme en el árbol final, y a la vez sin aprobación definitiva, sin validación global, sin estado COMPLETED y sin integrar. D-036 la decidió PM y su texto está en `DECISIONS.md` de ese árbol, no en `main`. No se copia aquí. Las condiciones, tal como quedan registradas en la fuente de QA, son estas: la API JSON de auth mantiene Origin exacto de `APP_URL`, Host y `X-Requested-With: myos`, con 403 antes del cuerpo y 415 solo después de esas precondiciones; las acciones nativas conservan el protocolo de Next, sin JSON ni esa cabecera, y tienen que pasar antes de mutar la comprobación común y explícita de Origin exacto y Host. Falla cerrado si Origin falta, es `null`, es ajeno o está malformado. No se confía en `X-Forwarded-*`. `Next-Action` no autentica ni exime. La comprobación de Next complementa y no sustituye.

CR50-1 es historia del SHA `26f5921`: rechazo MEDIO, una acción sin Origin y Host, con `X-Forwarded-Host` forjado, podía cambiar la cookie. QA conserva ese NO VALIDADO. CR comunica que el árbol final lo corrige. Eso no es una aprobación final, y el informe definitivo de CR no está publicado en GitHub: ver la sección 6.

La acción real `setAppearance` está probada solo en desarrollo. En el arranque local de producción, `/dev/ui` responde 404: esa omisión no es un resultado positivo de la acción en producción. API, nonce de CSP y el build con `next start` local sí fueron contrastados por CR y QA, según sus fuentes. `style-src` mantiene `unsafe-inline` de forma explícita. En producción local no hay `script-src` con `unsafe-inline` ni `unsafe-eval`, ni `ws`. Producción local no es un despliegue. F1-12 sigue pendiente. No se añaden endpoints, opciones ni producto.

## 4. Pruebas que se conservan, sin repetirlas

PM no ha ejecutado Vitest, Playwright, build, sondas ni bases de datos. Las cifras siguientes son las de QA, incorporadas en `fuentes/`, no una corrida nueva.

| Fuente QA | SHA de aquella ejecución | Resultado conservado |
| --- | --- | --- |
| Vitest, tipo y build | `deed61a` | 474/474; tipo y build con salida 0 |
| Focal D-036 | `deed61a`, mismo árbol que el HEAD | Contrato medido en ese árbol. No se vuelve a lanzar por el commit vacío |
| Playwright de desarrollo | `ef2f7dd` | 37/37, primer intento, sin reintentos. Incluye las ocho regresiones de formulario, no casos extra |
| Playwright de producción local | `ef2f7dd` | 8 pasados y 1 omitido. La omisión no es un pase |
| D-034, raw/nfc | `ef2f7dd` | Salida 0. Revocación por SQL sin cookie, rollback, cuatro carreras sin sesiones residuales, `migrate diff` 0 |
| NO VALIDADO | `26f5921` | Se conserva. Sus 465/35/7 no son ejecuciones del árbol final |

Las cuatro carreras no usaron una barrera fina. No se afirma una prueba exhaustiva de intercalaciones. QA no instaló Docker propio. No hay evidencia de CI actual de Docker, restauración ni readiness para el HEAD del PR #50. No se hereda el verde de `26f5921` ni el run 42670159264, ni las pruebas Docker de F1-05.

## 5. CI del PR #50

| Run | SHA | Lectura de esta pasada |
| --- | --- | --- |
| [42673581721](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/42673581721) | `deed61a` | `completed` / `failure`. Jobs: 0. Check-runs: 0. Cabecera del log: `Content-Length: 22`, `logs_115579243341.zip`. El cuerpo no se ha descargado ni abierto. |
| [42673832574](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/42673832574) | `ef2f7dd` | `completed` / `failure`. Jobs: 0. Check-runs: 0. Suite de Actions `115579926956`. Cabecera del log: `Content-Length: 22`, `logs_115579926956.zip`. El cuerpo no se ha descargado ni abierto. |

Ninguna prueba llegó a ejecutarse en esos runs. No es un fallo demostrado de tests. La causa sigue desconocida. No se supone YAML inválido, cuota, permisos ni un test rojo. El blob de `.github/workflows/ci.yml` es `56de749` en `deed61a`, `ef2f7dd` y `26f5921`. En `main` (`862e7e1`) el blob es otro, `342c97f`. Se anota la diferencia y no se ofrece como causa. La API también mostró una suite de la aplicación `cursor` en `queued` y sin check-runs en cada uno de esos dos SHA. No se interpreta. El navegador no se ha usado en esta pasada. No se relanza el workflow, no se hace otro commit vacío y no se tocan permisos ni costes.

## 6. Code Reviewer, capturas y auditoría

La fuente de Code Reviewer dice «Informe preparado, no publicado». Esa frase se conserva en el archivo y describe el momento en que se escribió. PM lo incorpora en este PR como archivo documental, a partir de la exportación ya leída del Page [da6f00ee](https://cursor.com/canvas/store-70a53a17-3ddb-4702-815e-14619046681f/da6f00ee-4755-4af4-9406-bb4c4015253a). No es un comentario ni una review del PR #50, y no es una aprobación. La API de ese PR seguía sin comentarios de issue, reviews ni comentarios de revisión en la lectura anterior; este archivo no los crea.

Según ese informe, CR50-1 queda corregido técnicamente en el árbol final y la integración sigue bloqueada porque el CI del head no está verde. Code Reviewer contó 27 tests en `tests/unit/mutation-guard.test.ts`. QA contó 474 tests de Vitest en otra ejecución del mismo árbol. No son la misma cifra. La acción real solo está demostrada en desarrollo. La CSP y la hidratación de producción local constan en el informe. La acción en producción no está probada. El rechazo de `26f5921` se conserva.

El run natural del commit `5cf4f6c` ([42698318301](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/42698318301)), en la rama `docs/cierre-documental-2026-11-09` del PR #52, marcó la fila del PR #48 con la regla `generic-api-key`. El texto era el identificador público de 40 hex del head validado del PR #48, junto a la frase «Head de la API». No era una credencial. Esta rama no arrastra ese commit: sale de `main` con commits nuevos. Aquí ese head se escribe `3fa2d76`, también en la URL del commit. Se conserva el hecho del falso positivo y el rechazo no se reescribe. No hay lista de permitidos, ni `.gitleaksignore`, ni cambio del workflow, ni reescritura de `5cf4f6c`.

Las capturas no forman parte de este commit. La auditoría nueva no está iniciada.

## 7. Fuentes incorporadas

Autor de los informes: QA. PM conserva la atribución, los veredictos y las frases que dicen que no se publican: describen el momento en que QA o CR los cerró. En los textos sueltos, cada identificador git de 40 hex queda en sus 7 primeros caracteres. El zip no se reescribe. La frase «Informe preparado, no publicado» sigue en la exportación.

| Archivo en este PR | SHA-256 del adjunto recibido | SHA-256 de la copia en esta rama | Papel |
| --- | --- | --- | --- |
| `fuentes/QA_CIERRE_2026-11-09.md` | `b52fc63c70ac63c2ca2f6b1d6069676fefd0600043adadead7b580fead14b4d2` | `fb8fae48bfef913f711332f0785ed8f197eabd4a1e8353bb97a63900fdbf8146` | Cierre de QA. 43 líneas y acaba en el hash del paquete. La copia acorta identificadores git. |
| `fuentes/QA_PR50_ef2f7dd_PRUEBAS_CONFORMES_CI_PENDIENTE.md` | `14846504415acee642a26ddb4ea00d775c5d8488b45365f5bf35953b6f76c158` | `fa6c7a91fc6aa3aa900c66712ec0ca3b45140ed5de6ac446c450268ffcab1433` | Informe consolidado. El miembro homónimo del zip conserva el hash del adjunto. La copia suelta acorta identificadores git. |
| `fuentes/QA_PR50_ef2f7dd_EVIDENCIAS_CONSOLIDADAS.zip` | `6354d8856e5ed6c9ecf17aef3070721016c05c7b09b3be791e6131b1740127cc` | `6354d8856e5ed6c9ecf17aef3070721016c05c7b09b3be791e6131b1740127cc` | Paquete que QA ya identificó con este hash. Byte a byte el mismo archivo. |
| `fuentes/CR_PR50_canvas_da6f00ee.txt` | `3b2a6ab79c66f4a7afc0f0382df10d1735c3843f98d3ac6045c5e065180a1779` | `b4f7693b4815d2185139b416fd32156305a447350bb2c489a3864b26e558419a` | Exportación recibida, 141 líneas, sin salto final. Las marcas de transporte rodean el JSX. No se ejecuta. La copia acorta identificadores git. |
| `fuentes/CR_PR50_lectura.md` | `e69a6bfd96fb92c67d2de3c997de67a4408d1e6401cebf01662e9b4f39afea63` | `1ac66590512594abde71ae147c43076e286e967463a877b779a1473570eb27dc` | Lectura en Markdown del mismo JSX. No añade hechos. La copia acorta identificadores git. |

Contenido del paquete, con el hash de cada miembro, calculado al inventariarlo. No son pruebas nuevas.

| Miembro | SHA-256 |
| --- | --- |
| `QA_PR50_ef2f7dd_PRUEBAS_CONFORMES_CI_PENDIENTE.md` | `14846504415acee642a26ddb4ea00d775c5d8488b45365f5bf35953b6f76c158` |
| `originales/qa50-ef2f7dd-report.md` | `ad3c8eb1238925163864bdbf19b319c19852db286efc83f66520fbb414e84a36` |
| `originales/qa50-ef2f7dd-evidence.zip` | `0da36629d059cda92e40e1352c68742b043e628f29d0164c1a0eff096a2816de` |
| `originales/qa50-deed61a-report.md` | `8869a6edf5ad1a036ae02421167418a180a773797718f206c6578c8fe4f4aad4` |
| `originales/qa50-deed61a-evidence.zip` | `9eca3b317f0e7dc3ac3f19eecad42d6c07e9414aec54bd01d292c161b87b8a01` |
| `historico/QA_PR50_26f5921_NO_VALIDADO.md` | `3086e9083f561db6fcc95d2a99f49a9f1a614b69553af6c1760a1b2a7791d8fe` |
| `historico/QA_PR50_26f5921_EVIDENCIAS.zip` | `8835100e52a2ed170843797a2189ec55c6d1f6d2b95976afd111785aa590f0ee` |

El sobre que agrupaba esos tres archivos tiene SHA-256 `4fc21447a97ce0f0c11d3f0ba272f90260964af227fad693db764506a9daf4ee`. No se sube: solo los contiene, y los tres ya están arriba. Las rutas `/workspace/qa-evidence/…` del cierre de QA eran su copia local en aquel momento.

Revisión del texto y de las evidencias descomprimidas antes de subirlas: no aparecen secretos, `.env`, cookies de sesión, credenciales ni datos reales de usuarios. El nonce histórico figura como la cadena `REDACTED`. Los valores de tema son el literal de la preferencia de pruebas. No hizo falta sacar ningún archivo del paquete por secreto. Queda fuera, por no ser dato del producto, cualquier porcentaje de uso de herramienta, plan o fecha de reinicio: no estaba en estas fuentes y no se añade.

## 8. Errata T-1

La fila histórica de `TEST_REPORT.md` que dice «~1 de cada 64» se conserva. La proporción correcta, fechada el 9 nov 2026, es 1 de cada 16. No se inventan nuevas ejecuciones. La nota de PostgreSQL temporal y de Docker no ejecutado en local sigue en la sección 6 de ese informe.

## 9. Este PR no queda aprobado por ser documentación

La integración de estos documentos sigue sujeta a los gates del repositorio: revisión, QA cuando corresponda y CI del SHA que se vaya a fusionar. Abrir el PR no los da por cumplidos. No se fusiona, no se cierra ningún issue y no se borra ninguna rama.

## 10. Entregas del 9 nov y orden del 23 nov

Las secciones 1 a 9 describen la tarde del 9 nov, cuando las capturas y la auditoría nueva constaban como pendientes y el equipo estaba parado. El mismo 9 nov 2026 se entregaron a Nacho:

- Capturas: 37 PNG y 2 manifiestos, en un ZIP cuyo SHA-256 empieza por `640381cb`.
- Auditoría final: PDF de 12 páginas, SHA-256 que empieza por `e6049265`.

El resto de esos digest no vino en el encargo y no se inventa. La revisión independiente nueva de CR quedó pendiente.

El 23 nov 2026 a las 08:13 UTC Nacho ordenó reanudar en paralelo: CI de F1-06 por DevOps, revisión de CR del PR #50, validación de QA, fix de CR-49-1 por Senior Developer, y F1-11 después. F1-06 sigue sin integrar. El workflow de gitleaks lo corrige DevOps en otra PR. Esta rama no lo modifica. El PR #52 permanece abierto y conserva su rama.
