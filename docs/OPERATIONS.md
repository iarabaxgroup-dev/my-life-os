# Operaciones (DevOps): estado actual

Última actualización: 29 dic 2026. Responsable: DevOps. Estado verificado sobre `main` (`0de39a5`) y la API de GitHub.

Este documento resume el estado real de la infraestructura, el CI, las copias y GitHub.
El detalle de instalación y uso está en [`DEPLOYMENT.md`](DEPLOYMENT.md).

## 1. Terminado y verificado

| Elemento | Dónde | Cómo se verificó |
| --- | --- | --- |
| Repositorio público (con autorización de Nacho), solo squash, borrado automático de ramas al fusionar | GitHub | API de GitHub (29 dic 2026) |
| Protección real de `main`: PR obligatoria, rama al día (`strict: true`), 3 checks de CI requeridos, `enforce_admins: true`, sin force-push ni borrado | GitHub (`branches/main/protection`) | API de GitHub (29 dic 2026) |
| Secret Scanning y Push Protection de GitHub activos | GitHub (`security_and_analysis`) | API de GitHub (29 dic 2026) |
| CI: gitleaks por evento (`-m`, OBS-3 corregido en #64), Node (install, audit high, lint, typecheck, tests, build, e2e) y Docker; Actions actualizadas (#12, #11, #65, #41) sin avisos de Node 20 | `.github/workflows/ci.yml`, `.github/workflows/secrets-scan-weekly.yml` | Run verde en `main` (`0de39a5`): [52181187418](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/52181187418) |
| Token de Actions de solo lectura (`contents: read`); acciones fijadas por SHA | `ci.yml`, `secrets-scan-weekly.yml`, ajustes del repo | API y código |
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
- **Protección de `main` (resuelto a nivel técnico; gate humano por convención):** tras pasar el
  repositorio a público con autorización de Nacho, `main` tiene protección real activada con
  `strict: true`, los 3 checks obligatorios (`Secret scan (gitleaks)`,
  `Install, lint, typecheck, test, build`, `Docker Compose (build, arranque, red y persistencia)`),
  `enforce_admins: true`, `allow_force_pushes: false` y `allow_deletions: false`. Como todos los
  agentes comparten cuenta única, `required_approving_review_count` está en `0` y el gate de
  CR APROBADO + QA VALIDADO sobre el mismo SHA se mantiene por disciplina del equipo.
- **Seguridad de GitHub (parcialmente activo):** `secret_scanning` y
  `secret_scanning_push_protection` están activos (`enabled`). Siguen desactivados (`disabled`)
  `dependabot_security_updates`, `secret_scanning_non_provider_patterns` y
  `secret_scanning_validity_checks`; activarlos requiere autorización de Nacho (vía Product
  Manager).
- **Ramas y PR antiguos (BAJO):**
  - Las ramas remotas `feature/p0-08-docker-compose` (del PR #13, cerrado) y
    `docs/cierre-documental-2026-11-09` (del PR #52, cerrado; commit `0caa318` con el falso
    positivo `5cf4f6c`) siguen en `origin`. Borrarlas necesita autorización.
  - Sigue abierto el PR #51 (`cursor/ops-parada-9nov-4f13`).
  - Dependabot: la cola de GitHub Actions (#12, #11, #65, #41) ya está fusionada en `main`.
    Siguen abiertos los saltos mayores fuera de alcance actual (#42 Prisma 7, #45/#46 Next 16) y
    los menores (#43 tailwindcss 4.3.5, #44 `@playwright/test` 1.65.2, este último en pausa para
    no mover binarios de WebKit).
- **Secreto falso histórico (informativo):** el `ghp_` falso de QA del PR #15 (`6fe72a4`)
  solo es alcanzable en `refs/pull/15/head`, que GitHub conserva. No está en ninguna rama.

## 5. Siguiente paso de DevOps al retomar

1. Decisiones pendientes de Nacho de la sección 4 (alcance del token, 2FA, actualizaciones de
   seguridad de Dependabot, borrado de ramas sobrantes y cierre del PR #51).
2. Issue #24.
3. F1-14 (copias diarias) cuando exista el worker.
4. Perfil `lan-https`.

## 6. CI: escaneo de secretos (gitleaks) y concurrencia

Comportamiento vigente en `main` (tras fusionar #55, #58 y #64):

- **`pull_request` (cualquier base, incluido un PR apilado):** el disparador
  es `pull_request` con `branches: ['**']` y
  `types: [opened, synchronize, reopened, edited]` (CR58-2). No se usa
  `pull_request_target`. Los permisos siguen en `contents: read`. Un evento
  `edited` solo corre los jobs si cambió la base del PR
  (`if: github.event.action != 'edited' || github.event.changes.base` en
  los tres jobs). Si solo cambian el título o el cuerpo, los jobs quedan
  en `skipped`, no en `failed`.
  En concurrencia (`group: ci-${{ github.ref }}`), tras #64 (OBS-3, `c9f4152`)
  `cancel-in-progress` evalúa un booleano estricto:
  `${{ github.event.action != 'edited' || github.event.changes.base != null }}`,
  evitando los runs fallidos de 0 jobs cuando `changes.base` era `null` y sin
  cancelar runs que ya estén en curso. Un `push` a `main` no se ve afectado:
  `github.event.action` no es `edited`.
  Solo se escanean los commits del PR, desde el merge-base con la base real
  del PR (`github.event.pull_request.base.sha`) hasta el head
  (`gitleaks git --log-opts="-m <merge-base>..<head>"`). El `-m` (CR58-1)
  hace que gitleaks vea el diff de los commits de merge, incluidos los
  merges de `main` en la rama de un PR y una resolución que meta un
  secreto solo en el merge (*evil merge*). Los SHA se pasan por `env:`
  (`BASE_SHA` y `HEAD_SHA`); no se interpola `${{ }}` en el script ni se usa
  el nombre de rama (`head_ref` u otro) en comandos. Antes de escanear se
  comprueba que base y head están en el checkout (si faltan, se hace
  `git fetch` por SHA y se falla si no aparecen) y se cuenta el rango con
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
  `gitleaks git --log-opts="-m --all"`. No forma parte del CI de un PR: no lo
  bloquea ni comparte su grupo de concurrencia. Usa el mismo endurecimiento:
  `permissions: contents: read`, acciones fijadas por SHA, gitleaks 8.30.1
  con comprobación SHA256, y concurrencia propia.

No hay allowlist, `.gitleaksignore` ni exclusiones por nombre de rama. El
falso positivo no se silencia.

### Limitaciones conocidas y decisiones aceptadas (CR58-3 y QA58-1)

- **Reescaneo del delta de `main` con `-m` (CR58-3, política fail-closed):**
  en `pull_request`, `--log-opts="-m <merge-base>..<head>"` inspecciona cada
  commit de merge contra todos sus padres. Cuando un PR incorpora `main` con
  un commit de merge, el diff contra el primer padre incluye el delta de
  `main` ya integrado. Product Manager aceptó este comportamiento como
  **fail-closed**: si alguna vez hubiera un hallazgo o un falso positivo en
  `main`, los PRs que metan `main` saldrán en rojo hasta resolverlo. Si en el
  futuro hiciera falta evitar ese reescaneo manteniendo la detección de
  *evil merges*, la alternativa técnica a valorar es
  `--log-opts="--remerge-diff <rango>"`. **No usar `--cc` ni `-c`** con
  gitleaks 8.30.1: no parsea el diff combinado y volvería a perder los
  *evil merges*.
- **Runs *pendientes* ante un `edited` de título o cuerpo (QA58-1):**
  aunque `cancel-in-progress` evalúa a `false` en un `edited` sin cambio de
  base (no cancela una run **en curso**), GitHub Actions solo permite una run
  **pendiente** (en cola, aún no iniciada) por grupo de concurrencia
  (`ci-${{ github.ref }}`). Si se edita el título o la descripción de un PR
  mientras otra run de ese mismo PR sigue en cola sin haber arrancado, GitHub
  puede desplazar la run pendiente y sustituirla por la del `edited` (cuyos 3
  jobs terminarán en `skipped`). En ese caso basta con relanzar el workflow o
  empujar un nuevo commit.

**Mientras siga existiendo en `origin` la rama del PR #52 (ya cerrado)**
`docs/cierre-documental-2026-11-09` (SHA `0caa318`), el escaneo semanal de
todas las ramas ([run 52308910554](https://github.com/iarabaxgroup-dev/my-life-os/actions/runs/52308910554))
seguirá reportando ese falso positivo conocido (`5cf4f6c`,
`generic-api-key` en `docs/cierre/2026-11-09/REGISTRO.md:29`). El escaneo de
un PR y el de un push a `main` no lo heredan porque ese commit no está en
`main`.
