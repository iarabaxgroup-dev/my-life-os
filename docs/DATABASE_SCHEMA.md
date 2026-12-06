# MY LIFE OS — DATABASE_SCHEMA.md
Versión 0.1 (diseño inicial) · PostgreSQL 18 + Prisma · Product Manager

Convenciones: ids `uuid` (v7, ordenables) · `createdAt`, `updatedAt` en todas · `deletedAt` (borrado lógico) en entidades de usuario · todo dato de dominio lleva `spaceId` (FK a Space, `ON DELETE CASCADE`) e índice compuesto `(spaceId, …)` · importes en `Decimal(14,2)` + `currency` (ISO, por defecto EUR) · fechas en UTC, zona del usuario en preferencias.

## 1. Identidad, espacios y seguridad (Fase 1)
| Tabla | Campos clave | Notas |
|---|---|---|
| User | id, email (único, citext), passwordHash, passwordNormalization (`raw`/`nfc`, default `raw`), displayName, avatarFileId?, instanceRole (`admin`/`user`), status, lastLoginAt | Hash Argon2id. D-033: la marca dice si el hash es del UTF-8 exacto o de la forma NFC. No se guarda la contraseña. |
| Session | id, userId, tokenHash (único), expiresAt, ip, userAgent, lastSeenAt | Token nunca en claro. |
| RecoveryCode | id, userId, codeHash, usedAt? | 10 códigos de un uso. |
| Invitation | id, email, tokenHash, invitedById, role (`InstanceRole`), expiresAt, acceptedAt? | Registro tras el primer owner. |
| Space | id, name, type (`personal`/`shared`), ownerId, deletedAt? | Un personal por usuario. |
| SpaceMember | spaceId, userId, role (`owner`/`editor`/`viewer`) | PK compuesta. |
| UserPreference | userId (PK), theme (`dark`/`light`/`system`), accentColor (una de las claves de `ACCENTS` en `src/ui/tokens.ts`, validada con Zod y con CHECK en BD sobre las 6 claves; def `indigo`), appearanceStyle (enum `standard`/`liquidGlass`, def `standard`, D-039), locale (`es-ES`), timezone (zona IANA validada en el servicio), startDesktopId?, maxDesktops (1..10, def 3; no puede fijarse por debajo del número de escritorios actuales, DSK-3), reducedMotion, reducedTransparency (def `false`, D-039), notificationSettings JSON | CHECK maxDesktops BETWEEN 1 AND 10. |
| AuditLog | id, userId?, spaceId?, action, entityType?, entityId?, ip, metadata JSON, createdAt | Solo inserción. |
| RateLimit | key, windowStart, count | O caché en memoria con respaldo BD. |
| FileObject | id, spaceId, uploaderId, storageKey, originalName, mimeType, sizeBytes, sha256, kind (`background`/`attachment`/`document`/`image`), deletedAt? | Archivo fuera de public. |

## 2. Escritorios y widgets (Fase 2)
| Tabla | Campos clave | Notas |
|---|---|---|
| Desktop | id, userId, spaceId, name, position, isStart, background JSON `{kind: preset|image|color|gradient, value, fileId?, dim 0-100, focalX, focalY, fit}`, layoutVersion int | UNIQUE(userId, position). Límite comprobado en servicio dentro de transacción `SERIALIZABLE`. |
| WidgetInstance | id, desktopId, type, config JSON, appearance JSON, layouts JSON `{lg,md,sm}`, hidden bool | `type` validado contra el registro en código. |
| DesktopSnapshot | id, desktopId, data JSON (desktop + widgets), reason, createdAt | Últimas 20. |
| DesktopTemplate | id, ownerId? (null = sistema), name, description, data JSON | Seed: "General", "Organización", "Personal", "Finanzas", "Cocina". |
| Favorite | id, userId, entityType, entityId, position | Favoritos de la barra de navegación. |

