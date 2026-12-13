import { useCallback, useEffect, useState } from "react";
import { MapPin, Plus, RefreshCw } from "lucide-react";
import { API_BASE_URL } from "../config/api";
import { ErrorMessage, PageHeading, RefreshButton, FormGroup } from "./components/AdminSharedUI";
import "./LocationManagementPage.css";

export default function LocationManagementPage({ api, onNotice }) {
  const [locations, setLocations] = useState([]);
  const [form, setForm] = useState({ code: "", name: "", address: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [registersByLocation, setRegistersByLocation] = useState({});
  const [registerForms, setRegisterForms] = useState({});
  const [registerSavingLocationId, setRegisterSavingLocationId] = useState(null);

  const loadLocations = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.getJson(
        `${API_BASE_URL}/admin/locations`,
        "Unable to load store locations."
      );
      const list = Array.isArray(data) ? data : [];
      setLocations(list);
      const registerEntries = await Promise.all(list.map(async (location) => {
        try {
          const registers = await api.getJson(
            `${API_BASE_URL}/admin/pos/registers?locationId=${encodeURIComponent(location.id)}`,
            `Unable to load registers for ${location.name}.`
          );
          return [String(location.id), Array.isArray(registers) ? registers : []];
        } catch {
          return [String(location.id), null];
        }
      }));
      setRegistersByLocation(Object.fromEntries(registerEntries));
    } catch (err) {
      setError(err.message || "Unable to load store locations.");
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { loadLocations(); }, [loadLocations]);

  const createLocation = async (event) => {
    event.preventDefault();
    const code = form.code.trim().toUpperCase();
    const name = form.name.trim();
    if (!/^[A-Z0-9_-]{2,40}$/.test(code)) {
      setError("Location code must be 2–40 characters using letters, numbers, hyphens or underscores.");
      return;
    }
    if (!name) {
      setError("Enter a location name.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const saved = await api.saveRecord({
        url: `${API_BASE_URL}/admin/locations`,
        method: "POST",
        payload: { code, name, address: form.address.trim() || null },
        fallbackMessage: "Unable to create the store location.",
      });
      if (saved) {
        setForm({ code: "", name: "", address: "" });
        await loadLocations();
        onNotice("Store location created. It is now available in POS location selection.");
      }
    } catch (err) {
      setError(err.message || "Unable to create the store location.");
    } finally {
      setSaving(false);
    }
  };


  const createRegister = async (event, location) => {
    event.preventDefault();
    const locationId = String(location.id);
    const registerForm = registerForms[locationId] || { registerCode: "MAIN", name: "Main Register" };
    const registerCode = String(registerForm.registerCode || "").trim().toUpperCase();
    const name = String(registerForm.name || "").trim();
    if (!/^[A-Z0-9_-]{2,40}$/.test(registerCode) || !name) {
      setError("Register code must be 2–40 characters and the register name is required.");
      return;
    }
    setRegisterSavingLocationId(locationId);
    setError("");
    try {
      const saved = await api.saveRecord({
        url: `${API_BASE_URL}/admin/pos/registers`,
        method: "POST",
        payload: { locationId: Number(location.id), registerCode, name },
        fallbackMessage: `Unable to create a register for ${location.name}.`,
      });
      if (saved) {
        const registers = await api.getJson(
          `${API_BASE_URL}/admin/pos/registers?locationId=${encodeURIComponent(location.id)}`,
          `Unable to refresh registers for ${location.name}.`
        );
        setRegistersByLocation((current) => ({ ...current, [locationId]: Array.isArray(registers) ? registers : [] }));
        setRegisterForms((current) => ({ ...current, [locationId]: { registerCode: "", name: "" } }));
        onNotice(`Register created for ${location.name}. It is now available in POS.`);
      }
    } catch (err) {
      setError(err.message || `Unable to create a register for ${location.name}.`);
    } finally {
      setRegisterSavingLocationId(null);
    }
  };

  return (
    <section className="admin-content admin-location-page">
      <PageHeading
        title="Location Management"
        description="Register the physical stores that use this NMK POS system. Each location has its own inventory and POS activity."
        action={<RefreshButton onClick={loadLocations} loading={loading} />}
      />
      <ErrorMessage>{error}</ErrorMessage>

      <div className="admin-table-card admin-location-create-card">
        <div className="admin-location-intro">
          <div className="admin-location-intro-icon"><MapPin size={21} aria-hidden="true" /></div>
          <div>
            <span className="admin-location-eyebrow">NEW BRANCH</span>
            <h2>Register a store location</h2>
            <p>Create a branch before opening its POS register or assigning staff.</p>
          </div>
        </div>

        <form className="admin-form-grid admin-location-form" onSubmit={createLocation}>
          <FormGroup id="location-code" label="Location code" required>
            <input
              id="location-code"
              value={form.code}
              onChange={(event) => setForm((current) => ({ ...current, code: event.target.value.toUpperCase() }))}
              placeholder="e.g. AVP-01"
              minLength={2}
              maxLength={40}
              pattern="[A-Za-z0-9_-]{2,40}"
              autoComplete="off"
              required
            />
            <small>2–40 characters · letters, numbers, - or _</small>
          </FormGroup>
          <FormGroup id="location-name" label="Store name" required>
            <input
              id="location-name"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              placeholder="e.g. NMK Opticals – Avalurpet"
              maxLength={150}
              required
            />
          </FormGroup>
          <FormGroup id="location-address" label="Address (optional)">
            <textarea
              id="location-address"
              value={form.address}
              onChange={(event) => setForm((current) => ({ ...current, address: event.target.value }))}
              placeholder="Enter the branch street address, town and PIN code"
              maxLength={1000}
              rows={3}
            />
          </FormGroup>
          <div className="admin-form-actions admin-location-form-actions">
            <button type="submit" className="admin-primary-button" disabled={saving || loading}>
              <Plus size={16} aria-hidden="true" />
              {saving ? "Creating location…" : "Create location"}
            </button>
          </div>
        </form>
      </div>

      <div className="admin-table-card admin-location-directory">
        <div className="admin-table-heading">
          <div>
            <span className="admin-location-eyebrow">BRANCH DIRECTORY</span>
            <h3>Registered locations</h3>
            <p>{locations.length} location{locations.length === 1 ? "" : "s"} registered</p>
          </div>
          <button type="button" className="admin-secondary-button" onClick={loadLocations} disabled={loading}>
            <RefreshCw size={15} aria-hidden="true" /> Refresh
          </button>
        </div>
        {loading ? (
          <p className="admin-loading admin-location-loading">Loading locations…</p>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table admin-location-table">
              <thead><tr><th>Code</th><th>Store name</th><th>Address</th><th>Status</th><th>POS registers</th></tr></thead>
              <tbody>
                {locations.length === 0 ? (
                  <tr><td className="admin-empty" colSpan={5}>No locations registered yet. Create your first branch using the form above.</td></tr>
                ) : locations.map((location) => (
                  <tr key={location.id}>
                    <td><span className="admin-location-code">{location.code}</span></td>
                    <td><strong className="admin-location-name">{location.name}</strong></td>
                    <td className="admin-location-address">{location.address || "—"}</td>
                    <td><span className={location.active ? "admin-status available" : "admin-status inactive"}>{location.active ? "Active" : "Inactive"}</span></td>
                    <td className="admin-location-register-cell">
                      <div className="admin-location-register-list">
                        {(registersByLocation[String(location.id)] || []).map((register) => (
                          <span className="admin-location-register-chip" key={register.id}>
                            <strong>{register.registerCode}</strong> {register.name}
                          </span>
                        ))}
                        {registersByLocation[String(location.id)] === null ? (
                          <span className="admin-location-no-register">Unable to load registers — refresh to retry</span>
                        ) : !registersByLocation[String(location.id)]?.length ? (
                          <span className="admin-location-no-register">No registers created</span>
                        ) : null}
                      </div>
                      {location.active && (
                        <form className="admin-location-register-form" onSubmit={(event) => createRegister(event, location)}>
                          <input
                            aria-label={`Register code for ${location.name}`}
                            value={(registerForms[String(location.id)] || { registerCode: "MAIN", name: "Main Register" }).registerCode}
                            onChange={(event) => setRegisterForms((current) => ({ ...current, [String(location.id)]: { ...(current[String(location.id)] || { name: "Main Register" }), registerCode: event.target.value.toUpperCase() } }))}
                            placeholder="Code e.g. MAIN"
                            minLength={2}
                            maxLength={40}
                            pattern="[A-Za-z0-9_-]{2,40}"
                            required
                          />
                          <input
                            aria-label={`Register name for ${location.name}`}
                            value={(registerForms[String(location.id)] || { registerCode: "MAIN", name: "Main Register" }).name}
                            onChange={(event) => setRegisterForms((current) => ({ ...current, [String(location.id)]: { ...(current[String(location.id)] || { registerCode: "MAIN" }), name: event.target.value } }))}
                            placeholder="Register name"
                            maxLength={120}
                            required
                          />
                          <button type="submit" className="admin-secondary-button" disabled={registerSavingLocationId === String(location.id)}>
                            <Plus size={14} aria-hidden="true" /> {registerSavingLocationId === String(location.id) ? "Creating…" : "Add register"}
                          </button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
