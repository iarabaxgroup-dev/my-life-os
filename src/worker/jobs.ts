import type { PrismaClient } from "@prisma/client";
import cron, { type ScheduledTask } from "node-cron";
import {
  processDueReminders,
  REMINDER_NOTIFICATION_TYPE,
  reminderDedupeKey,
  type ProcessDueRemindersResult,
} from "./reminders-job";

export {
  processDueReminders,
  REMINDER_NOTIFICATION_TYPE,
  reminderDedupeKey,
  type ProcessDueRemindersResult,
};

/** Expresión cron por defecto (ARCHITECTURE §8): cada 5 minutos. */
export const DEFAULT_WORKER_CRON = "*/5 * * * *";
export const WORKER_TEST_TYPE = "system.test";
export const DEFAULT_TEST_TITLE = "Notificación de prueba del worker";
export const DEFAULT_TEST_BODY =
  "El worker de tareas programadas está activo y conectado a la base de datos.";

export interface WorkerRule {
  readonly name: string;
  readonly run: (db: PrismaClient, now: Date) => Promise<number>;
}

/**
 * Reglas registradas en F1-14: cron base vacío. Los módulos de Fase 3+
 * añadirán aquí sus evaluadores periódicos (recordatorios, suscripciones, etc.).
 */
export const remindersDueRule: WorkerRule = {
  name: "reminders.due",
  run: async (db, now) => {
    const res = await processDueReminders(db, now);
    return res.notificationsCreated;
  },
};

export const DEFAULT_WORKER_RULES: readonly WorkerRule[] = [remindersDueRule];

export interface WorkerTickResult {
  ranAt: string;
  rulesExecuted: number;
  notificationsCreated: number;
  errors: Array<{ rule: string; message: string }>;
}

export interface TestNotificationResult {
  created: boolean;
  skippedByPreference: boolean;
  notificationId: string | null;
  dedupeKey: string;
}

export interface WorkerLogger {
  info(event: string, fields?: Record<string, unknown>): void;
  warn(event: string, fields?: Record<string, unknown>): void;
  error(event: string, fields?: Record<string, unknown>): void;
}

export const defaultWorkerLogger: WorkerLogger = {
  info(event, fields) {
    process.stdout.write(
      `${JSON.stringify({ level: "info", ts: new Date().toISOString(), event, ...fields })}\n`,
    );
  },
  warn(event, fields) {
    process.stderr.write(
      `${JSON.stringify({ level: "warn", ts: new Date().toISOString(), event, ...fields })}\n`,
    );
  },
  error(event, fields) {
    process.stderr.write(
      `${JSON.stringify({ level: "error", ts: new Date().toISOString(), event, ...fields })}\n`,
    );
  },
};

/**
 * Ejecuta una pasada de reglas del worker. En F1-14 el listado base está vacío.
 * Cada regla se aísla con try/catch para que un fallo puntual no tumbe el proceso.
 */
export async function runWorkerTick(
  db: PrismaClient,
  rules: readonly WorkerRule[] = DEFAULT_WORKER_RULES,
  now: Date = new Date(),
  log: WorkerLogger = defaultWorkerLogger,
): Promise<WorkerTickResult> {
  let notificationsCreated = 0;
  const errors: Array<{ rule: string; message: string }> = [];

  for (const rule of rules) {
    try {
      const created = await rule.run(db, now);
      notificationsCreated += Math.max(0, created);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Error desconocido";
      errors.push({ rule: rule.name, message });
      log.error("worker.rule.failed", { rule: rule.name, error: message });
    }
  }

  return {
    ranAt: now.toISOString(),
    rulesExecuted: rules.length,
    notificationsCreated,
    errors,
  };
}

/**
 * Genera una notificación de prueba idempotente desde el worker para un usuario activo
 * en su Space personal, respetando `NotificationPreference` y `@@unique([userId, dedupeKey])`.
 */
export async function createTestNotificationForUser(
  db: PrismaClient,
  params: {
    email?: string;
    userId?: string;
    dedupeKey?: string;
    title?: string;
    body?: string;
    now?: Date;
  },
): Promise<TestNotificationResult> {
  const normalizedEmail = params.email?.trim().toLowerCase();
  const user = params.userId
    ? await db.user.findFirst({
        where: { id: params.userId, status: "active", deletedAt: null },
        select: { id: true },
      })
    : normalizedEmail
      ? await db.user.findFirst({
          where: { email: normalizedEmail, status: "active", deletedAt: null },
          select: { id: true },
        })
      : null;

  if (!user) {
    throw new Error("Usuario activo no encontrado para la notificación de prueba");
  }

  const space = await db.space.findFirst({
    where: {
      ownerId: user.id,
      type: "personal",
      deletedAt: null,
      members: { some: { userId: user.id } },
    },
    select: { id: true },
  });

  if (!space) {
    throw new Error("Space personal activo no encontrado para el usuario");
  }

  const pref = await db.notificationPreference.findUnique({
    where: { userId_type: { userId: user.id, type: WORKER_TEST_TYPE } },
    select: { enabled: true },
  });

  const now = params.now ?? new Date();
  const dedupeKey =
    params.dedupeKey?.trim() || `worker:test:${user.id}:${now.toISOString().slice(0, 16)}`;

  if (pref && !pref.enabled) {
    return {
      created: false,
      skippedByPreference: true,
      notificationId: null,
      dedupeKey,
    };
  }

  const title = (params.title ?? DEFAULT_TEST_TITLE).trim().slice(0, 200);
  const body = (params.body ?? DEFAULT_TEST_BODY).trim().slice(0, 2000);

  const inserted = await db.notification.createMany({
    data: [
      {
        userId: user.id,
        spaceId: space.id,
        type: WORKER_TEST_TYPE,
        title,
        body,
        dedupeKey,
      },
    ],
    skipDuplicates: true,
  });

  const row = await db.notification.findUnique({
    where: { userId_dedupeKey: { userId: user.id, dedupeKey } },
    select: { id: true },
  });

  return {
    created: inserted.count === 1,
    skippedByPreference: false,
    notificationId: row?.id ?? null,
    dedupeKey,
  };
}

export interface RunningWorker {
  readonly cronExpression: string;
  readonly task: ScheduledTask;
  runOnce: (now?: Date) => Promise<WorkerTickResult>;
  stop: () => Promise<void>;
}

/**
 * Arranca el planificador `node-cron` con expresión validada y `noOverlap: true`.
 */
export function startWorker(options: {
  db: PrismaClient;
  cronExpression?: string;
  rules?: readonly WorkerRule[];
  logger?: WorkerLogger;
}): RunningWorker {
  const cronExpression = options.cronExpression?.trim() || DEFAULT_WORKER_CRON;
  if (!cron.validate(cronExpression)) {
    throw new Error(`Expresión cron no válida: ${cronExpression}`);
  }
  const rules = options.rules ?? DEFAULT_WORKER_RULES;
  const log = options.logger ?? defaultWorkerLogger;

  const runOnce = (now?: Date) => runWorkerTick(options.db, rules, now, log);

  const task = cron.schedule(
    cronExpression,
    async () => {
      const result = await runOnce();
      log.info("worker.tick.completed", {
        rulesExecuted: result.rulesExecuted,
        notificationsCreated: result.notificationsCreated,
        errors: result.errors.length,
      });
    },
    {
      name: "mylifeos-notifications",
      noOverlap: true,
    },
  );

  log.info("worker.started", { cronExpression, rulesCount: rules.length });

  return {
    cronExpression,
    task,
    runOnce,
    async stop() {
      await task.stop();
      await task.destroy();
      log.info("worker.stopped");
    },
  };
}
