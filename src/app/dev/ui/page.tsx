import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { ACCENT_COOKIE, THEME_COOKIE, parseAppearance } from "@/ui/appearance";
import { Card } from "@/ui/components";
import { Showcase } from "./showcase";

export const dynamic = "force-dynamic";

/** Catálogo del design system. Solo en desarrollo/tests: en producción devuelve 404. */
export default async function DesignSystemPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const jar = await cookies();
  const a = parseAppearance(jar.get(THEME_COOKIE)?.value, jar.get(ACCENT_COOKIE)?.value);
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-8">
      <h1 className="text-3xl font-bold">Design system</h1>
      <Card>
        <Showcase theme={a.theme} accent={a.accent} />
      </Card>
    </main>
  );
}
