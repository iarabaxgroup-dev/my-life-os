# Propuesta D-039 — Estilo iOS con Liquid Glass como opción activable

**Estado:** aceptada por Nacho el 23 nov 2026. Registrada en el repo el 6 dic 2026 (hora de Madrid).

**Fecha de la investigación:** 23 de noviembre de 2026 (Europe/London).

**Alcance de este documento:** la investigación original y la decisión ya aceptada. El texto de las secciones 1 a 10 se conserva como la propuesta que Nacho aprobó. Los campos de preferencia (`appearanceStyle`, `reducedTransparency`) entran en F1-12; la pantalla de Apariencia y los estilos son F1-17, después de F1-11 y F1-12. La refracción SVG no forma parte de F1-17 (ver §11). Este fichero no incluye la demo ni las capturas PNG de la investigación: no forman parte del repositorio.

**Nota de registro (6 dic 2026, hora de Madrid):** el clon de aquella investigación se inspeccionó en `origin/main` (`f74c717`). Al registrar esta decisión, `main` ya incluye F1-06, CR-49-1, el #58 y el #53 (`dc0aeaf`). Eso no cambia el contenido de la decisión.

**Repo:** https://github.com/iarabaxgroup-dev/my-life-os

---

## 1. Resumen

Nacho pide que la app (botones, tarjetas, barras, diálogos, en general la interfaz) tenga estilo iOS, con el material **Liquid Glass** de Apple (presentado el 9 de junio de 2025 para iOS 26 y el resto de plataformas 26) como **opción activable**: bordes redondeados, superficies semitransparentes, y que el fondo se vea e influya en las «burbujas» de botones y controles.

En la web se puede aproximar una parte visible de ese material con CSS (`backdrop-filter: blur() saturate()`, tintes, radios grandes, bordes claros y sombras interiores). La **refracción real** del fondo (el «lensing» que Apple describe) se puede simular con un filtro SVG `feDisplacementMap` referenciado desde `backdrop-filter: url(...)`. Esa refracción, en la práctica, **solo la pinta Chromium**. Safari y Firefox suelen aceptar la sintaxis o el `CSS.supports`, pero las fuentes técnicas coinciden en que no renderizan el desplazamiento. No he podido verificar Safari ni Firefox en esta sesión.

**Recomendación (la más simple, segura y mantenible):** no añadir librerías. Extender el design system de F1-10 con una preferencia `appearanceStyle: standard | liquidGlass` (por defecto `standard`), pintada como `data-appearance-style` en `<html>` igual que el tema, con tokens CSS. El modo Liquid Glass aplica cristal esmerilado, radios tipo iOS y highlights en la **capa de controles y navegación**. La refracción SVG es **mejora progresiva solo donde Chromium la pinte** *(decisión vigente, §11: queda fuera de F1-17)*. Accesibilidad y contraste van primero: tinte suficiente para AA, y apagado del efecto con `prefers-reduced-transparency`, `prefers-contrast: more` y un control propio (necesario porque Safari, el navegador de iPhone, no expone `prefers-reduced-transparency`).

---

## 2. Qué es Liquid Glass en Apple (principios)

