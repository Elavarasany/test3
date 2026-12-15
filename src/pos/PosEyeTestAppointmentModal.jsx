import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X, Save } from "lucide-react";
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
const businessDate = () => {
  const parts = new Intl.DateTimeFormat("en", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = type => parts.find(value => value.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
};
const normalizeProfile = (value) => {
  const base = blankProfile();
  if (!value || typeof value !== "object") return base;

  // Accept the API's camelCase field and legacy/raw database naming without
  // dropping readings when a saved record comes from an older response shape.
  const source = value.powerReadings || value.power_readings || value.readings || value;
  const pick = (object, ...keys) => {
    for (const key of keys) {
      if (object?.[key] !== undefined && object?.[key] !== null) return object[key];
    }
    return undefined;
  };
  const normalizeEye = raw => {
    const eye = raw && typeof raw === "object" ? raw : {};
    return {
      sph: pick(eye, "sph", "SPH", "sphere") ?? "",
      cyl: pick(eye, "cyl", "CYL", "cylinder") ?? "",
      axis: pick(eye, "axis", "AXIS") ?? "",
      add: pick(eye, "add", "ADD", "addition") ?? "",
    };
  };

  for (const key of Object.keys(base)) {
    const aliases = {
      oldPower: ["oldPower", "old_power", "old"],
      arPower: ["arPower", "ar_power", "ar"],
      finalPower: ["finalPower", "final_power", "final"],
    }[key];
    const saved = pick(source, ...aliases) || {};
    base[key] = {
      sameForBothEyes: Boolean(pick(saved, "sameForBothEyes", "same_for_both_eyes")),
      hasCylinder: pick(saved, "hasCylinder", "has_cylinder") !== false,
      right: normalizeEye(pick(saved, "right", "rightEye", "right_eye", "od")),
      left: normalizeEye(pick(saved, "left", "leftEye", "left_eye", "os")),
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

export default function PosEyeTestAppointmentModal({ phone = "", customerName = "", locationId, appointment = null, onClose, onSaved }) {
  const viewing = Boolean(appointment?.id);
  const [recordLoading, setRecordLoading] = useState(viewing);
  const [name, setName] = useState(appointment?.customer_name || appointment?.customerName || customerName);
  const [mobile, setMobile] = useState(String(appointment?.phone || phone).replace(/\D/g, "").slice(-10));
  const [age, setAge] = useState(appointment?.age == null ? "" : String(appointment.age));
  const [gender, setGender] = useState(appointment?.gender || "");
  const [profession, setProfession] = useState(appointment?.profession || "");
  const [address, setAddress] = useState(appointment?.address || "");
  const [date] = useState(String(appointment?.appointment_date || appointment?.appointmentDate || businessDate()).slice(0, 10));
  const [examiner, setExaminer] = useState(appointment?.examiner || "");
  const [remarks, setRemarks] = useState(appointment?.remarks || "");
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
    if (viewing || !/^([6-9][0-9]{9})$/.test(mobile)) { setHistory([]); return; }
    let active = true;
    setHistoryLoading(true);
    apiRequest("/admin/pos/eye-test-appointments?phone=" + encodeURIComponent(mobile))
      .then(rows => { if (active) setHistory(Array.isArray(rows) ? rows : []); })
      .catch(() => { if (active) setHistory([]); })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [mobile, viewing]);

  useEffect(() => {
    if (!viewing || !appointment?.id) return;
    let active = true;
    setRecordLoading(true);
    setError("");
    apiRequest("/admin/pos/eye-test-appointments/" + appointment.id)
      .then(saved => {
        if (!active) return;
        setName(saved?.customer_name || saved?.customerName || "");
        setMobile(String(saved?.phone || "").replace(/\D/g, "").slice(-10));
        setAge(saved?.age == null ? "" : String(saved.age));
        setGender(saved?.gender || "");
        setProfession(saved?.profession || "");
        setAddress(saved?.address || "");
        setExaminer(saved?.examiner || "");
        setRemarks(saved?.remarks || "");
        setPowers(normalizeProfile(parseProfile(saved?.powerReadings ?? saved?.power_readings ?? saved?.readings)));
      })
      .catch(error => { if (active) setError(error.message || "Unable to load the saved eye-test details."); })
      .finally(() => { if (active) setRecordLoading(false); });
    return () => { active = false; };
  }, [appointment?.id, viewing]);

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

  const hasFinalPower = ["right", "left"].some(eye =>
    String(powers.finalPower[eye].sph || "").trim() !== "");

  const save = async event => {
    event.preventDefault();
    if (viewing) return;
    setError("");
    const cleanPhone = mobile.replace(/\D/g, "");
    if (!name.trim()) { setError("Enter the customer's name."); return; }
    if (!/^[6-9][0-9]{9}$/.test(cleanPhone)) { setError("Enter a valid 10-digit Indian mobile number."); return; }
    if (age && (!/^\d{1,3}$/.test(age) || Number(age) < 1 || Number(age) > 120)) { setError("Age must be between 1 and 120."); return; }
    if (!locationId || Number(locationId) <= 0) { setError("Select an active POS location first."); return; }
    if (!hasFinalPower) { setError("Enter at least the Final Power before saving this eye test."); return; }
    const payload = {
      customerName: name.trim(), phone: cleanPhone, age: age || null,
      gender: gender || null, profession: profession.trim() || null, address: address.trim() || null,
      appointmentType: "WALK_IN", appointmentDate: date, appointmentTime: null,
      locationId: Number(locationId), examiner: examiner.trim(), remarks: remarks.trim(),
      powerReadings: powers,
    };
    setSaving(true);
    try {
      const created = await apiRequest("/admin/pos/eye-test-appointments", { method: "POST", body: JSON.stringify(payload) });
      if (!created?.id) {
        setError("The eye test was saved, but the server did not return its record ID. Do not submit again; refresh Eye Test History to check the saved visit.");
        return;
      }
      // The create endpoint performs a transactional database read-back check
      // before returning 201. Do not run a second client-side comparison here:
      // JSON number/string representations can differ without data loss.
      onSaved(created);
    } catch (e) { setError(e.message || "Unable to save the eye-test appointment."); }
    finally { setSaving(false); }
  };

  return createPortal(
    <div className="pos-modal-backdrop pos-eye-test-backdrop" role="presentation" onMouseDown={e => { e.stopPropagation(); if (e.target === e.currentTarget && !saving) onClose(); }} onClick={e => e.stopPropagation()}>
      <section className="pos-procurement-modal pos-eye-test-modal" role="dialog" aria-modal="true" aria-labelledby="pos-eye-test-title">
        <div className="pos-modal-toolbar">
          <div><span className="pos-eyebrow">OFFLINE POS · EYE TEST</span><h2 id="pos-eye-test-title">{viewing ? "Eye-test details" : "New eye test"}</h2>
            <p>{viewing ? "Read-only record of the visitor details and power readings saved for this visit." : "Record an eye examination and its power readings. This does not create a sale or customer ID."}</p>
          </div>
          <button type="button" className="pos-icon-button" onClick={onClose} disabled={saving} aria-label="Close"><X /></button>
        </div>
        <form onSubmit={save} className="pos-eye-test-form">
          {recordLoading && <p className="pos-eye-test-history-hint">Loading saved eye-test details…</p>}
          <section className="pos-eye-test-section">
            <h3>Visitor details</h3>
            <div className="pos-inventory-fields">
              <label>Customer name<input value={name} onChange={e => setName(e.target.value)} maxLength={150} required disabled={viewing} /></label>
              <label>Mobile number<input value={mobile} onChange={e => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))} inputMode="numeric" maxLength={10} required disabled={viewing} /></label>
              <label>Age (optional)<input value={age} onChange={e => setAge(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" maxLength={3} disabled={viewing} /></label>
              <label>Gender<select value={gender} onChange={e => setGender(e.target.value)} disabled={viewing}><option value="">Not specified</option><option>Male</option><option>Female</option><option>Other</option><option>Prefer not to say</option></select></label>
              <label>Profession / field<input list="pos-appointment-professions" value={profession} onChange={e => setProfession(e.target.value)} maxLength={100} placeholder="Enter profession" disabled={viewing} /><datalist id="pos-appointment-professions"><option value="Medical" /><option value="IT" /><option value="Education" /><option value="Business" /><option value="Government" /><option value="Student" /><option value="Other" /></datalist></label>
              <label>Optometrist / Examiner<input value={examiner} onChange={e => setExaminer(e.target.value)} maxLength={150} placeholder="Examiner name (optional)" disabled={viewing} /></label>
              <label className="pos-eye-test-visitor-address">Address<textarea value={address} onChange={e => setAddress(e.target.value)} rows={2} maxLength={1000} placeholder="Customer address (optional)" disabled={viewing} /></label>
            </div>
            {!viewing && history.length > 0 && <>
              <p className="pos-eye-test-history-hint">Previous eye-test visits found for this mobile number: {history.length}. Each visit remains a separate record. Open a previous visit to review its saved details and power readings.</p>
              <div className="pos-eye-test-history-list">{history.map(row => <article className="pos-eye-test-history-card" key={row.id}>
                <div><strong>Eye test</strong><span>{String(row.appointment_date || "").slice(0,10)}</span></div>
                <button type="button" className="pos-button secondary compact" onClick={() => setSelectedHistoryAppointment(row)}>View details</button>
              </article>)}</div>
            </>}
            {!viewing && historyLoading && <p className="pos-eye-test-history-hint">Checking previous eye-test records…</p>}
            {selectedHistoryAppointment && <PosEyeTestAppointmentModal key={selectedHistoryAppointment.id}
              appointment={selectedHistoryAppointment} onClose={() => setSelectedHistoryAppointment(null)} />}
          </section>

          <section className="pos-eye-test-section">
            <h3>Power examination</h3>
            {!viewing && <p className="pos-eye-test-help">Each visit keeps its own Old Power, AR Power and Final Power. SPH: −20.00 to +20.00; CYL: −6.00 to 0.00; ADD: 0.00 to +3.50; all in 0.25 steps. Axis: 0–180.</p>}
            {[
              { key: "oldPower", title: "Old Power", desc: "Customer's existing prescription." },
              { key: "arPower", title: "AR Power", desc: "Auto Refractometer reading." },
              { key: "finalPower", title: "Final Power", desc: "Optometrist-confirmed final prescription." },
            ].map(section => {
              const reading = powers[section.key];
              if (viewing) return <div className="pos-eye-test-reading pos-eye-test-reading-compact" key={section.key}>
                <div className="pos-eye-test-compact-heading">
                  <h4>{section.title}</h4>
                  <span>{reading.sameForBothEyes ? "Same for both eyes" : "Separate eye readings"} · {reading.hasCylinder ? "CYL included" : "No CYL"}</span>
                </div>
                <div className="pos-eye-test-table-wrap">
                  <table className="pos-eye-test-power-table">
                    <thead><tr><th>Eye</th><th>SPH</th><th>CYL</th><th>Axis</th><th>ADD</th></tr></thead>
                    <tbody>{["right", "left"].map(eye => {
                      const row = reading[eye];
                      const shown = value => value === "" || value == null ? "—" : value;
                      return <tr key={eye}>
                        <th scope="row">{eye === "right" ? "Right" : "Left"}</th>
                        <td>{shown(row.sph)}</td><td>{reading.hasCylinder ? shown(row.cyl) : "—"}</td>
                        <td>{reading.hasCylinder ? shown(row.axis) : "—"}</td><td>{shown(row.add)}</td>
                      </tr>;
                    })}</tbody>
                  </table>
                </div>
              </div>;
              return <div className="pos-eye-test-reading" key={section.key}>
                <div><h4>{section.title}</h4><p>{section.desc}</p></div>
                <div className="pos-customer-profile-options">
                  <label><input type="checkbox" checked={reading.sameForBothEyes} disabled={viewing} onChange={e => updateOption(section.key, "sameForBothEyes", e.target.checked)} /> Same power for both eyes</label>
                  <label><input type="checkbox" checked={reading.hasCylinder} disabled={viewing} onChange={e => updateOption(section.key, "hasCylinder", e.target.checked)} /> Include CYL and Axis</label>
                </div>
                <div className="pos-power-eye-grid">
                  {["right", "left"].map(eye => <div className="pos-power-eye-card" key={eye}>
                    <h3>{eye === "right" ? "Right eye" : "Left eye"}</h3>
                    <label>SPH<select value={reading[eye].sph} disabled={eye === "left" && reading.sameForBothEyes} onChange={e => updateEye(section.key, eye, "sph", e.target.value)}><option value="">Select SPH</option>{SPH.map(v => <option key={v}>{v}</option>)}</select></label>
                    {reading.hasCylinder && <>
                      <label>CYL<select value={reading[eye].cyl} disabled={eye === "left" && reading.sameForBothEyes} onChange={e => updateEye(section.key, eye, "cyl", e.target.value)}><option value="">No CYL</option>{CYL.map(v => <option key={v}>{v}</option>)}</select></label>
                      <label>Axis (0–180)<input type="number" min="0" max="180" step="1" value={reading[eye].axis} disabled={eye === "left" && reading.sameForBothEyes} onChange={e => updateEye(section.key, eye, "axis", e.target.value)} /></label>
                    </>}
                    <label>ADD<select value={reading[eye].add} disabled={eye === "left" && reading.sameForBothEyes} onChange={e => updateEye(section.key, eye, "add", e.target.value)}><option value="">Select ADD</option>{ADD.map(v => <option key={v}>{v}</option>)}</select></label>
                  </div>)}
                </div>
              </div>;
            })}
          </section>
          <section className="pos-eye-test-section">
            <h3>Notes</h3>
            <label>Remarks<textarea value={remarks} onChange={e => setRemarks(e.target.value)} disabled={viewing} rows={3} maxLength={2000} placeholder="Optional examination notes…" /></label>
          </section>
          {error && <p className="pos-return-error" role="alert">{error}</p>}
          <div className="pos-modal-actions">
            <button type="button" className="pos-button secondary" onClick={onClose} disabled={saving}>Close</button>
            {!viewing && <button type="submit" className="pos-button primary" disabled={saving}>
              <Save size={16}/>{saving ? "Saving…" : "Save eye test"}
            </button>}
          </div>
        </form>
      </section>
    </div>, document.body
  );
}
