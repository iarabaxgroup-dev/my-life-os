#!/usr/bin/env bash
# MY LIFE OS — copia de seguridad cifrada (F1-15, D-027).
#
# Hace un pg_dump -Fc de la BD y un tar de data/uploads desde los contenedores de
# Docker Compose, y los cifra con age para la clave PÚBLICA de BACKUP_AGE_PUBLIC_KEY.
# Nada sale en claro al disco. Resultado en $BACKUP_DIR/AAAAMMDD-HHMMSS/:
#   db.dump.age        volcado de PostgreSQL cifrado
#   uploads.tar.age    archivos subidos cifrados
#   manifest.json      fecha, versión de esquema y sumas SHA-256 (sin datos personales)
# age detecta corrupción y truncado al descifrar. No autentica el origen: quien tenga la
# clave pública puede fabricar una copia válida (por eso las copias se guardan en sitio fiable).
#
# Uso: scripts/backup.sh [--keep N]       (N = copias a conservar, por defecto 14)
# Requisitos en el host: docker compose, age, sha256sum. Ver docs/DEPLOYMENT.md.
set -euo pipefail
umask 077

KEEP=14
# TODO(#24): «--keep 08» se interpreta mal (ceros a la izquierda); normalizar el número.
while [ $# -gt 0 ]; do
  case "$1" in
    --keep) KEEP="${2:?--keep necesita un número}"; shift 2 ;;
    -h|--help) sed -n '2,14p' "$0"; exit 0 ;;
    *) echo "Opción desconocida: $1" >&2; exit 2 ;;
  esac
done
case "$KEEP" in ''|*[!0-9]*) echo "--keep debe ser un número" >&2; exit 2 ;; esac
[ "$KEEP" -ge 1 ] || { echo "--keep debe ser al menos 1" >&2; exit 2; }

cd "$(dirname "$0")/.."
# Lee solo las variables necesarias de .env, sin ejecutarlo como shell.
envget() {
  [ -n "${!1:-}" ] && return 0
  [ -f .env ] || return 0
  local v
  v="$(grep -E "^[[:space:]]*$1=" .env | tail -1 | cut -d= -f2- | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/")"
  [ -n "$v" ] && printf -v "$1" '%s' "$v" && export "${1?}"
  return 0
}
for k in BACKUP_AGE_PUBLIC_KEY POSTGRES_USER POSTGRES_DB BACKUP_DIR; do envget "$k"; done

: "${BACKUP_AGE_PUBLIC_KEY:?Define BACKUP_AGE_PUBLIC_KEY (clave pública age, age1...) en .env}"
case "$BACKUP_AGE_PUBLIC_KEY" in age1*) ;; *) echo "BACKUP_AGE_PUBLIC_KEY no parece una clave pública age (age1...)" >&2; exit 2 ;; esac
command -v age >/dev/null || { echo "Falta 'age' en el host (https://age-encryption.org)" >&2; exit 2; }

DB_USER="${POSTGRES_USER:-mylifeos}"
DB_NAME="${POSTGRES_DB:-mylifeos}"
BACKUP_DIR="${BACKUP_DIR:-./data/backups}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
OUT="$BACKUP_DIR/$STAMP"
TMP="$OUT.partial"
mkdir -p "$BACKUP_DIR"
# mkdir sin -p: si ya existe (dos copias en el mismo segundo) se aborta en vez de mezclarlas.
if [ -e "$OUT" ] || ! mkdir "$TMP" 2>/dev/null; then
  echo "Ya existe una copia $STAMP (o se está creando). Espera un segundo y repite." >&2; exit 1
fi
trap 'rm -rf "$TMP"' EXIT

dc() { docker compose "$@"; }

SCHEMA_VERSION="$(dc exec -T db psql -U "$DB_USER" -d "$DB_NAME" -tAc \
  "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name DESC LIMIT 1")"
[ -n "$SCHEMA_VERSION" ] || { echo "No hay migraciones aplicadas; nada que copiar" >&2; exit 1; }

echo "Volcando la base de datos…"
dc exec -T db pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc --no-owner \
  | age -r "$BACKUP_AGE_PUBLIC_KEY" -o "$TMP/db.dump.age"

echo "Empaquetando archivos subidos…"
dc exec -T web sh -c 'mkdir -p /app/data/uploads && tar -C /app/data -cf - uploads' \
  | age -r "$BACKUP_AGE_PUBLIC_KEY" -o "$TMP/uploads.tar.age"

sum() { sha256sum "$1" | cut -d' ' -f1; }
cat > "$TMP/manifest.json" <<JSON
{
  "format": 1,
  "createdAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "schemaVersion": "$SCHEMA_VERSION",
  "files": {
    "db.dump.age": { "sha256": "$(sum "$TMP/db.dump.age")" },
    "uploads.tar.age": { "sha256": "$(sum "$TMP/uploads.tar.age")" }
  }
}
JSON
if [ -e "$OUT" ]; then echo "Ya existe $OUT; la copia queda en $TMP." >&2; exit 1; fi
mv "$TMP" "$OUT"
trap - EXIT
echo "Copia creada: $OUT"

# Retención: conserva las $KEEP más recientes (solo carpetas con formato de fecha).
mapfile -t OLD < <(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -regextype posix-extended \
  -regex '.*/[0-9]{8}-[0-9]{6}' | sort -r | tail -n +"$((KEEP + 1))")
for d in "${OLD[@]}"; do rm -rf -- "$d"; echo "Retención: borrada $d"; done
