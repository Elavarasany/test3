import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { X, CalendarDays, Save } from "lucide-react";
import { apiRequest } from "./api";
import "./PosEyeTestAppointment.css";

const SPH = Array.from({ length: 161 }, (_, i) => {
  const value = (i - 80) / 4;
  return value > 0 ? "+" + value.toFixed(2) : value.toFixed(2);
});
const CYL = Array.from({ length: 25 }, (_, i) => (-i / 4).toFixed(2));
const ADD = ["0.00", ...Array.from({ length: 12 }, (_, i) => "+" + ((i + 3) / 4).toFixed(2))];
const blankEye = () => ({ sph: "", cyl: "", axis: "", add: "" });
const blankReading = () => ({ sameForBothEyes: false, hasCylinder: true, right: blankEye(), left: blankEye() });
const blankProfile = () => ({ oldPower: blankReading(), arPower: blankReading(), finalPower: blankReading() });
const localDate = () => {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
};
const normalizeProfile = (value) => {
  const base = blankProfile();
  if (!value || typeof value !== "object") return base;
  for (const key of Object.keys(base)) {
    const saved = value[key] || {};
    base[key] = {
      sameForBothEyes: Boolean(saved.sameForBothEyes),
      hasCylinder: saved.hasCylinder !== false,
      right: { ...blankEye(), ...(saved.right || {}) },
      left: { ...blankEye(), ...(saved.left || {}) },
    };
  }
  return base;
};

const parseProfile = value => {
  if (typeof value === "string") {
    try { return JSON.parse(value); } catch { return null; }
  }
  return value;
};

const profileMatches = (entered, returned) => {
  if (!returned || typeof parseProfile(returned) !== "object") return false;
  const expected = normalizeProfile(parseProfile(entered));
  const actual = normalizeProfile(parseProfile(returned));
  return Object.keys(expected).every(section => {
    const a = expected[section];
    const b = actual[section];
    if (a.sameForBothEyes !== b.sameForBothEyes || a.hasCylinder !== b.hasCylinder) return false;
    return ["right", "left"].every(eye =>
      ["sph", "cyl", "axis", "add"].every(field =>
        String(a[eye][field] ?? "").trim() === String(b[eye][field] ?? "").trim()
      )
    );
  });
};

