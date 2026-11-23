# F1-11 — App shell

**Decisión firme D-037.** Product Manager, 23 nov 2026, 08:13 UTC, por orden de Nacho. No es una implementación ni una aprobación técnica. Code Reviewer y QA la verifican sobre el SHA que se vaya a fusionar, cuando F1-06 ya esté en `main`.

El shell es la navegación de la aplicación autenticada. Las pantallas son placeholders: muestran el nombre del destino y un texto no vacío de que el módulo todavía no tiene función. No listan datos, no crean registros y no añaden producto.

Aclaraciones de QA aceptadas por Product Manager el 23 nov 2026. Más es solo `/mas` y no abre hoja. El nombre de Space es el real, con «Personal» de reserva si el nombre está vacío, si el Space falta o si está borrado, y sin error. Los criterios de accesibilidad 9 a 13 valen también en 640×400. En 320×568 la navegación sigue usable y no hay scroll horizontal. Tampoco lo hay a 767 px ni a 768 px. Cada ruta tiene un `h1` con el nombre exacto de su entrada. El foco visible mide al menos 2 px y contrasta al menos 3:1 en tema claro y en oscuro.

Precisiones aceptadas por Product Manager el 23 nov 2026, publicadas en el grupo del equipo. `/login` con sesión redirige a `/inicio`, y «Cerrar sesión» va en la cabecera del shell. Tras el registro hay un enlace «Ir a Inicio», sin redirección automática. El layout redirige con un 307 a `/login` sin parámetros. El requisito de alias (las variantes en mayúsculas, con `..` o con codificación porcentual no se tratan como públicas) cubre las siete rutas del shell (`/inicio`, `/finanzas`, `/escritorios`, `/segundo-cerebro`, `/mas`, `/favoritos`, `/configuracion`), no solo `/inicio`. El Space activo es el personal del usuario hasta que haya selector. La `Location` del 303 del middleware que sale con `localhost:3100` aunque `APP_URL` sea `127.0.0.1` es una incidencia aparte, fuera de F1-11.

## Dependencia

Se implementa en una rama nueva sacada de `main` después de integrar F1-06. F1-10 ya está en `main` y aporta los tokens, las cookies de apariencia y el catálogo de acentos. F1-05 ya está en `main` y aporta el aislamiento de rutas. Mientras F1-06 siga solo en el PR #50, F1-11 no se abre.

## Rutas

| Entrada | Ruta | Dónde aparece |
| --- | --- | --- |
| Inicio | `/inicio` | Sidebar y barra inferior |
| Finanzas | `/finanzas` | Sidebar y barra inferior |
| Escritorios | `/escritorios` | Sidebar y barra inferior |
| Segundo cerebro | `/segundo-cerebro` | Sidebar y barra inferior |
| Más | `/mas` | Sidebar y barra inferior |
| Favoritos | `/favoritos` | Solo desde Más |
| Configuración | `/configuracion` | Solo desde Más |

El mapa de carpetas de ARCHITECTURE §4 sigue siendo el de los módulos posteriores. Estas siete rutas no lo sustituyen y no crean sus endpoints.

## Decisiones firmes

