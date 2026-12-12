
import { lazy, Suspense, useEffect, useState } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import CustomerWebsite from "./CustomerWebsite";
import { API_BASE_URL, API_CONFIGURATION_ERROR } from "./config/api";
import ErrorBoundary from "./components/ErrorBoundary";
import NetworkStatusBanner from "./components/NetworkStatusBanner";

// Admin pages load on demand.
const AdminLogin = lazy(() => import("./admin/AdminLogin"));
const AdminStoreSelection = lazy(() => import("./admin/AdminStoreSelection"));
const AdminDashboard = lazy(() => import("./admin/AdminDashboard"));
const PosTerminal = lazy(() => import("./pos/PosTerminal"));

const TOKEN_KEY = "adminToken";
const LOGIN_PATH = "/admin";
const DASHBOARD_PATH = "/admin/dashboard";
const STORE_SELECTION_PATH = "/admin/select-store";
const ADMINISTRATION_PATH = "/admin/administration";

const decodeVapidPublicKey = (base64Url) => {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
};

// POS is a separate route from AdminDashboard. Keep the same admin push
// subscription active there and expose a combined unread indicator.
function PosNotificationBridge() {
  const location = useLocation();
  const isAdminWorkspace = ["/admin/pos", "/admin/select-store", "/admin/administration", "/admin/dashboard"].includes(location.pathname);
  const navigate = (path) => window.dispatchEvent(new CustomEvent("nmk-notification-navigate", { detail: path }));
  const token = sessionStorage.getItem("adminToken");
  const role = sessionStorage.getItem("adminRole");
  const [unread, setUnread] = useState({ orders: 0, appointments: 0 });
  const [pushConfigured, setPushConfigured] = useState(false);
  const [permission, setPermission] = useState(
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported"
  );
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!isAdminWorkspace || !token || role !== "ADMIN") return undefined;
    let active = true;
    const load = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/admin/notifications`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return;
        const data = await response.json();
        if (!active) return;
        setUnread({
          orders: Number(data.unread?.orders || 0),
          appointments: Number(data.unread?.appointments || 0),
        });
        setPushConfigured(Boolean(data.pushEnabled));
      } catch {
        // Preserve the last server-confirmed counts while offline.
      }
    };
    load();
    const interval = window.setInterval(load, 15000);
    return () => { active = false; window.clearInterval(interval); };
  }, [isAdminWorkspace, token, role]);

  useEffect(() => {
    if (!isAdminWorkspace || !token || role !== "ADMIN" || permission !== "granted"
        || !("serviceWorker" in navigator) || !("PushManager" in window)) return undefined;
    let active = true;
    (async () => {
      try {
        const configResponse = await fetch(`${API_BASE_URL}/admin/notifications/public-key`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!configResponse.ok) return;
        const config = await configResponse.json();
        if (!active || !config.enabled || !config.publicKey) return;
        const registration = await navigator.serviceWorker.register("/sw.js");
        const existing = await registration.pushManager.getSubscription();
        if (!active) return;
        const subscription = existing || await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeVapidPublicKey(config.publicKey),
        });
        await fetch(`${API_BASE_URL}/admin/notifications/subscriptions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(subscription.toJSON()),
        });
      } catch {
        // The in-app notification control remains available without push.
      }
    })();
    return () => { active = false; };
  }, [isAdminWorkspace, token, role, permission]);

  useEffect(() => {
    const handler = (event) => {
      if (event.detail) window.history.pushState({}, "", event.detail);
      window.dispatchEvent(new PopStateEvent("popstate"));
      setOpen(false);
    };
    window.addEventListener("nmk-notification-navigate", handler);
    return () => window.removeEventListener("nmk-notification-navigate", handler);
  }, []);

  const enablePush = async () => {
    try {
      if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        throw new Error("This browser does not support desktop push notifications.");
      }
      const configResponse = await fetch(`${API_BASE_URL}/admin/notifications/public-key`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!configResponse.ok) throw new Error("Unable to load desktop notification settings.");
      const config = await configResponse.json();
      if (!config.enabled || !config.publicKey) throw new Error("Backend VAPID keys are not configured yet.");
      const granted = await Notification.requestPermission();
      setPermission(granted);
      if (granted !== "granted") throw new Error("Allow notifications in browser settings.");
      const registration = await navigator.serviceWorker.register("/sw.js");
      const existing = await registration.pushManager.getSubscription();
      const subscription = existing || await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidPublicKey(config.publicKey),
      });
      const saved = await fetch(`${API_BASE_URL}/admin/notifications/subscriptions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(subscription.toJSON()),
      });
      if (!saved.ok) throw new Error("This device could not be registered for push notifications.");
      setMessage("Desktop alerts enabled.");
      setPushConfigured(true);
    } catch (error) {
      setMessage(error.message || "Unable to enable desktop alerts.");
    }
  };

  if (!isAdminWorkspace || !token || role !== "ADMIN") return null;
  const total = unread.orders + unread.appointments;
  const itemStyle = {
    display: "flex", width: "100%", alignItems: "center", justifyContent: "space-between",
    gap: 12, padding: "12px 14px", border: 0, borderTop: "1px solid #edf0f4",
    background: "#fff", color: "#17283d", textAlign: "left", cursor: "pointer", fontSize: 13
  };
  return (
    <div style={{ position: "fixed", right: 22, bottom: 22, zIndex: 15000, fontFamily: "system-ui, sans-serif" }}>
      {open && (
        <section aria-label="Admin notifications" style={{
          width: "min(340px, calc(100vw - 32px))", marginBottom: 10, overflow: "hidden",
          border: "1px solid #e2e8f0", borderRadius: 14, background: "#fff",
          boxShadow: "0 16px 48px rgba(15,23,42,.22)", color: "#17283d"
        }}>
          <div style={{ padding: "15px 16px", background: "#10243d", color: "#fff" }}>
            <strong style={{ fontSize: 14 }}>Notifications</strong>
            <div style={{ marginTop: 4, color: "#cbd5e1", fontSize: 11 }}>New website activity · updates every 15 seconds</div>
          </div>
          <button type="button" style={itemStyle} onClick={() => navigate("/admin/dashboard?section=Orders")}>
            <span><strong>New orders</strong><br /><small style={{ color: "#64748b" }}>Open website orders</small></span>
            <strong style={{ color: unread.orders ? "#b42318" : "#64748b" }}>{unread.orders}</strong>
          </button>
          <button type="button" style={itemStyle} onClick={() => navigate("/admin/dashboard?section=Appointments")}>
            <span><strong>Appointments</strong><br /><small style={{ color: "#64748b" }}>Open appointment bookings</small></span>
            <strong style={{ color: unread.appointments ? "#b42318" : "#64748b" }}>{unread.appointments}</strong>
          </button>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: 12, background: "#f8fafc" }}>
            <span style={{ fontSize: 11, color: "#64748b" }}>{message || (pushConfigured ? "Desktop alerts enabled" : "In-app alerts active")}</span>
            <button type="button" onClick={enablePush} disabled={permission === "granted" && pushConfigured}
              style={{ border: 0, borderRadius: 7, padding: "8px 10px", background: "#10243d", color: "#fff", fontSize: 11, fontWeight: 700, cursor: "pointer", opacity: permission === "granted" && pushConfigured ? .55 : 1 }}>
              {permission === "granted" && pushConfigured ? "Alerts on" : "Enable desktop"}
            </button>
          </div>
        </section>
      )}
      <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open}
        aria-label={`Notifications, ${total} unread`}
        style={{
          display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
          minHeight: 48, padding: "0 17px", border: "1px solid #d6deea", borderRadius: 999,
          background: "#10243d", color: "#fff", boxShadow: "0 8px 24px rgba(15,23,42,.25)",
          fontSize: 13, fontWeight: 700, cursor: "pointer"
        }}>
        <span aria-hidden="true">♢</span> Notifications
        <span style={{ minWidth: 22, height: 22, display: "grid", placeItems: "center", padding: "0 6px", borderRadius: 99, background: total ? "#c33228" : "#52647a", color: "#fff", fontSize: 11 }}>{total > 99 ? "99+" : total}</span>
      </button>
    </div>
  );
}

const isAdminAuthenticated = () =>
  Boolean(sessionStorage.getItem(TOKEN_KEY));

function ProtectedAdminRoute({ children, adminOnly = false }) {
  const location = useLocation();

  if (!isAdminAuthenticated()) {
    return (
      <Navigate
        to={LOGIN_PATH}
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  }

  if (adminOnly && sessionStorage.getItem("adminRole") !== "ADMIN") {
    return <Navigate to={STORE_SELECTION_PATH} replace />;
  }

  return children;
}

function GuestOnlyRoute({ children }) {
  return isAdminAuthenticated()
    ? <Navigate to={STORE_SELECTION_PATH} replace />
    : children;
}

function PageLoader() {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
      }}
    >
      Loading…
    </div>
  );
}

export default function App() {
  if (API_CONFIGURATION_ERROR) {
    return (
      <main role="alert" style={{ minHeight: "100vh", display: "grid", placeContent: "center", gap: 12, padding: 24, fontFamily: "system-ui, sans-serif", color: "#17283d", background: "#fff" }}>
        <h1 style={{ margin: 0, fontSize: 24 }}>NMK Opticals configuration required</h1>
        <p>{API_CONFIGURATION_ERROR}</p>
      </main>
    );
  }

  return (
    <ErrorBoundary>
    <BrowserRouter>
      <PosNotificationBridge />
            <NetworkStatusBanner />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Customer storefront */}
          <Route path="/" element={<CustomerWebsite />} />

          {/* Public customer order tracking */}
          <Route path="/track" element={<CustomerWebsite />} />
          <Route path="/track/:token" element={<CustomerWebsite />} />

          {/* Admin login */}
          <Route
            path={LOGIN_PATH}
            element={
              <GuestOnlyRoute>
                <AdminLogin />
              </GuestOnlyRoute>
            }
          />

          {/* Protected store selection after a successful login */}
          <Route
            path={STORE_SELECTION_PATH}
            element={
              <ProtectedAdminRoute>
                <AdminStoreSelection />
              </ProtectedAdminRoute>
            }
          />

          {/* Protected administration workspace: staff and audit logs only */}
          <Route
            path={ADMINISTRATION_PATH}
            element={
              <ProtectedAdminRoute adminOnly>
                <AdminDashboard />
              </ProtectedAdminRoute>
            }
          />

          {/* Protected admin dashboard */}
          <Route
            path={DASHBOARD_PATH}
            element={
              <ProtectedAdminRoute adminOnly>
                <AdminDashboard />
              </ProtectedAdminRoute>
            }
          />

          {/* Protected in-store POS terminal */}
          <Route
            path="/admin/pos"
            element={
              <ProtectedAdminRoute>
                <PosTerminal />
              </ProtectedAdminRoute>
            }
          />

          {/* Unknown routes */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
    </ErrorBoundary>
  );
}
