# Registro de revisiones de Code Reviewer

Aquí están las revisiones de código y seguridad de Code Reviewer, para que no se queden solo en los comentarios de GitHub. Cada fichero `PR-NN.md` recoge las revisiones de ese PR en orden. El resultado vale para el commit indicado en cada revisión.

| PR | Tema | Resultado final | Commit |
|----|------|-----------------|--------|
| #2 | Documentación de arquitectura y seguridad | APROBADO | — |
| #3 | Esqueleto P0-07 | APROBADO con observaciones | — |
| #8 | Logger F1-02 | APROBADO (ReDoS corregido) | `b7599fb` |
| #17 | Prisma F1-01 | APROBADO | `2b7f404` |
| #19 | Docker Compose P0-08 | APROBADO con observaciones | `30d97dd` |
| #23 | Sistema de diseño F1-10 | APROBADO con observaciones | `21114f0` |
| #25 | Decisiones D-030 a D-032 | APROBADO con observaciones | `43ac90b` |
| #26 | Copias cifradas F1-15 | APROBADO con observaciones | `3ed94fc` |
| #27 | Redacción del logger (issue #20) | APROBADO con observaciones | `ea1d0ac` |
| #28 | Registro F1-03 | APROBADO con observaciones | `83ec32d` |

La auditoría de seguridad del 2 nov 2026, hecha sobre `main` en `7dd078b`, está en [AUDITORIA_2026-11-02_CODE_REVIEWER.md](AUDITORIA_2026-11-02_CODE_REVIEWER.md). Ninguna revisión garantiza que la aplicación sea totalmente segura.

## Pendiente (estado a 4 nov 2026)

- **No implementado todavía:** protección de rutas, permisos, aislamiento de datos entre usuarios (F1-05) y CSP con nonce (F1-06). Hasta entonces **no se deben meter datos reales**.
- **F1-04 (en revisión):** login, logout, cookie de sesión, rate limit en login y registro, IP en AuditLog cuando el runtime expone el socket, lista local de contraseñas comunes y traducción del error 23001 a 409. La protección de todas las rutas sigue siendo F1-05.
- **F1-06** debe fusionarse antes de cualquier PR que muestre contenido de usuarios.
- **F1-12:** `saveAppearance` tiene que sacar el `userId` de la sesión.
- **BAJO abiertos:** issues #21, #24, #29, #30 y #32 (test intermitente T-1).
- **Riesgos de GitHub (MEDIO), pendientes de decisión de Nacho:** todos los agentes comparten una cuenta admin con un token clásico guardado en claro en el ordenador compartido, y `main` no tiene protección de rama en el plan gratuito. Recomendación: un token fine-grained, sin el permiso `gist`, y activar las alertas de Dependabot.
- **Por revisar:** los PR de documentación abiertos tras la pausa (#31 y los que vengan).
