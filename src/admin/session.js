export const PENDING_CHECKOUT_STORAGE_KEY = "nmk.pos.pending-checkout.v1";

export function clearAdminSession() {
  sessionStorage.removeItem("adminToken");
  sessionStorage.removeItem("adminUsername");
  sessionStorage.removeItem("adminRole");
  sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
}
