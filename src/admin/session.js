export const PENDING_CHECKOUT_STORAGE_KEY = "nmk.pos.pending-checkout.v1";
export const PENDING_CHECKOUT_LOGOUT_TTL_MS = 15 * 60 * 1000;

let pendingCheckoutCleanupTimer = null;

function removePendingCheckout() {
  if (pendingCheckoutCleanupTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(pendingCheckoutCleanupTimer);
    pendingCheckoutCleanupTimer = null;
  }
  sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
}

export function expirePendingCheckoutIfNeeded() {
  // A browser-side timeout cannot prove that the server did not commit a sale.
  // Keep the exact idempotent request until the cashier reconciles it.
  return false;
}

export function schedulePendingCheckoutCleanup() {
  // Pending POS checkouts are cleared only after server confirmation or when
  // a different cashier signs in; never discard an uncertain checkout by time.
  if (pendingCheckoutCleanupTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(pendingCheckoutCleanupTimer);
    pendingCheckoutCleanupTimer = null;
  }
}

export function prepareAdminLogin(username) {
  expirePendingCheckoutIfNeeded();

  try {
    const raw = sessionStorage.getItem(PENDING_CHECKOUT_STORAGE_KEY);
    if (!raw) return;
    const record = JSON.parse(raw);

    if (!username || record?.username !== username) {
      removePendingCheckout();
      return;
    }

    if (Object.prototype.hasOwnProperty.call(record, "expiresAt")) {
      delete record.expiresAt;
      sessionStorage.setItem(PENDING_CHECKOUT_STORAGE_KEY, JSON.stringify(record));
    }
    if (pendingCheckoutCleanupTimer !== null && typeof window !== "undefined") {
      window.clearTimeout(pendingCheckoutCleanupTimer);
      pendingCheckoutCleanupTimer = null;
    }
  } catch {
    removePendingCheckout();
  }
}

export function clearAdminSession() {
  // Keep the pending checkout tied to its original username. A same-user login
  // can reconcile it; prepareAdminLogin removes it for a different cashier.
  try {
    const raw = sessionStorage.getItem(PENDING_CHECKOUT_STORAGE_KEY);
    if (raw) {
      const record = JSON.parse(raw);
      if (record?.payload?.idempotencyKey && record?.username) {
        delete record.expiresAt;
        sessionStorage.setItem(PENDING_CHECKOUT_STORAGE_KEY, JSON.stringify(record));
      } else {
        removePendingCheckout();
      }
    }
  } catch {
    removePendingCheckout();
  }

  sessionStorage.removeItem("adminToken");
  sessionStorage.removeItem("adminUsername");
  sessionStorage.removeItem("adminRole");
}
