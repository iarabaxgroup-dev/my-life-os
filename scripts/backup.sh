#!/usr/bin/env bash
# MY LIFE OS — copia de seguridad cifrada (F1-15, D-027).
#
# Hace un pg_dump -Fc de la BD y un tar de data/uploads desde los contenedores de
# Docker Compose, y los cifra con age para la clave PÚBLICA de BACKUP_AGE_PUBLIC_KEY.
# Nada sale en claro al disco. Resultado en $BACKUP_DIR/AAAAMMDD-HHMMSS/:
#   db.dump.age        volcado de PostgreSQL cifrado
#   uploads.tar.age    archivos subidos cifrados
#   manifest.json      fecha, versión de esquema y sumas SHA-256 (sin datos personales)
# age autentica el contenido: si un .age se altera o se trunca, el descifrado falla.
#
# Uso: scripts/backup.sh [--keep N]       (N = copias a conservar, por defecto 14)
# Requisitos en el host: docker compose, age, sha256sum. Ver docs/DEPLOYMENT.md.
set -euo pipefail
umask 077

KEEP=14
while [ $# -gt 0 ]; do
  case "$1" in
    --keep) KEEP="${2:?--keep necesita un número}"; shift 2 ;;
    -h|--help) sed -n '2,14p' "$0"; exit 0 ;;
    *) echo "Opción desconocida: $1" >&2; exit 2 ;;
  esac
done
case "$KEEP" in ''|*[!0-9]*) echo "--keep debe ser un número" >&2; exit 2 ;; esac

cd "$(dirname "$0")/.."
if [ -f .env ]; then set -a; . ./.env; set +a; fi

: "${BACKUP_AGE_PUBLIC_KEY:?Define BACKUP_AGE_PUBLIC_KEY (clave pública age, age1...) en .env}"
case "$BACKUP_AGE_PUBLIC_KEY" in age1*) ;; *) echo "BACKUP_AGE_PUBLIC_KEY no parece una clave pública age (age1...)" >&2; exit 2 ;; esac
command -v age >/dev/null || { echo "Falta 'age' en el host (https://age-encryption.org)" >&2; exit 2; }

DB_USER="${POSTGRES_USER:-mylifeos}"
DB_NAME="${POSTGRES_DB:-mylifeos}"
BACKUP_DIR="${BACKUP_DIR:-./data/backups}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
OUT="$BACKUP_DIR/$STAMP"
TMP="$OUT.partial"
mkdir -p "$TMP"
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
mv "$TMP" "$OUT"
trap - EXIT
echo "Copia creada: $OUT"

# Retención: conserva las $KEEP más recientes (solo carpetas con formato de fecha).
mapfile -t OLD < <(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -regextype posix-extended \
  -regex '.*/[0-9]{8}-[0-9]{6}' | sort -r | tail -n +"$((KEEP + 1))")
for d in "${OLD[@]}"; do rm -rf -- "$d"; echo "Retención: borrada $d"; done
