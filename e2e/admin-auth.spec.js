import { test, expect } from "@playwright/test";

test.describe("admin authentication", () => {
  test("shows the admin sign-in screen", async ({ page }) => {
    await page.goto("/admin");

    await expect(page.getByRole("heading", { name: /welcome back/i })).toBeVisible();
    await expect(page.getByPlaceholder("Enter username")).toBeVisible();
    await expect(page.getByPlaceholder("Enter password")).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign In" })).toBeEnabled();
  });

  test("shows a useful error when credentials are rejected", async ({ page }) => {
    await page.route("**/api/admin/auth/login", async (route) => {
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ message: "Invalid username or password" }),
      });
    });

    await page.goto("/admin");
    await page.getByPlaceholder("Enter username").fill("wrong-user");
    await page.getByPlaceholder("Enter password").fill("wrong-password");
    await page.getByRole("button", { name: "Sign In" }).click();

    await expect(page.getByText("Invalid username or password")).toBeVisible();
    await expect(page).toHaveURL(/\/admin$/);
    expect(await page.evaluate(() => sessionStorage.getItem("adminToken"))).toBeNull();
  });

  test("stores the authenticated session and enters store selection", async ({ page }) => {
    await page.route("**/api/admin/auth/login", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          token: "e2e-test-token",
          username: "e2e-admin",
          role: "ADMIN",
        }),
      });
    });

    await page.goto("/admin");
    await page.getByPlaceholder("Enter username").fill("e2e-admin");
    await page.getByPlaceholder("Enter password").fill("test-password");
    await page.getByRole("button", { name: "Sign In" }).click();

    await expect(page).toHaveURL(/\/admin\/select-store$/);
    expect(await page.evaluate(() => sessionStorage.getItem("adminToken"))).toBe("e2e-test-token");
    expect(await page.evaluate(() => sessionStorage.getItem("adminRole"))).toBe("ADMIN");
  });

  test("redirects unauthenticated users away from protected POS routes", async ({ page }) => {
    await page.goto("/admin/pos");

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { name: /welcome back/i })).toBeVisible();
  });
});
