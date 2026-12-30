import { expect, test, type Page } from "@playwright/test";

const IS_PRODUCTION = process.env.E2E_PRODUCTION === "1";

interface BoxRect {
  id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Comprueba que los rectángulos DOM reales de todos los widgets no se solapan (tolerancia 1 px). */
async function assertNoDomOverlaps(page: Page) {
  await expect(async () => {
    const rects = await page.locator("[data-widget-id]").evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return {
          id: el.getAttribute("data-widget-id") ?? "",
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
        };
      }),
    );
    expect(rects.length).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < rects.length; i += 1) {
      const a = rects[i] as BoxRect;
      expect(a.right - a.left).toBeGreaterThan(40);
      expect(a.bottom - a.top).toBeGreaterThan(40);
      for (let j = i + 1; j < rects.length; j += 1) {
        const b = rects[j] as BoxRect;
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        expect(
          overlapX > 1 && overlapY > 1,
          `Solape DOM entre ${a.id} y ${b.id}: overlapX=${overlapX}, overlapY=${overlapY}`,
        ).toBe(false);
      }
    }
  }).toPass({ timeout: 3000 });
}

test.describe("F2-01 spike de cuadrícula (react-grid-layout)", () => {
  test("devuelve 404 en producción y funciona en desarrollo", async ({ page }) => {
    const res = await page.goto("/dev/grid");
    if (IS_PRODUCTION) {
      expect(res?.status()).toBe(404);
      return;
    }
    expect(res?.status()).toBe(200);
    await expect(page.locator("[data-grid-spike]")).toBeVisible();
  });

  test("escritorio lg (12 cols): lectura bloqueada, edición permite arrastrar y redimensionar sin solapes", async ({
    page,
  }) => {
    test.skip(IS_PRODUCTION, "/dev/grid es solo desarrollo/tests (404 en producción)");

    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dev/grid");

    const root = page.locator("[data-grid-spike]");
    await expect(root).toHaveAttribute("data-breakpoint", "lg");
    await expect(root).toHaveAttribute("data-cols", "12");
    await expect(root).toHaveAttribute("data-edit-mode", "false");
    await expect(root).toHaveAttribute("data-overlaps", "false");
    await assertNoDomOverlaps(page);

    const clockWidget = page.locator('[data-widget-id="clock"]');
    const initialRect = await clockWidget.getAttribute("data-widget-rect");
    expect(initialRect).toBe("0,0,4,2");

    // Fuera de modo edición, arrastrar el asa NO mueve el widget
    const handle = clockWidget.locator(".grid-drag-handle");
    const boxLocked = await handle.boundingBox();
    expect(boxLocked).not.toBeNull();
    if (boxLocked) {
      await page.mouse.move(boxLocked.x + boxLocked.width / 2, boxLocked.y + boxLocked.height / 2);
      await page.mouse.down();
      await page.mouse.move(boxLocked.x + 500, boxLocked.y + 300, { steps: 10 });
      await page.mouse.up();
    }
    await expect(clockWidget).toHaveAttribute("data-widget-rect", "0,0,4,2");

    // Activar modo edición
    await page.getByRole("button", { name: "Activar modo edición" }).click();
    await expect(root).toHaveAttribute("data-edit-mode", "true");

    // Arrastrar `clock` hacia abajo y la derecha
    const boxEdit = await handle.boundingBox();
    expect(boxEdit).not.toBeNull();
    if (boxEdit) {
      await page.mouse.move(boxEdit.x + boxEdit.width / 2, boxEdit.y + boxEdit.height / 2);
      await page.mouse.down();
      await page.mouse.move(boxEdit.x + 480, boxEdit.y + 280, { steps: 15 });
      await page.mouse.up();
    }
    await expect(clockWidget).not.toHaveAttribute("data-widget-rect", "0,0,4,2");
    await expect(root).toHaveAttribute("data-overlaps", "false");
    await assertNoDomOverlaps(page);

    // Redimensionar `notes` usando el asa SE
    const notesWidget = page.locator('[data-widget-id="notes"]');
    const notesBefore = await notesWidget.getAttribute("data-widget-rect");
    const resizeHandle = notesWidget.locator(".react-resizable-handle-se");
    await expect(resizeHandle).toBeVisible();
    const rBox = await resizeHandle.boundingBox();
    expect(rBox).not.toBeNull();
    if (rBox) {
      await page.mouse.move(rBox.x + rBox.width / 2, rBox.y + rBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(rBox.x + 220, rBox.y + 120, { steps: 12 });
      await page.mouse.up();
    }
    await expect(notesWidget).not.toHaveAttribute("data-widget-rect", notesBefore ?? "");
    await expect(root).toHaveAttribute("data-overlaps", "false");
    await assertNoDomOverlaps(page);

    // Sin desbordamiento horizontal ni errores de consola/CSP
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
    expect(errors).toEqual([]);
  });

  test("tablet md (8 cols): breakpoint correcto y cero solapes", async ({ page }) => {
    test.skip(IS_PRODUCTION, "/dev/grid es solo desarrollo/tests (404 en producción)");

    await page.setViewportSize({ width: 840, height: 1024 });
    await page.goto("/dev/grid");

    const root = page.locator("[data-grid-spike]");
    await expect(root).toHaveAttribute("data-breakpoint", "md");
    await expect(root).toHaveAttribute("data-cols", "8");
    await expect(root).toHaveAttribute("data-overlaps", "false");
    await assertNoDomOverlaps(page);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });

  test.describe("móvil sm (4 cols) con soporte táctil", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test("arrastre táctil en modo edición reordena sin solapes ni scroll horizontal", async ({
      page,
    }) => {
      test.skip(IS_PRODUCTION, "/dev/grid es solo desarrollo/tests (404 en producción)");

      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));

      await page.goto("/dev/grid");

      const root = page.locator("[data-grid-spike]");
      await expect(root).toHaveAttribute("data-breakpoint", "sm");
      await expect(root).toHaveAttribute("data-cols", "4");
      await expect(root).toHaveAttribute("data-overlaps", "false");
      await assertNoDomOverlaps(page);

      await page.getByRole("button", { name: "Activar modo edición" }).tap();
      await expect(root).toHaveAttribute("data-edit-mode", "true");

      // Verificar touch-action: none en el asa de arrastre en modo edición
      const clockWidget = page.locator('[data-widget-id="clock"]');
      const handle = clockWidget.locator(".grid-drag-handle");
      const touchAction = await handle.evaluate((el) => getComputedStyle(el).touchAction);
      expect(touchAction).toBe("none");

      // Arrastre táctil real a nivel de navegador (CDP Input.dispatchTouchEvent)
      const box = await handle.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        const startX = Math.round(box.x + box.width / 2);
        const startY = Math.round(box.y + box.height / 2);
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x: startX, y: startY, id: 1 }],
        });
        for (let step = 1; step <= 12; step += 1) {
          await cdp.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x: startX, y: startY + step * 30, id: 1 }],
          });
        }
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
        await cdp.detach();
      }

      await expect(clockWidget).not.toHaveAttribute("data-widget-rect", "0,0,4,2");
      await expect(root).toHaveAttribute("data-overlaps", "false");
      await assertNoDomOverlaps(page);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);
      expect(errors).toEqual([]);
    });
  });
});
