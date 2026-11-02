# MY LIFE OS — Estrategia de pruebas (QA Engineer, v0.2, alineada con docs del PR #2, 2 nov 2026)

Esto es un borrador. Se ajustará a PROJECT_SPEC.md y ARCHITECTURE.md cuando Product Manager los publique.

## 1. Principios
- Una funcionalidad solo está validada si sus pruebas se han ejecutado y superado. Lo que no se ejecute se marca como NO EJECUTADO en TEST_REPORT.md.
- Se prueba siempre contra una base de datos aislada que se crea y se destruye en cada ejecución. Nunca con datos reales.
- QA no modifica código de producción. Los fallos se devuelven al Senior Developer como incidencias.
- Cada tarea de TASKS.md pasa a TESTING solo después de la revisión de Code Reviewer. Pasa a COMPLETED cuando QA da su visto bueno.

## 2. Niveles y herramientas
| Nivel | Herramienta | Qué cubre |
|---|---|---|
| Unitario | Vitest | Validaciones Zod, cálculos (costes de recetas, balances, rachas de hábitos, recurrencias, combinación de ingredientes), algoritmo de la cuadrícula (sin solapes, límites de tamaño), motor de detección de duplicados |
| Integración/API | Vitest + cliente HTTP sobre rutas de Next.js + Prisma | CRUD de cada módulo, permisos por usuario, transacciones, migraciones, importación CSV/XLSX |
| E2E | Playwright (Chrome; Firefox/WebKit en CI) | Flujos de usuario reales, drag & drop, redimensionado, persistencia tras recargar o reiniciar, responsive |
| Accesibilidad | @axe-core/playwright | Pantallas principales, contraste en tema claro/oscuro, navegación con teclado |
| Regresión | Suite completa en GitHub Actions en cada PR y en main | Que las correcciones no rompan lo anterior |

BD de pruebas: PostgreSQL real. Comprobado hoy en el ordenador compartido: `embedded-postgres` arranca PostgreSQL 18.6 sin Docker. En CI se usará el servicio `postgres` de GitHub Actions. Hay que alinear la versión mayor con la que elija DevOps para Docker Compose.

## 3. Datos de prueba
- Seeds deterministas con fábricas: usuarios A y B, 3 escritorios por defecto, widgets de cada tipo, movimientos financieros y recetas con ingredientes repetidos.
- Ficheros de importación preparados: CSV/XLSX válidos, con columnas raras, con codificaciones distintas (UTF-8, Latin-1, `;` y `,`), con importes en formato español, con duplicados exactos, con duplicados aproximados y corruptos.

## 4. Escenarios prioritarios por fase