## 3. Organización (Fase 3)
| Tabla | Campos clave |
|---|---|
| Category | id, spaceId, module (`task`/`event`/`habit`/`goal`/`note`/`link`/`recipe`/`finance`/`pantry`/`account`…), name, color, icon |
| Tag | id, spaceId, name (UNIQUE spaceId+name) + tablas puente `TaskTag`, `NoteTag`, `LinkTag`, `RecipeTag`, `DocumentTag` |
| Project | id, spaceId, name, description, status, color, dueDate? |
| Task | id, spaceId, projectId?, parentId? (subtareas), title, description, status (`pending`/`in_progress`/`completed`/`cancelled`), priority (1-4), dueAt?, startAt?, completedAt?, categoryId?, position, searchVector |
| Reminder | id, spaceId, entityType, entityId, remindAt, sentAt? | Genérico para tareas, eventos, suscripciones… |
| CalendarEvent | id, spaceId, title, description, startAt, endAt, allDay, rrule?, exdates[], timezone, categoryId?, color?, taskId? |
| Habit | id, spaceId, name, frequency JSON (diaria / X días por semana / días concretos), targetPerPeriod, startDate, archivedAt? |
| HabitLog | id, habitId, date, value | UNIQUE(habitId, date). Rachas calculadas. |
| Goal | id, spaceId, name, description, dueDate?, priority, categoryId?, progressMode (`manual`/`tasks`), progress 0-100 |
| GoalLink | goalId, entityType (`task`/`project`), entityId |

## 4. Segundo cerebro (Fase 4)
| Tabla | Campos clave |
|---|---|
| Note | id, spaceId, title, contentJson (Tiptap), contentText, isFavorite, isIdea, categoryId?, searchVector |
| Document | id, spaceId, fileId, title, description, categoryId?, extractedText?, searchVector |
| Link | id, spaceId, url, title, description, coverFileId?, categoryId?, isFavorite, searchVector |
| Attachment | id, spaceId, fileId, entityType, entityId |
| Relation | id, spaceId, fromType, fromId, toType, toId, kind? | UNIQUE(from,to). Relaciones genéricas entre cualquier entidad (KNW-4); integridad comprobada en servicio + limpieza al borrar. |

## 5. Alimentación (Fase 5)
| Tabla | Campos clave |
|---|---|
| Ingredient | id, spaceId, name (normalizado), defaultUnit, category, pricePerUnit?, priceUnit? |
| Unit | code (`g`,`kg`,`ml`,`l`,`ud`,`cda`,`cdta`…), dimension (`mass`/`volume`/`count`), factorToBase | Conversión para combinar listas. |
| Recipe | id, spaceId, name, photoFileId?, description, servings, prepMinutes, cookMinutes, difficulty, notes, isFavorite, manualCost?, categoryId?, searchVector |
| RecipeIngredient | id, recipeId, ingredientId, quantity, unit, note, position |
| RecipeStep | id, recipeId, position, text |
| MealPlanEntry | id, spaceId, date, slot (`breakfast`/`lunch`/`dinner`/`other`), recipeId?, customText?, servings |
| ShoppingList | id, spaceId, name, status (`active`/`archived`), sourceWeek? |
| ShoppingItem | id, listId, ingredientId?, name, quantity, unit, group, checked, sourceRecipeId? |
| PantryItem | id, spaceId, ingredientId?, name, quantity, unit, minQuantity?, categoryId?, location, expiresOn?, notes |

## 6. Finanzas (Fase 6)
| Tabla | Campos clave |
|---|---|
| FinanceAccount | id, spaceId, name, type (`bank`/`cash`/`savings`/`credit`/`other`), currency, openingBalance, archivedAt? |
| Transaction | id, spaceId, accountId, type (`income`/`expense`/`transfer`), date, amount (>0), categoryId?, description, notes, transferAccountId?, importBatchId?, importFingerprint?, externalRef? | Índices (spaceId, date), (accountId, date), (spaceId, importFingerprint). |
| Budget | id, spaceId, categoryId?, period (`monthly`/`yearly`), amount, startMonth |
| SavingsGoal | id, spaceId, name, targetAmount, currentAmount, dueDate?, accountId? |
| Subscription | id, spaceId, serviceName, amount, currency, periodicity (`weekly`/`monthly`/`quarterly`/`yearly`), nextPaymentOn, categoryId?, status (`active`/`paused`/`cancelled`), notes, digitalServiceId? |
| ImportProfile | id, spaceId, name, columnMapping JSON, dateFormat, decimalSeparator, matchRules JSON `{dateToleranceDays, amountExact, descriptionSimilarity 0-1, sameAccount}` |
| ImportBatch | id, spaceId, fileId, profileId?, status (`parsed`/`reviewing`/`committed`/`discarded`), stats JSON |
| ImportRow | id, batchId, rowNumber, raw JSON, parsed JSON, status (`new`/`duplicate_candidate`/`conflict`/`accepted`/`skipped`), matchedTransactionId?, matchReason JSON, resolution (`ignore`/`keep_existing`/`replace`/`both_distinct`)? | Nada se escribe en Transaction hasta la confirmación. |

