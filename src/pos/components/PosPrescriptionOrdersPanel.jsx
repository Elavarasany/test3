import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Clock3, PackageCheck, RefreshCw, Search, Users, X, CalendarClock, Eye } from "lucide-react";
import { apiRequest } from "../api";
import "./PosPrescriptionOrdersPanel.css";

const money = (value) => Number(value || 0).toLocaleString("en-IN", { style: "currency", currency: "INR" });
const prettyJson = (value) => {
  if (value == null || value === "") return "—";
  if (typeof value === "string") {
    try { return JSON.stringify(JSON.parse(value), null, 2); }
    catch { return value; }
  }
  try { return JSON.stringify(value, null, 2); }
  catch { return String(value); }
};
const prescriptionLabel = (value) => String(value).replace(/([A-Z])/g, " $1").replace(/[_-]/g, " ").replace(/^./, char => char.toUpperCase());
const prescriptionValue = (value) => value == null || value === "" ? "—"
  : typeof value === "object" ? JSON.stringify(value) : String(value);
const LensDetailsTable = ({ value }) => {
  let details = value;
  if (typeof details === "string") {
    try { details = JSON.parse(details); } catch { details = { details }; }
  }
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    return <table className="pos-prescription-snapshot-table"><tbody><tr><th>Lens details</th><td>{prescriptionValue(details)}</td></tr></tbody></table>;
  }
  const rows = [["Brand", details.brand], ["Index", details.index], ["Material", details.material]]
    .filter(([, entry]) => entry != null && String(entry).trim() !== "");
  return <table className="pos-prescription-snapshot-table pos-lens-details-table"><tbody>
    {rows.length ? rows.map(([label, entry]) => <tr key={label}><th>{label}</th><td>{String(entry)}</td></tr>)
      : <tr><th>Lens details</th><td>—</td></tr>}
  </tbody></table>;
};
const PrescriptionSnapshot = ({ value }) => {
  let snapshot = value;
  if (typeof snapshot === "string") {
    try { snapshot = JSON.parse(snapshot); } catch { return <table className="pos-prescription-snapshot-table"><tbody><tr><th>Prescription</th><td>{snapshot}</td></tr></tbody></table>; }
  }
  if (!snapshot || typeof snapshot !== "object") return <span>{prescriptionValue(snapshot)}</span>;

  const entries = Array.isArray(snapshot)
    ? snapshot.map((entry, index) => [`Reading ${index + 1}`, entry])
    : Object.entries(snapshot);
  const eyeColumns = entries.filter(([, entry]) => entry && typeof entry === "object" && !Array.isArray(entry));
  const rows = eyeColumns.length
    ? [...new Set(eyeColumns.flatMap(([, entry]) => Object.keys(entry)))].map(key => ({
        label: key,
        values: eyeColumns.map(([, entry]) => prescriptionValue(entry[key])),
      }))
    : entries.map(([key, entry]) => ({ label: key, values: [prescriptionValue(entry)] }));
  const headers = eyeColumns.length ? eyeColumns.map(([key]) => prescriptionLabel(key)) : ["Value"];
  return <div className="pos-prescription-snapshot-wrap"><table className="pos-prescription-snapshot-table">
    <thead><tr><th>Parameter</th>{headers.map((header, index) => <th key={index}>{header}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={index}><th>{prescriptionLabel(row.label)}</th>
      {row.values.map((entry, cellIndex) => <td key={cellIndex}>{entry}</td>)}
    </tr>)}</tbody>
  </table></div>;
};
const dateTime = (value) => value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";
const tabs = [
  { id: "PENDING", label: "Pending", icon: Clock3 },
  { id: "FOR_DELIVERY", label: "For Delivery", icon: PackageCheck },
  { id: "COMPLETED", label: "Completed", icon: CheckCircle2 },
  { id: "CUSTOMER_ACTIVITY", label: "Customer Activity", icon: Users },
];
const periods = [
  { value: "all", label: "All" },
  { value: "week", label: "Week ago" },
  { value: "month", label: "Month ago" },
  { value: "1year", label: "Year ago" },
];

