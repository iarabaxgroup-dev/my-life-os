import { z } from "zod";
import { ValidationError } from "@/core/errors";
import { hasNoControlChars, isCleanDisplayText } from "@/core/validation/text";
import { accentSchema } from "@/ui/appearance";

export const WIDGET_SIZES = ["S", "M", "L", "XL"] as const;
export type WidgetSize = (typeof WIDGET_SIZES)[number];

export const WIDGET_BREAKPOINTS = ["lg", "md", "sm"] as const;
export type WidgetBreakpoint = (typeof WIDGET_BREAKPOINTS)[number];

export const WIDGET_CATEGORIES = [
  "core",
  "organization",
  "finance",
  "knowledge",
  "food",
  "identity",
] as const;
export type WidgetCategory = (typeof WIDGET_CATEGORIES)[number];

export const WIDGET_APPEARANCE_VARIANTS = ["default", "subtle", "strong", "solid"] as const;
export type WidgetAppearanceVariant = (typeof WIDGET_APPEARANCE_VARIANTS)[number];

export interface WidgetDimensions {
  readonly w: number;
  readonly h: number;
  readonly minW: number;
  readonly maxW: number;
  readonly minH: number;
  readonly maxH: number;
}

export type BreakpointSizeMap = Readonly<Record<WidgetSize, WidgetDimensions>>;
export type ResponsiveWidgetSizes = Readonly<Record<WidgetBreakpoint, BreakpointSizeMap>>;

export const widgetSizeSchema = z.enum(WIDGET_SIZES, {
  error: "Tamaño de widget no válido (usa S, M, L o XL)",
});

export const widgetAppearanceSchema = z.strictObject({
  variant: z.enum(WIDGET_APPEARANCE_VARIANTS).default("default"),
  accent: accentSchema.nullable().optional(),
  showHeader: z.boolean().default(true),
});

export interface WidgetAppearance {
  variant: WidgetAppearanceVariant;
  accent?: z.infer<typeof accentSchema> | null;
  showHeader: boolean;
}

export const DEFAULT_WIDGET_APPEARANCE: Readonly<WidgetAppearance> = {
  variant: "default",
  accent: null,
  showHeader: true,
};

export interface WidgetDefinition<TConfig = Record<string, unknown>> {
  readonly type: string;
  readonly name: string;
  readonly description: string;
  readonly category: WidgetCategory;
  readonly icon: string;
  readonly allowDuplicate: boolean;
  readonly defaultSize: WidgetSize;
  readonly allowedSizes: readonly WidgetSize[];
  readonly sizes: ResponsiveWidgetSizes;
  readonly configSchema: z.ZodType<TConfig>;
  readonly defaultConfig: TConfig;
}

/** Columnas máximas de ARCHITECTURE.md §7 por breakpoint. */
export function maxColsForBreakpoint(bp: WidgetBreakpoint): number {
  switch (bp) {
    case "lg":
      return 12;
    case "md":
      return 8;
    case "sm":
      return 4;
  }
}

/** Escala estándar S/M/L/XL coherente con 12/8/4 columnas. */
const STANDARD_SIZES: ResponsiveWidgetSizes = {
  lg: {
    S: { w: 3, h: 2, minW: 2, maxW: 6, minH: 2, maxH: 4 },
    M: { w: 4, h: 3, minW: 3, maxW: 8, minH: 2, maxH: 6 },
    L: { w: 6, h: 4, minW: 4, maxW: 12, minH: 3, maxH: 8 },
    XL: { w: 12, h: 4, minW: 6, maxW: 12, minH: 3, maxH: 8 },
  },
  md: {
    S: { w: 4, h: 2, minW: 2, maxW: 8, minH: 2, maxH: 4 },
    M: { w: 4, h: 3, minW: 2, maxW: 8, minH: 2, maxH: 6 },
    L: { w: 8, h: 4, minW: 4, maxW: 8, minH: 3, maxH: 8 },
    XL: { w: 8, h: 5, minW: 4, maxW: 8, minH: 3, maxH: 8 },
  },
  sm: {
    S: { w: 2, h: 2, minW: 2, maxW: 4, minH: 2, maxH: 4 },
    M: { w: 4, h: 2, minW: 2, maxW: 4, minH: 2, maxH: 6 },
    L: { w: 4, h: 3, minW: 2, maxW: 4, minH: 2, maxH: 8 },
    XL: { w: 4, h: 4, minW: 4, maxW: 4, minH: 3, maxH: 8 },
  },
};

