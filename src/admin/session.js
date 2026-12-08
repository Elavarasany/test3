export const PENDING_CHECKOUT_STORAGE_KEY = "nmk.pos.pending-checkout.v1";
export const PENDING_CHECKOUT_LOGOUT_TTL_MS = 15 * 60 * 1000;

let pendingCheckoutCleanupTimer = null;

function removePendingCheckout() {
  if (pendingCheckoutCleanupTimer !== null) {
    window.clearTimeout(pendingCheckoutCleanupTimer);
    pendingCheckoutCleanupTimer = null;
  }
  sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
}

export function expirePendingCheckoutIfNeeded() {
  try {
    const raw = sessionStorage.getItem(PENDING_CHECKOUT_STORAGE_KEY);
    if (!raw) return false;

    const record = JSON.parse(raw);
    const expiresAt = Number(record?.expiresAt);
    if (Number.isFinite(expiresAt) && expiresAt > 0 && expiresAt <= Date.now()) {
      removePendingCheckout();
      return true;
    }

    if (Number.isFinite(expiresAt) && expiresAt > 0) {
      schedulePendingCheckoutCleanup();
    }
    return false;
  } catch {
    removePendingCheckout();
    return true;
  }
}

export function schedulePendingCheckoutCleanup() {
  if (typeof window === "undefined") return;
  if (pendingCheckoutCleanupTimer !== null) {
    window.clearTimeout(pendingCheckoutCleanupTimer);
    pendingCheckoutCleanupTimer = null;
  }

  try {
    const raw = sessionStorage.getItem(PENDING_CHECKOUT_STORAGE_KEY);
    if (!raw) return;
    const record = JSON.parse(raw);
    const expiresAt = Number(record?.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= 0) return;

    const remaining = expiresAt - Date.now();
    if (remaining <= 0) {
      removePendingCheckout();
      return;
    }

    pendingCheckoutCleanupTimer = window.setTimeout(() => {
      removePendingCheckout();
    }, remaining);
  } catch {
    removePendingCheckout();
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

    // The same cashier has re-authenticated within the recovery window.
    // Restore the pending retry while they are actively signed in.
    if (Object.prototype.hasOwnProperty.call(record, "expiresAt")) {
      delete record.expiresAt;
      sessionStorage.setItem(PENDING_CHECKOUT_STORAGE_KEY, JSON.stringify(record));
    }
    if (pendingCheckoutCleanupTimer !== null) {
      window.clearTimeout(pendingCheckoutCleanupTimer);
      pendingCheckoutCleanupTimer = null;
    }
  } catch {
    removePendingCheckout();
  }
}

export function clearAdminSession() {
  try {
    const raw = sessionStorage.getItem(PENDING_CHECKOUT_STORAGE_KEY);
    if (raw) {
      const record = JSON.parse(raw);
      if (record?.payload?.idempotencyKey && record?.username) {
        record.expiresAt = Date.now() + PENDING_CHECKOUT_LOGOUT_TTL_MS;
        sessionStorage.setItem(PENDING_CHECKOUT_STORAGE_KEY, JSON.stringify(record));
        schedulePendingCheckoutCleanup();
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
