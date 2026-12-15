import { test, expect } from "@playwright/test";

const saleFixture = {
  id: 501,
  invoiceNumber: "NMK-E2E-501",
  customerName: "Test Customer",
  customerPhone: "9876543210",
  customerId: "E2E00001",
  locationId: 1,
  shiftId: 10,
  cashierUsername: "e2e-admin",
  subtotal: 100,
  discountAmount: 0,
  grandTotal: 100,
  balanceDue: 0,
  status: "COMPLETED",
  createdAt: "2026-12-09T10:00:00",
  items: [{
    id: 701, productId: 11, variantId: 22, sku: "DEMO-BLK",
    productName: "Demo Frame", variantName: "Black", quantity: 1,
    unitPrice: 100, lineTotal: 100,
  }],
  payments: [{ paymentMethod: "CASH", amount: 100, tenderedAmount: 100, changeAmount: 0 }],
};

const catalogFixture = {
  products: [{
    productId: 11, name: "Demo Frame", category: "Frames", gender: "Unisex",
    variants: [{
      variantId: 22, variantName: "Black", sku: "DEMO-BLK",
      sellingPrice: 100, availableQuantity: 8, reservedQuantity: 0,
    }],
  }],
  stockCountLocked: false,
};

async function openAuthenticatedPos(page) {
  await page.addInitScript(() => {
    sessionStorage.setItem("adminToken", "e2e-admin-token");
    sessionStorage.setItem("adminUsername", "e2e-admin");
    sessionStorage.setItem("adminRole", "ADMIN");
  });
  await page.goto("/admin/select-store");
  await page.getByRole("button", { name: /offline store/i }).click();
  await expect(page).toHaveURL(/\/admin\/pos$/);
  await expect(page.locator(".pos-cashier")).toContainText("ADMIN");
}

async function installWorkflowApi(page, { withHistory = false } = {}) {
  const state = {
    shift: null,
    checkout: null,
    returnRequest: null,
    exchangeRequest: null,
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
      return route.fulfill({ json: state.shift });
    }
    if (path === "/admin/pos/shifts/open" && request.method() === "POST") {
      state.shift = {
        id: 10, registerId: 1, locationId: 1, status: "OPEN",
        openedByUsername: "e2e-admin", openingFloat: 100, expectedCash: 100,
        openedAt: "2026-12-09T09:00:00",
      };
      return route.fulfill({ json: state.shift });
    }
    if (path === "/admin/pos/catalog") {
      return route.fulfill({ json: catalogFixture });
    }
    if (path === "/admin/pos/sales" && request.method() === "GET") {
      return route.fulfill({ json: {
        content: withHistory ? [saleFixture] : [],
        number: 0, totalPages: withHistory ? 1 : 0, totalElements: withHistory ? 1 : 0,
      } });
    }
    if (path === "/admin/pos/sales/501" && request.method() === "GET") {
      return route.fulfill({ json: saleFixture });
    }
    if (path === "/admin/pos/sales/501/returns" && request.method() === "GET") {
      return route.fulfill({ json: [] });
    }
    if (path === "/admin/pos/sales/501/exchange" && request.method() === "GET") {
      return route.fulfill({ json: [] });
    }
    if (path === "/admin/auth/authorize-action" && request.method() === "POST") {
      return route.fulfill({ json: { authorizationToken: "e2e-one-time-authorization" } });
    }
    if (path === "/admin/pos/checkout" && request.method() === "POST") {
      state.checkout = request.postDataJSON();
      return route.fulfill({ json: {
        ...saleFixture, id: 502, invoiceNumber: "NMK-E2E-502",
        customerName: state.checkout.customerName,
        customerPhone: state.checkout.customerPhone,
        shiftId: state.checkout.shiftId,
      } });
    }
    if (path === "/admin/pos/sales/501/returns" && request.method() === "POST") {
      state.returnRequest = request.postDataJSON();
      return route.fulfill({ json: {
        id: 801, returnNumber: "RET-E2E-801", refundTotal: 100,
        refundPayments: [{ paymentMethod: "CASH", amount: 100 }],
      } });
    }
    if (path === "/admin/pos/sales/501/exchange" && request.method() === "POST") {
      state.exchangeRequest = request.postDataJSON();
      return route.fulfill({ json: {
        id: 901, returnNumber: "RET-EX-E2E-901", replacementInvoiceNumber: "NMK-E2E-902",
        returnedValue: 100, replacementValue: 100, creditApplied: 100,
        amountCollected: 0, actualRefund: 0,
      } });
    }
    if (path.startsWith("/admin/pos/reports/")) {
      return route.fulfill({ json: {} });
    }
    if (path === "/admin/pos/shifts/history") {
      return route.fulfill({ json: { content: [], number: 0, totalPages: 0, totalElements: 0 } });
    }
    if (path === "/admin/products" || path === "/admin/products/archived") {
      return route.fulfill({ json: { content: [], items: [], number: 0, totalPages: 0, totalElements: 0 } });
    }
    return route.fulfill({ json: {} });
  });
  return state;
}