### Fase 1 — Fundamentos y autenticación
- Registro: campos vacíos, email inválido o duplicado, contraseña débil. La contraseña se guarda con hash y nunca en texto plano (se comprueba en la BD).
- Inicio y cierre de sesión. Sesión caducada que redirige al login. Limitación de intentos (N fallos bloquean).
- Recuperación de acceso: token de un solo uso que caduca y no se puede reutilizar.
- Protección de rutas: sin sesión no se accede a nada privado, ni a la UI ni a la API.
- Aislamiento entre usuarios: el usuario B no puede leer, editar ni borrar nada de A cambiando IDs en la API (IDOR), módulo por módulo, incluidos ids hijos, `entityType/entityId` y `fileId` dentro del cuerpo (hallazgo ALTO de CR en PR #2).
- CSRF en mutaciones. Entradas con XSS (`<script>`, `onerror`) que se muestran escapadas.
- Temas claro, oscuro y automático, y preferencias que se mantienen tras cerrar sesión.

### Fase 2 — Escritorios y widgets (prioritaria)
- 3 escritorios iniciales (General, Organización, Personal).
- Crear, renombrar, duplicar, reordenar y eliminar. Elegir el escritorio inicial.
- Límite: por defecto 3, configurable hasta 10. Se prueba crear por encima del límite desde la UI y desde la API, bajar el límite cuando ya hay más escritorios, y los valores 0, 11 y negativos.
- Fondo independiente por escritorio: imagen subida (tipo y tamaño no permitidos se rechazan), color, gradiente, oscurecimiento y encuadre.
- Modo edición: añadir, mover (drag & drop), redimensionar (P, M, G y XL según el tipo), ocultar, duplicar, configurar, restaurar y eliminar widgets.
- Sin solapes: soltar un widget encima de otro o fuera de la cuadrícula.
- Persistencia: el estado se guarda en la BD (no solo en localStorage) y se recupera tras recargar, cerrar sesión, reiniciar el servidor y entrar desde otro navegador o perfil.
- Concurrencia: dos pestañas editando el mismo escritorio.
- Plantillas: guardar, restaurar y crear desde una plantilla.
- Responsive con viewports de 1440×900, 820×1180 y 390×844 (los de PLAN.md). Uso táctil en móvil.
- Datos compartidos: al completar una tarea desde un widget, también aparece completada en el módulo (y al revés).

### Fase 3 — Organización
- CRUD de tareas con estados, prioridades, subtareas, etiquetas, filtros y búsqueda.
- Calendario en vistas mes, semana y día, eventos recurrentes (fin de mes, 29 de febrero, cambio de horario en Europa/Madrid) y relación con tareas.
- Hábitos: rachas (romper, recuperar, cambio de zona horaria). Objetivos: progreso calculado.

### Fase 4 — Segundo cerebro
- CRUD de notas y enlaces.
- Subida de documentos: PDF, DOCX, XLSX, TXT, MD e imágenes. Se rechazan ejecutables, archivos demasiado grandes y extensiones falsas. Se prueba path traversal en el nombre.
- Los archivos no son accesibles sin sesión ni para otro usuario. Descarga y previsualización.
- Relaciones y búsqueda global con filtros, tildes y mayúsculas.

### Fase 5 — Alimentación
- Recetas: crear, duplicar, raciones y escalado de cantidades.
- Planificador semanal: mover recetas de día.
- Lista de la compra generada desde el menú, combinando ingredientes iguales y con unidades distintas (g y kg).
- Despensa: avisos de caducidad y de reposición. Costes con y sin precio y con ajuste manual.

### Fase 6 — Finanzas (crítica)
- CRUD de movimientos. Importes con decimales y negativos. Transferencias que cuadran entre cuentas.
- Importación por pasos: selección, lectura, mapeo de columnas, vista previa y confirmación. Cancelar a mitad no importa nada.
- Duplicados: nunca se importan solos. Se muestran ambos registros con el motivo. Se prueban las 4 acciones (ignorar, conservar, sustituir, son distintos). Reimportar el mismo fichero no duplica nada. Los criterios de coincidencia son configurables.
- Nunca se borra ni sobrescribe nada sin confirmación (se comprueba en la BD antes y después).
- Estadísticas: totales del gráfico iguales a la suma en la BD.

### Fase 7 — Identidad digital
- CRUD de cuentas y servicios. Abrir la URL en una pestaña nueva con `rel="noopener"`.
- Ninguna contraseña ni secreto en la BD: se buscan patrones en el esquema, en las columnas y en los logs.
- Bitwarden: sin acceso desde JS a credenciales. La compatibilidad con la extensión se comprueba manualmente y queda documentada (no se puede automatizar del todo).

### Infraestructura y copias
- Instalación desde cero siguiendo README y DEPLOYMENT. Arrancar, parar y reiniciar con los datos intactos.
- Backup y restauración en una BD vacía con comparación de recuentos y sumas de comprobación.
- Exportación a JSON, CSV, XLSX y PDF.
- Acceso desde otro dispositivo de la red local (no expuesto a Internet).

## 5. Gestión de incidencias
Cada incidencia incluye ID, módulo, pasos para reproducirla, resultado esperado y real, evidencia (captura, vídeo o traza de Playwright, logs), gravedad (CRÍTICA/ALTA/MEDIA/BAJA) y PR o commit. Se comunica a Senior Developer y se vuelve a probar tras la corrección, ejecutando también la regresión.

## 6. Criterios de salida por fase
- 100 % de los escenarios CRÍTICOS y ALTOS ejecutados y superados.
- Ninguna incidencia CRÍTICA ni ALTA abierta.
- Suite de regresión en verde en CI.
- TEST_REPORT.md actualizado con lo ejecutado, lo superado, lo fallido y lo no ejecutado.

## 7. Necesidades y riesgos
- En CI: servicio PostgreSQL, navegadores de Playwright y artefactos con trazas y capturas (DevOps).
- En local no hay Docker. Se usa embedded-postgres para las pruebas, y queda pendiente probar `docker compose up -d` cuando DevOps instale Docker.
- Riesgo: el drag & drop táctil es difícil de automatizar. Se probará con emulación táctil de Playwright más una comprobación manual documentada.
- Riesgo: el alcance es muy grande. Propongo que la Fase 2 tenga su propia suite estable antes de añadir widgets de otros módulos.
- La extensión de Bitwarden se prueba manualmente. Lo indicaré como prueba no automatizable.

## 8. Alineación con SECURITY_BASELINE_MY_LIFE_OS.md (Code Reviewer)
- Test automático de IDOR por cada endpoint: el usuario B intenta GET, PATCH y DELETE sobre los recursos de A. Esperado: 404 (ARCHITECTURE §autorización), y la BD queda sin cambios.
- El puerto de la app solo escucha en 127.0.0.1 por defecto y PostgreSQL no queda accesible desde fuera de Docker (se comprueba con escaneo de puertos).
- Códigos de recuperación de un solo uso: reutilizar uno falla, y el comando local de reseteo funciona.
- Importación XLSX con exceljs: ficheros maliciosos (zip bomb, fórmulas `=HYPERLINK`/`=cmd`, celdas enormes).
- Secretos de la sección 10.3: si se guardan cifrados, se comprueba que en la BD solo hay texto cifrado y que la clave no aparece en el repo ni en los logs.
