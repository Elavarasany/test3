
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
  const isPos = location.pathname === "/admin/pos";
  const token = sessionStorage.getItem("adminToken");
  const role = sessionStorage.getItem("adminRole");
  const [unread, setUnread] = useState({ orders: 0, appointments: 0 });
  const [pushConfigured, setPushConfigured] = useState(false);
  const [permission, setPermission] = useState(
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported"
  );
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!isPos || !token || role !== "ADMIN") return undefined;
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
        // Keep the last server-confirmed count during network interruptions.
      }
    };
    load();
    const interval = window.setInterval(load, 15000);
    return () => { active = false; window.clearInterval(interval); };
  }, [isPos, token, role]);

  useEffect(() => {
    if (!isPos || !token || role !== "ADMIN" || permission !== "granted"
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
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(subscription.toJSON()),
        });
      } catch {
        // In-app unread counts continue to work if push registration is unavailable.
      }
    })();
    return () => { active = false; };
  }, [isPos, token, role, permission]);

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
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(subscription.toJSON()),
      });
      if (!saved.ok) throw new Error("This device could not be registered for push notifications.");
      setMessage("Desktop alerts enabled.");
      setPushConfigured(true);
    } catch (error) {
      setMessage(error.message || "Unable to enable desktop alerts.");
    }
  };

  if (!isPos || !token || role !== "ADMIN") return null;
  const total = unread.orders + unread.appointments;
  return (
    <div style={{
      position: "fixed", top: 12, right: 16, zIndex: 1200,
      display: "flex", alignItems: "center", gap: 8,
      padding: "8px 10px", borderRadius: 10,
      background: "#ffffff", color: "#17283d",
      boxShadow: "0 4px 18px rgba(15, 23, 42, .18)",
      fontSize: 12, fontWeight: 600
    }}>
      <span>Orders {unread.orders} · Appointments {unread.appointments}</span>
      {total > 0 && <span style={{ background: "#b42318", color: "#fff", borderRadius: 99, padding: "3px 7px" }}>{total > 99 ? "99+" : total}</span>}
      <button type="button" onClick={enablePush} disabled={permission === "granted" && pushConfigured}
        style={{ border: 0, borderRadius: 7, padding: "6px 8px", cursor: "pointer", background: "#17283d", color: "#fff", fontSize: 11 }}>
        {permission === "granted" && pushConfigured ? "Alerts on" : "Enable alerts"}
      </button>
      {message && <span role="status">{message}</span>}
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
