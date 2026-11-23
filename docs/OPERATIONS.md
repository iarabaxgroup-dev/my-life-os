# Operaciones (DevOps): estado actual

Última actualización: 23 nov 2026. Responsable: DevOps. El PR #55 (alcance de gitleaks en PRs y el override D-038 de `effect`) se fusionó por squash en `main` el 23 nov 2026; `main` quedó en `b490e57` y, tras el #50, en `f74c717`. Esta PR (`fix/ci-gitleaks-rango-vacio-y-pr-apilados`) añade CR55-1/QA55-1, el CI en PRs apilados, el escaneo del push limitado al historial de `main`, el escaneo de commits de merge (CR58-1) y el relanzado al cambiar la base de un PR (CR58-2); esos ajustes aún no están en `main`.

Este documento resume el estado real de la infraestructura, el CI, las copias y GitHub.
El detalle de instalación y uso está en [`DEPLOYMENT.md`](DEPLOYMENT.md).

## 1. Terminado y verificado

| Elemento | Dónde | Cómo se verificó |
| --- | --- | --- |
| Repositorio privado, solo squash, borrado de ramas al fusionar | GitHub | API de GitHub (4 nov) |
| CI: gitleaks por evento, Node (install, lint, typecheck, tests, build, e2e, auditoría) y Docker | `.github/workflows/ci.yml`, `.github/workflows/secrets-scan-weekly.yml` | El alcance nuevo de gitleaks se documenta en la sección 6. El run verde de referencia del CI anterior sigue siendo el [41491981235](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/41491981235) sobre `7dd078b` |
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

1. Las decisiones de Nacho de la sección 4 (token, 2FA, Dependabot, rama sobrante, PR antiguos).
2. Issue #24.
3. F1-14 (copias diarias) cuando exista el worker.
4. Perfil `lan-https`.

## 6. CI: escaneo de secretos (gitleaks)

Hasta este cambio, el job `secrets-scan` de `.github/workflows/ci.yml` hacía
`./gitleaks git --redact --no-banner -v .` con `fetch-depth: 0`. Ese checkout
trae el historial de todas las ramas, así que un PR sobre `main` heredaba
hallazgos ajenos a sus propios commits. El caso concreto es el falso positivo
`generic-api-key` en `docs/cierre/2026-11-09/REGISTRO.md:29`, commit `5cf4f6c`,
que vive en la rama `docs/cierre-documental-2026-11-09` (PR #52) y no está en
`main`. Eso dejaba en rojo el CI de PRs que no tocaban ese archivo
(Gitleaks) y, al fallar `secrets-scan` junto con la auditoría de `effect`,
impedía que lint, tests y build llegaran a ejecutarse.

El PR #55 dejó el escaneo de `pull_request` limitado al rango
`merge-base..head`, pero el de `push` a `main` seguía usando el comando por
defecto de gitleaks (equivalente a `git log --all`). Con `fetch-depth: 0`
eso recorre todas las ramas descargadas, no solo `main`. El push de `b490e57`
([run 45147803534](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/45147803534))
salió en rojo por el mismo falso positivo `5cf4f6c`, que no está en `main`.
Además, si el rango `merge-base..head` de un PR salía vacío, gitleaks
escaneaba 0 commits y el job pasaba en verde (CR55-1 / QA55-1). El disparo
`pull_request` estaba filtrado a `branches: [main]`, así que un PR apilado
cuya base no es `main` (por ejemplo el #57, basado en la rama del #50) no
lanzaba la CI.

Comportamiento actual:

- **`pull_request` (cualquier base, incluido un PR apilado):** el disparador
  es `pull_request` con `branches: ['**']` y
  `types: [opened, synchronize, reopened, edited]` (CR58-2). No se usa
  `pull_request_target`. Los permisos siguen en `contents: read`. Un evento
  `edited` solo corre los jobs si cambió la base del PR
  (`if: github.event.action != 'edited' || github.event.changes.base` en
  los tres jobs). Si solo cambian el título o el cuerpo, los jobs quedan
  en skipped, no en failed. En ese caso la concurrencia no cancela un run
  de CI ya en marcha (`cancel-in-progress` usa la misma condición). Un
  `push` a `main` no se ve afectado: `github.event.action` no es `edited`.
  Solo se escanean los commits del PR, desde el merge-base con la base real
  del PR (`github.event.pull_request.base.sha`) hasta el head
  (`gitleaks git --log-opts="-m <merge-base>..<head>"`). El `-m` (CR58-1)
  hace que gitleaks vea el diff de los commits de merge, incluidos los
  merges de `main` en la rama de un PR y una resolución que meta un
  secreto solo en el merge. Los SHA se pasan por `env:` (`BASE_SHA` y
  `HEAD_SHA`); no se interpola `${{ }}` en el script ni se usa el nombre
  de rama (`head_ref` u otro) en comandos. Antes de escanear se comprueba
  que base y head están en el checkout (si faltan, se hace `git fetch` por
  SHA y se falla si no aparecen) y se cuenta el rango con
  `git rev-list --count`. Si el recuento es 0, el job falla con un error
  explícito (CR55-1 / QA55-1): no basta con que el log diga que se
  escanearon commits.
- **`push` a `main`:** se escanea solo el historial alcanzable desde el SHA
  empujado (`github.sha`), con
  `gitleaks git --redact --no-banner -v --log-opts="-m ${PUSH_SHA}"` y
  `PUSH_SHA` pasado por `env:`. El `-m` cubre también los commits de merge
  de ese historial. No se recorren todas las refs. Así el falso positivo
  de una rama que no está en `main` no enrojece el push.
- **Escaneo de todas las ramas:** job aparte en
  `.github/workflows/secrets-scan-weekly.yml`, con cron los lunes a las 05:00
  UTC y `workflow_dispatch`. Hace `git fetch` de todos los refs y
  `gitleaks git --log-opts="-m --all"`. El `-m` es el único cambio de este
  workflow en la PR; el resto (cron, permisos, versión de gitleaks, ausencia
  de allowlist) se mantiene. No forma parte del CI de un PR: no lo
  bloquea ni comparte su grupo de concurrencia. Usa el mismo endurecimiento:
  `permissions: contents: read`, acciones fijadas por SHA, gitleaks 8.30.1
  con comprobación SHA256, y concurrencia propia.

No hay allowlist, `.gitleaksignore` ni exclusiones por nombre de rama. El
falso positivo no se silencia.

**Hasta que Product Manager cierre el PR #52 y su rama**
`docs/cierre-documental-2026-11-09` (SHA `0caa318`), el escaneo semanal de
todas las ramas se espera que reporte ese falso positivo conocido (`5cf4f6c`,
`generic-api-key` en `docs/cierre/2026-11-09/REGISTRO.md:29`). El escaneo de
un PR y el de un push a `main` no deben heredarlo, porque ese commit no está
en `main`. Un PR ya abierto cuya base no era `main` solo recogía este workflow en
su próximo `push` o `synchronize`. Con CR58-2, un cambio de base
(`edited` con `changes.base`) también relanza la CI; un cambio solo de
título o cuerpo no lo hace. No se empuja a esas ramas desde aquí.
