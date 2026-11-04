#!/usr/bin/env bash
# MY LIFE OS — restauración de una copia cifrada (F1-15, D-025, D-027).
#
# Uso: scripts/restore.sh <carpeta-de-copia> -i <archivo-de-identidad-age>
#
# Medidas de seguridad:
#   - Reautenticación (D-025): hace falta la clave PRIVADA age (que no vive en esta
#     máquina, D-027) y escribir el nombre de la copia para confirmar.
#     En modo no interactivo (CI) la confirmación va en RESTORE_CONFIRM=<nombre>.
#   - Verifica las sumas SHA-256 del manifiesto y descifra una primera vez para
#     comprobarla (age detecta corrupción y truncado) ANTES de tocar la base de datos.
#   - Nunca escribe la copia descifrada en disco: se descifra en streaming.
#   - Rechaza archivos con rutas absolutas, con '..' o fuera de uploads/.
#   - Solo restaura en una instancia limpia: si ya hay usuarios, se niega.
#   - No restaura una copia con un esquema más nuevo que el código.
set -euo pipefail
umask 077

usage() { sed -n '2,14p' "$0"; exit 2; }
SRC="" IDENTITY=""
while [ $# -gt 0 ]; do
  case "$1" in
    # TODO(#24): «-i» sin valor da un error poco claro; validar el argumento.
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
# Lee solo las variables necesarias de .env, sin ejecutarlo como shell.
envget() {
  [ -n "${!1:-}" ] && return 0
  [ -f .env ] || return 0
  local v
  v="$(grep -E "^[[:space:]]*$1=" .env | tail -1 | cut -d= -f2- | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/")"
  [ -n "$v" ] && printf -v "$1" '%s' "$v" && export "${1?}"
  return 0
}
for k in POSTGRES_USER POSTGRES_DB; do envget "$k"; done
command -v age >/dev/null || { echo "Falta 'age' en el host" >&2; exit 2; }
DB_USER="${POSTGRES_USER:-mylifeos}"
DB_NAME="${POSTGRES_DB:-mylifeos}"
dc() { docker compose "$@"; }
psqlq() { dc exec -T db psql -U "$DB_USER" -d "$1" -v ON_ERROR_STOP=1 -tAc "$2"; }

# 1. Copia privada de los archivos CIFRADOS (nunca en claro) para que no puedan
#    cambiar entre la comprobación de sumas y los descifrados posteriores.
[ -f "$SRC/manifest.json" ] || { echo "Falta manifest.json en $SRC" >&2; exit 1; }
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
for f in manifest.json db.dump.age uploads.tar.age; do
  [ -f "$SRC/$f" ] && cp "$SRC/$f" "$WORK/"
done
SRC="$WORK"
MAN="$SRC/manifest.json"
field() { sed -n "s/.*\"$1\": *\"\([^\"]*\)\".*/\1/p" "$MAN" | head -1; }
filesum() { sed -n "s/.*\"$1\": *{ *\"sha256\": *\"\([0-9a-f]\{64\}\)\".*/\1/p" "$MAN"; }
# TODO(#24): rechazar con un mensaje claro un manifiesto sin schemaVersion.
# TODO(#24): valorar firmar el manifiesto (age no autentica el origen de la copia).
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

# 3. Verificar descifrando (sin escribir nada en claro) y revisar las rutas del tar
dec() { age -d -i "$IDENTITY" "$SRC/$1"; }
dec db.dump.age > /dev/null
BAD="$(dec uploads.tar.age | tar -tf - | grep -Ev '^uploads(/|$)' | head -1 || true)"
BAD2="$(dec uploads.tar.age | tar -tf - | grep -E '(^|/)\.\.(/|$)' | head -1 || true)"
# Solo archivos normales y carpetas: nada de enlaces simbólicos, enlaces duros ni dispositivos.
BAD3="$(dec uploads.tar.age | tar -tvf - | grep -Ev '^[-d]' | head -1 || true)"
if [ -n "$BAD" ] || [ -n "$BAD2" ] || [ -n "$BAD3" ]; then
  echo "La copia contiene rutas no permitidas (${BAD:-${BAD2:-$BAD3}}). No se ha tocado nada." >&2; exit 1
fi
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
dec db.dump.age | dc exec -T db pg_restore -U "$DB_USER" -d "$DB_NAME" --no-owner --exit-on-error
dec uploads.tar.age | dc run --rm --no-deps -T web sh -c 'rm -rf /app/data/uploads && tar -C /app/data -xf -' 
dc up -d --wait web
echo "Restauración completada: $(psqlq "$DB_NAME" 'SELECT count(*) FROM "User"') usuario(s)."
