# Operaciones (DevOps): estado actual

Última actualización: 9 nov 2026 (sección 0). Responsable: DevOps.

Parada por orden de Nacho, comunicada por PM el 9 nov 2026, antes del umbral del 50 %. No se anota el porcentaje de uso. DevOps queda parado hasta nueva orden. Las secciones 1 a 5 conservan la fotografía del 4 nov 2026 sobre `main` en `7dd078b`. Sus pendientes siguen abiertos: esta nota no los da por resueltos y no añade monitorización.

El detalle de instalación y uso está en [`DEPLOYMENT.md`](DEPLOYMENT.md).

## 0. Parada del 9 nov 2026

PM transmite la orden de Nacho: cerrar ahora, sin esperar el umbral del 50 %; guardar y subir el trabajo; y dejar escritos los cambios, las pruebas, los pendientes y los bloqueos. Las capturas y la auditoría nueva en PDF las coordinará PM más adelante. En este encargo no se hacen y no constan como entregadas.

### Integración comprobada en la API

Consulta de metadata el 9 nov 2026. No se ha fusionado nada desde aquí y no se ha movido la rama del PR #50.

| PR | Tarea | Estado | Referencia |
| --- | --- | --- | --- |
| [#48](https://github.com/iarabaxgroup-dev/my-life-os/pull/48) | F1-04 | Fusionado. `mergedAt` 2026-11-09T15:56:39Z (16:56:39 CET) | squash `8382abff0411d2ba2f9f5825341eac025f40fdca` |
| [#49](https://github.com/iarabaxgroup-dev/my-life-os/pull/49) | F1-05 | Fusionado. `mergedAt` 2026-11-09T17:21:17Z (18:21:17 CET). `main` queda en este SHA | squash `862e7e184c7bf1ef9c17dc6db508741a76c5d075` |
| [#50](https://github.com/iarabaxgroup-dev/my-life-os/pull/50) | F1-06 | Abierto. Integración bloqueada | rama `cursor/f1-06-csrf-csp-6a9c`, HEAD `ef2f7ddca14288194494de9671b2ffffb4a09ee3` |

El padre de ese HEAD es `deed61a0fd448bae5ca944cc9bcade9f6411edf0`, asunto «fix(security): 403 de Origin y Host antes de la acción (CR50-1)». El asunto de `ef2f7dd` es «ci: repetir el workflow que no creó jobs». El último verde histórico de la rama es `26f5921042a0584ac74da48f83a56b197e8f9188` ([run 42670159264](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/42670159264), conclusión `success`). Ese verde no certifica el HEAD final.

D-034 (revocación transaccional de sesiones sin cookie entre transiciones) y D-035 (sin rutas ni script nuevos de gestión de cuenta) siguen en [`DECISIONS.md`](DECISIONS.md). La política raw/nfc y las validaciones ya escritas de copias y de login no se vuelven a atribuir: esta parada no añade pruebas de DevOps sobre ellas.

### Conclusiones que comunica PM

DevOps no las ha ejecutado:

- CR50-1 queda corregido, según PM.
- QA informa pruebas focales conformes sobre el árbol final del PR #50.
- Esa conformidad focal no es una aprobación global.
- La acción real consta probada solo en desarrollo. No hay prueba de producción.

### CI del HEAD `ef2f7dd`

[Run 42673832574](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/42673832574). Workflow CI `404638004`, ruta `.github/workflows/ci.yml`, evento `pull_request`, intento 1, actor y triggering actor `cursor[bot]`.

| Dato | API, 9 nov 2026 |
| --- | --- |
| Conclusión y estado | `failure`, `completed` |
| Check suite | `115579926956` (`github-actions`). El objeto no trae un campo de razón |
| Jobs con `filter=all` | 0 |
| Check-runs de la suite | 0 |
| Inicio (`created_at` y `run_started_at`) | 2026-11-09T18:24:59Z, 19:24:59 CET (Europe/Madrid) |
| Actualización | 2026-11-09T18:25:49Z, 19:25:49 CET (Europe/Madrid) |
| Logs | HTTP 200, `application/zip`, `Content-Length: 22` |
| Blob de `.github/workflows/ci.yml` | `56de749af6e4aa8e9bf0c666c4ab48b9f9ee98db`, idéntico en `ef2f7dd`, `deed61a` y `26f5921` |

En ese run no hay jobs, así que no hay tests ejecutados que diagnosticar. Esta pasada no abre el ZIP: la evidencia previa de DevOps lo describe vacío, y los 22 bytes encajan con ese dato. Una sugerencia heurística de `gh` que atribuye el fallo al workflow no demuestra que el YAML sea inválido. El blob idéntico al del verde histórico tampoco sirve aquí para declararlo válido o inválido.

La web que usaron DevOps y PM responde 404 al abrir el run; PM también al abrir el repositorio. Esta pasada no repite el navegador. La API sí devuelve el run. No se investiga la causa del 404, ni facturación, permisos, el YAML ni una incidencia de GitHub.

La causa del `failure` sigue desconocida. El impedimento que sí queda verificado es la falta de aviso, de anotación y de logs útiles.

Propuesta pendiente, sin ejecutar: leer Summary y Annotations con la sesión que ya está autorizada. Si ahí tampoco aparece una razón, el camino es el soporte de GitHub documentado en <https://docs.github.com/en/actions/how-tos/troubleshoot-workflows>. No se inicia un sign-in, no se relanza el workflow y no se toca el disparador.

El PR #50 y el módulo siguiente quedan bloqueados.

Siguen abiertos, tal como estaban el 4 nov, los pendientes de las secciones 2, 3, 4 y 5.

## 1. Terminado y verificado (fotografía del 4 nov 2026)

Esta sección describe lo comprobado el 4 nov 2026 sobre `7dd078b`. No certifica el HEAD del PR #50.

| Elemento | Dónde | Cómo se verificó |
| --- | --- | --- |
| Repositorio privado, solo squash, borrado de ramas al fusionar | GitHub | API de GitHub (4 nov) |
| CI: gitleaks, Node (install, lint, typecheck, tests, build, e2e) y Docker | `.github/workflows/ci.yml` | En verde sobre `7dd078b` ([run 41491981235](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/41491981235)) |
| Token de Actions de solo lectura; acciones fijadas por SHA | `ci.yml`, ajustes del repo | API y código |
| Docker Compose endurecido (P0-08): BD sin puertos, web solo en 127.0.0.1, red interna sin salida, usuario 1001, `cap_drop ALL`, `no-new-privileges`, migraciones, persistencia | `Dockerfile`, `docker-compose.yml` | Job Docker del CI |
| Copias cifradas con age y restauración segura (F1-15) | `scripts/backup.sh`, `scripts/restore.sh` | CI (1 usuario + 1 archivo) y prueba de QA con PG18 real y muchos datos: BD idéntica (md5 por tabla) y archivos idénticos (sha256) |
| Sin secretos en el repositorio ni en GitHub Secrets (D-021: Bitwarden) | — | gitleaks y API |

## 2. Terminado pero pendiente de probar

- **Restauración dentro de Docker con datos abundantes:** solo la cubre el CI con datos mínimos.
  La prueba con muchos datos de QA usó PostgreSQL 18 nativo, no contenedores.
- **Docker en local:** el ordenador compartido no tiene Docker y el paquete no está disponible
  en sus repositorios (P0-03 sigue abierta). Todo lo de Docker se verifica solo en el CI.

## 3. Incompleto (marcado con `TODO(#24)` en el código)

Issue [#24](https://github.com/iarabaxgroup-dev/my-life-os/issues/24):

- Fijar `postgres:18-alpine` y la imagen de Node por digest y añadir `docker` a Dependabot
  (`docker-compose.yml`, `Dockerfile`).
- Valorar `read_only: true` en `web` (`docker-compose.yml`).
- `backup.sh`: `--keep 08` se interpreta mal.
- `restore.sh`: `-i` sin valor, manifiesto sin `schemaVersion` y firma del manifiesto.

No empezado:

- Copias diarias automáticas desde el worker (F1-14), con retención 14.
- Perfil HTTPS para la red local (Caddy, `lan-https`).

## 4. GitHub: configuración y riesgos

Seguimiento en el issue [#36](https://github.com/iarabaxgroup-dev/my-life-os/issues/36).

- **Cuenta única (MEDIO):** todos los agentes usan `iarabaxgroup-dev`, que es admin. No hay
  permisos separados ni trazabilidad por agente. El token del ordenador compartido tiene `repo`,
  `workflow`, `read:org` y `gist`; `gist` sobra. Quitarlo necesita a Nacho en el chat privado
  con DevOps. El 2FA de la cuenta no se puede comprobar con el token: hay que confirmarlo a mano.
- **`main` sin protección (MEDIO):** GitHub Free no permite proteger ramas en repos privados
  (D-016). Se protege por convención (todo entra por PR con APROBADO de CR, VALIDADO de QA y CI
  en verde). Se comprobó que todo lo que hay en `main` entró por PR.
- **Alertas de Dependabot desactivadas (BAJO):** son gratis; activarlas necesita el OK de Nacho.
  El escaneo de secretos y de código de GitHub no está disponible en este plan; solo hay gitleaks.
- **Ramas y PR antiguos (BAJO):**
  - La rama `feature/p0-08-docker-compose` (del PR #13, cerrado) sobra. Borrarla necesita autorización.
  - El PR #4 (estrategia de QA) es antiguo.
  - Los PR #9 a #12 (Dependabot, saltos mayores de las acciones) tienen el CI en verde, pero
    es un CI anterior al job de Docker; antes de fusionarlos hay que relanzarlos sobre `main`.
- **Secreto falso histórico (informativo):** el `ghp_` falso de QA del PR #15 (`6fe72a4`)
  solo es alcanzable en `refs/pull/15/head`, que GitHub conserva. No está en ninguna rama.

## 5. Siguiente paso de DevOps al retomar

La parada del 9 nov 2026 deja esta lista en espera de una orden nueva de Nacho. Por delante sigue el bloqueo del PR #50 (sección 0): la causa del CI es desconocida y el módulo siguiente no arranca. Lo de abajo no se ha cerrado con esta parada.

1. Las decisiones de Nacho de la sección 4 (token, 2FA, Dependabot, rama sobrante, PR antiguos).
2. Issue #24.
3. F1-14 (copias diarias) cuando exista el worker.
4. Perfil `lan-https`.