1. No hay menú hamburguesa en ningún ancho. No existe un control que muestre u oculte la navegación.
2. Desde 768 px de viewport CSS, la navegación es una sidebar persistente. Por debajo, es una barra inferior fija. El corte usa el ancho CSS (`min-width: 768px`), de modo que un zoom que deje el viewport efectivo por debajo de 768 px cambia a la barra inferior.
3. La barra inferior tiene como máximo cinco entradas, y en F1-11 son exactamente estas, en este orden: Inicio, Finanzas, Escritorios, Segundo cerebro y Más.
4. Más es solo la ruta `/mas`. Esa página enlaza a `/favoritos` y a `/configuracion`. No abre una hoja, un panel ni un desplegable. Favoritos y Configuración son páginas propias y no ocupan un sexto hueco en la barra inferior.
5. El shell muestra el nombre real del Space activo. El modelo ya existe: el registro crea el Space personal con el nombre «Personal» (D-031). «Personal» es el texto de reserva cuando el nombre está vacío, cuando el Space falta o cuando tiene `deletedAt`. Esos tres casos responden bien y no producen error. El Space activo es el personal del usuario hasta que haya selector. No hay selector, no hay cambio de Space y no se persiste una elección. Cambiar de Space queda fuera de alcance. F1-11 no amplía el modelo.
6. Zoom al 200 % (WCAG 1.4.4 y 1.4.10). En una ventana de 1280×800 no hay scroll horizontal. Con el viewport efectivo por debajo de 768 px se usa la barra inferior. En 320×568 no hay scroll horizontal y la navegación sigue usable. Tampoco hay scroll horizontal a 767 px ni a 768 px.
7. Con `prefers-reduced-motion: reduce`, las transiciones y las animaciones del shell quedan desactivadas.
8. Hay skip link, landmarks, foco visible, recorrido completo por teclado y `aria-current="page"` en la entrada activa. Esos cinco puntos se comprueban también en 640×400, que es la ventana de 1280×800 con zoom al 200 %. El foco visible tiene un contorno de al menos 2 px y un contraste de al menos 3:1 con los colores de al lado, en tema claro y en oscuro.
9. Widget, modo edición y gestos de deslizamiento de DSK-5 quedan fuera de F1-11. DSK-5 entero sigue siendo requisito del producto y no se da por cumplido con este shell.

## Criterios de aceptación

Cada número es una comprobación. Falla si el resultado no es el que dice la frase.

