import { PrismaClient } from "@prisma/client";
import {
  DEFAULT_WORKER_CRON,
  createTestNotificationForUser,
  defaultWorkerLogger,
  runWorkerTick,
  startWorker,
} from "./jobs";

interface CliArgs {
  once: boolean;
  testNotificationEmail: string | null;
  dedupeKey: string | null;
  title: string | null;
  body: string | null;
}

function parseArgs(argv: readonly string[]): CliArgs {
  const args: CliArgs = {
    once: false,
    testNotificationEmail: null,
    dedupeKey: null,
    title: null,
    body: null,
  };

  const iter = argv[Symbol.iterator]();
  for (let cur = iter.next(); !cur.done; cur = iter.next()) {
    const flag = cur.value;
    if (flag === "--once") {
      args.once = true;
    } else if (flag === "--test-notification") {
      const next = iter.next();
      if (!next.done) args.testNotificationEmail = next.value;
    } else if (flag === "--dedupe-key") {
      const next = iter.next();
      if (!next.done) args.dedupeKey = next.value;
    } else if (flag === "--title") {
      const next = iter.next();
      if (!next.done) args.title = next.value;
    } else if (flag === "--body") {
      const next = iter.next();
      if (!next.done) args.body = next.value;
    }
  }

  return args;
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL?.trim()) {
    defaultWorkerLogger.error("worker.env.missing", { variable: "DATABASE_URL" });
    process.exitCode = 1;
    return;
  }

  const args = parseArgs(process.argv.slice(2));
  const prisma = new PrismaClient();

  try {
    if (args.testNotificationEmail) {
      const result = await createTestNotificationForUser(prisma, {
        email: args.testNotificationEmail,
        dedupeKey: args.dedupeKey ?? undefined,
        title: args.title ?? undefined,
        body: args.body ?? undefined,
      });
      defaultWorkerLogger.info("worker.test_notification.completed", {
        created: result.created,
        skippedByPreference: result.skippedByPreference,
        notificationId: result.notificationId,
        dedupeKey: result.dedupeKey,
      });
      return;
    }

    if (args.once) {
      const result = await runWorkerTick(prisma);
      defaultWorkerLogger.info("worker.once.completed", {
        rulesExecuted: result.rulesExecuted,
        notificationsCreated: result.notificationsCreated,
        errors: result.errors.length,
      });
      return;
    }

    const cronExpression = process.env.WORKER_CRON?.trim() || DEFAULT_WORKER_CRON;
    const worker = startWorker({ db: prisma, cronExpression });

    let stopping = false;
    const shutdown = async (signal: string) => {
      if (stopping) return;
      stopping = true;
      defaultWorkerLogger.info("worker.shutdown", { signal });
      await worker.stop();
      await prisma.$disconnect();
      process.exit(0);
    };

    process.once("SIGINT", () => {
      void shutdown("SIGINT");
    });
    process.once("SIGTERM", () => {
      void shutdown("SIGTERM");
    });

    // Mantener el proceso vivo hasta recibir señal de apagado.
    await new Promise<void>(() => {});
  } catch (err) {
    defaultWorkerLogger.error("worker.fatal", {
      error: err instanceof Error ? err.message : "Error desconocido",
    });
    process.exitCode = 1;
  } finally {
    if (args.once || args.testNotificationEmail || process.exitCode) {
      await prisma.$disconnect();
    }
  }
}

void main();
