import { API_BASE_URL } from "../config/api";

export async function apiRequest(path, options = {}) {
  if (!API_BASE_URL) {
    throw new Error("POS API is not configured. Set VITE_API_BASE_URL to your deployed backend URL ending in /api.");
  }

  const token = sessionStorage.getItem("adminToken");
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });
  } catch (cause) {
    const error = new Error("Connection problem. Check your internet connection, then refresh the affected data before retrying the operation.");
    error.code = "NETWORK_ERROR";
    error.cause = cause;
    throw error;
  }

  let data = null;
  try {
    const body = await response.text();
    try { data = body ? JSON.parse(body) : null; } catch { data = body; }
  } catch {
    const error = new Error("The server response could not be read. Refresh the affected data before retrying.");
    error.code = "RESPONSE_READ_ERROR";
    error.status = response.status;
    throw error;
  }

  if (response.status === 401) {
    sessionStorage.removeItem("adminToken");
    sessionStorage.removeItem("adminUsername");
    sessionStorage.removeItem("adminRole");
    window.dispatchEvent(new Event("nmk:session-expired"));
    const error = new Error("Your admin session expired. Sign in again; check any unfinished operation before retrying it.");
    error.status = response.status;
    throw error;
  }
  if (response.status === 403) {
    const error = new Error(data?.message || "Your account is not permitted to perform this action. Contact an administrator if this is unexpected.");
    error.status = response.status;
    throw error;
  }
  if (!response.ok) {
    const error = new Error(response.status >= 500
      ? "The server could not complete this request. Refresh the affected data and retry only after checking whether the operation already succeeded."
      : (data?.message || data?.error || `Request failed (${response.status})`));
    error.status = response.status;
    error.requestId = response.headers.get("X-Request-Id") || data?.requestId || null;
    throw error;
  }
  return data;
}