export default function PosPrescriptionOrdersPanel({ locationId, onNotice, onError }) {
  const [status, setStatus] = useState("PENDING");
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState("all");
  const [rows, setRows] = useState([]);
  const [statusCounts, setStatusCounts] = useState({ PENDING: 0, FOR_DELIVERY: 0, COMPLETED: 0 });
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerHistory, setCustomerHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [detailPopup, setDetailPopup] = useState(null);

  const load = useCallback(async () => {
    if (!locationId) { setRows([]); return; }
    setLoading(true);
    try {
      const params = new URLSearchParams({ locationId: String(locationId), search });
      const endpoint = status === "CUSTOMER_ACTIVITY"
        ? (params.set("period", period), "/admin/pos/delivery-orders/customer-activity?")
        : (params.set("status", status), "/admin/pos/delivery-orders?");
      const data = await apiRequest(endpoint + params.toString());
      setRows(Array.isArray(data) ? data : []);
      const countStatuses = ["PENDING", "FOR_DELIVERY", "COMPLETED"];
      const countResults = await Promise.all(countStatuses.map(async (orderStatus) => {
        const countParams = new URLSearchParams({ locationId: String(locationId), status: orderStatus, search });
        try {
          const countRows = await apiRequest("/admin/pos/delivery-orders?" + countParams.toString());
          return [orderStatus, Array.isArray(countRows) ? countRows.length : 0];
        } catch { return [orderStatus, 0]; }
      }));
      setStatusCounts(Object.fromEntries(countResults));
    } catch (error) { onError?.(error.message); }
    finally { setLoading(false); }
  }, [locationId, status, period, search, onError]);

  useEffect(() => { load(); }, [load]);

  const requestAdvance = (order, nextStatus) => setConfirmAction({ order, nextStatus });

  const advance = async () => {
    if (!confirmAction) return;
    const { order, nextStatus } = confirmAction;
    setConfirmAction(null);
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

  const openCustomer = async (customer) => {
    setSelectedCustomer(customer);
    setCustomerHistory([]);
    setHistoryLoading(true);
    try {
      const params = new URLSearchParams({ locationId: String(locationId) });
      const data = await apiRequest("/admin/pos/delivery-orders/customer-activity/"
        + encodeURIComponent(customer.customerKey) + "?" + params.toString());
      setCustomerHistory(Array.isArray(data) ? data : []);
    } catch (error) { onError?.(error.message); }
    finally { setHistoryLoading(false); }
  };

  const groupedHistory = useMemo(() => {
    const groups = new Map();
    customerHistory.forEach((item) => {
      if (!groups.has(item.saleId)) groups.set(item.saleId, { ...item, items: [] });
      groups.get(item.saleId).items.push(item);
    });
    return [...groups.values()];
  }, [customerHistory]);

  return <section className="pos-prescription-orders">
    <div className="pos-panel-heading">
      <div><span className="pos-eyebrow">POS · OPTICAL DELIVERY</span><h2>Prescription & product orders</h2>
        <p>Track eyeglasses, power sunglasses and optical lens purchases from checkout through collection.</p></div>
      <button type="button" className="pos-button secondary compact" onClick={load} disabled={loading}>
        <RefreshCw size={16} className={loading ? "pos-spin" : ""}/> Refresh
      </button>
    </div>
    <div className="pos-order-status-tabs" role="tablist" aria-label="Delivery and customer activity">
      {tabs.map(({id,label,icon:Icon}) => <button key={id} type="button" role="tab"
        aria-selected={status === id} className={status === id ? "active" : ""}
        onClick={() => setStatus(id)}><Icon size={17}/>{label}{id !== "CUSTOMER_ACTIVITY" && <span className="pos-order-tab-count">{statusCounts[id] ?? 0}</span>}</button>)}
    </div>

    {status === "CUSTOMER_ACTIVITY" && <div className="pos-customer-activity-toolbar">
      <div><strong>Last prescription purchase</strong><span>Week, month and year filters show customers whose last eligible purchase was at least that long ago.</span></div>
      <select aria-label="Last prescription purchase period" value={period} onChange={event => setPeriod(event.target.value)}>
        {periods.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>}

    <label className="pos-filter-label pos-delivery-search"><Search size={16}/><input type="search" value={search}
      onChange={event => setSearch(event.target.value)}
      placeholder={status === "CUSTOMER_ACTIVITY" ? "Search customer name, mobile or customer ID" : "Search order, invoice, customer or phone"}/></label>

    {loading ? <div className="pos-empty-state"><RefreshCw className="pos-spin"/><span>Loading…</span></div>
      : rows.length === 0 ? <div className="pos-empty-state"><PackageCheck/>
        <strong>{status === "CUSTOMER_ACTIVITY" ? "No customers in this period" : `No ${status === "FOR_DELIVERY" ? "for-delivery" : status.toLowerCase()} orders`}</strong>
        <span>{status === "CUSTOMER_ACTIVITY" ? "No customers match this purchase-age filter. Try another filter or clear the search." : "Eligible completed POS sales will be added automatically."}</span></div>
      : status === "CUSTOMER_ACTIVITY"
        ? <div className="pos-history-table-wrap"><table className="pos-history-table pos-customer-activity-table"><thead><tr>
            <th>Customer</th><th>Customer ID</th><th>Last purchase</th><th>Category</th><th>Prescription purchases</th><th>Latest bill</th><th>Action</th>
          </tr></thead><tbody>{rows.map(customer => <tr key={customer.customerKey}>
            <td><strong>{customer.customerName || "Walk-in customer"}</strong><small>{customer.customerPhone || "No mobile recorded"}</small></td>
            <td>{customer.nmkCustomerId || "Guest"}</td>
            <td><strong>{dateTime(customer.lastPurchaseAt)}</strong><small>{(() => { const days = Math.max(0, Math.floor((Date.now() - new Date(customer.lastPurchaseAt).getTime()) / 86400000)); return days === 0 ? "Today" : `${days} days ago`; })()}</small><small>{customer.latestInvoiceNumber}</small></td>
            <td>{customer.latestCategory || "—"}</td>
            <td><strong>{customer.prescriptionPurchaseCount}</strong><small>All-time eligible sales</small></td>
            <td>{money(customer.latestPurchaseTotal)}</td>
            <td><button type="button" className="pos-button secondary compact" onClick={() => openCustomer(customer)}><Eye size={15}/> View details</button></td>
          </tr>)}</tbody></table></div>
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
              {item.prescription && <button type="button" className="pos-delivery-detail-trigger" onClick={() => setDetailPopup({ title: "Power details", productName: item.productName, kind: "power", value: item.prescription })}>Power details <Eye size={13}/></button>}
              {item.lensDetails && <button type="button" className="pos-delivery-detail-trigger" onClick={() => setDetailPopup({ title: "Lens details", productName: item.productName, kind: "lens", value: item.lensDetails })}>Lens details <Eye size={13}/></button>}
            </div>)}</td>
            <td>{money(order.grandTotal)}</td><td>{money(order.paidTotal)}</td><td><strong>{money(order.balanceDue)}</strong></td>
            <td>{status === "PENDING" ? <button className="pos-button primary compact" disabled={savingId === order.id} onClick={() => requestAdvance(order,"FOR_DELIVERY")}>{savingId === order.id ? "Saving…" : "Mark For Delivery"}</button>
              : status === "FOR_DELIVERY" ? <button className="pos-button primary compact" disabled={savingId === order.id} onClick={() => requestAdvance(order,"COMPLETED")}>{savingId === order.id ? "Saving…" : "Mark Completed"}</button>
              : <span className="pos-sale-status completed">Customer collected</span>}</td>
          </tr>;
        })}</tbody></table></div>}

    {detailPopup && createPortal(<div className="pos-modal-backdrop pos-delivery-details-backdrop" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget) setDetailPopup(null);
    }}>
      <section className="pos-procurement-modal pos-delivery-details-modal" role="dialog" aria-modal="true" aria-labelledby="pos-delivery-details-title">
        <div className="pos-modal-toolbar"><div>
          <span className="pos-eyebrow">PRESCRIPTION ORDER · ITEM DETAILS</span>
          <h2 id="pos-delivery-details-title">{detailPopup.title}</h2>
          <p>{detailPopup.productName || "Selected product"}</p>
        </div><button type="button" className="pos-icon-button" onClick={() => setDetailPopup(null)} aria-label="Close details"><X/></button></div>
        <div className="pos-delivery-details-content">
          {detailPopup.kind === "power" ? <PrescriptionSnapshot value={detailPopup.value}/> : <LensDetailsTable value={detailPopup.value}/>}
        </div>
        <div className="pos-modal-actions"><button type="button" className="pos-button secondary" onClick={() => setDetailPopup(null)}>Close</button></div>
      </section>
    </div>, document.body)}

    {confirmAction && createPortal(<div className="pos-modal-backdrop pos-delivery-confirm-backdrop" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget) setConfirmAction(null);
    }}>
      <section className="pos-procurement-modal pos-delivery-confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="pos-delivery-confirm-title">
        <div className="pos-modal-toolbar"><div>
          <span className="pos-eyebrow">CONFIRM ORDER STATUS</span>
          <h2 id="pos-delivery-confirm-title">{confirmAction.nextStatus === "FOR_DELIVERY" ? "Mark this order For Delivery?" : "Mark this order Completed?"}</h2>
          <p>{confirmAction.order.orderNumber || confirmAction.order.invoiceNumber || "Selected order"}</p>
        </div><button type="button" className="pos-icon-button" onClick={() => setConfirmAction(null)} aria-label="Close confirmation"><X/></button></div>
        <p className="pos-delivery-confirm-copy">{confirmAction.nextStatus === "FOR_DELIVERY"
          ? "Confirm that this order is ready to be sent for delivery."
          : "Confirm that this order has been delivered or collected by the customer."}</p>
        <div className="pos-modal-actions">
          <button type="button" className="pos-button secondary" onClick={() => setConfirmAction(null)}>No, go back</button>
          <button type="button" className="pos-button primary" disabled={savingId === confirmAction.order.id} onClick={advance}>Yes, confirm</button>
        </div>
      </section>
    </div>, document.body)}

    {selectedCustomer && createPortal(<div className="pos-modal-backdrop pos-customer-activity-backdrop" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget) setSelectedCustomer(null);
    }}>
      <section className="pos-procurement-modal pos-customer-activity-modal" role="dialog" aria-modal="true" aria-labelledby="pos-customer-activity-title">
        <div className="pos-modal-toolbar"><div><span className="pos-eyebrow">CUSTOMER ACTIVITY · PURCHASE HISTORY</span>
          <h2 id="pos-customer-activity-title">{selectedCustomer.customerName || "Walk-in customer"}</h2>
          <p>{selectedCustomer.customerPhone || "No mobile"} · {selectedCustomer.nmkCustomerId || "Guest customer"}</p></div>
          <button type="button" className="pos-icon-button" onClick={() => setSelectedCustomer(null)} aria-label="Close customer history"><X/></button>
        </div>
        <div className="pos-customer-activity-summary">
          <div><span>Last purchase</span><strong>{dateTime(selectedCustomer.lastPurchaseAt)}</strong></div>
          <div><span>Prescription purchases</span><strong>{selectedCustomer.prescriptionPurchaseCount}</strong></div>
          <div><span>Eligible sales total</span><strong>{money(selectedCustomer.prescriptionSpend)}</strong></div>
        </div>
        {historyLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin"/>Loading purchase history…</div>
          : groupedHistory.length === 0 ? <div className="pos-empty-state">No prescription purchase details found.</div>
          : <div className="pos-customer-purchase-history">{groupedHistory.map(sale => <article key={sale.saleId}>
            <header><div><strong>{sale.invoiceNumber}</strong><small>{dateTime(sale.purchasedAt)}</small></div>
              <strong>{money(sale.grandTotal)}</strong></header>
            <div className="pos-customer-purchase-items">{sale.items.map(item => <div key={item.saleItemId}>
              <strong>{item.productName}</strong><span>{item.category} · Qty {item.quantity} · {money(item.lineTotal)}</span>
              {item.prescriptionJson && <button type="button" className="pos-delivery-detail-trigger" onClick={() => setDetailPopup({ title: "Power details", productName: item.productName, kind: "power", value: item.prescriptionJson })}>Power details <Eye size={13}/></button>}
              {item.lensDetailsJson && <button type="button" className="pos-delivery-detail-trigger" onClick={() => setDetailPopup({ title: "Lens details", productName: item.productName, kind: "lens", value: item.lensDetailsJson })}>Lens details <Eye size={13}/></button>}
            </div>)}</div>
            {Number(sale.balanceDue) > 0 && <small className="pos-customer-balance">Balance due: {money(sale.balanceDue)}</small>}
          </article>)}</div>}
        <div className="pos-modal-actions"><button type="button" className="pos-button secondary" onClick={() => setSelectedCustomer(null)}>Close</button></div>
      </section>
    </div>, document.body)}
  </section>;
}