export function isValidTimeZone(value: string): boolean {
  if (!value || value.length > 64 || !hasNoControlChars(value)) return false;
  try {
    new Intl.DateTimeFormat("es-ES", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const clockConfigSchema = z.strictObject({
  format24h: z.boolean().default(true),
  showSeconds: z.boolean().default(false),
  showDate: z.boolean().default(true),
  timezone: z
    .string()
    .trim()
    .min(1, "La zona horaria es obligatoria")
    .max(64, "La zona horaria no puede superar 64 caracteres")
    .refine(isValidTimeZone, "Zona horaria IANA no válida")
    .default("Europe/Madrid"),
});

const quickNotesConfigSchema = z.strictObject({
  title: z
    .string()
    .trim()
    .min(1, "El título no puede estar vacío")
    .max(60, "El título no puede superar 60 caracteres")
    .refine(isCleanDisplayText, "El título contiene caracteres no permitidos")
    .default("Notas rápidas"),
  placeholder: z
    .string()
    .trim()
    .max(120, "El texto de ayuda no puede superar 120 caracteres")
    .refine(isCleanDisplayText, "El texto de ayuda contiene caracteres no permitidos")
    .default("Escribe una nota rápida…"),
});

export function isSafeLauncherHref(value: string): boolean {
  if (!hasNoControlChars(value) || value.includes("\\")) return false;
  if (value.startsWith("/")) {
    return !value.startsWith("//");
  }
  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

const safeLauncherHrefSchema = z
  .string()
  .trim()
  .min(1, "La dirección es obligatoria")
  .max(512, "La dirección es demasiado larga")
  .refine(isSafeLauncherHref, "Solo se permiten rutas internas o enlaces http(s) válidos");

const quickLauncherItemSchema = z.strictObject({
  label: z
    .string()
    .trim()
    .min(1, "La etiqueta es obligatoria")
    .max(40, "La etiqueta no puede superar 40 caracteres")
    .refine(isCleanDisplayText, "La etiqueta contiene caracteres no permitidos"),
  href: safeLauncherHrefSchema,
});

const quickLauncherConfigSchema = z.strictObject({
  columns: z.number().int().min(1).max(4).default(2),
  items: z.array(quickLauncherItemSchema).max(12).default([]),
});

/** Widgets base sin módulo externo (F2-11) que validan el registro en F2-03. */
const BUILTIN_WIDGETS: readonly WidgetDefinition<unknown>[] = [
  {
    type: "clock",
    name: "Reloj y fecha",
    description: "Muestra la hora local y la fecha actual según tu zona horaria.",
    category: "core",
    icon: "clock",
    allowDuplicate: true,
    defaultSize: "S",
    allowedSizes: ["S", "M"],
    sizes: STANDARD_SIZES,
    configSchema: clockConfigSchema,
    defaultConfig: {
      format24h: true,
      showSeconds: false,
      showDate: true,
      timezone: "Europe/Madrid",
    },
  },
  {
    type: "quick-notes",
    name: "Notas rápidas",
    description: "Espacio inmediato para apuntes breves y borradores.",
    category: "core",
    icon: "sticky-note",
    allowDuplicate: true,
    defaultSize: "M",
    allowedSizes: ["S", "M", "L", "XL"],
    sizes: STANDARD_SIZES,
    configSchema: quickNotesConfigSchema,
    defaultConfig: { title: "Notas rápidas", placeholder: "Escribe una nota rápida…" },
  },
  {
    type: "quick-launcher",
    name: "Accesos rápidos",
    description: "Lanzador configurable de enlaces internos y externos seguros.",
    category: "core",
    icon: "grid",
    allowDuplicate: true,
    defaultSize: "M",
    allowedSizes: ["S", "M", "L"],
    sizes: STANDARD_SIZES,
    configSchema: quickLauncherConfigSchema,
    defaultConfig: { columns: 2, items: [] },
  },
];

const REGISTRY_MAP = new Map<string, WidgetDefinition<unknown>>(
  BUILTIN_WIDGETS.map((def) => [def.type, def]),
);

export function listWidgetDefinitions(): readonly WidgetDefinition<unknown>[] {
  return BUILTIN_WIDGETS;
}

export function getWidgetDefinition(type: string): WidgetDefinition<unknown> | undefined {
  return REGISTRY_MAP.get(type);
}

/** Devuelve la definición o lanza ValidationError (400) si el tipo no existe. */
export function assertWidgetDefinition(type: unknown): WidgetDefinition<unknown> {
  if (typeof type !== "string" || type.trim().length === 0) {
    throw new ValidationError("Tipo de widget no válido", {
      details: [
        { path: ["type"], code: "invalid_type", message: "El tipo de widget es obligatorio" },
      ],
    });
  }
  const def = REGISTRY_MAP.get(type);
  if (!def) {
    throw new ValidationError(`Tipo de widget desconocido: ${type}`, {
      details: [{ path: ["type"], code: "custom", message: "Tipo de widget desconocido" }],
    });
  }
  return def;
}

/** Valida `config` con el esquema Zod estricto del widget; tipo desconocido o config inválida → 400. */
export function validateWidgetConfig(type: unknown, config: unknown): Record<string, unknown> {
  const def = assertWidgetDefinition(type);
  const parsed = def.configSchema.safeParse(config);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Configuración de widget no válida");
  }
  return parsed.data as Record<string, unknown>;
}

/** Devuelve una copia aislada de la configuración por defecto para restaurar un widget. */
export function getDefaultWidgetConfig(type: unknown): Record<string, unknown> {
  const def = assertWidgetDefinition(type);
  return structuredClone(def.defaultConfig) as Record<string, unknown>;
}

export function resolveWidgetDimensions(
  type: unknown,
  size: WidgetSize,
  breakpoint: WidgetBreakpoint,
): WidgetDimensions {
  const def = assertWidgetDefinition(type);
  if (!def.allowedSizes.includes(size)) {
    throw new ValidationError(`El tamaño ${size} no está permitido para el widget ${def.type}`, {
      details: [
        {
          path: ["size"],
          code: "custom",
          message: `Tamaños permitidos: ${def.allowedSizes.join(", ")}`,
        },
      ],
    });
  }
  let bySize: BreakpointSizeMap;
  switch (breakpoint) {
    case "lg":
      bySize = def.sizes.lg;
      break;
    case "md":
      bySize = def.sizes.md;
      break;
    case "sm":
      bySize = def.sizes.sm;
      break;
    default:
      throw new ValidationError("Breakpoint no válido (usa lg, md o sm)", {
        details: [{ path: ["breakpoint"], code: "custom", message: "Breakpoint no válido" }],
      });
  }
  switch (size) {
    case "S":
      return bySize.S;
    case "M":
      return bySize.M;
    case "L":
      return bySize.L;
    case "XL":
      return bySize.XL;
  }
}

const widgetInstanceEnvelopeSchema = z.strictObject({
  type: z.string().min(1, "El tipo de widget es obligatorio").max(64),
  size: widgetSizeSchema.optional(),
  config: z.unknown().optional(),
  hidden: z.boolean().optional(),
  appearance: widgetAppearanceSchema.partial().optional(),
});

export interface ValidatedWidgetInstance {
  type: string;
  size: WidgetSize;
  config: Record<string, unknown>;
  hidden: boolean;
  appearance: WidgetAppearance;
}

/**
 * Valida una instancia completa de widget (tipo, tamaño permitido, config Zod estricta,
 * visibilidad y apariencia). Cualquier error lanza ValidationError (400).
 */
export function validateWidgetInstanceInput(input: unknown): ValidatedWidgetInstance {
  const env = widgetInstanceEnvelopeSchema.safeParse(input);
  if (!env.success) {
    throw ValidationError.fromZod(env.error.issues, "Instancia de widget no válida");
  }
  const def = assertWidgetDefinition(env.data.type);
  const size = env.data.size ?? def.defaultSize;
  if (!def.allowedSizes.includes(size)) {
    throw new ValidationError(`El tamaño ${size} no está permitido para el widget ${def.type}`, {
      details: [
        {
          path: ["size"],
          code: "custom",
          message: `Tamaños permitidos: ${def.allowedSizes.join(", ")}`,
        },
      ],
    });
  }

  const config =
    env.data.config === undefined
      ? getDefaultWidgetConfig(def.type)
      : validateWidgetConfig(def.type, env.data.config);

  const appearanceParsed = widgetAppearanceSchema.safeParse({
    ...DEFAULT_WIDGET_APPEARANCE,
    ...(env.data.appearance ?? {}),
  });
  if (!appearanceParsed.success) {
    throw ValidationError.fromZod(appearanceParsed.error.issues, "Apariencia de widget no válida");
  }

  return {
    type: def.type,
    size,
    config,
    hidden: env.data.hidden ?? false,
    appearance: appearanceParsed.data,
  };
}
