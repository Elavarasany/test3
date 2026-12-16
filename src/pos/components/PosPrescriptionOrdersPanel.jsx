import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock3, PackageCheck, RefreshCw, Search } from "lucide-react";
import { apiRequest } from "../api";
import "./PosPrescriptionOrdersPanel.css";

const money = (value) => Number(value || 0).toLocaleString("en-IN", { style: "currency", currency: "INR" });
const prettyJson = (value) => {
  if (!value) return "";
  try { return JSON.stringify(typeof value === "string" ? JSON.parse(value) : value, null, 2); }
  catch { return String(value); }
};
const tabs = [
  { id: "PENDING", label: "Pending", icon: Clock3 },
  { id: "FOR_DELIVERY", label: "For Delivery", icon: PackageCheck },
  { id: "COMPLETED", label: "Completed", icon: CheckCircle2 },
];

export default function PosPrescriptionOrdersPanel({ locationId, onNotice, onError }) {
  const [status, setStatus] = useState("PENDING");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const load = useCallback(async () => {
    if (!locationId) { setRows([]); return; }
    setLoading(true);
    try {
      const params = new URLSearchParams({ locationId: String(locationId), status, search });
      const data = await apiRequest("/admin/pos/delivery-orders?" + params.toString());
      setRows(Array.isArray(data) ? data : []);
    } catch (error) { onError?.(error.message); }
    finally { setLoading(false); }
  }, [locationId, status, search, onError]);

  useEffect(() => { load(); }, [load]);

  const advance = async (order, nextStatus) => {
    setSavingId(order.id);
    try {
      await apiRequest("/admin/pos/delivery-orders/" + order.id + "/status", {
        method: "PATCH", body: JSON.stringify({ status: nextStatus }),
      });
      onNotice?.(nextStatus === "FOR_DELIVERY" ? "Order marked For Delivery." : "Order marked Completed.");
      await load();
    } catch (error) { onError?.(error.message); }
    finally { setSavingId(null); }
  };

  return <section className="pos-prescription-orders">
    <div className="pos-panel-heading">
      <div><span className="pos-eyebrow">POS · OPTICAL DELIVERY</span><h2>Prescription & product orders</h2>
        <p>Every completed sale containing eyeglasses, power sunglasses or optical lenses appears here automatically.</p></div>
      <button type="button" className="pos-button secondary compact" onClick={load} disabled={loading}>
        <RefreshCw size={16} className={loading ? "pos-spin" : ""}/> Refresh
      </button>
    </div>
    <div className="pos-order-status-tabs" role="tablist" aria-label="Delivery status">
      {tabs.map(({id,label,icon:Icon}) => <button key={id} type="button" role="tab"
        aria-selected={status === id} className={status === id ? "active" : ""}
        onClick={() => setStatus(id)}><Icon size={17}/>{label}</button>)}
    </div>
    <label className="pos-filter-label pos-delivery-search"><Search size={16}/><input type="search" value={search}
      onChange={event => setSearch(event.target.value)} placeholder="Search order, invoice, customer or phone"/></label>
    {loading ? <div className="pos-empty-state"><RefreshCw className="pos-spin"/><span>Loading orders…</span></div>
      : rows.length === 0 ? <div className="pos-empty-state"><PackageCheck/><strong>No {status === "FOR_DELIVERY" ? "for-delivery" : status.toLowerCase()} orders</strong>
        <span>Eligible completed POS sales will be added automatically.</span></div>
      : <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr>
        <th>Order / Invoice</th><th>Customer</th><th>Products</th><th>Total</th><th>Paid</th><th>Balance</th><th>Action</th>
      </tr></thead><tbody>{rows.map(order => {
        let items = [];
        try { items = JSON.parse(order.itemsJson || "[]"); } catch { items = []; }
        return <tr key={order.id}>
          <td><strong>{order.orderNumber}</strong><small>{order.invoiceNumber}</small></td>
          <td>{order.customerName || "Walk-in"}<small>{order.customerPhone || "—"}</small></td>
          <td>{items.map(item => <div className="pos-delivery-item" key={item.id || item.productId}>
            <strong>{item.productName}</strong><small>{item.category} · Qty {item.quantity}</small>
            {item.prescription && <details><summary>Power details</summary><pre>{prettyJson(item.prescription)}</pre></details>}
            {item.lensDetails && <details><summary>Lens details</summary><pre>{prettyJson(item.lensDetails)}</pre></details>}
          </div>)}</td>
          <td>{money(order.grandTotal)}</td><td>{money(order.paidTotal)}</td><td><strong>{money(order.balanceDue)}</strong></td>
          <td>{status === "PENDING" ? <button className="pos-button primary compact" disabled={savingId === order.id} onClick={() => advance(order,"FOR_DELIVERY")}>{savingId === order.id ? "Saving…" : "Mark For Delivery"}</button>
            : status === "FOR_DELIVERY" ? <button className="pos-button primary compact" disabled={savingId === order.id} onClick={() => advance(order,"COMPLETED")}>{savingId === order.id ? "Saving…" : "Mark Completed"}</button>
            : <span className="pos-sale-status completed">Customer collected</span>}</td>
        </tr>;
      })}</tbody></table></div>}
  </section>;
}
