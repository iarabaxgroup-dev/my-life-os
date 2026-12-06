import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import {
  ACCENT_COOKIE,
  APPEARANCE_STYLE_COOKIE,
  REDUCED_TRANSPARENCY_COOKIE,
  THEME_COOKIE,
  parseAppearance,
  parseReducedTransparency,
} from "@/ui/appearance";
import { Card } from "@/ui/components";
import { Showcase } from "./showcase";

export const dynamic = "force-dynamic";

/** Catálogo del design system. Solo en desarrollo/tests: en producción devuelve 404. */
export default async function DesignSystemPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const jar = await cookies();
  const a = parseAppearance(
    jar.get(THEME_COOKIE)?.value,
    jar.get(ACCENT_COOKIE)?.value,
    jar.get(APPEARANCE_STYLE_COOKIE)?.value,
  );
  const reducedTransparency = parseReducedTransparency(jar.get(REDUCED_TRANSPARENCY_COOKIE)?.value);
  // `dev-wallpaper`: fondo rico solo de catálogo, para que el cristal se aprecie (F1-17).
  return (
    <div className="dev-wallpaper">
      <main className="mx-auto flex max-w-3xl flex-col gap-6 p-8">
        <h1 className="glass-surface glass-strong glass-bar w-fit px-6 py-3 text-3xl font-bold">
          Design system
        </h1>
        <Card>
          <Showcase
            theme={a.theme}
            accent={a.accent}
            appearanceStyle={a.appearanceStyle}
            reducedTransparency={reducedTransparency}
          />
        </Card>
      </main>
    </div>
  );
}