async function openCashierShift(page) {
  const register = page.getByLabel("Register");
  await expect(register.locator('option[value="1"]')).toHaveCount(1);
  await register.selectOption("1");
  await expect(page.getByLabel("Opening cash float (₹)")).toBeEnabled();
  await page.getByLabel("Opening cash float (₹)").fill("100");
  await page.getByRole("button", { name: "Review opening cash" }).click();
  await expect(page.getByRole("heading", { name: "Confirm opening cash" })).toBeVisible();
  await page.getByRole("button", { name: "Confirm and open shift" }).click();
  await expect(page.getByRole("heading", { name: "Shift is open" })).toBeVisible();
}

async function openSaleDetails(page) {
  await page.getByRole("button", { name: "Sales history", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sales history" })).toBeVisible();
  await page.getByRole("button", { name: "View details" }).click();
  await expect(page.getByRole("heading", { name: "NMK-E2E-501" })).toBeVisible();
}

test.describe("POS costing workflows", () => {
  test("checkout sends the selected stock item and payment under the open shift", async ({ page }) => {
    const state = await installWorkflowApi(page);
    await openAuthenticatedPos(page);
    await openCashierShift(page);

    await page.getByRole("button", { name: /Add to bill/i }).click();
    await page.getByPlaceholder("Customer name").fill("Test Customer");
    await page.getByPlaceholder("10-digit mobile number").fill("9876543210");
    await page.getByRole("radio", { name: "No" }).check();
    const paymentInputs = page.locator(".pos-payment-inputs input[type=number]");
    await paymentInputs.nth(0).fill("100");
    await paymentInputs.nth(1).fill("100");
    await page.getByRole("button", { name: /Complete sale/i }).click();

    await expect.poll(() => state.checkout).not.toBeNull();
    expect(state.checkout.shiftId).toBe(10);
    expect(state.checkout.items).toHaveLength(1);
    expect(state.checkout.items[0].variantId).toBe(22);
    expect(state.checkout.payments[0].amount).toBe(100);
    await expect(page.getByText(/Sale completed/i).first()).toBeVisible();
  });

  test("customer return marked RESTOCK records the original sale item and disposition", async ({ page }) => {
    const state = await installWorkflowApi(page, { withHistory: true });
    await openAuthenticatedPos(page);
    await openCashierShift(page);
    await openSaleDetails(page);
    await page.getByRole("button", { name: "Process return" }).click();

    await page.getByPlaceholder("Password required for this return").fill("test-password");
    await page.locator(".pos-return-lines input[type=number]").fill("1");
    await page.getByPlaceholder("Reason for return").fill("Customer returned unopened frame");
    await page.getByRole("button", { name: "Confirm return" }).click();

    await expect.poll(() => state.returnRequest).not.toBeNull();
    expect(state.returnRequest.items).toEqual([{
      saleItemId: 701, quantity: 1, restockDisposition: "RESTOCK", dispositionReason: null,
    }]);
  });

  test("damaged customer return requires and sends a disposition reason", async ({ page }) => {
    const state = await installWorkflowApi(page, { withHistory: true });
    await openAuthenticatedPos(page);
    await openCashierShift(page);
    await openSaleDetails(page);
    await page.getByRole("button", { name: "Process return" }).click();

    await page.getByPlaceholder("Password required for this return").fill("test-password");
    await page.locator(".pos-return-lines input[type=number]").fill("1");
    await page.locator(".pos-return-lines select").selectOption("DAMAGED");
    await page.getByPlaceholder("Disposition reason").fill("Frame arrived cracked");
    await page.getByPlaceholder("Reason for return").fill("Customer returned damaged frame");
    await page.getByRole("button", { name: "Confirm return" }).click();

    await expect.poll(() => state.returnRequest).not.toBeNull();
    expect(state.returnRequest.items[0].restockDisposition).toBe("DAMAGED");
    expect(state.returnRequest.items[0].dispositionReason).toBe("Frame arrived cracked");
  });

  test("exchange links returned stock and replacement stock in one request", async ({ page }) => {
    const state = await installWorkflowApi(page, { withHistory: true });
    await openAuthenticatedPos(page);
    await openCashierShift(page);
    await openSaleDetails(page);
    await page.getByRole("button", { name: "Process exchange" }).click();

    await page.getByPlaceholder("Password required for this exchange").fill("test-password");
    await page.getByPlaceholder("Reason for exchange").fill("Customer changed frame style");
    await page.locator(".pos-exchange-modal .pos-return-lines input[type=number]").fill("1");
    await page.locator(".pos-exchange-add-row select").selectOption("22");
    await page.getByRole("button", { name: "Add item", exact: true }).click();
    await page.getByRole("button", { name: "Confirm exchange" }).click();

    await expect.poll(() => state.exchangeRequest).not.toBeNull();
    expect(state.exchangeRequest.returnItems[0].saleItemId).toBe(701);
    expect(state.exchangeRequest.returnItems[0].restockDisposition).toBe("RESTOCK");
    expect(state.exchangeRequest.replacementItems[0].variantId).toBe(22);
  });
});
