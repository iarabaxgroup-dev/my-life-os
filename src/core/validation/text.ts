// Refinamientos de texto compartidos para entradas de usuario (QA-28-1, QA-28-4).

/** Caracteres de control Unicode (C0, DEL, C1). PostgreSQL ni siquiera admite U+0000 en text. */
export const CONTROL_CHARS = /\p{Cc}/u;
/** Caracteres de formato invisibles (U+200B, U+202E bidi, U+FEFF…). */
export const FORMAT_CHARS = /\p{Cf}/u;
/** Al menos un carácter visible (letra, número, signo o símbolo). */
export const VISIBLE_CHAR = /[\p{L}\p{N}\p{P}\p{S}]/u;

export const hasNoControlChars = (s: string): boolean => !CONTROL_CHARS.test(s);
export const isCleanDisplayText = (s: string): boolean =>
  !CONTROL_CHARS.test(s) && !FORMAT_CHARS.test(s) && VISIBLE_CHAR.test(s);
