import { useEffect, useState } from "react";

export default function NetworkStatusBanner() {
  const [online, setOnline] = useState(() => typeof navigator === "undefined" ? true : navigator.onLine);
  const [showRestored, setShowRestored] = useState(false);

  useEffect(() => {
    const handleOffline = () => { setOnline(false); setShowRestored(false); };
    const handleOnline = () => { setOnline(true); setShowRestored(true); };
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  if (online && !showRestored) return null;
  return (
    <div role={online ? "status" : "alert"} aria-live="polite" style={{
      position: "sticky", top: 0, zIndex: 10000, padding: "10px 16px",
      textAlign: "center", color: online ? "#14532d" : "#7f1d1d",
      background: online ? "#dcfce7" : "#fee2e2", borderBottom: "1px solid currentColor", fontSize: 14,
    }}>
      {online ? <>Connection restored. Refresh affected data before retrying unfinished payment or stock operations.{" "}
        <button type="button" onClick={() => setShowRestored(false)} style={{ textDecoration: "underline", fontWeight: 600 }}>Dismiss</button>
      </> : "You are offline. Do not repeat payment or stock actions until you verify their status."}
    </div>
  );
}