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

## Estado al cierre documental del 9 nov 2026

F1-04 y F1-05 están en `main`. F1-06 sigue fuera de `main`, en el PR #50, sin integrar. **No se deben meter datos reales.** El informe de este cierre decía, en su texto, que estaba preparado y no publicado. Esa exportación queda archivada en [`../cierre/2026-11-09/fuentes/CR_PR50_canvas_da6f00ee.txt`](../cierre/2026-11-09/fuentes/CR_PR50_canvas_da6f00ee.txt). No es un comentario ni una review del PR #50, y este directorio no añade un `PR-50`. Los comentarios ya publicados del PR #49 se citan desde [`../cierre/2026-11-09/REGISTRO.md`](../cierre/2026-11-09/REGISTRO.md). `docs/OPERATIONS.md` no se toca aquí; la entrega de DevOps es el [PR #51](https://github.com/iarabaxgroup-dev/my-life-os/pull/51).

## Pendiente (fotografía del 4 nov 2026, conservada)

- **No implementado en aquella fecha:** login, sesiones, protección de rutas, permisos, aislamiento de datos entre usuarios y rate limit (F1-04), y CSRF y CSP con nonce (F1-06). El párrafo describe el 4 nov, no el 9 nov.
- **F1-04 debe traer:** rate limit en login y registro, la IP en AuditLog, la comprobación de contraseñas filtradas y la traducción del error 23001 a 409.
- **F1-06** debe fusionarse antes de cualquier PR que muestre contenido de usuarios.
- **F1-12:** `saveAppearance` tiene que sacar el `userId` de la sesión.
- **BAJO abiertos:** issues #21, #24, #29, #30 y #32 (test intermitente T-1).
- **Riesgos de GitHub (MEDIO), pendientes de decisión de Nacho:** todos los agentes comparten una cuenta admin con un token clásico guardado en claro en el ordenador compartido, y `main` no tiene protección de rama en el plan gratuito. Recomendación: un token fine-grained, sin el permiso `gist`, y activar las alertas de Dependabot.
- **Por revisar:** los PR de documentación abiertos tras la pausa (#31 y los que vengan).
