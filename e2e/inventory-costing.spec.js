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
    reconstructionRequests: [],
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
    if (path === "/admin/products" || path === "/admin/products/archived") {
      return route.fulfill({ json: { content: [], items: [], number: 0, totalPages: 0, totalElements: 0 } });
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
    if (path === "/admin/inventory/reconstruct-cost" && request.method() === "POST") {
      state.reconstructionRequests.push({ url: request.url(), headers: request.headers() });
      state.costInitialized = true;
      return route.fulfill({ json: {
        balance: { locationId: 1, variantId: 22, onHandQuantity: 5, costInitialized: true },
        averageUnitCost: 12.5,
        inventoryValue: 62.5,
        costInitialized: true,
        method: "VERIFIED_MOVEMENT_LEDGER",
      } });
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
  test("admin can reconstruct opening cost only through the verified-ledger action", async ({ page }) => {
    const state = await mockPosApi(page);
    await openPos(page);

    await page.getByRole("button", { name: "Inventory", exact: true }).click();
    await page.getByRole("button", { name: "Opening Cost Setup", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Opening inventory cost setup" })).toBeVisible();
    await page.getByLabel("Admin password").fill("test-admin-password");
    await page.getByRole("button", { name: "Reconstruct from history" }).click();
    await page.getByRole("button", { name: "OK" }).click();

    await expect.poll(() => state.reconstructionRequests.length).toBe(1);
    expect(state.reconstructionRequests[0].url).toContain("variantId=22");
    expect(state.reconstructionRequests[0].headers["x-admin-action-authorization"])
      .toBe("e2e-inventory-authorization");
    await expect(page.getByText(/Historical cost reconstructed from verified receipt movements/i)).toBeVisible();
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