## 7. Identidad digital (Fase 7)
| Tabla | Campos clave |
|---|---|
| DigitalService | id, spaceId, service, name, url, loginIdentifier (usuario/correo), categoryId?, description, registeredOn?, notes, isFavorite, bitwardenItemName? | Sin contraseñas. |
| DigitalAsset | id, spaceId, kind (`license`/`product_key`/`wifi`/`domain`/`server`/`hosting`/`other`), name, provider?, renewalOn?, expiresOn?, metadata JSON (no secreto: SSID, IP, versión…), bitwardenItemName?, serviceId? | Valores secretos solo en Bitwarden. |
| LauncherItem | id, userId, desktopWidgetId?, label, url, icon (lucide name o fileId), categoryId?, isFavorite, position |

## 8. Notificaciones (Fase 1 base, se alimenta en cada fase)
| Tabla | Campos clave |
|---|---|
| Notification | id, userId, spaceId, type, title, body, entityType?, entityId?, dueAt?, readAt?, dedupeKey (UNIQUE por `(userId, dedupeKey)`) |
| NotificationPreference | userId, type, enabled, leadDays? |

## 9. Hogar y Viajes (Fase 8, esbozo)
Home: `Appliance`, `Warranty`, `Invoice` (FileObject), `Repair`, `MaintenanceTask` (reutiliza Task/Reminder), gastos vía Transaction con categoría.
Trips: `Trip`, `Destination`, `ItineraryItem`, `Booking`, `Accommodation`, `TransportLeg`, `PackingList` (reutiliza ShoppingList genérica), fotos vía FileObject, presupuesto vía Budget.

## 10. Integridad y migraciones
- FKs con `ON DELETE CASCADE` desde Space; `SET NULL` para categorías.
- Migraciones Prisma versionadas; ninguna migración destructiva sin copia previa y aprobación (regla del equipo).
- Seeds idempotentes.


> **Pendiente conocido (auditoría 2 nov 2026):** los registros con `deletedAt` todavía no se filtran en ninguna consulta; no existe servicio de borrado de usuario (el 23001 de `Restrict` llega sin traducir a 409, D-029); `AuditLog` aún admite UPDATE/DELETE hasta el REVOKE de F1-16; `startDesktopId` no tiene FK hasta que exista `Desktop` (Fase 2).
>
> **Actualización 9 nov 2026 (F1-04, fusionado en `8382abf`):** `toHttpError` traduce el 23001 a 409, también cuando Prisma lo entrega como P2010 con `meta.code` igual a `23001`. Otro SQLSTATE sigue siendo 500. D-034, al leer una sesión de una cuenta inactiva o borrada, revoca todas las suyas. El conteo del registro no filtra `deletedAt` (D-031). `AuditLog` sigue siendo modificable hasta F1-16.
>
> **Actualización 9 nov 2026 (F1-05, en `main` desde el squash `862e7e1`):** la migración `20261109180000_revoke_sessions_on_account_transition` añade un trigger. Si `status` o `deletedAt` cambian, borra las sesiones de esa cuenta en la misma transacción. No quita columnas. No hay listados de dominio que filtrar; el acceso a un Space exige cuenta activa y Space sin `deletedAt`. `SpaceMember` no tiene `deletedAt`. D-035 acepta ese alcance sin API ni script de baja. El caso sin observación no es una limitación residual. La frase anterior «en revisión» y «verificación pendiente» describía el momento previo al merge. Los informes de CR y QA están en los comentarios del PR #49. CR-49-1 era una observación BAJO y no cambia el trigger ni el esquema. El conteo del registro no filtra `deletedAt`.
>
> **Actualización 23 nov 2026 (CR-49-1):** no hay migración nueva. El bloqueo al crear una sesión está en `createSession` (`SELECT … FOR UPDATE` y relectura de `status`/`deletedAt`), no en un trigger de `INSERT`. El trigger de la transición se mantiene. Un `INSERT` solo no bastaba: el `UPDATE` de esas columnas toma `FOR NO KEY UPDATE`, compatible con el `FOR KEY SHARE` de la clave ajena. Este seguimiento quedó fusionado en `main` (`87bba98`, squash del PR #54) el 23 nov 2026, 10:32 (hora de Londres). F1-05 sigue COMPLETED y no se reabre.
