"use client";

import { useState } from "react";
import { Button, Dialog, Input, ThemeSwitcher, useToast } from "@/ui/components";
import type { AccentName, AppearanceStyle, ThemePreference } from "@/ui/tokens";

export function Showcase({
  theme,
  accent,
  appearanceStyle,
  reducedTransparency,
}: {
  theme: ThemePreference;
  accent: AccentName;
  appearanceStyle: AppearanceStyle;
  reducedTransparency: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  return (
    <div className="flex flex-col gap-6">
      <ThemeSwitcher
        theme={theme}
        accent={accent}
        appearanceStyle={appearanceStyle}
        reducedTransparency={reducedTransparency}
      />
      <div className="flex flex-wrap gap-2">
        <Button>Primario</Button>
        <Button variant="secondary">Secundario</Button>
        <Button variant="ghost">Fantasma</Button>
        <Button variant="danger">Eliminar</Button>
        <Button disabled>Desactivado</Button>
      </div>
      <Input label="Nombre" hint="Como quieres que te llamemos" placeholder="Nacho" />
      <Input label="Correo" type="email" error="Introduce un correo válido" defaultValue="x" />
      <div className="flex gap-2">
        <Button onClick={() => setOpen(true)}>Abrir diálogo</Button>
        <Button variant="secondary" onClick={() => toast("Cambios guardados", "success")}>
          Mostrar aviso
        </Button>
      </div>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Diálogo de ejemplo"
        description="Escape lo cierra."
      >
        <p>Contenido del diálogo.</p>
      </Dialog>
    </div>
  );
}
