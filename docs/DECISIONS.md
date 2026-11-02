# MY LIFE OS — DECISIONS.md
Registro de decisiones técnicas (ADR breve). Estado: Aceptada · Propuesta · Pendiente de Nacho.

| ID | Fecha | Decisión | Motivo | Estado |
|---|---|---|---|---|
| D-001 | 2026-11-02 | Monolito modular Next.js 15 (UI + API) + worker + PostgreSQL en Docker Compose | Más simple y mantenible para uso personal; migrable a servidor. | Aceptada |
| D-002 | 2026-11-02 | react-grid-layout para la cuadrícula de escritorios; dnd-kit para listas y planificador | dnd-kit no ofrece rejilla con redimensionado y compactación; RGL sí. Se valida en spike F2-01. | Propuesta |
| D-003 | 2026-11-02 | Auth propia con sesiones en BD y Argon2id, sin Auth.js | El proveedor de credenciales de Auth.js obliga a JWT; queremos sesiones revocables y listables. | Aceptada |
| D-004 | 2026-11-02 | Recuperación de acceso con códigos de un uso + script local; SMTP opcional | Requisito de coste cero, sin servicio de correo obligatorio. | Aceptada |
| D-005 | 2026-11-02 | Todo dato de dominio pertenece a un Space (personal o compartido) | Prepara multiusuario y espacios compartidos explícitos sin rehacer el modelo. | Aceptada |
| D-006 | 2026-11-02 | exceljs en lugar de SheetJS (npm) para XLSX | La versión de SheetJS en npm arrastra vulnerabilidades conocidas. | Aceptada |
| D-007 | 2026-11-02 | Búsqueda global con PostgreSQL full-text (`spanish` + `unaccent`) y `pg_trgm` | Local, sin IA ni servicios externos. | Aceptada |
| D-008 | 2026-11-02 | Identidad digital solo con metadatos; secretos (contraseñas, claves de producto, WiFi) únicamente en Bitwarden, referenciados por nombre de elemento | Requisito de seguridad del encargo prevalece sobre "registrar claves". | Aceptada |
| D-009 | 2026-11-02 | Bitwarden: abrir URL en pestaña nueva para que la extensión autocomplete + enlace a la bóveda (URL configurable) | Único mecanismo oficial; no hay API para que una web rellene credenciales. | Aceptada |
| D-010 | 2026-11-02 | Archivos en volumen local fuera de `public/`, servidos por endpoint con permisos | Seguridad de documentos personales. | Aceptada |
| D-011 | 2026-11-02 | Notificaciones internas por polling (60 s) generadas por el worker; sin push | Coste cero y simplicidad. | Aceptada |
| D-012 | 2026-11-02 | Layouts guardados por breakpoint (lg/md/sm) en `WidgetInstance.layouts` | Experiencia móvil propia, no la de escritorio reducida. | Aceptada |
| D-013 | 2026-11-02 | Borrado lógico con papelera de 30 días en entidades principales | Evita pérdidas de datos personales. | Aceptada |
| D-014 | 2026-11-02 | pnpm como gestor de paquetes; solo dependencias JS puras o con binarios precompilados | El ordenador compartido no tiene compiladores (comprobado por QA). | Aceptada |
| D-015 | 2026-11-02 | Acceso LAN opcional (`LAN_ACCESS=true`) y HTTPS en LAN con Caddy (perfil opcional); por defecto solo localhost | No exponer sin configuración de seguridad. | Aceptada |
| D-016 | 2026-11-02 | Protección de `main`: opciones (a) GitHub Pro ~4 USD/mes para proteger la rama en privado, (b) mantener gratuito y aplicar la regla por convención + CI, (c) segunda cuenta revisora para aprobaciones formales | El encargo prohíbe gastos sin autorización. Mientras tanto se aplica (b). | Pendiente de Nacho |