export default function PosEyeTestAppointmentModal({ phone = "", customerName = "", locationId, appointment = null, onClose, onSaved }) {
  const editing = Boolean(appointment?.id);
  const [editMode, setEditMode] = useState(!editing);
  const canEdit = !editing || editMode;
  const [name, setName] = useState(appointment?.customer_name || appointment?.customerName || customerName);
  const [mobile, setMobile] = useState(String(appointment?.phone || phone).replace(/\D/g, "").slice(-10));
  const [age, setAge] = useState(appointment?.age == null ? "" : String(appointment.age));
  const [type, setType] = useState(appointment?.appointment_type || appointment?.appointmentType || "WALK_IN");
  const [date, setDate] = useState(String(appointment?.appointment_date || appointment?.appointmentDate || localDate()).slice(0, 10));
  const [time, setTime] = useState(String(appointment?.appointment_time || appointment?.appointmentTime || "").slice(0, 5));
  const [examiner, setExaminer] = useState(appointment?.examiner || "");
  const [remarks, setRemarks] = useState(appointment?.remarks || "");
  const [status, setStatus] = useState(appointment?.status || "CHECKED_IN");
  const [powers, setPowers] = useState(() => {
    const raw = appointment?.powerReadings;
    let parsed = raw;
    if (typeof raw === "string") { try { parsed = JSON.parse(raw); } catch { parsed = null; } }
    return normalizeProfile(parsed);
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [selectedHistoryAppointment, setSelectedHistoryAppointment] = useState(null);

  useEffect(() => {
    if (editing || !/^([6-9][0-9]{9})$/.test(mobile)) { setHistory([]); return; }
    let active = true;
    setHistoryLoading(true);
    apiRequest("/admin/pos/eye-test-appointments?phone=" + encodeURIComponent(mobile))
      .then(rows => { if (active) setHistory(Array.isArray(rows) ? rows : []); })
      .catch(() => { if (active) setHistory([]); })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [mobile, editing]);

  const updateEye = (section, eye, field, value) => setPowers(current => {
    const reading = current[section];
    const nextEye = { ...reading[eye], [field]: value };
    const next = { ...reading, [eye]: nextEye };
    if (reading.sameForBothEyes && eye === "right") next.left = { ...nextEye };
    return { ...current, [section]: next };
  });
  const updateOption = (section, field, value) => setPowers(current => {
    const reading = current[section];
    const next = { ...reading, [field]: value };
    if (field === "sameForBothEyes" && value) next.left = { ...next.right };
    if (field === "hasCylinder" && !value) {
      next.right = { ...next.right, cyl: "", axis: "" };
      next.left = { ...next.left, cyl: "", axis: "" };
    }
    return { ...current, [section]: next };
  });

  const hasFinalPower = useMemo(() => ["right", "left"].some(eye =>
    String(powers.finalPower[eye].sph || "").trim() !== ""), [powers]);

  const save = async event => {
    event.preventDefault();
    setError("");
    const cleanPhone = mobile.replace(/\D/g, "");
    if (!name.trim()) { setError("Enter the customer's name."); return; }
    if (!/^[6-9][0-9]{9}$/.test(cleanPhone)) { setError("Enter a valid 10-digit Indian mobile number."); return; }
    if (age && (!/^\d{1,3}$/.test(age) || Number(age) < 1 || Number(age) > 120)) { setError("Age must be between 1 and 120."); return; }
    if (!locationId || Number(locationId) <= 0) { setError("Select an active POS location first."); return; }
    if (type === "SCHEDULED" && (!date || !time)) { setError("Choose the scheduled appointment date and time."); return; }
    if (type === "WALK_IN" && !hasFinalPower && !editing) { setError("Enter at least the Final Power before saving a walk-in eye test."); return; }
    const payload = {
      customerName: name.trim(), phone: cleanPhone, age: age || null,
      appointmentType: type, appointmentDate: date, appointmentTime: time || null,
      locationId: Number(locationId), examiner: examiner.trim(), remarks: remarks.trim(),
      powerReadings: powers, status,
    };
    setSaving(true);
    try {
      const result = editing
        ? await apiRequest("/admin/pos/eye-test-appointments/" + appointment.id, { method: "PUT", body: JSON.stringify(payload) })
        : await apiRequest("/admin/pos/eye-test-appointments", { method: "POST", body: JSON.stringify(payload) });
      if (!profileMatches(powers, result?.powerReadings)) {
        setError("The server response does not match the readings you entered. The record was not confirmed; keep this window open and try again.");
        setEditMode(true);
        return;
      }
      onSaved(result);
    } catch (e) { setError(e.message || "Unable to save the eye-test appointment."); }
    finally { setSaving(false); }
  };

  return createPortal(
    <div className="pos-modal-backdrop pos-eye-test-backdrop" role="presentation" onMouseDown={e => { e.stopPropagation(); if (e.target === e.currentTarget && !saving) onClose(); }} onClick={e => e.stopPropagation()}>
      <section className="pos-procurement-modal pos-eye-test-modal" role="dialog" aria-modal="true" aria-labelledby="pos-eye-test-title">
        <div className="pos-modal-toolbar">
          <div><span className="pos-eyebrow">OFFLINE POS · EYE TEST</span><h2 id="pos-eye-test-title">{editing ? (canEdit ? "Edit examination" : "Appointment details") : "New eye-test appointment"}</h2>
            <p>{editing ? (canEdit ? "Update the readings for this visit. Earlier visits remain unchanged." : "Review the saved visitor details and all power readings for this visit.") : "Walk-in examinations and future appointments are stored without creating a sale or customer ID."}</p>
          </div>
          <button type="button" className="pos-icon-button" onClick={onClose} disabled={saving} aria-label="Close"><X /></button>
        </div>
        <form onSubmit={save} className="pos-eye-test-form">
          <section className="pos-eye-test-section">
            <h3>Visitor details</h3>
            <div className="pos-inventory-fields">
              <label>Customer name<input value={name} onChange={e => setName(e.target.value)} maxLength={150} required disabled={!canEdit} /></label>
              <label>Mobile number<input value={mobile} onChange={e => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))} inputMode="numeric" maxLength={10} required disabled={!canEdit} /></label>
              <label>Age (optional)<input value={age} onChange={e => setAge(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" maxLength={3} disabled={!canEdit} /></label>
              <label>Visit type<select value={type} onChange={e => { setType(e.target.value); if (e.target.value === "WALK_IN") { setDate(localDate()); setTime(""); } }} disabled={!canEdit}><option value="WALK_IN">Walk-in eye test</option><option value="SCHEDULED">Future appointment</option></select></label>
              <label>Appointment date<input type="date" value={date} min={localDate()} onChange={e => setDate(e.target.value)} required disabled={!canEdit || type === "WALK_IN"} /></label>
              {type === "SCHEDULED" && <label>Appointment time<input type="time" value={time} onChange={e => setTime(e.target.value)} required disabled={!canEdit} /></label>}
              <label>Optometrist / Examiner<input value={examiner} onChange={e => setExaminer(e.target.value)} maxLength={150} placeholder="Examiner name (optional)" disabled={!canEdit} /></label>
              {editing && <label>Appointment status<select value={status} onChange={e => setStatus(e.target.value)} disabled={!canEdit}><option value="BOOKED">Booked</option><option value="CHECKED_IN">Checked in</option><option value="COMPLETED">Completed</option><option value="CANCELLED">Cancelled</option><option value="NO_SHOW">No show</option></select></label>}
            </div>
            {!editing && history.length > 0 && <>
              <p className="pos-eye-test-history-hint">Previous eye-test records found for this mobile number: {history.length}. Each visit remains a separate record. Open a booked visit when the customer arrives to enter or update the examination.</p>
              <div className="pos-eye-test-history-list">{history.map(row => <article className="pos-eye-test-history-card" key={row.id}>
                <div><strong>{row.appointment_type === "WALK_IN" ? "Walk-in eye test" : "Scheduled appointment"}</strong><span>{String(row.appointment_date || "").slice(0,10)} {row.appointment_time ? "· " + String(row.appointment_time).slice(0,5) : ""}</span></div>
                <span className="pos-eye-test-status">{String(row.status || "").replaceAll("_", " ")}</span>
                <button type="button" className="pos-button secondary compact" onClick={() => setSelectedHistoryAppointment(row)}>Open / update this visit</button>
              </article>)}</div>
            </>}
            {!editing && historyLoading && <p className="pos-eye-test-history-hint">Checking previous eye-test records…</p>}
            {selectedHistoryAppointment && <PosEyeTestAppointmentModal key={selectedHistoryAppointment.id} phone={mobile} customerName={name} locationId={locationId}
              appointment={selectedHistoryAppointment} onClose={() => setSelectedHistoryAppointment(null)}
              onSaved={async saved => {
                setSelectedHistoryAppointment(null);
                const refreshedPhone = String(saved?.phone || mobile).replace(/\\D/g, "").slice(-10);
                if (saved?.phone) setMobile(refreshedPhone);
                if (saved?.customer_name || saved?.customerName) setName(saved.customer_name || saved.customerName);
                try {
                  const rows = await apiRequest("/admin/pos/eye-test-appointments?phone=" + encodeURIComponent(refreshedPhone));
                  setHistory(Array.isArray(rows) ? rows : []);
                } catch { /* The saved appointment remains available; the list can be refreshed next time. */ }
              }} />}
          </section>

          <section className="pos-eye-test-section">
            <h3>Power examination</h3>
            <p className="pos-eye-test-help">Each visit keeps its own Old Power, AR Power and Final Power. SPH: −20.00 to +20.00; CYL: −6.00 to 0.00; ADD: 0.00 to +3.50; all in 0.25 steps. Axis: 0–180.</p>
            {[
              { key: "oldPower", title: "Old Power", desc: "Customer's existing prescription." },
              { key: "arPower", title: "AR Power", desc: "Auto Refractometer reading." },
              { key: "finalPower", title: "Final Power", desc: "Optometrist-confirmed final prescription." },
            ].map(section => {
              const reading = powers[section.key];
              return <div className="pos-eye-test-reading" key={section.key}>
                <div><h4>{section.title}</h4><p>{section.desc}</p></div>
                <div className="pos-customer-profile-options">
                  <label><input type="checkbox" checked={reading.sameForBothEyes} disabled={!canEdit} onChange={e => updateOption(section.key, "sameForBothEyes", e.target.checked)} /> Same power for both eyes</label>
                  <label><input type="checkbox" checked={reading.hasCylinder} disabled={!canEdit} onChange={e => updateOption(section.key, "hasCylinder", e.target.checked)} /> Include CYL and Axis</label>
                </div>
                <div className="pos-power-eye-grid">
                  {["right", "left"].map(eye => <div className="pos-power-eye-card" key={eye}>
                    <h3>{eye === "right" ? "Right eye" : "Left eye"}</h3>
                    <label>SPH<select value={reading[eye].sph} disabled={!canEdit || (eye === "left" && reading.sameForBothEyes)} onChange={e => updateEye(section.key, eye, "sph", e.target.value)}><option value="">Select SPH</option>{SPH.map(v => <option key={v}>{v}</option>)}</select></label>
                    {reading.hasCylinder && <>
                      <label>CYL<select value={reading[eye].cyl} disabled={!canEdit || (eye === "left" && reading.sameForBothEyes)} onChange={e => updateEye(section.key, eye, "cyl", e.target.value)}><option value="">No CYL</option>{CYL.map(v => <option key={v}>{v}</option>)}</select></label>
                      <label>Axis (0–180)<input type="number" min="0" max="180" step="1" value={reading[eye].axis} disabled={!canEdit || (eye === "left" && reading.sameForBothEyes)} onChange={e => updateEye(section.key, eye, "axis", e.target.value)} /></label>
                    </>}
                    <label>ADD<select value={reading[eye].add} disabled={!canEdit || (eye === "left" && reading.sameForBothEyes)} onChange={e => updateEye(section.key, eye, "add", e.target.value)}><option value="">Select ADD</option>{ADD.map(v => <option key={v}>{v}</option>)}</select></label>
                  </div>)}
                </div>
              </div>;
            })}
          </section>
          <section className="pos-eye-test-section">
            <h3>Notes</h3>
            <label>Remarks<textarea value={remarks} onChange={e => setRemarks(e.target.value)} disabled={!canEdit} rows={3} maxLength={2000} placeholder="Optional examination notes…" /></label>
          </section>
          {error && <p className="pos-return-error" role="alert">{error}</p>}
          <div className="pos-modal-actions">
            <button type="button" className="pos-button secondary" onClick={onClose} disabled={saving}>Close</button>
            {editing && !canEdit
              ? <button type="button" className="pos-button primary" onClick={() => setEditMode(true)}><Save size={16}/>Edit details</button>
              : <button type="submit" className="pos-button primary" disabled={saving}><Save size={16}/>{saving ? "Saving…" : editing ? "Save examination" : type === "WALK_IN" ? "Save walk-in eye test" : "Book appointment"}</button>}
          </div>
        </form>
      </section>
    </div>, document.body
  );
}