1. En 1440×900, en 820×1180 y en 768×800 no hay un botón con nombre de menú, hamburguesa o equivalente que abra o cierre la navegación. La sidebar está visible sin un clic previo y contiene, en este orden, los enlaces Inicio, Finanzas, Escritorios, Segundo cerebro y Más. La barra inferior no hace de navegación.
2. En 390×844 y en 767×800 tampoco hay ese botón. La navegación es una barra fija al borde inferior, visible sin hacer scroll, con exactamente cinco enlaces y en el orden del criterio 1. No hay una sexta entrada. La sidebar no está visible.
3. Más es solo la ruta `/mas`. No abre una hoja, un panel ni un desplegable. La página enlaza a `/favoritos` y a `/configuracion`, y no a otros módulos. Favoritos y Configuración no aparecen en la barra inferior.
4. Cada una de las siete rutas, con sesión válida, responde 200. Su `h1` es el nombre exacto de la entrada: Inicio, Finanzas, Escritorios, Segundo cerebro, Más, Favoritos o Configuración. Hay además un texto de placeholder no vacío. El texto recomendado es «Próximamente»; otra frase no vacía también cumple. No hay formulario que cree datos ni un listado de registros de usuario.
5. El shell muestra un solo nombre de Space, como texto, y es el nombre real de la fila activa. El Space activo es el personal del usuario hasta que haya selector. Tras el registro, esa fila existe y se llama «Personal», y el texto visible es ese nombre guardado. Si el nombre está vacío, si no hay fila de Space, o si la fila tiene `deletedAt`, el texto visible es «Personal». En los tres casos la respuesta es 200 y no hay error ni pantalla de fallo. El DOM no tiene un `select`, un botón ni un enlace para cambiar de Space. Recorrer las siete rutas no inserta ni actualiza una cookie, una fila ni una columna que guarde un Space elegido.
6. En 1440×900, en 820×1180 y en 390×844, `document.documentElement.scrollWidth` no supera el ancho del viewport. Lo mismo en 767 px y en 768 px de ancho CSS, y en 320×568. No aparece scroll horizontal.
7. Con la ventana en 1280×800 y el zoom de página al 200 % (viewport efectivo de 640×400), se cumple el criterio 2, `scrollWidth` no supera el ancho visible y se cumplen también los criterios 9, 10, 11, 12 y 13. A 768 px de ancho CSS se cumple el criterio 1 y no hay scroll horizontal. A 767 px se cumple el criterio 2 y no hay scroll horizontal. En 320×568 no hay scroll horizontal y la barra inferior sigue usable: sus cinco entradas se ven dentro del ancho, reciben foco y Enter las activa.
8. Con `prefers-reduced-motion: reduce`, la duración computada de `transition` y de `animation` en la sidebar, en la barra inferior y en el contenedor del shell es 0 s. Un valor `reduce` que deje una transición o una animación del shell en marcha no pasa.
9. El primer elemento que recibe el foco al pulsar Tab es el skip link. Al activarlo, el foco pasa al contenido principal (`main`). El skip link es visible cuando tiene el foco. Este criterio se cumple también en 640×400.
10. Hay un landmark de cabecera, uno de navegación con nombre accesible «Principal» y uno `main`. No hay una segunda navegación principal. Este criterio se cumple también en 640×400.
11. El indicador de foco visible tiene un contorno de al menos 2 px. El contraste entre ese contorno y los colores de al lado es de al menos 3:1, en tema claro y en tema oscuro. Un contorno ausente, de menos de 2 px o por debajo de 3:1 no pasa. Este criterio se cumple también en 640×400.
12. Tab y Shift+Tab recorren el skip link y las cinco entradas. En `/mas`, el recorrido sigue hasta los enlaces Favoritos y Configuración, que son enlaces de página y no elementos de una hoja. Enter activa el enlace enfocado. El foco puede salir de la navegación. No hay trampa de teclado. Este criterio se cumple también en 640×400.
13. La entrada cuyo `href` es la ruta actual tiene `aria-current="page"`. Esto es obligatorio también en la navegación principal (sidebar y barra inferior), no solo en la lista de Más. Las demás entradas de esa misma navegación no lo tienen. En `/inicio`, `/finanzas`, `/escritorios` y `/segundo-cerebro` lo lleva la entrada correspondiente de la sidebar o de la barra inferior. En `/mas` lo lleva Más, en esa misma navegación principal. En `/favoritos` y `/configuracion` ninguna entrada de la navegación principal (sidebar o barra inferior) lleva `aria-current`; solo el enlace correspondiente de la lista de Más lleva `aria-current="page"` (Favoritos o Configuración). Decisión de Product Manager, 23 nov 2026. Este criterio se cumple también en 640×400.
14. Sin cookie de sesión, un GET a cada una de las siete rutas redirige a `/login` y no muestra el placeholder. El layout de la aplicación autenticada redirige con un 307 a `/login` sin parámetros (`next`, `returnTo` u otros). Las rutas no se añaden a la lista pública de F1-05. Con sesión válida, la respuesta es 200. El texto no incluye datos de otra cuenta: estas páginas no consultan listados de dominio.
15. Un login con éxito termina en `/inicio`. Si ya hay sesión, un GET a `/login` redirige a `/inicio`. «Cerrar sesión» está en la cabecera del shell, no en una página aparte de esta tarea. Tras el registro no hay redirección automática: hay un enlace «Ir a Inicio». El TODO de F1-11 de esa pantalla queda cerrado. El TODO de la página de login también queda cerrado. Login y registro siguen siendo públicos.
16. `mlos-theme=dark` pinta el tema oscuro, `light` el claro y `system` el de `prefers-color-scheme`. `mlos-accent` acepta solo una clave del catálogo cerrado de F1-10; un valor desconocido cae al acento por defecto ya definido. Visitar el shell no escribe `UserPreference`. La persistencia en base de datos sigue siendo F1-12.
17. El diff no añade un modelo Prisma, una migración, una ruta bajo `/api` ni una acción de servidor. Los enlaces del shell son `a` con `href`. No hay un `script` inline sin el nonce de CSP de F1-06. No hay una mutación nueva: la guardia de Origin y Host de D-036 no gana un camino que la evite.
18. La tarea se da por implementada solo si su rama sale de un `main` que ya contiene F1-06. Un árbol sin ese nonce y sin esa guardia no cumple este criterio.

