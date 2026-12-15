import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock3, PackageCheck, RefreshCw, Search } from "lucide-react";
import { apiRequest } from "../api";

const money = (value) => Number(value || 0).toLocaleString("en-IN", { style: "currency", currency: "INR" });
const key = () => globalThis.crypto?.randomUUID?.() || `po-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const saleTypeFor = (item) => {
  if (item.saleType) return item.saleType;
  const category = String(item.category || "").trim().toLowerCase();
  if (category === "contact lens" || category === "contact lenses") return "CONTACT_LENS";
  if (category.includes("lens")) return "LENS_ONLY";
  if (item.prescriptionType === "Frame Only") return "FRAME_ONLY";
  if (category.includes("eyeglass") || category.includes("power sunglasses")) return "FRAME_AND_LENS";
  return "STANDARD";
};

function PowerSnapshotTable({ title, readings }) {
  if (!readings) return null;
  const normalized = readings.oldPower || readings.arPower || readings.finalPower
    ? readings : { oldPower: readings };
  const types = [
    ["oldPower", "Old Power"], ["arPower", "AR Power"], ["finalPower", "Final Power"],
  ];
  const rows = types.flatMap(([key, label]) => ["right", "left"].map(eye => ({
    key: key + "-" + eye, label, eye: eye === "right" ? "Right" : "Left",
    ...(normalized[key]?.[eye] || {}),
  }))).filter(row => [row.sph, row.cyl, row.axis, row.add].some(value => String(value ?? "").trim() !== ""));
  if (!rows.length) return null;
  return <section className="pos-prescription-snapshot">
    <h4>{title}</h4>
    <div className="pos-history-table-wrap"><table className="pos-history-table">
      <thead><tr><th>Reading</th><th>Eye</th><th>SPH</th><th>CYL</th><th>Axis</th><th>ADD</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.key}><td><strong>{row.label}</strong></td><td>{row.eye}</td>
        <td>{row.sph || "—"}</td><td>{row.cyl || "—"}</td><td>{row.axis || "—"}</td><td>{row.add || "—"}</td></tr>)}</tbody>
    </table></div>
  </section>;
}

export default function PosPrescriptionOrdersPanel({
  locationId, shift, cart, customerName, customerPhone, discountAmount = 0, walletRedeemAmount = 0, walletCreditPercent = 0, onOrderCreated, onNotice, onError
}) {
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState(null);
  const [status, setStatus] = useState("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [expectedDate, setExpectedDate] = useState("");
  const [advanceAmount, setAdvanceAmount] = useState("");
  const [advanceMethod, setAdvanceMethod] = useState("CASH");
  const [advanceReference, setAdvanceReference] = useState("");
  const [deliveryMethod, setDeliveryMethod] = useState("CASH");
  const [cancelReason, setCancelReason] = useState("");
  const [pendingCreatePayload, setPendingCreatePayload] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("nmk.pos.pending-prescription-order.v1") || "null");
      return saved?.username === (sessionStorage.getItem("adminUsername") || "") ? saved.payload || null : null;
    } catch { return null; }
  });
  const [pendingAction, setPendingAction] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("nmk.pos.pending-prescription-action.v1") || "null");
      return saved?.username === (sessionStorage.getItem("adminUsername") || "") ? saved : null;
    } catch { return null; }
  });

  const load = useCallback(async () => {
    if (!locationId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ locationId: String(locationId), status, search });
      setRows(await apiRequest("/admin/pos/prescription-orders?" + params.toString()));
    } catch (error) { onError(error.message); }
    finally { setLoading(false); }
  }, [locationId, status, search, onError]);

  useEffect(() => { load(); }, [load]);

  const open = async (id) => {
    try { setSelected(await apiRequest("/admin/pos/prescription-orders/" + id)); }
    catch (error) { onError(error.message); }
  };

  const create = async () => {
    let payload = pendingCreatePayload;
    if (!payload) {
      if (!cart?.length) return onError("Add the eyeglasses or optical lens items to the New Sale cart first.");
      if (Number(walletRedeemAmount) > 0) return onError("Remove wallet redemption before creating a pending order. Wallet redemption is applied when the final sale is completed at collection.");
      if (!customerName?.trim() || !/^[6-9][0-9]{9}$/.test(String(customerPhone || "").replace(/\D/g, "")))
        return onError("Enter the customer's name and valid 10-digit mobile number in the New Sale customer details.");
      if (!shift?.id || shift.status !== "OPEN") return onError("Open your cashier shift before creating a prescription order.");
      const advance = Number(advanceAmount || 0);
      if (!Number.isFinite(advance) || advance < 0) return onError("Enter a valid advance amount.");
      const advancePayments = advance > 0 ? [{
        paymentMethod: advanceMethod, amount: advance.toFixed(2),
        tenderedAmount: advance.toFixed(2), transactionReference: advanceReference || null,
        idempotencyKey: key(),
      }] : [];
      const phone = String(customerPhone).replace(/\D/g, "");
      let savedProfile = null;
      let latestEyeTest = null;
      const [profileResult, appointmentResult] = await Promise.allSettled([
        apiRequest("/admin/pos/customers/profile?phone=" + encodeURIComponent(phone)),
        apiRequest("/admin/pos/eye-test-appointments?phone=" + encodeURIComponent(phone)),
      ]);
      if (profileResult.status === "fulfilled" && profileResult.value?.eyePowerProfile) {
        try { savedProfile = typeof profileResult.value.eyePowerProfile === "string"
          ? JSON.parse(profileResult.value.eyePowerProfile) : profileResult.value.eyePowerProfile; }
        catch { savedProfile = null; }
      }
      if (appointmentResult.status === "fulfilled" && Array.isArray(appointmentResult.value)) {
        const records = appointmentResult.value;
        const visit = records.find(record => {
          try {
            const readings = typeof record.powerReadings === "string" ? JSON.parse(record.powerReadings) : record.powerReadings;
            return readings && (readings.oldPower || readings.arPower || readings.finalPower);
          } catch { return false; }
        });
        if (visit) {
          let readings = visit.powerReadings;
          try { readings = typeof readings === "string" ? JSON.parse(readings) : readings; } catch { readings = null; }
          latestEyeTest = readings ? {
            appointmentId: visit.id, appointmentDate: visit.appointmentDate,
            status: visit.status, visitType: visit.visitType, powerReadings: readings,
          } : null;
        }
      }
      payload = {
        expectedDeliveryDate: expectedDate || null,
        displayItems: cart.map(item => ({ productName: item.productName, variantName: item.variantName, sku: item.sku, category: item.category, quantity: item.quantity, unitPrice: item.unitPrice, saleType: saleTypeFor(item), lensDetails: item.lensDetails, coatings: item.coatings })),
        advancePayments,
        prescription: { customerPowerSnapshot: { savedProfile, latestEyeTest }, items: cart.filter(item => item.prescription).map(item => ({
          productId: item.productId, variantId: item.variantId, prescription: item.prescription,
          prescriptionType: item.prescriptionType || null,
        })) },
        checkout: {
          locationId: Number(locationId), shiftId: Number(shift.id),
          customerName: customerName.trim(), customerPhone: String(customerPhone).replace(/\D/g, ""),
          discountAmount: Number(discountAmount || 0).toFixed(2), walletCreditPercent: Number(walletCreditPercent || 0).toFixed(2), idempotencyKey: key(),
          items: cart.map(item => ({
            productId: Number(item.productId), variantId: Number(item.variantId), quantity: Number(item.quantity),
            saleType: saleTypeFor(item), prescriptionType: item.prescriptionType || null,
            lensType: item.lensType || null, photochromic: item.photochromic ?? null,
            lensKind: item.lensKind || null, prescriptionFileName: item.prescriptionFileName || null,
            prescription: item.prescription || null, lensDetails: item.lensDetails || null,
            coatings: item.coatings || [],
          })),
          payments: [],
        },
      };
    }
    setPendingCreatePayload(payload);
    sessionStorage.setItem("nmk.pos.pending-prescription-order.v1", JSON.stringify({
      username: sessionStorage.getItem("adminUsername") || "", payload,
    }));
    setSaving(true);
    try {
      const created = await apiRequest("/admin/pos/prescription-orders", { method: "POST", body: JSON.stringify(payload) });
      setAdvanceAmount(""); setAdvanceReference(""); setExpectedDate("");
      setPendingCreatePayload(null);
      sessionStorage.removeItem("nmk.pos.pending-prescription-order.v1");
      onOrderCreated?.();
      onNotice("Prescription order " + created.order_number + " saved. No sale or stock deduction has been recorded yet.");
      await load(); setSelected(created);
    } catch (error) {
      if (error.status && error.status < 500 && error.status !== 409) {
        setPendingCreatePayload(null);
        sessionStorage.removeItem("nmk.pos.pending-prescription-order.v1");
      }
      onError(error.message);
    }
    finally { setSaving(false); }
  };

  const action = async (path, body, success) => {
    if (!selected?.id) return;
    let operation = pendingAction;
    if (operation && (operation.orderId !== selected.id || operation.path !== path)) {
      return onError("A previous order action has an uncertain result. Retry that same action or refresh the order before starting another.");
    }
    if (!operation) operation = {
      username: sessionStorage.getItem("adminUsername") || "",
      orderId: selected.id, path, body,
    };
    setPendingAction(operation);
    sessionStorage.setItem("nmk.pos.pending-prescription-action.v1", JSON.stringify(operation));
    setSaving(true);
    try {
      const result = await apiRequest("/admin/pos/prescription-orders/" + selected.id + path, {
        method: "POST", body: JSON.stringify(operation.body),
      });
      setPendingAction(null);
      sessionStorage.removeItem("nmk.pos.pending-prescription-action.v1");
      if (path === "/deliver") {
        onNotice("Final POS invoice " + result.sale.invoiceNumber + " created. Order delivered.");
        setSelected(null);
      } else {
        setSelected(result);
        onNotice(success);
      }
      await load();
    } catch (error) {
      if (error.status && error.status < 500 && error.status !== 409) {
        setPendingAction(null);
        sessionStorage.removeItem("nmk.pos.pending-prescription-action.v1");
      }
      onError(error.message);
    }
    finally { setSaving(false); }
  };

  const addAdvance = () => {
    const amount = Number(advanceAmount);
    if (!Number.isFinite(amount) || amount <= 0) return onError("Enter an advance amount greater than zero.");
    if (!shift?.id || shift.status !== "OPEN") return onError("Open your cashier shift before collecting an advance.");
    action("/payments", {
      shiftId: Number(shift.id), paymentMethod: advanceMethod, amount: amount.toFixed(2),
      tenderedAmount: amount.toFixed(2), transactionReference: advanceReference || null, idempotencyKey: key(),
    }, "Advance payment recorded.");
    setAdvanceAmount(""); setAdvanceReference("");
  };

  const deliver = () => {
    if (!shift?.id || shift.status !== "OPEN") return onError("Open your cashier shift before completing delivery.");
    const due = Number(selected.balance_due || 0);
    const payments = due > 0 ? [{ paymentMethod: deliveryMethod, amount: due.toFixed(2),
      tenderedAmount: due.toFixed(2), idempotencyKey: key(), transactionReference: null }] : [];
    action("/deliver", { shiftId: Number(shift.id), payments }, "Delivered");
  };

  const items = selected?.items?.displayItems?.length ? selected.items.displayItems : (selected?.items?.checkout?.items || []);
  const payments = selected?.payments || [];
  const customerPowerSnapshot = selected?.prescription?.customerPowerSnapshot || {};
  const savedPowerProfile = customerPowerSnapshot.savedProfile;
  const latestEyeTestPower = customerPowerSnapshot.latestEyeTest?.powerReadings;

  return <section className="pos-history-panel pos-prescription-orders">
    <div className="pos-panel-heading">
      <div><h2>Prescription orders</h2><p>Track made-to-order eyeglasses and optical lenses. Advance payments are not completed sales.</p></div>
      <button type="button" className="pos-button secondary compact" onClick={load} disabled={loading}><RefreshCw size={15} className={loading ? "pos-spin" : ""}/> Refresh</button>
    </div>
    {!selected ? <>
      <div className="pos-prescription-create">
        <div><h3>Create from current New Sale cart</h3><p>{cart?.length || 0} item line(s) · Customer: {customerName || "Not selected"} · {customerPhone || "No mobile"}</p></div>
        <div className="pos-prescription-create-fields">
          <label>Expected delivery<input type="date" min={new Date().toISOString().slice(0,10)} value={expectedDate} onChange={e=>setExpectedDate(e.target.value)}/></label>
          <label>Advance amount (₹)<input type="number" min="0" step="0.01" value={advanceAmount} onChange={e=>setAdvanceAmount(e.target.value)} placeholder="0.00"/></label>
          <label>Advance method<select value={advanceMethod} onChange={e=>setAdvanceMethod(e.target.value)}><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="CARD">Card</option></select></label>
          <label>Transaction reference<input value={advanceReference} onChange={e=>setAdvanceReference(e.target.value)} placeholder="Optional"/></label>
          <button type="button" className="pos-button primary" onClick={create} disabled={saving || (!cart?.length && !pendingCreatePayload)}>{saving ? "Saving…" : pendingCreatePayload ? "Retry saved order request" : "Create pending order"}</button>
        </div>
        <small>Creating an order does not complete a sale or deduct inventory. The current cart is retained for review.</small>
        {pendingCreatePayload && <p className="pos-retry-note">An order request has an uncertain result. Retry the exact saved request; it uses the same idempotency key to prevent a duplicate order.</p>}
      </div>
      <div className="pos-prescription-filters">
        <label><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search order, customer or mobile"/></label>
        <select value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="ALL">All statuses</option><option value="PENDING">Pending</option>
          <option value="READY_FOR_DELIVERY">Ready for delivery</option><option value="DELIVERED">Delivered</option><option value="CANCELLED">Cancelled</option>
        </select>
      </div>
      {loading ? <div className="pos-empty-state"><RefreshCw className="pos-spin"/>Loading prescription orders…</div>
        : !rows.length ? <div className="pos-empty-state"><Clock3/><strong>No prescription orders</strong><span>Create an order from a New Sale cart when a customer pays an advance.</span></div>
        : <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>Order / Customer</th><th>Expected</th><th>Total</th><th>Advance</th><th>Balance</th><th>Status</th><th></th></tr></thead><tbody>
          {rows.map(row=><tr key={row.id}><td><strong>{row.orderNumber}</strong><small>{row.customerName} · {row.customerPhone}</small></td>
            <td>{row.expectedDeliveryDate || "—"}</td><td>{money(row.grandTotal)}</td><td>{money(row.advanceTotal)}</td><td><strong>{money(row.balanceDue)}</strong></td>
            <td><span className={"pos-stock-status " + (row.status==="DELIVERED"?"healthy":row.status==="CANCELLED"?"":"low")}>{row.status.replaceAll("_"," ")}</span></td>
            <td><button className="pos-button secondary compact" type="button" onClick={()=>open(row.id)}>View details</button></td></tr>)}
        </tbody></table></div>}
    </> : <div className="pos-prescription-detail">
      <button type="button" className="pos-button secondary compact" onClick={()=>setSelected(null)}>← Back to orders</button>
      <div className="pos-panel-heading"><div><h3>{selected.order_number}</h3><p>{selected.customer_name} · {selected.customer_phone} · Expected delivery: {selected.expected_delivery_date || "Not set"}</p></div><span className="pos-stock-status low">{selected.status?.replaceAll("_"," ")}</span></div>
      {pendingAction?.orderId === selected.id && <div className="pos-retry-note">A previous order action may have completed without a confirmed response. <button type="button" className="pos-button secondary compact" disabled={saving} onClick={() => action(pendingAction.path, pendingAction.body, "Saved order action confirmed.")}>Retry saved action</button></div>}
      <div className="pos-report-summary"><article><span>Order total</span><strong>{money(selected.grand_total)}</strong></article><article><span>Advance paid</span><strong>{money(selected.advance_total)}</strong></article><article><span>Balance due</span><strong>{money(selected.balance_due)}</strong></article></div>
      <h4>Ordered items</h4><div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>Product</th><th>Variant / SKU</th><th>Quantity</th><th>Type</th><th>Lens / coating specifications</th></tr></thead><tbody>
        {items.map((item,i)=><tr key={i}><td><strong>{item.productName || item.productId}</strong><small>{item.category || ""}</small></td><td>{item.variantName || item.variantId}<small>{item.sku || ""}</small></td><td>{item.quantity}</td><td>{item.saleType || item.prescriptionType || "—"}</td><td>{[item.lensDetails?.brand, item.lensDetails?.material, item.lensDetails?.index].filter(Boolean).join(" · ") || "—"}<small>{(item.coatings || []).map(coating => [coating.type, coating.brand, coating.material, coating.index].filter(Boolean).join(" ")).join(", ") || "No coatings"}</small></td></tr>)}
      </tbody></table></div>
      <PowerSnapshotTable title="Saved customer power profile" readings={savedPowerProfile}/>
      <PowerSnapshotTable title={"Latest eye-test readings" + (customerPowerSnapshot.latestEyeTest?.appointmentDate ? " · " + customerPowerSnapshot.latestEyeTest.appointmentDate : "")} readings={latestEyeTestPower}/>
      {selected.prescription?.items?.length > 0 && <section className="pos-prescription-snapshot"><h4>Prescription confirmed for this order</h4><pre>{JSON.stringify(selected.prescription.items, null, 2)}</pre></section>}
      <h4>Status history</h4><div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>From</th><th>To</th><th>Note</th><th>Changed by</th><th>Date</th></tr></thead><tbody>
        {(selected.statusHistory || []).map((entry,i)=><tr key={i}><td>{entry.fromStatus || "—"}</td><td><strong>{entry.toStatus}</strong></td><td>{entry.note || "—"}</td><td>{entry.changedBy}</td><td>{entry.createdAt ? new Date(entry.createdAt).toLocaleString("en-IN") : "—"}</td></tr>)}
      </tbody></table></div>
      <h4>Payment history</h4><div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>Type</th><th>Method</th><th>Amount</th><th>Reference</th><th>Date</th></tr></thead><tbody>
        {payments.map(p=><tr key={p.id}><td>{p.paymentType}</td><td>{p.paymentMethod}</td><td>{money(p.amount)}</td><td>{p.transactionReference || "—"}</td><td>{p.createdAt ? new Date(p.createdAt).toLocaleString("en-IN") : "—"}</td></tr>)}
      </tbody></table></div>
      {["PENDING","READY_FOR_DELIVERY"].includes(selected.status) && <>
        {selected.status==="PENDING" && <button className="pos-button primary" type="button" disabled={saving} onClick={()=>action("/ready",{},"Order marked ready for delivery.")}><PackageCheck size={15}/> Mark ready for delivery</button>}
        <div className="pos-prescription-payment">
          <h4>Collect another advance</h4><div className="pos-prescription-create-fields">
            <label>Amount<input type="number" min="0.01" step="0.01" value={advanceAmount} onChange={e=>setAdvanceAmount(e.target.value)}/></label>
            <label>Method<select value={advanceMethod} onChange={e=>setAdvanceMethod(e.target.value)}><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="CARD">Card</option></select></label>
            <label>Reference<input value={advanceReference} onChange={e=>setAdvanceReference(e.target.value)}/></label>
            <button type="button" className="pos-button secondary" disabled={saving} onClick={addAdvance}>Record advance</button>
          </div>
        </div>
        {selected.status==="READY_FOR_DELIVERY" && <div className="pos-prescription-payment"><h4>Complete delivery</h4><p>Collect remaining {money(selected.balance_due)}. The final POS sale and stock deduction happen now.</p>
          <label>Payment method<select value={deliveryMethod} onChange={e=>setDeliveryMethod(e.target.value)}><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="CARD">Card</option></select></label>
          <button type="button" className="pos-button primary" disabled={saving} onClick={deliver}><CheckCircle2 size={15}/> Complete sale and mark delivered</button>
        </div>}
        <div className="pos-prescription-payment"><h4>Cancel order</h4><label>Reason<input value={cancelReason} onChange={e=>setCancelReason(e.target.value)} placeholder="Required cancellation reason"/></label>
          <button type="button" className="pos-button danger" disabled={saving || !cancelReason.trim()} onClick={()=>action("/cancel",{reason:cancelReason,shiftId:shift?.id || null},"Order cancelled. Cash refunds are posted to the drawer; non-cash refunds require separate processor handling.")}>Cancel order</button></div>
      </>}
      {selected.status==="DELIVERED" && selected.sale_id && <p className="pos-retry-note">Final POS sale ID: {selected.sale_id}. The final invoice is available in Sales History.</p>}
      {saving && <p className="pos-retry-note">Saving order update…</p>}
    </div>}
  </section>;
}