Fuentes abiertas: [Apple Newsroom, 9 jun 2025](https://www.apple.com/newsroom/2025/06/apple-introduces-a-delightful-and-elegant-new-software-design/), [WWDC25 session 219 «Meet Liquid Glass»](https://developer.apple.com/videos/play/wwdc2025/219/), [HIG — Materials](https://developer.apple.com/design/human-interface-guidelines/materials) y [Applying Liquid Glass to custom views](https://developer.apple.com/documentation/swiftui/applying-liquid-glass-to-custom-views).

Principios relevantes para la app:

- Es un **material translúcido** que «refleja y refracta su entorno», se adapta a contextos claros y oscuros, y reacciona al movimiento con **brillos especulares** (Newsroom).
- La definición visual principal es el **lensing**: en lugar de solo difundir la luz (el blur clásico de iOS 7), el material **dobla, concentra y esculpe** la luz en tiempo real (WWDC 219).
- Forma una **capa funcional distinta** (controles y navegación: tab bars, sidebars, botones) que flota sobre la capa de contenido. El contenido puede verse y desplazarse por debajo (HIG).
- **No usarlo en la capa de contenido** (fondos de app, textos largos). Excepción: controles transitorios (sliders, toggles) cuando la persona los activa (HIG).
- Usarlo **con mesura**. Dos variantes: **Regular** (desenfoque y ajuste de luminosidad para legibilidad; la habitual en alertas, sidebars, popovers) y **Clear** (muy translúcida, solo sobre fondos ricos tipo foto o vídeo, a menudo con una capa de atenuación) (HIG).
- El material **se adapta** a lo que hay detrás (tamaño, entorno, texto que pasa por debajo). El tinte se genera a partir del brillo del contenido, como un cristal de color (WWDC 219).
- Accesibilidad nativa de Apple: Reduced Transparency, Increased Contrast y Reduced Motion modifican el material cuando están activados en el sistema (WWDC 219).
- En SwiftUI: `.glassEffect()`, variantes `.regular` / `.clear`, `.interactive()`, y `GlassEffectContainer` para fundir y morphing de formas. Eso **no existe en la web**; son APIs de plataforma.

Implicación honesta: **no se puede copiar el sistema de Apple en un navegador**. Se puede inspirar el look y una parte de la sensación. El resultado debe presentarse como un material web inspirado en iOS 26, no como una réplica.

La crítica de usabilidad de Nielsen Norman Group ([10 oct 2025](https://www.nngroup.com/articles/liquid-glass/)) es pertinente para el diseño: la transparencia sobre fondos ocupados reduce el contraste; «cualquier cosa colocada encima de otra se vuelve más difícil de ver». Hay que dimensionar el tinte para el texto, no para que el cristal se vea más «premium».

---

## 3. Qué se puede y qué no se puede replicar en la web

### Se puede (con matices)

| Efecto Apple | Técnica web | Soporte |
| --- | --- | --- |
| Traslucidez esmerilada | `backdrop-filter: blur() saturate()` + tinte semitransparente | Amplio en navegadores actuales. Can I Use (consultado 23 nov 2026): Chrome 76+, Edge 17/79+, Firefox 103+, Safari 9+ (Safari 9–17 suelen necesitar `-webkit-backdrop-filter`). Baseline 2024 según MDN (septiembre 2024). |
| Bordes redondeados / cápsulas tipo iOS | `border-radius` alto (22–28 px en tarjetas, 999 px en botones y pills) | Universal |
| Highlight especular y canto | `box-shadow` inset claro arriba / oscuro abajo, borde `rgb(255 255 255 / 0.5)`, degradado lineal suave encima | Universal |
| El fondo se ve e influye en el color de la superficie | El blur + `saturate` deja pasar el color del wallpaper o del escritorio (F2-06) | Donde `backdrop-filter` funciona |
| Refracción / lensing del contenido real que hay detrás | Filtro SVG (`feTurbulence` o un mapa de desplazamiento generado + `feDisplacementMap`) en `backdrop-filter: url(#id)` | **En la práctica, solo Chromium.** kube.io lo declara Chrome-only; HorizonX lo confirmó visualmente en Chromium 128 (9 oct 2026) y no pudo verificar Safari/Firefox. Yo lo comprobé en Chrome 156 al capturar el demo (`CSS.supports('backdrop-filter', 'url(#liquid-refract)')` = true). No he abierto Safari ni Firefox en esta investigación. |
| Respeto a movimiento reducido | `@media (prefers-reduced-motion: reduce)` — ya existe un recorte global en `src/app/globals.css` | Amplio |
| Contraste alto | `@media (prefers-contrast: more)` — sólido, borde más marcado | Chrome 96+, Firefox 101+, Safari 14.1+ (HorizonX cita MDN, 9 oct 2026; no reabrí la tabla BCD completa) |
| Transparencia reducida | `@media (prefers-reduced-transparency: reduce)` + **interruptor propio** | Can I Use (23 nov 2026): Chrome/Edge 118+, no en Safari (ni iOS 27.x listado), Firefox solo detrás de flag (`Disabled by default` hasta las versiones 160–163 listadas) |

La gramática de `backdrop-filter` admite `url()` (MDN y Filter Effects). El problema no es la especificación, es el pintado.

Capa técnica importante (MDN y Filter Effects Level 2): un elemento con `filter`, `opacity < 1`, `mask`, `clip-path`, `backdrop-filter` o `mix-blend-mode` distinto de `normal` se convierte en **Backdrop Root**. Los hijos ya no ven el fondo de la página, solo lo que hay dentro de ese padre. Por eso el cristal no debe anidar cristal, y las capas de blur y refracción deben ser pseudos sobre un contenedor **sin** `backdrop-filter` propio (patrón documentado por HorizonX).

### No se puede (o no de forma fiel)

- Adaptación automática del tinte y del «flip» claro/oscuro según el contenido que pasa por debajo, como en el sistema de Apple (haría falta muestrear el fondo en tiempo real; es caro, frágil y no se recomienda como requisito).
- Refracción físicamente correcta según la normal de la forma del control, con respuesta a la inercia táctil y al movimiento del dispositivo (kube.io lo aproxima en Chromium generando mapas por forma; es un prototipo experimental, no una librería lista).
- Morphing fluido de controles (`GlassEffectContainer`) al cambiar de sección.
- El material del sistema operando sobre el compositor de iOS/macOS (lensing de alta calidad, highlights ligados al hardware).
- Detectar «Reducir transparencia» del iPhone desde una página web en Safari: **Safari no implementa `prefers-reduced-transparency`** (Can I Use, consultado el 23 nov 2026). Sin un toggle en la propia app, un usuario de iOS con esa opción de accesibilidad seguiría viendo el cristal.

---

## 4. Opción recomendada

El texto de esta sección es el de la propuesta original. La decisión vigente (§11) deja la refracción SVG fuera de F1-17.

**CSS propio sobre el design system actual, sin dependencias npm nuevas.**

1. Preferencia de usuario `appearanceStyle: "standard" | "liquidGlass"`, por defecto **`standard`** (es una opción activable, no un cambio silencioso de toda la app).
2. Persistencia igual que el tema: cookie httpOnly (p. ej. `mlos-appearance-style`) leída en `src/app/layout.tsx`, atributo `data-appearance-style` en `<html>`. Persistencia en `UserPreference` cuando se haga F1-12 (o en la misma tarea si se adelanta la columna).
3. Tokens y reglas en `src/app/globals.css` bajo `[data-appearance-style="liquid-glass"]`, sincronizados con `src/ui/tokens.ts` y el test `tests/unit/design-tokens.test.ts`.
4. Componentes actuales (`Button`, `Card`, `Dialog`, `Input`, `Toast`, y el shell de F1-11) reaccionan al atributo: radios mayores, tinte, `backdrop-filter` con prefijo `-webkit-`, highlights. No hace falta un wrapper React por cada control.
5. Refracción SVG: un `<svg hidden>` con el filtro en el layout, aplicado en una capa `::after`. En la propuesta original era mejora progresiva; la decisión vigente (§11) la deja fuera de F1-17. Si en una mejora futura el motor no la pinta, queda el cristal esmerilado (ya útil y más cercano a lo que verá Safari en iPhone).
6. Variante **Regular** para diálogos, tarjetas con texto, sidebar y formularios. Variante **Clear** solo en controles que flotan sobre fondos ricos de F2-06 (barra inferior, pills de navegación), nunca sobre texto largo.
7. Fallbacks: `@supports not` → superficie opaca `var(--surface)`; `prefers-reduced-transparency: reduce` y `prefers-contrast: more` → superficie casi sólida y sin refracción; interruptor en Ajustes «Reducir transparencia» que fuerce el mismo resultado (cubre Safari).
8. No animar `backdrop-filter` ni el `scale` del displacement. Animar solo `transform` y `opacity`, y respetar el recorte de movimiento ya presente y el flag `UserPreference.reducedMotion` (F1-12).

Esta vía encaja con NFR-1 (sin dependencias de pago ni APIs), con el criterio de «la opción más simple y segura», y con el patrón ya usado para tema y acento (atributo en `<html>`, cookies, tokens).

---

## 5. Alternativas descartadas

### A. `liquid-glass-react` (rdev/liquid-glass-react)

- Licencia MIT. npm `liquid-glass-react@1.1.1`. Sin dependencias de runtime; peer `react` y `react-dom` `>=19` (compatible con el `react@^19.3.1` de `origin/main`).
- Tamaño desempaquetado según npm: **180 339 bytes**. Última publicación: **11 de junio de 2025**. No hay versiones en 2026 (comprobado con `npm view` el 23 nov 2026).
- El propio README avisa: Safari y Firefox solo tienen soporte parcial; **el displacement no se verá**.
- Envuelve cada superficie en un componente, en lugar de tokens CSS. Añade una dependencia joven y aparentemente sin mantenimiento posterior al anuncio de iOS 26.
- **Descartada** por mantenimiento, acoplamiento y porque no resuelve el hueco de Safari mejor que CSS propio.

### B. `liquid-glass-js` de Eamon Liu (npm `liquid-glass-js@0.1.0`)

- MIT. Publicada el **10 de junio de 2026**. ~13 kB min según su README; tamaño desempaquetado npm: **292 817 bytes**. Cero dependencias.
- Técnica: clona el elemento de fondo y le aplica `filter: url()` (no `backdrop-filter`), para funcionar también en Safari y Firefox. Hay que llamar a `refresh()` cuando el fondo cambia.
- En una app con scroll, shells fijos y, más adelante, fondos de escritorio animados o que se desplazan (F2-06), clonar y refrescar el fondo es frágil y caro. El cristal no refracta el DOM vivo que pasa por debajo de forma natural.
- **Descartada** para el design system (sí podría estudiarse más adelante para un único elemento decorativo, no para botones y barras).

### C. `@liquidglassjs/core` (Amir-Abushanab/liquid-glass-js)

- MIT. npm `@liquidglassjs/core@0.6.2`, última modificación **28 de octubre de 2026** (la más viva de las tres). Tamaño desempaquetado: **618 973 bytes**.
- Enfoque «SVG-first»: aplica `filter: url()` sobre DOM vivo, no `backdrop-filter: url()`. El README afirma soporte en Chrome, Safari y Firefox. WebGL queda como salida para canvas/vídeo.
- `npm view` reporta una *peer dependency* `astro >= 4`, inesperada en una app Next.js. No inspeccioné el tarball para confirmar si es opcional.
- Añade runtime, API de montaje/dispose y una superficie de mantenimiento ajena. Sigue sin ser el compositor de Apple.
- **Descartada por ahora** (dependencia grande, acoplamiento, peer metadata dudosa). Se puede reevaluar solo si, tras el CSS propio, Nacho exige refracción también en Safari y un spike lo justifica.

### D. `dashersw/liquid-glass-js` (WebGL + html2canvas)

- MIT. El README habla de «cero dependencias» **excepto html2canvas para muestrear la página**. html2canvas serializa el DOM a canvas: coste, posibles fugas de contenido en el canvas, y el muestreo no es el backdrop vivo del navegador.
- **Descartada** por complejidad, rendimiento y el muestreo del DOM.

### E. Imponer Liquid Glass como único look, sin opción

- Choca con la petición explícita («solo que sea una opción activable»), con usuarios que precisen más contraste, y con el NFR-11 ya entregado en F1-10 (estética actual).
- **Descartada.**

---

## 6. Diseño técnico (encaje con el sistema actual)

Inspección en `origin/main` (`f74c717`). Ficheros reales:

| Pieza actual | Ruta |
| --- | --- |
| Tokens (fuente de verdad en TS) | `src/ui/tokens.ts` |
| CSS de tema y acento | `src/app/globals.css` |
| Tipos, cookie, parseo | `src/ui/appearance.ts` (`THEME_COOKIE = "mlos-theme"`, `ACCENT_COOKIE = "mlos-accent"`, `Appearance { theme, accent }`) |
| Acción de guardar (solo cookies hoy) | `src/app/actions/appearance.ts` (`setAppearance`) |
| Persistencia BD (TODO F1-12) | `src/server/preferences/appearance.ts` (`saveAppearance` / `loadAppearance`) |
| Layout: pinta `data-theme` y `data-accent` sin script inline (CSP) | `src/app/layout.tsx` |
| Componentes | `src/ui/components/button.tsx` (`rounded-lg`, variantes primary/secondary/ghost/danger), `card.tsx` (`rounded-2xl`, `bg-surface/85`, `backdrop-blur-md` — ya hay un cristal suave, NFR-11), `dialog.tsx` (`rounded-2xl`, `bg-surface` opaco, `backdrop:bg-black/60`), `input.tsx` (`rounded-lg`, `bg-surface`), `toast.tsx`, `theme-switcher.tsx` |
| Contraste WCAG ya implementado | `src/ui/contrast.ts` (`contrastRatio`) |
| Test de sincronía de tokens | `tests/unit/design-tokens.test.ts` |
| Preferencias en BD | `prisma/schema.prisma` → `UserPreference`: `theme`, `accentColor`, `locale`, `timezone`, `startDesktopId`, `maxDesktops`, `reducedMotion`, `notificationSettings`. **No hay** campo de estilo de apariencia. Enum `Theme { dark, light, system }`. |
| Modelo de producto | `docs/PROJECT_SPEC.md` NFR-11 y THEME-1; `docs/TASKS.md` F1-10 COMPLETED (PR #23), F1-11 PENDING, F1-12 PENDING, F2-06 PENDING |

El shell de F1-11 **no está en `main`**. Sí aparece en `origin/feature/f1-11-app-shell`: `src/ui/shell/shell-nav.tsx`, `nav-items.ts`, `more-links.tsx`, `placeholder.tsx` y `src/app/(app)/layout.tsx`. La propuesta debe estilo ese shell cuando F1-11 (PR #57) entre, no antes sobre ficheros que aún no están en `main`.

### 6.1 Preferencia y pintado (sin parpadeo, compatible con CSP)

Igual que el tema:

- `src/ui/tokens.ts`: `APPEARANCE_STYLES = ["standard", "liquidGlass"]`, `DEFAULT_APPEARANCE_STYLE = "standard"`.
- `src/ui/appearance.ts`: ampliar `Appearance` con `appearanceStyle`; cookie `mlos-appearance-style`; `parseAppearance` cae a `standard` si el valor no es válido.
- `src/app/layout.tsx`: `<html lang="es" data-theme={theme} data-accent={accent} data-appearance-style={appearanceStyle}>`. Sigue sin script inline.
- `ThemeSwitcher`: un tercer fieldset «Estilo» (Estándar / Liquid Glass) que llama a `setAppearance` y actualiza `document.documentElement.dataset.appearanceStyle`.
- F1-12 (recomendado): columna `UserPreference.appearanceStyle` (enum o texto con CHECK), validada con Zod, lista cerrada. Hasta entonces, solo cookie (mismo patrón que el tema hoy, documentado con TODO).

Nombre del atributo DOM: `data-appearance-style="standard" | "liquid-glass"` (kebab-case en HTML, camelCase en TS, como convención clara).

### 6.2 Tokens CSS propuestos (borrador; hay que tunearlos con contraste medido)

Bajo `[data-appearance-style="liquid-glass"]`, además de los tokens de color ya existentes:

- `--radius-control: 999px` (botones, chips, pills)
- `--radius-card: 28px`
- `--radius-bar: 32px`
- `--radius-dialog: 28px`
- `--glass-blur: 14px` (Regular); `--glass-blur-clear: 8px` (Clear, menos blur para que la refracción se lea)
- `--glass-saturate: 160%`
- `--glass-tint` / `--glass-tint-dark` / `--glass-tint-light`: alpha inicial orientativo **≥ 0,50** en Regular sobre fondos desconocidos (HorizonX: un tinte blanco a 0,40 sobre negro queda en 3,26:1 con texto `#0B1220`; hace falta ~0,49 para 4,5:1). Los valores finales se fijan midiendo con `src/ui/contrast.ts` contra el peor fondo previsto (negro, blanco, y una foto oscura de F2-06).
- `--glass-edge` y sombras inset para el highlight.
- Filtro SVG: `url(#mlos-liquid-refract)` solo en la capa de mejora, nunca como único `backdrop-filter`.

En `standard`, no se toca el look de F1-10 (botón `rounded-lg`, tarjeta `rounded-2xl` + `bg-surface/85`).

### 6.3 Qué componentes cambian (solo con el estilo activado)

- `Button`: cápsula, cristal Regular; `primary` puede llevar un tinte del acento (HIG: teñir con selectividad, no todo).
- `Card`: radio 28px, Regular (texto dentro; no Clear).
- `Dialog`: Regular, más tinte que una tarjeta, porque carga texto y acciones. El `::backdrop` puede oscurecer un 35 % (cifra que Apple menciona para Clear sobre fondos claros; aquí sirve para legibilidad del modal).
- `Input`: radio mayor y tinte; el campo debe seguir siendo obviamente editable (borde visible). No Clear.
- `Toast`: Regular, una sola superficie, no apilar cristales.
- `ThemeSwitcher` y páginas de ajustes: el control nuevo, y las muestras se ven en el estilo activo.
- Shell F1-11 (`shell-nav.tsx`, barra inferior y sidebar): es el sitio donde Liquid Glass más se parece a iOS. Clear solo si hay fondo rico detrás; si el fondo es el color plano `--bg` de F1-10, Regular es suficiente.
- No aplicar el material al `body` ni como fondo de página. El wallpaper / F2-06 es la capa de contenido.

### 6.4 Fondos

Hoy el `body` es `background-color: var(--bg)` sólido (`#f5f7fb` / `#0b1120`). Sin un fondo rico, el cristal se nota poco (es el caso actual de la app en `main`). El efecto «el fondo influye en las burbujas» se verá de verdad con **F2-06** (fondos por escritorio: imagen, color, gradiente, oscurecimiento). Hasta entonces, el demo y, en la implementación, un fondo de prueba en `/dev/ui` o un wallpaper de desarrollo sirven para diseñar y testear. No adelantar F2-06 dentro de esta tarea.

---

## 7. Accesibilidad y rendimiento (criterios medibles)

### Accesibilidad

- **WCAG 1.4.3 AA:** texto normal sobre cristal ≥ **4,5:1** y texto grande / iconos de UI ≥ **3:1**, medido con `contrastRatio()` de `src/ui/contrast.ts` contra el color resultante de mezclar el tinte con los peores fondos (negro, blanco, y al menos un fondo fotográfico oscuro de fixture). Test unitario nuevo, en la línea de `tests/unit/design-tokens.test.ts`.
- Si el fondo es variable y no se puede garantizar el contraste en Clear, no se usa Clear en esa superficie.
- `@media (prefers-reduced-transparency: reduce)`: `backdrop-filter: none`, sin refracción, fondo `var(--surface)` (opacidad ≥ 0,94).
- Interruptor de app «Reducir transparencia» (Ajustes, F1-12 o F1-17): mismo resultado. Obligatorio porque Safari no expone la media query (Can I Use, 23 nov 2026).
- `@media (prefers-contrast: more)`: borde `var(--fg)`, superficie sólida, sin refracción.
- `@media (prefers-reduced-motion: reduce)` y `UserPreference.reducedMotion`: sin animación de burbujas, highlights ni elasticidad; se mantiene el recorte ya existente en `globals.css`.
- Área de toque de controles en barra inferior y botones: mínimo **44×44 px** en el estilo Liquid Glass (el botón actual declara `min-h-10` = 40 px).
- No colocar texto de lectura larga sobre cristal Clear. No refractar una superficie que cubra texto que el usuario aún tiene que leer (el displacement distorsiona lo de detrás a propósito).
- El filtro SVG lleva `aria-hidden="true"` y no es enfocable.

### Rendimiento

Fuentes: [web.dev — backdrop-filter](https://web.dev/articles/backdrop-filter) («may harm performance. Test it before deploying.»), artículos técnicos de uiglass/HorizonX (el coste crece con el área, el radio de blur, la frecuencia de cambio del fondo y el apilamiento; no publican un FPS universal, y no debo inventar uno).

Criterios de aceptación medibles, sin cifras de FPS inventadas:

- No animar `backdrop-filter` ni el `scale` del filtro SVG.
- Blur Regular ≤ **16 px**; Clear ≤ **8 px**.
- Prohibido cristal sobre cristal (un `GlassEffectContainer` web no se implementa).
- El número de superficies con `backdrop-filter` visibles a la vez se limita a la capa de chrome (barra o sidebar + controles puntuales + como máximo un diálogo o toast), no a cada fila de una lista.
- La refracción SVG no se aplica a paneles de ancho completo en móvil (sidebar/diálogo usan solo blur+tinte); sí puede aplicarse a botones, pills y la barra inferior.
- Prueba manual documentada en un móvil de gama media (o, si no hay dispositivo, en DevTools con CPU 4× y un Android remoto si está disponible): grabar un scroll de la shell con el estilo activo y el mismo scroll en `standard`. Adjuntar la diferencia cualitativa (fluido / jank visible) al informe QA. Si hay jank visible, se reduce área o se apaga la refracción en móvil, no se «acepta igual».
- `@supports not` deja una superficie sólida, sin filtros.

No he medido FPS en un teléfono real en esta investigación.

---

## 8. Impacto en tareas

- **F1-10 (COMPLETED, PR #23):** no se reabre ni se sustituye. Liquid Glass es una piel opt-in encima de los mismos tokens de color y acento. El modo `standard` debe seguir cumpliendo los criterios ya aceptados (contraste AA de los 6 acentos, cookie de tema, `prefers-color-scheme`).
- **F1-11 (shell, en curso en el PR #57):** dependencia de diseño. F1-17 se implementa **después** de F1-11 y F1-12, para estilar `shell-nav` de verdad. No se bloquea el merge de F1-11 por esto.
- **F1-12 (preferencias):** incluye los campos `appearanceStyle` y `reducedTransparency`. Al registrar esta decisión (6 dic 2026), F1-12 está en curso en el PR #59 y no está fusionado. F1-17 no redefine esos campos.
- **F2-06 (fondos por escritorio):** es donde el material gana sentido. F1-17 puede entregarse con un wallpaper de demostración en `/dev/ui`. La aceptación final «el fondo influye en las burbujas» sobre imagen de usuario queda como criterio de integración cuando exista F2-06, no como bloqueo de F1-17.
- **NFR-11 / THEME-1:** se amplían con una preferencia visual nueva, sin romper temas ni acentos.
- **CSP (F1-06, ya en `main`):** no introducir estilos o filtros por script inline. El SVG del filtro puede vivir en el layout como markup estático (como el resto del documento) o en un sprite estático. Evitar `javascript:` y CSS inyectado. `backdrop-filter: url(#id)` referencia un ID del mismo documento; no requiere `unsafe-inline`.
- La decisión **D-039** está aceptada y registrada en `docs/DECISIONS.md`. El número no se ha reasignado.

---

## 9. Tarea F1-17 para `docs/TASKS.md`

La fila formal, en estado PENDING y con dependencia de F1-11 y F1-12, está en `docs/TASKS.md`. Se conserva debajo el borrador de criterios de la propuesta original.

| ID | Título | Área | Depende de | Notas |
| --- | --- | --- | --- | --- |
| **F1-17** | Estilo de apariencia Liquid Glass (opción activable) | DEV | F1-10 (hecho), F1-11 (shell a estilar) | Persistencia en BD: coordinar con F1-12. Integración visual plena con fondos: F2-06. |

**Descripción:** Añadir la preferencia `appearanceStyle: standard | liquidGlass` (defecto `standard`). Con Liquid Glass activo, la capa de controles y navegación usa radios tipo iOS, superficies semitransparentes, highlights y `backdrop-filter`. La refracción SVG queda fuera de F1-17 (posible mejora futura solo para Chromium). El modo `standard` no cambia el look aceptado en F1-10: conserva el blur suave (`backdrop-blur-md` en `Card`); solo «Reducir transparencia» lo deja opaco.

**Criterios de aceptación (borrador):**

1. En Ajustes (o en el `ThemeSwitcher` de `/dev/ui` y, cuando exista, `/configuracion`) se puede elegir Estándar o Liquid Glass. El cambio se pinta al momento y persiste en cookie (y en BD si F1-12 ya está o si esta tarea incluye la columna). Un valor inválido cae a `standard`.
2. Recargar la página con la cookie puesta no produce parpadeo al estilo contrario (pintado en servidor, sin script inline, compatible con la CSP de F1-06).
3. En Liquid Glass: botones en cápsula, tarjetas/diálogos/toasts/inputs y la barra/sidebar de F1-11 tienen radios grandes, tinte y blur; el fondo de prueba se ve a través de ellos. En Estándar, los radios y fondos coinciden con F1-10 (tests visuales o de clase/token).
4. Contraste AA demostrado con `contrastRatio` sobre los peores fondos de fixture; los 6 acentos siguen cumpliendo AA en ambos estilos y ambos temas.
5. `prefers-reduced-transparency: reduce`, `prefers-contrast: more` y el interruptor «Reducir transparencia» de la app dejan superficies sólidas, sin blur ni refracción. `prefers-reduced-motion` no añade animaciones nuevas.
6. En un motor sin `backdrop-filter`, la UI sigue siendo usable (superficie opaca, texto legible). F1-17 no implementa la capa de refracción SVG.
7. e2e (Playwright) en 1440×900 y 390×844, ambos estilos, con un fondo rico de fixture: capturas o asertos de `data-appearance-style`. Se admite `E2E_APP_PORT` (por defecto 3100) y un proyecto `webkit` opcional con `E2E_WEBKIT=1`; sin esas variables la CI no cambia. No se añade dependencia npm de efectos.
8. Informe breve de rendimiento del scroll de la shell (criterio de la sección 7). Si hay jank visible en móvil, se documenta y se mitiga el `backdrop-filter` (área, intensidad o apagado bajo `prefers-reduced-transparency`).
9. No se usa Liquid Glass como fondo de página ni en listas largas de contenido. Documentado en DECISIONS (D-039) y en el HANDOFF.

---

## 10. Riesgos

- **Safari en iPhone no verá la refracción**, solo el cristal esmerilado. Es el navegador más relevante para un look «iOS». Hay que explicarlo con claridad para no crear una expectativa falsa.
- **Legibilidad** sobre fondos de F2-06 (fotos). Sin tinte suficiente, falla AA. NN/g documenta el problema en el iOS real.
- **GPU en móviles** con `backdrop-filter` sobre contenido que se desplaza (barra inferior fija + escritorio con widgets). Mitigación: poca área, blur moderado, sin apilar, apagar refracción en móvil si hace falta.
- **Backdrop Root:** un `opacity`, `filter` o diálogo mal colocado deja el blur «vacío». Hay que tenerlo en las pruebas de Dialog y Toast.
- **Doble escritura F1-12 / F1-17** sobre `UserPreference` y `setAppearance`. Coordinar.
- **Alcance vs HIG:** aplicar cristal a «toda la app» (petición literal) empeora jerarquía y rendimiento. La propuesta interpreta la petición como *toda la capa de chrome y controles*, no cada bloque de contenido. Si Nacho quiere también las tarjetas de widgets en Fase 2, se revisa entonces, con Regular y no Clear.
- Librerías jóvenes o con técnicas de clonado: riesgo de mantenimiento y de CSP/seguridad si algún día se reconsideran.

---

## 11. Decisión de Nacho (23 nov 2026)

Nacho aceptó D-039 el 23 nov 2026. Las respuestas a las preguntas de la propuesta son estas:

1. Se acepta D-039 con CSS propio sobre los tokens de F1-10, sin librerías de efectos. La refracción SVG queda fuera de F1-17 (posible mejora futura solo para Chromium).
2. El valor por defecto es `standard`. Liquid Glass es una opción activable.
3. El alcance es la capa de controles y navegación, más tarjetas, diálogos y toasts con material Regular. No se aplica como fondo de página ni a listas largas de contenido.
4. F1-17 no incluye la refracción SVG. El cristal esmerilado (blur y tinte) es lo que se entrega en todos los motores. Una refracción futura, si se acepta, sería solo para Chromium.
5. El interruptor «Reducir transparencia» (`reducedTransparency`, booleano, `false` por defecto) entra en F1-12, junto con `appearanceStyle`. F1-17 pinta esas preferencias (atributos en `<html>`) y aplica los estilos.
6. La maqueta original y sus capturas no se incluyen en el repositorio. La implementación visible llega con F1-17, después de F1-11 y F1-12.

Hasta que F1-17 esté fusionada, el estilo Liquid Glass no está implementado en la app.

**Precisión (6 dic 2026, 23:31, hora de Madrid; actualizada el 7 dic 2026, 01:00, hora de Madrid):** la refracción SVG queda fuera de F1-17; es una posible mejora futura, solo para Chromium. El estilo `standard` conserva el blur suave de F1-10 (`backdrop-blur-md` en `Card`); solo «Reducir transparencia» lo deja opaco. Contraste: en F2-06 (fotos de fondo) las tarjetas sobre foto usan el tinte Strong y el AA se verifica con `src/ui/contrast.ts` (criterio obligatorio). En F1-17 se admite `E2E_APP_PORT` (por defecto 3100) y un proyecto `webkit` opcional con `E2E_WEBKIT=1`; sin esas variables la CI no cambia.

## 12. Demo de la investigación (no forma parte del repositorio)

La investigación del 23 nov 2026 produjo una demostración autónoma (`demo.html`), un guion de captura y cuatro PNG (escritorio y móvil, ambos estilos, tema oscuro). Esos ficheros se quedaron fuera del repo, en el entorno de trabajo de aquella investigación, y **no se copian ni se publican aquí**.

El demo no era la app. Usaba los colores de F1-10 como referencia y un wallpaper artificial para que el cristal se leyera.

## 13. Fuentes abiertas (URLs)

Todas las páginas de esta lista se abrieron (WebSearch/WebFetch y, donde se indica, `npm view` o Can I Use) durante esta investigación. El ticket de WebKit #245510 devolvió 502 al recuperarlo el 23 nov 2026; se cita por las referencias de terceros, no como lectura completa de su estado actual.

1. https://www.apple.com/newsroom/2025/06/apple-introduces-a-delightful-and-elegant-new-software-design/
2. https://developer.apple.com/videos/play/wwdc2025/219/
3. https://developer.apple.com/design/human-interface-guidelines/materials
4. https://developer.apple.com/documentation/swiftui/applying-liquid-glass-to-custom-views
5. https://developer.apple.com/videos/play/wwdc2025/323/ (listada en búsqueda; no se transcribió entera)
6. https://horizonx.so/blog/liquid-glass-css
7. https://kube.io/blog/liquid-glass-css-svg/
8. https://johntd.com/blog/refraction-with-feDisplacementMap
9. https://uiglass.com/how-svg-refraction-works-css/
10. https://uiglass.com/backdrop-filter-performance/
11. https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/backdrop-filter
12. https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-transparency
13. https://caniuse.com/css-backdrop-filter
14. https://caniuse.com/mdn-css_at-rules_media_prefers-reduced-transparency
15. https://web.dev/articles/backdrop-filter
16. https://www.nngroup.com/articles/liquid-glass/
17. https://github.com/rdev/liquid-glass-react
18. https://www.npmjs.com/package/liquid-glass-react
19. https://github.com/dashersw/liquid-glass-js
20. https://www.npmjs.com/package/liquid-glass-js
21. https://github.com/Amir-Abushanab/liquid-glass-js
22. https://www.npmjs.com/package/@liquidglassjs/core
23. https://bugs.webkit.org/show_bug.cgi?id=245510 (intento de lectura, 502)

---

## 14. Lo que no pude verificar

- Pintado real de `backdrop-filter: url(#filtro)` en Safari y Firefox (no lancé esos motores).
- Estado actual al detalle del bug WebKit 245510 (HTTP 502). Varias fuentes lo dan como no resuelto en Safari; no lo contradigo ni lo doy por corregido.
- FPS o coste de GPU en un teléfono real.
- El contenido interno del paquete `@liquidglassjs/core` (peer `astro`, entradas WebGL).
- Si algún motor no Chromium ha empezado a pintar la refracción después de los artículos de octubre de 2026.
