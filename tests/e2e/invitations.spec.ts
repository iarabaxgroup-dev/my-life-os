import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { hashPassword } from "../../src/server/auth/password";
import { newPrisma } from "../helpers/e2e-shell-seed";

const APP = `http://127.0.0.1:${process.env.E2E_APP_PORT || 3100}`;
const ADMIN_PASS = "clave admin invitaciones e2e";
const INVITED_PASS = "clave invitado nueva cuenta e2e";

const createdUserIds: string[] = [];
const createdEmails: string[] = [];
let adminAccount: { userId: string; email: string } | null = null;
let invitedEmail = "";
let revokedEmail = "";

test.beforeAll(async () => {
  const prisma = newPrisma();
  try {
    const ts = Date.now();
    const adminEmail = `inv-admin-${ts}@ejemplo.com`;
    invitedEmail = `inv-user-${ts}@ejemplo.com`;
    revokedEmail = `inv-revoked-${ts}@ejemplo.com`;
    createdEmails.push(adminEmail, invitedEmail, revokedEmail);

    const hash = await hashPassword(ADMIN_PASS);
    const admin = await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash: hash,
        passwordNormalization: "nfc",
        displayName: "Admin Invitaciones",
        instanceRole: "admin",
      },
    });
    await prisma.space.create({
      data: {
        name: "Espacio Admin",
        type: "personal",
        ownerId: admin.id,
        members: { create: { userId: admin.id, role: "owner" } },
      },
    });
    createdUserIds.push(admin.id);
    adminAccount = { userId: admin.id, email: adminEmail };
  } finally {
    await prisma.$disconnect();
  }
});

test.afterAll(async () => {
  const prisma = newPrisma();
  try {
    const users = await prisma.user.findMany({
      where: { email: { in: createdEmails } },
      select: { id: true },
    });
    const allIds = Array.from(new Set([...createdUserIds, ...users.map((u) => u.id)]));
    await prisma.invitation.deleteMany({ where: { email: { in: createdEmails } } });
    if (allIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { userId: { in: allIds } } });
      await prisma.space.deleteMany({ where: { ownerId: { in: allIds } } });
      await prisma.user.deleteMany({ where: { id: { in: allIds } } });
    }
    await prisma.rateLimit.deleteMany({});
  } finally {
    await prisma.$disconnect();
  }
});

