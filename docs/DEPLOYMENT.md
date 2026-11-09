# DEPLOYMENT — MY LIFE OS

Guía de instalación y operación local (v1, coste cero). Responsable: DevOps.

## Requisitos

- Docker Engine 24+ con el plugin `docker compose` (Docker Desktop en Windows/macOS).
- Git.
- Para desarrollar sin Docker: Node 22 LTS (`.nvmrc`) y pnpm (versión en `package.json` → `packageManager`).

## Arranque con Docker (recomendado)

```bash
git clone https://github.com/iarabaxgroup-dev/my-life-os.git
cd my-life-os
cp .env.example .env
# Cambia POSTGRES_PASSWORD por una propia (solo letras y números: va sin codificar
# dentro de DATABASE_URL). Por ejemplo: openssl rand -hex 24
docker compose up -d
```

Abre <http://127.0.0.1:3000>.

| Servicio | Qué es | Red | Puertos en el host |
|---|---|---|---|
| `db` | PostgreSQL 18 (alpine) | `backend` (interna, sin Internet) | ninguno |
| `web` | Next.js standalone, usuario sin privilegios (uid 1001) | `backend` + `frontend` | `127.0.0.1:${WEB_PORT:-3000}` |
| `worker` | Tareas programadas (perfil `worker`, se activa en F1-14) | `backend` | ninguno |

Volúmenes persistentes: `db-data` (base de datos) y `app-data` (archivos subidos y copias).

### Operaciones habituales

```bash
docker compose ps                 # estado y salud
docker compose logs -f web        # logs de la app
docker compose down               # detener (los datos se conservan)
docker compose up -d              # volver a arrancar
docker compose up -d --build      # reconstruir tras actualizar el código
```

> ⚠️ `docker compose down -v` **borra los volúmenes y todos los datos**. No lo uses salvo que quieras empezar de cero y tengas copia.

## Desarrollo sin Docker

```bash
pnpm install
cp .env.example .env
pnpm dev        # http://127.0.0.1:3000
```

La base de datos de desarrollo y de los tests de integración usa `embedded-postgres` 18 (D-018).

## Acceso desde la red local

Desactivado por defecto (D-015). Se habilitará con `LAN_ACCESS=true` y el perfil `lan-https` (Caddy con HTTPS local); se documentará aquí cuando esté implementado. No expongas la app a Internet.

## Copias de seguridad y restauración

Copias cifradas con [age](https://age-encryption.org) (D-027). Hace falta `age` instalado en el host.

**Preparar las claves (una vez):**

```bash
age-keygen -o mylifeos-backup.key   # clave PRIVADA: guárdala en Bitwarden y bórrala de esta máquina
age-keygen -y mylifeos-backup.key   # clave pública (age1...): ponla en BACKUP_AGE_PUBLIC_KEY del .env
```

**Hacer una copia:** `scripts/backup.sh` (conserva las 14 más recientes; `--keep N` para cambiarlo).
Crea `data/backups/AAAAMMDD-HHMMSS/` con `db.dump.age`, `uploads.tar.age` y `manifest.json`
(fecha, versión de esquema y sumas SHA-256). Nada se escribe en claro. Copia esa carpeta fuera
de esta máquina (disco externo o nube): si se pierde el disco, se pierden también las copias.

**Restaurar:** solo en una instancia limpia (sin usuarios), por ejemplo una instalación nueva:

```bash
docker compose up -d --wait
scripts/restore.sh data/backups/AAAAMMDD-HHMMSS -i /ruta/a/mylifeos-backup.key
```

Antes de tocar la base de datos verifica las sumas y descifra la copia (age detecta cualquier
alteración). Exige la clave privada y que escribas el nombre de la copia (reautenticación, D-025).
Si la instancia ya tiene usuarios, o la copia es de un esquema más nuevo que el código, se niega.
Al terminar, borra la clave privada de la máquina.
La copia descifrada nunca se escribe en disco y se rechazan archivos con rutas absolutas o `..`.
Ojo: `age` no firma; quien tenga la clave pública podría fabricar una copia, así que restaura solo
copias de un sitio de confianza.

El CI comprueba en cada PR: copia sin datos en claro, rechazo de copias alteradas, rechazo sobre una
instancia con datos y restauración completa (usuario y archivo) en una instancia nueva.

## CI

GitHub Actions (`.github/workflows/ci.yml`) en cada PR y push a `main`:

1. **gitleaks**: secretos en todo el historial (binario verificado por SHA-256).
2. **Node**: `pnpm install --frozen-lockfile`, `pnpm audit` (falla con altas), formato, lint, typecheck, tests, build y e2e con Playwright (Chromium).
3. **Docker Compose**: construye la imagen, arranca `db` y `web`, comprueba que la web solo escucha en `127.0.0.1`, que la BD no publica puertos, que la app corre como uid 1001 y que los datos sobreviven a `down`/`up`.

## Futuro servidor

Misma imagen. Cambiar `APP_URL`, poner HTTPS delante y usar secretos del servidor (nunca en Git). Requiere aprobación de Nacho antes de cualquier despliegue público.

## Primer arranque

**Primer arranque y registro del administrador (D-032).** Con la base de datos vacía, el servidor imprime al arrancar una sola línea:
`[MY LIFE OS] SETUP_TOKEN (primer registro, un solo uso; se regenera al reiniciar): <código>`.
Para verla: `docker compose logs web | grep SETUP_TOKEN`. Abre `/register` y pega el código en «Código de instalación». El código solo vive en memoria, sirve una sola vez y cambia cada vez que se reinicia el servidor. Cuando existe el primer usuario deja de generarse. **Regístrate antes de activar `LAN_ACCESS=true`**, y no compartas ni guardes ese log. Entra siempre por la URL exacta de `APP_URL`: `localhost` en lugar de `127.0.0.1` da 403 (comprobación de Origin).


El código es por proceso: con varias réplicas de `web`, cada una genera el suyo y solo vale en la réplica que lo imprimió. MY LIFE OS está pensado para una sola réplica.

**Sesión (F1-04, en curso).** Tras registrarse o entrar, el navegador recibe la cookie `mlos_session` (`HttpOnly`, `SameSite=Lax`, y `Secure` cuando `APP_URL` es `https://`). Entra siempre por esa URL: otro host da 403. La contraseña del alta se comprueba contra un corpus por prefijo (solo salen 5 caracteres hexadecimales de un SHA-1, nunca la contraseña). Hace falta salida a `api.pwnedpasswords.com` o la variable `PWNED_RANGE_URL` apuntando al host oficial; si no responde, el alta no se completa. El login se bloquea 15 minutos tras 5 intentos de la misma IP o del mismo correo ya normalizado, exista la cuenta o no. El registro se bloquea igual por IP.
