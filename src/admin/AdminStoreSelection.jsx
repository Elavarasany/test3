import { useNavigate } from "react-router-dom";
import { Store, Globe2, ArrowRight, LogOut, ShieldCheck, ClipboardList } from "lucide-react";
import "./Admin.css";

export default function AdminStoreSelection() {
  const navigate = useNavigate();
  const username = sessionStorage.getItem("adminUsername") || "Admin";
  const role = sessionStorage.getItem("adminRole") || "CASHIER";
  const isAdmin = role === "ADMIN";

  const logout = () => {
    sessionStorage.removeItem("adminToken");
    sessionStorage.removeItem("adminUsername");
    sessionStorage.removeItem("adminRole");
    navigate("/admin", { replace: true });
  };

  return (
    <main className="admin-store-selection">
      <header className="admin-store-selection-header">
        <div className="admin-store-selection-brand">
          <h1>NMK <span>OPTICALS</span></h1>
          <p>STORE MANAGEMENT</p>
        </div>
        <div className="admin-store-selection-user">
          <span className="admin-store-selection-avatar">{username.slice(0, 1).toUpperCase()}</span>
          <span>{username}</span>
          {isAdmin && <span className="admin-store-role"><ShieldCheck size={13} /> Admin</span>}
          <button type="button" onClick={logout} className="admin-store-logout">
            <LogOut size={16} /> Logout
          </button>
        </div>
      </header>

      <section className="admin-store-selection-content">
        <div className="admin-store-selection-intro">
          <span className="admin-store-eyebrow">WORKSPACE SELECTION</span>
          <h2>Where would you like to work?</h2>
          <p>Select a store workspace to continue. You can switch workspaces later.</p>
        </div>

        <div className={isAdmin ? "admin-store-choice-grid" : "admin-store-choice-grid single"}>
          <button
            type="button"
            className="admin-store-choice offline"
            onClick={() => navigate("/admin/pos")}
          >
            <span className="admin-store-choice-icon"><Store size={27} /></span>
            <span className="admin-store-choice-copy">
              <strong>Offline Store</strong>
              <span>Store POS</span>
              <small>Billing, in-store sales, customers and daily transactions.</small>
            </span>
            <ArrowRight className="admin-store-choice-arrow" size={20} />
          </button>

          {isAdmin && (
            <button
              type="button"
              className="admin-store-choice online"
              onClick={() => navigate("/admin/dashboard")}
            >
              <span className="admin-store-choice-icon"><Globe2 size={27} /></span>
              <span className="admin-store-choice-copy">
                <strong>Online Store — NMK</strong>
                <span>Website Administration</span>
                <small>Manage the online catalogue, orders, appointments, customers and payments.</small>
              </span>
              <ArrowRight className="admin-store-choice-arrow" size={20} />
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              className="admin-store-choice administration"
              onClick={() => navigate("/admin/administration")}
            >
              <span className="admin-store-choice-icon"><ClipboardList size={27} /></span>
              <span className="admin-store-choice-copy">
                <strong>Administration</strong>
                <span>Staff & Audit Logs</span>
                <small>Manage staff accounts, access and review administrative activity records.</small>
              </span>
              <ArrowRight className="admin-store-choice-arrow" size={20} />
            </button>
          )}
        </div>

        <p className="admin-store-selection-footnote">NMK OPTICALS · SECURE ADMIN WORKSPACE</p>
      </section>
    </main>
  );
}
