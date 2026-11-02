/**
 * Seed idempotente (F1-01). Solo datos FALSOS de desarrollo: un usuario demo con su Space
 * personal, membresía owner y preferencias. Todo con upsert por claves naturales, así que
 * ejecutarlo N veces deja el mismo estado. Se niega a correr en producción.
 * El usuario demo no puede iniciar sesión: su passwordHash no es un hash Argon2 válido.
 * Las plantillas, categorías y fondos por defecto llegarán con sus tablas (Fase 2+).
 */
import { PrismaClient } from "@prisma/client";

export const DEMO_EMAIL = "demo@example.invalid";

export async function seed(prisma: PrismaClient): Promise<void> {
  const user = await prisma.user.upsert({
    where: { email: DEMO_EMAIL },
    update: {},
    create: {
      email: DEMO_EMAIL,
      passwordHash: "!seed-no-login",
      displayName: "Demo",
      instanceRole: "admin",
    },
  });

  const existing = await prisma.space.findFirst({
    where: { ownerId: user.id, type: "personal" },
  });
  const space =
    existing ??
    (await prisma.space.create({
      data: { name: "Personal", type: "personal", ownerId: user.id },
    }));

  await prisma.spaceMember.upsert({
    where: { spaceId_userId: { spaceId: space.id, userId: user.id } },
    update: {},
    create: { spaceId: space.id, userId: user.id, role: "owner" },
  });

  await prisma.userPreference.upsert({
    where: { userId: user.id },
    update: {},
    create: { userId: user.id },
  });
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("El seed de desarrollo no se ejecuta en producción.");
  }
  const prisma = new PrismaClient();
  try {
    await seed(prisma);
    console.log("Seed aplicado.");
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1]?.endsWith("seed.ts")) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
