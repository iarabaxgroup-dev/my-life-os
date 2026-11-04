# Operaciones (DevOps): estado actual

Última actualización: 4 nov 2026, sobre `main` en `7dd078b`. Responsable: DevOps.

Este documento resume el estado real de la infraestructura, el CI, las copias y GitHub.
El detalle de instalación y uso está en [`DEPLOYMENT.md`](DEPLOYMENT.md).

## 1. Terminado y verificado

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

1. Las decisiones de Nacho de la sección 4 (token, 2FA, Dependabot, rama sobrante, PR antiguos).
2. Issue #24.
3. F1-14 (copias diarias) cuando exista el worker.
4. Perfil `lan-https`.
