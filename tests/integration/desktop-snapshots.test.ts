import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NotFoundError, ValidationError } from "@/core/errors";
import {
  createDefaultDesktops,
  createDesktopSnapshot,
  deleteDesktop,
  listDesktopSnapshots,
  MAX_DESKTOP_SNAPSHOTS,
  restoreDesktopSnapshot,
  updateDesktop,
} from "@/modules/desktops";
import { createWidgetInstance, listDesktopWidgets } from "@/modules/widgets";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

let db: TestDatabase;
let prisma: PrismaClient;
let appPrisma: PrismaClient;

beforeAll(async () => {
  db = await startTestDatabase();
  prisma = new PrismaClient({ datasourceUrl: db.url });
  appPrisma = new PrismaClient({ datasourceUrl: db.appUrl });
}, 120_000);

afterAll(async () => {
  await appPrisma?.$disconnect();
  await prisma?.$disconnect();
  await db?.stop();
});

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "DesktopSnapshot", "WidgetInstance", "Desktop", "Notification", "FileObject", "RateLimit", "AuditLog", "UserPreference", "SpaceMember", "Space", "Session", "User" CASCADE',
  );
});

async function seedUser(email: string) {
  const user = await prisma.user.create({
    data: { email, passwordHash: "x", displayName: email.split("@")[0]! },
  });
  const space = await prisma.space.create({
    data: { name: "Espacio", type: "personal", ownerId: user.id },
  });
  await prisma.spaceMember.create({
    data: { spaceId: space.id, userId: user.id, role: "owner" },
  });
  const desktops = await createDefaultDesktops(appPrisma, { userId: user.id, spaceId: space.id });
  return { user, space, desktops };
}

describe("F2-09: instantáneas e historial bajo mylifeos_app", () => {
  it("conserva como máximo 20 instantáneas podando las más antiguas y restaura exactamente el estado guardado", async () => {
    const a = await seedUser("f209-a@example.test");
    const b = await seedUser("f209-b@example.test");
    const d1 = a.desktops[0]!;
    const d2 = a.desktops[1]!;

    await updateDesktop(appPrisma, { userId: a.user.id }, d1.id, {
      name: "General Base",
      background: { kind: "solid", color: "#123456", dim: 0.2 },
    });
    const beforeWidgets = await listDesktopWidgets(appPrisma, { userId: a.user.id }, d1.id);
    const { snapshot: baseSnap } = await createDesktopSnapshot(
      appPrisma,
      { userId: a.user.id },
      d1.id,
      { reason: "manual", label: "Estado base" },
    );

    await updateDesktop(appPrisma, { userId: a.user.id }, d1.id, {
      name: "General Modificado",
      background: { kind: "preset", preset: "aurora", dim: 0.1 },
    });
    await createWidgetInstance(appPrisma, { userId: a.user.id }, d1.id, {
      type: "quick-launcher",
      size: "L",
    });
    const modifiedWidgets = await listDesktopWidgets(appPrisma, { userId: a.user.id }, d1.id);
    expect(modifiedWidgets.widgets.length).toBe(beforeWidgets.widgets.length + 1);

    const restored = await restoreDesktopSnapshot(
      appPrisma,
      { userId: a.user.id },
      d1.id,
      baseSnap.id,
    );
    expect(restored.desktop.name).toBe("General Base");
    expect(restored.desktop.background).toEqual({ kind: "solid", color: "#123456", dim: 0.2 });
    expect(
      restored.widgets.map((w) => ({ type: w.type, size: w.size, layouts: w.layouts })),
    ).toEqual(
      beforeWidgets.widgets.map((w) => ({ type: w.type, size: w.size, layouts: w.layouts })),
    );
    expect(restored.layoutVersion).toBe(modifiedWidgets.layoutVersion + 1);

    const listedAfterRestore = await listDesktopSnapshots(appPrisma, { userId: a.user.id }, d1.id);
    expect(listedAfterRestore.snapshots[0]?.reason).toBe("pre_restore");

    for (let i = 1; i <= 25; i += 1) {
      await createDesktopSnapshot(appPrisma, { userId: a.user.id }, d2.id, {
        reason: "manual",
        label: `Snap ${i}`,
      });
    }
    const d2Snaps = await listDesktopSnapshots(appPrisma, { userId: a.user.id }, d2.id);
    expect(d2Snaps.snapshots).toHaveLength(MAX_DESKTOP_SNAPSHOTS);
    expect(d2Snaps.snapshots[0]?.label).toBe("Snap 25");
    expect(d2Snaps.snapshots.some((s) => s.label === "Snap 1")).toBe(false);

    await deleteDesktop(appPrisma, { userId: a.user.id }, d2.id);
    const preDeleteRow = await prisma.desktopSnapshot.findFirst({
      where: { desktopId: d2.id, reason: "pre_delete" },
    });
    expect(preDeleteRow).not.toBeNull();

    await expect(
      createDesktopSnapshot(appPrisma, { userId: a.user.id }, d1.id, { extra: true }),
    ).rejects.toThrow(ValidationError);

    await expect(
      listDesktopSnapshots(appPrisma, { userId: a.user.id }, b.desktops[0]!.id),
    ).rejects.toThrow(NotFoundError);

    await expect(
      restoreDesktopSnapshot(appPrisma, { userId: b.user.id }, d1.id, baseSnap.id),
    ).rejects.toThrow(NotFoundError);

    await expect(
      restoreDesktopSnapshot(appPrisma, { userId: a.user.id }, d1.id, d2Snaps.snapshots[0]!.id),
    ).rejects.toThrow(NotFoundError);
  });
});
