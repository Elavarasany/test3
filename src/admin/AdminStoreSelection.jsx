import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Store, Globe2, ArrowRight, LogOut, ShieldCheck, ClipboardList, KeyRound, X } from "lucide-react";
import "./Admin.css";
import { clearAdminSession } from "./session";
import { API_BASE_URL } from "../config/api";

export default function AdminStoreSelection() {
  const navigate = useNavigate();
  const username = sessionStorage.getItem("adminUsername") || "Admin";
  const role = sessionStorage.getItem("adminRole") || "CASHIER";
  const isAdmin = role === "ADMIN";
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showPasswordDialog, setShowPasswordDialog] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);

  const resetPasswordDialog = () => {
    setShowPasswordDialog(false);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordError("");
    setPasswordSuccess("");
    setPasswordSaving(false);
  };

  const changePassword = async (event) => {
    event.preventDefault();
    setPasswordError("");
    setPasswordSuccess("");

    if (newPassword.length < 8) {
      setPasswordError("New password must contain at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError("Choose a password different from your current password.");
      return;
    }

    setPasswordSaving(true);
    try {
      const response = await fetch(`${API_BASE_URL}/admin/auth/change-password`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionStorage.getItem("adminToken") || ""}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || "Unable to change password. Please try again.");
      }
      setPasswordSuccess("Your password has been changed successfully.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (error) {
      setPasswordError(error.message || "Network error. Please try again.");
    } finally {
      setPasswordSaving(false);
    }
  };

  const logout = () => {
    clearAdminSession();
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
          <button type="button" onClick={() => { setPasswordError(""); setPasswordSuccess(""); setShowPasswordDialog(true); }} className="admin-store-password">
            <KeyRound size={15} /> Change password
          </button>
          <button type="button" onClick={() => setShowLogoutConfirm(true)} className="admin-store-logout">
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
      {showPasswordDialog && (
        <div className="admin-password-backdrop" role="presentation" onClick={resetPasswordDialog}>
          <section
            className="admin-password-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-password-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="admin-password-dialog-header">
              <div>
                <span className="admin-password-dialog-icon"><KeyRound size={19} /></span>
                <h2 id="admin-password-title">Change your password</h2>
                <p>Update the password for your own staff account.</p>
              </div>
              <button type="button" className="admin-password-close" onClick={resetPasswordDialog} aria-label="Close">
                <X size={19} />
              </button>
            </header>
            <form onSubmit={changePassword} className="admin-password-form">
              <label htmlFor="admin-current-password">Current password</label>
              <input
                id="admin-current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
              />
              <label htmlFor="admin-new-password">New password</label>
              <input
                id="admin-new-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
              />
              <small>Use at least 8 characters. Avoid sharing your password with anyone.</small>
              <label htmlFor="admin-confirm-password">Confirm new password</label>
              <input
                id="admin-confirm-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
              />
              {passwordError && <p className="admin-password-message error" role="alert">{passwordError}</p>}
              {passwordSuccess && <p className="admin-password-message success" role="status">{passwordSuccess}</p>}
              <footer className="admin-password-actions">
                <button type="button" className="admin-password-cancel" onClick={resetPasswordDialog}>Close</button>
                <button type="submit" className="admin-password-submit" disabled={passwordSaving}>
                  {passwordSaving ? "Updating..." : "Update password"}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}
      {showLogoutConfirm && (
        <div className="admin-logout-confirm-backdrop" role="presentation" onClick={() => setShowLogoutConfirm(false)}>
          <section
            className="admin-logout-confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="admin-logout-confirm-title"
            aria-describedby="admin-logout-confirm-description"
            onClick={(event) => event.stopPropagation()}
          >
            <span className="admin-logout-confirm-icon"><LogOut size={21} /></span>
            <h2 id="admin-logout-confirm-title">Confirm logout</h2>
            <p id="admin-logout-confirm-description">Are you sure you want to log out of the admin workspace?</p>
            <div className="admin-logout-confirm-actions">
              <button type="button" className="admin-logout-cancel" onClick={() => setShowLogoutConfirm(false)}>Cancel</button>
              <button type="button" className="admin-logout-yes" onClick={logout}>Yes, Logout</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
