import { test, expect } from "@playwright/test";

async function openPos(page) {
  await page.addInitScript(() => {
    sessionStorage.setItem("adminToken", "e2e-admin-token");
    sessionStorage.setItem("adminUsername", "e2e-admin");
    sessionStorage.setItem("adminRole", "ADMIN");
  });
  await page.goto("/admin/select-store");
  await page.getByRole("button", { name: /offline store/i }).click();
  await expect(page).toHaveURL(/\/admin\/pos$/);
  await page.evaluate(() => sessionStorage.setItem("adminRole", "ADMIN"));
  await page.reload();
  await expect(page.locator(".pos-cashier")).toContainText("ADMIN");
  await expect(page.getByRole("button", { name: "Inventory", exact: true })).toBeVisible();
}

async function mockPosApi(page) {
  const state = {
    costInitialized: false,
    openingCostRequests: [],
    createdVariantRequests: [],
    receiptRequests: [],
  };

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api/, "");

    if (path === "/admin/pos/locations") {
      return route.fulfill({ json: [{ id: 1, name: "Main Store", code: "MAIN", active: true }] });
    }
    if (path === "/admin/pos/registers") {
      return route.fulfill({ json: [{ id: 1, registerCode: "MAIN", name: "Main Register", active: true }] });
    }
    if (path === "/admin/pos/shifts/current") {
      return route.fulfill({ json: null });
    }
    if (path === "/admin/pos/catalog") {
      return route.fulfill({ json: { products: [], stockCountLocked: false } });
    }
    if (path === "/admin/pos/sales") {
      return route.fulfill({ json: { content: [], number: 0, totalPages: 0, totalElements: 0 } });
    }
    if (path === "/admin/pos/shifts/history") {
      return route.fulfill({ json: { content: [], number: 0, totalPages: 0, totalElements: 0 } });
    }
    if (path === "/admin/products/archived") {
      return route.fulfill({ json: { content: [], items: [], number: 0, totalPages: 0, totalElements: 0 } });
    }
    if (path === "/admin/products") {
      return route.fulfill({ json: {
        content: [{ id: 11, name: "Demo Frame", category: "Eyeglasses", gender: "Unisex", price: 100, active: true, specifications: { brand: "Demo" } }],
        number: 0, totalPages: 1, totalElements: 1,
      } });
    }
    if (path === "/admin/products/11/variants" && request.method() === "GET") {
      return route.fulfill({ json: [] });
    }
    if (path === "/admin/products/11/variants" && request.method() === "POST") {
      state.createdVariantRequests.push(request.postDataJSON());
      return route.fulfill({ json: { id: 22, sku: "DEMO-MED-BLUE", variantName: "Medium / Blue", active: true } });
    }
    if (path === "/admin/inventory/receive" && request.method() === "POST") {
      state.receiptRequests.push(request.postDataJSON());
      return route.fulfill({ json: { locationId: 1, variantId: 22, onHandQuantity: 5, availableQuantity: 5, averageUnitCost: 500, costInitialized: true } });
    }
    if (path === "/admin/inventory/stock-counts/current") {
      return route.fulfill({ json: null });
    }
    if (path === "/admin/inventory/balances") {
      return route.fulfill({
        json: [{
          locationId: 1,
          variantId: 22,
          productId: 11,
          productName: "Demo Frame",
          variantName: "Black",
          sku: "DEMO-BLK",
          onHandQuantity: 5,
          reservedQuantity: 0,
          availableQuantity: 5,
          reorderLevel: 0,
          averageUnitCost: state.costInitialized ? 12.5 : null,
          costInitialized: state.costInitialized,
          inventoryValue: state.costInitialized ? 62.5 : null,
        }],
      });
    }
    if (path === "/admin/pos/reports/inventory") {
      return route.fulfill({ json: {
        locationId: 1, locationName: "Main Store", locationCode: "MAIN",
        variantCount: 1, onHandQuantity: 5, reservedQuantity: 0,
        availableQuantity: 5, lowStockCount: 0, items: [], itemsHasNext: false,
      } });
    }
    if (path === "/admin/auth/authorize-action" && request.method() === "POST") {
      return route.fulfill({ json: { authorizationToken: "e2e-inventory-authorization" } });
    }
    if (path === "/admin/inventory/opening-cost" && request.method() === "POST") {
      const body = request.postDataJSON();
      state.openingCostRequests.push({ body, headers: request.headers() });
      state.costInitialized = true;
      return route.fulfill({ json: {
        balance: { locationId: 1, variantId: 22, onHandQuantity: 5, costInitialized: true },
        averageUnitCost: body.unitCost,
        inventoryValue: 62.5,
        costInitialized: true,
      } });
    }
    if (path === "/admin/pos/reports/sales") {
      return route.fulfill({ json: {
        transactionCount: 2,
        subtotal: 300,
        discounts: 20,
        netSalesBeforeRefunds: 280,
        salesReversals: 0,
        recordedRefundPayments: 0,
        refunds: 0,
        exchangeCreditApplied: 0,
        netSalesAfterRefunds: 280,
        salesByPaymentMethod: { CASH: 280 },
        refundsByPaymentMethod: {},
        cashiers: [],
        daily: [],
        topProducts: [],
      } });
    }
    if (path === "/admin/pos/reports/costing") {
      return route.fulfill({ json: {
        locationId: 1,
        from: "2026-12-09",
        to: "2026-12-09",
        variantCount: 1,
        onHandQuantity: 5,
        reservedQuantity: 0,
        costedVariants: 1,
        uncostedVariants: 0,
        knownInventoryValue: 62.5,
        inventoryValuationComplete: true,
        inventoryValue: 62.5,
        saleLines: 2,
        onlineSaleLines: 0,
        onlineSales: 0,
        uncostedSaleLines: 0,
        costOfGoodsSold: 120,
        posCostOfGoodsSold: 120,
        onlineCostOfGoodsSold: 0,
        restockedReturnLines: 0,
        uncostedRestockLines: 0,
        returnedStockCost: 0,
        netCostOfGoodsSold: 120,
        netSales: 280,
        refunds: 0,
        grossProfit: 160,
        profitabilityComplete: true,
      } });
    }

    return route.fulfill({ json: {} });
  });

  return state;
}

