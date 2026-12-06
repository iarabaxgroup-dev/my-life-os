# MY LIFE OS — PROJECT_SPEC.md
"Tu vida, en un solo lugar."
Versión 0.1 · 2 nov 2026 · Autor: Product Manager · Fuente: encargo de Nacho (MASTER PROJECT DEVELOPMENT PROMPT)

## 1. Objetivo
Aplicación web privada, autoalojada en local y de coste cero, que actúa como "sistema operativo personal": escritorios personalizables con widgets (estilo Android/iOS) sobre módulos independientes (organización, finanzas, segundo cerebro, alimentación, identidad digital y, más adelante, hogar y viajes).

## 2. Usuarios
- **Propietario (Nacho)**: usuario principal, rol `owner` de la instancia.
- **Usuarios adicionales (futuro)**: cada uno con datos privados propios; solo comparten lo que esté en un espacio compartido explícito.
- Dispositivos: ordenador (principal), tablet y móvil en la misma red local.

## 3. Requisitos no funcionales (obligatorios)
| ID | Requisito |
|---|---|
| NFR-1 | Funciona 100 % en local, sin servicios de pago, sin APIs comerciales y sin IA como dependencia. |
| NFR-2 | Arranque con un comando documentado: `docker compose up -d`. |
| NFR-3 | Datos en base de datos real (PostgreSQL) asociados al usuario; nunca solo en el navegador. |
| NFR-4 | Responsive real: escritorio, tablet y móvil con experiencia táctil propia. |
| NFR-5 | Seguridad: auth segura, autorización por espacio, validación en servidor, CSRF, XSS, inyección, rate limiting, archivos fuera de directorios públicos, auditoría de operaciones sensibles. |
| NFR-6 | Nunca guardar contraseñas ni secretos de Bitwarden en la BD de MY LIFE OS. |
| NFR-7 | Copias de seguridad y restauración locales (BD + adjuntos + configuración). |
| NFR-8 | Accesible desde la LAN; no expuesta a Internet por defecto. |
| NFR-9 | Migrable a un servidor externo sin rehacer el proyecto (12-factor, config por variables de entorno). |
| NFR-10 | Instalable por alguien ajeno al desarrollo siguiendo la documentación. |
| NFR-11 | Temas oscuro, claro y automático; acento y fondos personalizables; estética oscura premium (azul marino/índigo, tarjetas translúcidas). |

## 4. Alcance funcional por módulo
Cada requisito tiene ID para trazabilidad con TASKS.md y los tests.

### 4.1 Escritorios y widgets (núcleo, prioridad máxima)
- DSK-1 Tres escritorios por defecto: General, Organización, Personal.
- DSK-2 Crear, eliminar, duplicar, renombrar, reordenar, elegir escritorio inicial.
- DSK-3 Límite configurable (por defecto 3, máximo 10); el servidor impide superarlo.
- DSK-4 Fondo independiente por escritorio: incluidos, imagen subida, color sólido, gradiente, oscurecimiento, posición/encuadre.
- DSK-5 Barra de navegación: cambiar/ver escritorio activo, módulos, favoritos, configuración, añadir widget, modo edición. Lateral en escritorio; táctil (barra inferior + gestos de deslizamiento) en móvil. F1-11 no construye este requisito entero. Su corte es D-037: shell con sidebar desde 768 px y barra inferior por debajo, sin menú hamburguesa, sin widget, sin modo edición y sin gestos. El detalle está en `docs/proposals/F1-11-app-shell.md`.
- DSK-6 Cuadrícula responsive sin solapamientos; tamaños S/M/L/XL con límites por tipo de widget.
- DSK-7 Modo edición: límites, mover, redimensionar, eliminar, añadir, configurar, salir. Fuera de él los widgets son interactivos y no se mueven.
- DSK-8 Widgets: añadir, eliminar, mover, redimensionar, duplicar (si aplica), ocultar, configurar, apariencia, restaurar configuración.
- DSK-9 Guardado automático en servidor (posición, tamaño, config, escritorio, fondo, orden, preferencias); persiste tras cerrar sesión y entre dispositivos. Diseño por breakpoint (escritorio/tablet/móvil).
- DSK-10 Plantillas: guardar escritorio como plantilla, restaurar, crear desde cero; plantillas iniciales incluidas.
- DSK-11 Historial: restaurar configuraciones anteriores de un escritorio (instantáneas).
- DSK-12 Los widgets leen y escriben los datos de su módulo; no copian datos.

### 4.2 Catálogo de widgets (v1)
Organización: calendario, tareas pendientes, próximos eventos, recordatorios, notas rápidas, objetivos, progreso de hábitos.
Finanzas: resumen, gastos mensuales, ingresos, presupuesto, ahorro, próximos pagos, suscripciones.
Segundo cerebro: notas recientes, documentos recientes, favoritos, ideas pendientes, enlaces.
Alimentación: menú de hoy, menú semanal, recetas favoritas, lista de la compra, productos a reponer.
Identidad digital: apps favoritas / accesos rápidos (lanzador), servicios registrados, suscripciones digitales, dominios a vencer.
Cada widget llega con el módulo que lo alimenta (fase del módulo).

### 4.3 Organización personal
- ORG-1 Tareas: CRUD, completar, prioridad, fechas, descripción, categorías, etiquetas, subtareas, recordatorios, filtros, búsqueda. Estados: Pendiente, En curso, Completada, Cancelada.
- ORG-2 Proyectos que agrupan tareas (referenciados por notas y objetivos).
- ORG-3 Calendario: vistas mes/semana/día, CRUD de eventos, recordatorios, recurrencia (RRULE), colores por categoría, relación con tareas.
- ORG-4 Hábitos: frecuencia, registro de cumplimiento, estadísticas, rachas, evolución, objetivo.
- ORG-5 Objetivos: nombre, descripción, fecha límite, prioridad, categoría, progreso, tareas y proyectos relacionados.

