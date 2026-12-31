import { z } from "zod";

export const DESKTOP_BACKGROUND_FITS = ["cover", "contain"] as const;
export type DesktopBackgroundFit = (typeof DESKTOP_BACKGROUND_FITS)[number];

export const DESKTOP_BACKGROUND_POSITIONS = ["center", "top", "bottom", "left", "right"] as const;
export type DesktopBackgroundPosition = (typeof DESKTOP_BACKGROUND_POSITIONS)[number];

export interface DesktopBackgroundPresetDef {
  id: DesktopBackgroundPresetId;
  label: string;
  cssGradient: string;
}

export const DESKTOP_BACKGROUND_PRESET_IDS = [
  "aurora",
  "sunset",
  "midnight",
  "ocean",
  "forest",
  "sand",
] as const;
export type DesktopBackgroundPresetId = (typeof DESKTOP_BACKGROUND_PRESET_IDS)[number];

export const DESKTOP_BACKGROUND_PRESETS: readonly DesktopBackgroundPresetDef[] = [
  {
    id: "aurora",
    label: "Aurora",
    cssGradient: "linear-gradient(135deg, #1e1b4b 0%, #312e81 45%, #0f766e 100%)",
  },
  {
    id: "sunset",
    label: "Atardecer",
    cssGradient: "linear-gradient(135deg, #7c2d12 0%, #be123c 50%, #4c1d95 100%)",
  },
  {
    id: "midnight",
    label: "Medianoche",
    cssGradient: "linear-gradient(160deg, #020617 0%, #0f172a 55%, #1e293b 100%)",
  },
  {
    id: "ocean",
    label: "Océano",
    cssGradient: "linear-gradient(135deg, #0c4a6e 0%, #0369a1 50%, #155e75 100%)",
  },
  {
    id: "forest",
    label: "Bosque",
    cssGradient: "linear-gradient(135deg, #052e16 0%, #065f46 55%, #134e4a 100%)",
  },
  {
    id: "sand",
    label: "Arena",
    cssGradient: "linear-gradient(135deg, #f5f5f4 0%, #e7e5e4 55%, #d6d3d1 100%)",
  },
] as const;

export const MAX_BACKGROUND_DIM = 0.75;

const hexColorSchema = z
  .string({ error: "El color debe ser un valor hexadecimal #rrggbb" })
  .trim()
  .regex(/^#[0-9a-f]{6}$/i, "El color debe tener formato #rrggbb")
  .transform((v) => v.toLowerCase());

const dimSchema = z
  .number({ error: "El oscurecimiento debe ser un número entre 0 y 0,75" })
  .min(0, "El oscurecimiento mínimo es 0")
  .max(MAX_BACKGROUND_DIM, `El oscurecimiento máximo es ${MAX_BACKGROUND_DIM}`)
  .default(0);

export const desktopBackgroundSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("none"),
  }),
  z.strictObject({
    kind: z.literal("preset"),
    preset: z.enum(DESKTOP_BACKGROUND_PRESET_IDS, {
      error: "Preset de fondo no válido",
    }),
    dim: dimSchema,
  }),
  z.strictObject({
    kind: z.literal("solid"),
    color: hexColorSchema,
    dim: dimSchema,
  }),
  z.strictObject({
    kind: z.literal("gradient"),
    from: hexColorSchema,
    to: hexColorSchema,
    angle: z
      .number({ error: "El ángulo debe ser un entero entre 0 y 360" })
      .int("El ángulo debe ser un número entero")
      .min(0, "El ángulo mínimo es 0")
      .max(360, "El ángulo máximo es 360")
      .default(135),
    dim: dimSchema,
  }),
  z.strictObject({
    kind: z.literal("image"),
    fileId: z.uuid({ error: "Identificador de archivo no válido" }),
    fit: z.enum(DESKTOP_BACKGROUND_FITS).default("cover"),
    position: z.enum(DESKTOP_BACKGROUND_POSITIONS).default("center"),
    dim: z
      .number({ error: "El oscurecimiento debe ser un número entre 0 y 0,75" })
      .min(0, "El oscurecimiento mínimo es 0")
      .max(MAX_BACKGROUND_DIM, `El oscurecimiento máximo es ${MAX_BACKGROUND_DIM}`)
      .default(0.25),
  }),
]);

export type DesktopBackground = z.infer<typeof desktopBackgroundSchema>;

export const DEFAULT_DESKTOP_BACKGROUND: DesktopBackground = { kind: "none" };

/** Normaliza el JSON almacenado en BD (`{}` o valor parcial → `DesktopBackground` seguro). */
export function normalizeDesktopBackground(raw: unknown): DesktopBackground {
  if (!raw || typeof raw !== "object" || Object.keys(raw as object).length === 0) {
    return DEFAULT_DESKTOP_BACKGROUND;
  }
  const parsed = desktopBackgroundSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_DESKTOP_BACKGROUND;
}

/** D-039: una foto de fondo obliga a aplicar tinte Strong en las tarjetas/widgets encima. */
export function isPhotoBackground(bg: DesktopBackground): boolean {
  return bg.kind === "image";
}

export function desktopBackgroundDimOpacity(bg: DesktopBackground): number {
  if (bg.kind === "none") return 0;
  return Math.min(MAX_BACKGROUND_DIM, Math.max(0, bg.dim));
}

export function findPresetGradient(presetId: DesktopBackgroundPresetId): string {
  const found = DESKTOP_BACKGROUND_PRESETS.find((p) => p.id === presetId);
  return found ? found.cssGradient : DESKTOP_BACKGROUND_PRESETS[0]!.cssGradient;
}

export interface DesktopBackgroundCssStyle {
  backgroundColor?: string;
  backgroundImage?: string;
  backgroundSize?: string;
  backgroundPosition?: string;
  backgroundRepeat?: string;
}

/**
 * Construye estilos CSS seguros a partir de un `DesktopBackground` ya validado.
 * Las imágenes siempre se sirven por `/api/v1/files/:id` (con verificación de permisos, D-022).
 */
export function buildDesktopBackgroundStyle(bg: DesktopBackground): DesktopBackgroundCssStyle {
  switch (bg.kind) {
    case "none":
      return {};
    case "preset":
      return {
        backgroundImage: findPresetGradient(bg.preset),
      };
    case "solid":
      return {
        backgroundColor: bg.color,
      };
    case "gradient":
      return {
        backgroundImage: `linear-gradient(${bg.angle}deg, ${bg.from} 0%, ${bg.to} 100%)`,
      };
    case "image":
      return {
        backgroundImage: `url("/api/v1/files/${bg.fileId}")`,
        backgroundSize: bg.fit,
        backgroundPosition: bg.position,
        backgroundRepeat: "no-repeat",
      };
  }
}
