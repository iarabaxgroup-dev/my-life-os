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
| D-015 | 2026-11-02 | Por defecto la app escucha solo en `127.0.0.1`. El acceso LAN (`LAN_ACCESS=true`) exige HTTPS local con Caddy (cookies `Secure`); Postgres nunca se publica fuera de la red de Docker | Propuesta de Code Reviewer: por HTTP la cookie de sesión viajaría sin cifrar. | Aceptada |
| D-016 | 2026-11-02 | Protección de `main`: opciones (a) GitHub Pro ~4 USD/mes para proteger la rama en privado, (b) mantener gratuito y aplicar la regla por convención + CI, (c) segunda cuenta revisora para aprobaciones formales | El encargo prohíbe gastos sin autorización. Mientras tanto se aplica (b). | Pendiente de Nacho |
| D-017 | 2026-11-02 | Node 22 LTS en local, Docker y CI; Prisma 6.x fijado (probado por Senior Dev) | Node 20 sin soporte de seguridad desde abril 2026 (Code Reviewer). Subir a Prisma 7 se evalúa aparte. | Aceptada |
| D-018 | 2026-11-02 | PostgreSQL 18 en Compose y CI; `embedded-postgres` (misma versión mayor) para desarrollo y tests de integración en el ordenador compartido mientras no haya Docker | QA verificó PostgreSQL 18.6 real con embedded-postgres; misma versión en todos los entornos. | Aceptada |
| D-019 | 2026-11-02 | Scripts de instalación bloqueados por defecto; lista explícita en el repo (`pnpm.onlyBuiltDependencies`: prisma, @prisma/engines, @prisma/client, sharp, @node-rs/argon2) | Criterio de Code Reviewer: nunca desactivar el bloqueo globalmente. | Aceptada |
| D-020 | 2026-11-02 | Aislamiento: el servicio obtiene `userId` de la sesión y resuelve los Spaces de los que es miembro; toda consulta filtra por `spaceId ∈ spaces del usuario`. Una consulta por `id` sin ese filtro es motivo de rechazo | Une la propuesta de Code Reviewer (filtrar por usuario) con D-005 (espacios compartidos explícitos). | Aceptada |
| D-021 | 2026-11-02 | Secretos de §10.3 (claves de producto, WiFi, servidores): v1 solo referencia a Bitwarden. Alternativa: cifrado por campo con clave fuera de BD y Git | Decisión de producto de Nacho; mientras tanto, v1 = solo referencia (D-008). | Pendiente de Nacho |