test.describe("inventory costing and financial reports", () => {
  test("variant opening stock accepts a valid whole-rupee unit cost and sends it to the receipt API", async ({ page }) => {
    page.on("console", (message) => { if (message.type() === "error") console.log("BROWSER CONSOLE ERROR", message.text()); });
    page.on("pageerror", (error) => console.log("BROWSER PAGE ERROR", error.stack || error.message));
    const state = await mockPosApi(page);
    await openPos(page);
    await page.getByRole("button", { name: "Inventory", exact: true }).click();
    console.log("ACTIVE POS TAB", await page.locator(".pos-primary-link.active").allTextContents());
    console.log("INVENTORY SUBNAV", await page.locator(".pos-inventory-subnav").allTextContents());
    console.log("INVENTORY PAGE TEXT", (await page.locator("body").innerText()).slice(0, 1800));
    await page.getByRole("button", { name: "Product Management", exact: true }).click();
    await page.getByRole("button", { name: "Add Variant", exact: true }).click();

    const modal = page.locator(".pos-procurement-modal").last();
    await modal.getByLabel("Size").selectOption({ label: "Medium" });
    await modal.getByLabel("Colour").fill("Blue");
    await modal.getByLabel("Opening stock").fill("5");
    await modal.getByLabel("Purchase unit cost (₹)").fill("500");
    await modal.getByLabel("Staff password to receive opening stock").fill("test-password");
    await modal.getByRole("button", { name: "Create variant" }).click();

    await expect.poll(() => state.createdVariantRequests.length).toBe(1);
    await expect.poll(() => state.receiptRequests.length).toBe(1);
    expect(state.receiptRequests[0]).toMatchObject({
      locationId: 1,
      variantId: 22,
      quantity: 5,
      unitCost: "500.0000",
      reason: "Opening stock during variant creation",
    });
  });

  test("reports show weighted-average COGS, inventory value and gross profit", async ({ page }) => {
    await mockPosApi(page);
    await openPos(page);

    await page.getByRole("button", { name: "Reports", exact: true }).click();

    await expect(page.getByRole("heading", { name: "Sales, cost and profitability reports" })).toBeVisible();
    await expect(page.getByText("Gross profit", { exact: true })).toBeVisible();
    await expect(page.getByText("₹160.00")).toBeVisible();
    await expect(page.getByText("₹62.50", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Cost of goods sold", { exact: true }).first()).toBeVisible();
  });
});