### 4.4 Finanzas
- FIN-1 Cuentas (banco, efectivo, ahorro), movimientos (ingreso, gasto, transferencia) con fecha, importe, categoría, descripción, cuenta, tipo y notas; CRUD.
- FIN-2 Presupuestos y objetivos de ahorro.
- FIN-3 Importación CSV/XLSX en 8 pasos (archivo, lectura, columnas, vista previa, mapeo, duplicados, conflictos, confirmación).
- FIN-4 Duplicados: nunca importar ni sobrescribir automáticamente; mostrar ambos registros, motivo, y acciones ignorar / conservar existente / sustituir / son distintos. Identificador de importación y criterios configurables (fecha ± días, importe exacto, similitud de descripción, cuenta).
- FIN-5 Estadísticas: gastos/ingresos mensuales, balance, por categoría, evolución, presupuestos, ahorro, comparativas (Recharts).
- FIN-6 Suscripciones: servicio, importe, periodicidad, próximo pago, categoría, estado, notas, recordatorios. Sin pagos automáticos. Sin conexiones bancarias.

### 4.5 Segundo cerebro
- KNW-1 Notas con editor enriquecido: CRUD, favoritos, categorías, etiquetas, imágenes, enlaces, adjuntos, búsqueda.
- KNW-2 Documentos: PDF, DOCX, XLSX, TXT, Markdown, imágenes y otros; previsualización cuando sea posible (PDF, imágenes, texto/Markdown); almacenamiento controlado.
- KNW-3 Marcadores: URL, título, descripción, categoría, etiquetas, portada opcional, favoritos.
- KNW-4 Relaciones genéricas entre entidades (nota↔proyecto, documento↔nota, receta↔lista, idea↔tarea, objetivo↔proyecto…).
- KNW-5 Búsqueda global con filtros sobre notas, documentos, enlaces, proyectos, recetas, tareas y categorías (sin IA).

### 4.6 Alimentación
- FOOD-1 Recetas completas (foto, ingredientes con cantidad y unidad, raciones, tiempos, dificultad, pasos, categorías, etiquetas, notas, coste); editar, eliminar, duplicar, favoritas.
- FOOD-2 Planificador semanal (desayuno, comida, cena, otros) con arrastrar y soltar.
- FOOD-3 Listas de la compra: manual, desde recetas o desde el menú semanal combinando ingredientes iguales (misma unidad o unidad convertible), agrupar, marcar comprado, histórico.
- FOOD-4 Despensa: producto, cantidad, unidad, categoría, caducidad opcional, ubicación, notas; avisos de caducidad y reposición (stock mínimo).
- FOOD-5 Costes: precio manual por ingrediente; coste estimado de receta editable a mano.

### 4.7 Identidad digital
- ID-1 Cuentas/servicios: servicio, nombre, URL, usuario o correo, categoría (lista inicial del encargo), descripción, fecha de alta, notas, favorito.
- ID-2 Bitwarden por mecanismos oficiales: al pulsar una cuenta se abre su URL en una pestaña nueva para que la extensión oficial reconozca el dominio y autocomplete; acceso directo a la bóveda web (URL configurable, también Vaultwarden). La app NUNCA lee, guarda ni inyecta contraseñas.
- ID-3 Otros datos: licencias, claves de producto, redes WiFi, dominios, servidores, hosting, renovaciones, información técnica. Solo metadatos; el valor secreto (clave, contraseña WiFi…) vive en Bitwarden y aquí se guarda únicamente el nombre del elemento de Bitwarden como referencia.
- ID-4 Lanzador de accesos rápidos (widget): añadir, icono, nombre, categorías, favoritos, abrir URL.

### 4.8 Transversal
- AUTH-1 Registro (el primero crea el owner; después, solo por invitación del owner), login, logout, recuperación, sesiones (listar y cerrar), roles, permisos, perfil, preferencias.
- AUTH-2 Espacios privados y compartidos explícitos; nunca acceso a datos privados de otro usuario.
- NOTIF-1 Centro de notificaciones interno configurable (eventos, tareas, recordatorios, suscripciones, dominios, caducidades, compra, hábitos/objetivos, importación, conflictos).
- DATA-1 Exportación JSON/CSV/XLSX/PDF por módulo; copia completa y restauración.
- THEME-1 Temas, acento, fondos, preferencias visuales.

### 4.9 Fase posterior
- HOME (hogar) y TRIP (viajes) según el encargo, cuando lo principal esté estable. La arquitectura modular los admite sin cambios estructurales.

## 5. Fuera de alcance v1 (documentado, no se construye)
Bóveda propia de contraseñas, conexiones bancarias, precios externos, IA, acceso desde Internet, notificaciones push del sistema operativo/email (el envío por SMTP queda como opción configurable, no obligatoria), app nativa, colaboración en tiempo real.

## 6. Interpretaciones del encargo (ver DECISIONS.md)
- "Recuperación de acceso" sin servicios externos: códigos de recuperación de un solo uso + comando de restablecimiento local; SMTP opcional si el usuario lo configura.
- "Claves de producto / WiFi": solo metadatos, secreto en Bitwarden (NFR-6 prevalece).
- "Cambiar entre dispositivos": el diseño se guarda por breakpoint en servidor y se ve igual al iniciar sesión en otro dispositivo.

## 7. Criterios de aceptación globales
Los de la sección 20 del encargo, convertidos en casos de prueba en TEST_PLAN (QA). Nada se declara terminado sin prueba ejecutada y revisión APROBADA.
