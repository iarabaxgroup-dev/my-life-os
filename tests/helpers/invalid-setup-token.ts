/**
 * Token inválido, distinto de `real` para cualquier cadena.
 *
 * Sustituye el último carácter: «A» pasa a «B» y cualquier otro (o la cadena vacía)
 * pasa a «A». Así no se repite el fallo T-1 (issue #32), donde
 * `slice(0, -1) + "A"` devolvía el token real si este ya acababa en «A».
 * Si `real` no está vacío, el candidato conserva la longitud.
 */
export function invalidSetupTokenCandidate(real: string): string {
  const last = real.at(-1);
  return real.slice(0, -1) + (last === "A" ? "B" : "A");
}
