// Solo servidor. Lista local de contraseñas comunes (D-033). Sin red y sin Have I Been Pwned.

/**
 * Contraseñas que aparecen una y otra vez en filtraciones públicas.
 * La longitud mínima del registro (12) ya descarta muchas; esta lista cubre las
 * que aun así llegan a 12 caracteres, más variantes en español.
 */
const COMMON = [
  "123456789012",
  "123456789123",
  "123456789abc",
  "12345678abcd",
  "123qweasdzxc",
  "1q2w3e4r5t6y",
  "1qaz2wsx3edc",
  "aa1234567890",
  "abc123456789",
  "abcd12345678",
  "administrator",
  "administrador",
  "baseball1234",
  "changeme1234",
  "contrasena123",
  "contraseña123",
  "contraseña1234",
  "football1234",
  "iloveyou1234",
  "letmein12345",
  "master123456",
  "monkey123456",
  "p4ssw0rd1234",
  "passw0rd1234",
  "password1234",
  "password12345",
  "password123456",
  "qwerty123456",
  "qwerty1234567",
  "qwertyuiop12",
  "qwertyuiop123",
  "sunshine1234",
  "trustno11234",
  "welcome12345",
  "zaq12wsxcde3",
] as const;

const COMMON_SET = new Set<string>(COMMON);

/** Comparación por la forma normalizada (minúsculas, sin espacios extremos). */
export function isCommonPassword(password: string): boolean {
  const normalized = password.normalize("NFKC").trim().toLowerCase();
  return COMMON_SET.has(normalized);
}