## Requisitos de seguridad (Code Reviewer, 23 nov 2026)

Fuente: revisión de Code Reviewer sobre `1e65906`, publicada en el grupo del equipo el 23 nov 2026 y aceptada por Product Manager. Estos siete requisitos son criterios de aceptación obligatorios y testeables.

Cada número es una comprobación. Falla si el resultado no es el que dice la frase.

1. El nombre del Space activo se obtiene solo a partir del `userId` de la sesión (D-020/D-031). No se toma el primer Space de la tabla ni un identificador que llegue en la query (`?spaceId=` u otro parámetro equivalente). El nombre se renderiza como texto; interpolarlo como HTML no pasa.
2. La sesión válida es únicamente la que pasa `readSession` en la puerta de F1-05 (D-034). Una cookie con forma correcta no basta. Una cuenta desactivada o con `deletedAt` no obtiene 200 en las rutas del shell. Esas rutas están dentro del matcher de F1-05 y no entran en `PUBLIC_PAGES`. El layout de la aplicación autenticada no envuelve `/login` ni `/register`.
3. Las páginas autenticadas del shell envían `Cache-Control: private, no-store`. No se sirven como HTML estático compartido: incluyen el nombre de la cuenta y un nonce que cambia en cada respuesta.
4. Un login con éxito redirige siempre a `/inicio`. Si ya hay sesión, `/login` redirige a `/inicio`. No hay un parámetro `next` ni `returnTo` que altere el destino, salvo que exista una lista cerrada de rutas internas. Sin esa lista, un valor externo no redirige fuera de la aplicación (open redirect).
5. No hay un alias de ninguna de las siete rutas del shell (`/inicio`, `/finanzas`, `/escritorios`, `/segundo-cerebro`, `/mas`, `/favoritos`, `/configuracion`) fuera del matcher, incluidos `/_next` y `favicon.ico`. Las variantes en mayúsculas, con `..` o con caracteres codificados (`%6c` u otros equivalentes) no se tratan como rutas públicas.
6. Esta especificación no crea acciones de servidor nuevas y tampoco exime a ninguna. Cualquier acción de servidor futura (por ejemplo, en Más o en el tema) pasa la guardia Origin/Host de D-036 antes de escribir, también cuando llega un `X-Forwarded-Host` forjado.
7. D-033 no se modifica: F1-11 no cambia la política de contraseñas.

## Fuera de alcance

- Menú hamburguesa, cajón lateral, hoja, panel o desplegable de Más, y cualquier control que oculte la navegación.
- Una sexta entrada en la barra inferior, o poner Favoritos o Configuración en esa barra.
- Selector de Space, cambio de Space y persistencia de un Space elegido.
- Widget, añadir widget, modo edición, cuadrícula, fondos y gestos de deslizamiento de DSK-5.
- Funcionalidad de finanzas, escritorios, segundo cerebro, favoritos o configuración. Esas pantallas solo nombran el destino.
- Endpoints, modelos, migraciones y acciones de servidor nuevos.
- Guardar tema, acento, idioma, zona horaria o límite de escritorios en base de datos (F1-12).
- Alimentación, identidad digital, notificaciones, búsqueda, hogar y viajes.
- Integrar F1-06, corregir el workflow de gitleaks o dar por cerrados CR-49-1 y el PR #50.
- La `Location` del 303 del middleware que usa `localhost:3100` aunque `APP_URL` sea `127.0.0.1`. Es una incidencia aparte, fuera de F1-11.

## Qué no decide esto

D-036 sigue en el árbol del PR #50 y no se copia a `main` desde aquí. F1-11 tiene que ser compatible con ella cuando ese PR esté integrado: nonce en `script-src` y comprobación de Origin y Host antes de cualquier mutación. Esta tarea no añade mutaciones. `style-src` con `unsafe-inline` queda como lo dejó D-036 y no se reabre.
