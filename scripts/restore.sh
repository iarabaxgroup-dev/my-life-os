#!/usr/bin/env bash
# MY LIFE OS — restauración de una copia cifrada (F1-15, D-025, D-027).
#
# Uso: scripts/restore.sh <carpeta-de-copia> -i <archivo-de-identidad-age>
#
# Medidas de seguridad:
#   - Reautenticación (D-025): hace falta la clave PRIVADA age (que no vive en esta
#     máquina, D-027) y escribir el nombre de la copia para confirmar.
#     En modo no interactivo (CI) la confirmación va en RESTORE_CONFIRM=<nombre>.
#   - Verifica las sumas SHA-256 del manifiesto y descifra (age detecta cualquier
#     alteración) ANTES de tocar la base de datos.
#   - Solo restaura en una instancia limpia: si ya hay usuarios, se niega.
#   - No restaura una copia con un esquema más nuevo que el código.
set -euo pipefail
umask 077

usage() { sed -n '2,14p' "$0"; exit 2; }
SRC="" IDENTITY=""
while [ $# -gt 0 ]; do
  case "$1" in
    -i) IDENTITY="${2:-}"; shift 2 ;;
    -h|--help) usage ;;
    -*) echo "Opción desconocida: $1" >&2; usage ;;
    *) SRC="$1"; shift ;;
  esac
done
[ -n "$SRC" ] && [ -n "$IDENTITY" ] || usage
[ -f "$IDENTITY" ] || { echo "No existe el archivo de identidad: $IDENTITY" >&2; exit 2; }
SRC="$(cd "$SRC" && pwd)"; IDENTITY="$(cd "$(dirname "$IDENTITY")" && pwd)/$(basename "$IDENTITY")"
NAME="$(basename "$SRC")"

cd "$(dirname "$0")/.."
if [ -f .env ]; then set -a; . ./.env; set +a; fi
command -v age >/dev/null || { echo "Falta 'age' en el host" >&2; exit 2; }
DB_USER="${POSTGRES_USER:-mylifeos}"
DB_NAME="${POSTGRES_DB:-mylifeos}"
dc() { docker compose "$@"; }
psqlq() { dc exec -T db psql -U "$DB_USER" -d "$1" -v ON_ERROR_STOP=1 -tAc "$2"; }

# 1. Manifiesto y sumas
MAN="$SRC/manifest.json"
[ -f "$MAN" ] || { echo "Falta manifest.json en $SRC" >&2; exit 1; }
field() { sed -n "s/.*\"$1\": *\"\([^\"]*\)\".*/\1/p" "$MAN" | head -1; }
filesum() { sed -n "s/.*\"$1\": *{ *\"sha256\": *\"\([0-9a-f]\{64\}\)\".*/\1/p" "$MAN"; }
SCHEMA_VERSION="$(field schemaVersion)"
for f in db.dump.age uploads.tar.age; do
  want="$(filesum "$f")"
  [ -n "$want" ] && [ -f "$SRC/$f" ] || { echo "Falta $f o su suma en el manifiesto" >&2; exit 1; }
  got="$(sha256sum "$SRC/$f" | cut -d' ' -f1)"
  [ "$got" = "$want" ] || { echo "Suma SHA-256 incorrecta en $f: la copia está dañada o alterada" >&2; exit 1; }
done
echo "Sumas SHA-256 correctas."

# 2. Compatibilidad de esquema
LATEST="$(find prisma/migrations -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort | tail -1)"
if [[ "$SCHEMA_VERSION" > "$LATEST" ]]; then
  echo "La copia ($SCHEMA_VERSION) es de un esquema más nuevo que este código ($LATEST). Actualiza primero." >&2; exit 1
fi

# 3. Descifrar a una carpeta temporal privada (verifica integridad)
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
age -d -i "$IDENTITY" -o "$WORK/db.dump" "$SRC/db.dump.age"
age -d -i "$IDENTITY" -o "$WORK/uploads.tar" "$SRC/uploads.tar.age"
echo "Copia descifrada y verificada."

# 4. Solo en instancia limpia
USERS="$(psqlq "$DB_NAME" "SELECT CASE WHEN to_regclass('public.\"User\"') IS NULL THEN 0 ELSE (SELECT count(*) FROM \"User\") END")"
if [ "$USERS" != "0" ]; then
  echo "La instancia ya tiene $USERS usuario(s). Por seguridad solo se restaura en una instancia limpia." >&2; exit 1
fi

# 5. Confirmación explícita
echo "Se va a restaurar la copia $NAME (esquema $SCHEMA_VERSION) en la base '$DB_NAME'."
if [ -n "${RESTORE_CONFIRM:-}" ]; then ANSWER="$RESTORE_CONFIRM"
elif [ -t 0 ]; then read -r -p "Escribe el nombre de la copia ($NAME) para continuar: " ANSWER
else ANSWER=""; fi
[ "$ANSWER" = "$NAME" ] || { echo "Confirmación incorrecta. No se ha tocado nada." >&2; exit 1; }

# 6. Restaurar
dc stop web worker >/dev/null 2>&1 || true
psqlq postgres "DROP DATABASE IF EXISTS \"$DB_NAME\" WITH (FORCE)" >/dev/null
psqlq postgres "CREATE DATABASE \"$DB_NAME\" OWNER \"$DB_USER\"" >/dev/null
dc exec -T db pg_restore -U "$DB_USER" -d "$DB_NAME" --no-owner --exit-on-error < "$WORK/db.dump"
dc run --rm --no-deps -T web sh -c 'rm -rf /app/data/uploads && tar -C /app/data -xf -' < "$WORK/uploads.tar"
dc up -d --wait web
echo "Restauración completada: $(psqlq "$DB_NAME" 'SELECT count(*) FROM "User"') usuario(s)."