test("F1-09 ciclo completo: admin crea y revoca invitaciones, invitado acepta en /register (POST, no-store), user bloqueado con 403 y axe AA", async ({
  browser,
}) => {
  expect(adminAccount).not.toBeNull();
  const admin = adminAccount!;

  const adminCtx = await browser.newContext();
  const invitedCtx = await browser.newContext();
  try {
    const adminPage = await adminCtx.newPage();
    const invitedPage = await invitedCtx.newPage();

    // 1) Admin inicia sesión y abre /configuracion
    await adminPage.goto("/login");
    await adminPage.getByLabel("Correo").fill(admin.email);
    await adminPage.getByLabel("Contraseña").fill(ADMIN_PASS);
    await adminPage.getByRole("button", { name: "Entrar" }).click();
    await adminPage.waitForURL("**/inicio");

    await adminPage.goto("/configuracion");
    await expect(adminPage.getByRole("heading", { name: "Invitaciones" })).toBeVisible();
    const axeAdmin = await new AxeBuilder({ page: adminPage })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(axeAdmin.violations).toEqual([]);

    // 2) Admin crea invitación para invitedEmail (rol user) y captura token único
    const createResPromise = adminPage.waitForResponse(
      (r) => r.url().includes("/api/v1/admin/invitations") && r.request().method() === "POST",
    );
    await adminPage.getByLabel("Correo del invitado").fill(invitedEmail);
    await adminPage.getByLabel("Rol").selectOption("user");
    await adminPage.getByRole("button", { name: "Crear invitación" }).click();
    const createRes = await createResPromise;
    expect(createRes.status()).toBe(201);
    expect(createRes.headers()["cache-control"]).toContain("no-store");

    const tokenEl = adminPage.getByTestId("invitation-token-output");
    await expect(tokenEl).toBeVisible();
    const invitationToken = (await tokenEl.textContent())?.trim() ?? "";
    expect(invitationToken).toMatch(/^[A-Za-z0-9_-]{43}$/);

    // 3) Admin crea otra invitación y la revoca
    await adminPage.getByLabel("Correo del invitado").fill(revokedEmail);
    await adminPage.getByRole("button", { name: "Crear invitación" }).click();
    await expect(adminPage.getByTestId("invitations-list")).toContainText(revokedEmail);

    const revokedRow = adminPage.locator("li", { hasText: revokedEmail });
    await revokedRow.getByRole("button", { name: "Revocar" }).click();
    await expect(adminPage.getByTestId("invitations-list")).not.toContainText(revokedEmail);

    // 4) Al recargar /configuracion el token en claro no vuelve a aparecer en el HTML/SSR
    await adminPage.reload();
    await expect(adminPage.getByTestId("invitations-list")).toContainText(invitedEmail);
    expect(await adminPage.content()).not.toContain(invitationToken);

    // 5) El invitado abre /register (no-store + Registro cerrado intacto), despliega formulario POST y acepta
    const regPageRes = await invitedPage.goto("/register");
    expect(regPageRes?.headers()["cache-control"]).toContain("no-store");
    await expect(invitedPage.getByRole("heading", { name: "Registro cerrado" })).toBeVisible();
    await expect(invitedPage.getByLabel("Contraseña")).toHaveCount(0);

    await invitedPage.getByRole("button", { name: "Tengo un código de invitación" }).click();
    await expect(invitedPage.getByRole("heading", { name: "Aceptar invitación" })).toBeVisible();
    const formEl = invitedPage.locator("form");
    await expect(formEl).toHaveAttribute("method", "post");
    await expect(formEl).toHaveAttribute("action", "/register");

    const axeReg = await new AxeBuilder({ page: invitedPage })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(axeReg.violations).toEqual([]);

    await invitedPage.getByLabel("Nombre").fill("Persona Invitada");
    await invitedPage.getByLabel("Correo").fill(invitedEmail);
    await invitedPage.getByLabel("Contraseña").fill(INVITED_PASS);
    await invitedPage.getByLabel("Código de invitación").fill(invitationToken);
    await invitedPage.getByRole("button", { name: "Crear cuenta" }).click();

    await expect(invitedPage.getByRole("heading", { name: "Cuenta creada" })).toBeVisible();
    await invitedPage.getByRole("link", { name: "Ir a Inicio" }).click();
    await expect(invitedPage).toHaveURL(/\/inicio$/);

    // 6) El usuario con rol `user` NO ve el panel de invitaciones en SSR ni puede llamar a la API admin
    await invitedPage.goto("/configuracion");
    await expect(invitedPage.getByRole("heading", { name: "Configuración" })).toBeVisible();
    await expect(invitedPage.getByRole("heading", { name: "Invitaciones" })).toHaveCount(0);
    await expect(invitedPage.getByTestId("invitations-panel")).toHaveCount(0);

    const apiHeaders = {
      origin: APP,
      "x-requested-with": "myos",
      "content-type": "application/json",
    };
    const listAsUser = await invitedPage.request.get(`${APP}/api/v1/admin/invitations`);
    expect(listAsUser.status()).toBe(403);
    const createAsUser = await invitedPage.request.post(`${APP}/api/v1/admin/invitations`, {
      headers: apiHeaders,
      data: { email: "bloqueado@ejemplo.com" },
    });
    expect(createAsUser.status()).toBe(403);

    // 7) Reutilizar el token ya aceptado da 403 genérico (igual que registro abierto cerrado)
    const reuseRes = await invitedPage.request.post(`${APP}/api/v1/auth/register`, {
      headers: apiHeaders,
      data: {
        email: invitedEmail,
        password: INVITED_PASS,
        displayName: "Repetido",
        invitationToken,
      },
    });
    expect(reuseRes.status()).toBe(403);
    expect(await reuseRes.text()).toContain("Necesitas una invitación");
  } finally {
    await adminCtx.close();
    await invitedCtx.close();
  }
});
