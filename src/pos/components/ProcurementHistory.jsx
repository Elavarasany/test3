import { useState } from "react";
import { X } from "lucide-react";

function ProcurementHistory({ purchaseOrderId, apiRequest, money }) {
  const [kind, setKind] = useState("");
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadHistory = async (nextKind, nextPage, append = false) => {
    setLoading(true);
    setError("");
    try {
      const suffix = nextKind === "receipts" ? "receipts" : "supplier-returns";
      const data = await apiRequest(
        "/admin/procurement/purchase-orders/" + purchaseOrderId + "/" + suffix +
        "?page=" + nextPage + "&size=25"
      );
      const content = Array.isArray(data?.content) ? data.content : [];
      setRows((current) => append ? [...current, ...content] : content);
      setPage(Number(data?.number || 0));
      setHasMore(Boolean(data?.hasNext));
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  const openHistory = async (nextKind) => {
    if (kind === nextKind) { setKind(""); setRows([]); setError(""); setHasMore(false); return; }
    setKind(nextKind);
    setRows([]);
    setPage(0);
    setHasMore(false);
    await loadHistory(nextKind, 0);
  };

  return (
    <div className="pos-procurement-history">
      <div className="pos-procurement-history-actions">
        <button type="button" className="pos-button secondary compact" onClick={() => openHistory("receipts")}>Receipt history</button>
        <button type="button" className="pos-button secondary compact" onClick={() => openHistory("returns")}>Supplier return history</button>
      </div>
      {kind && <section className="pos-procurement-history-panel">
        <div className="pos-panel-heading"><h4>{kind === "receipts" ? "Goods receipt audit" : "Supplier return audit"}</h4>
          <button type="button" className="pos-icon-button" onClick={() => { setKind(""); setRows([]); setHasMore(false); }} aria-label="Close procurement history"><X size={16} /></button>
        </div>
        {loading && rows.length === 0 ? <p>Loading audit records…</p> : error ? <p className="pos-return-error">{error}</p>
          : rows.length === 0 ? <p>No {kind === "receipts" ? "goods receipts" : "supplier returns"} recorded for this order.</p>
          : rows.map((record) => <article className="pos-procurement-history-record" key={record.id}>
            <div><strong>{kind === "receipts" ? record.receiptNumber : record.returnNumber}</strong>
              <small>{record.createdAt ? new Date(record.createdAt).toLocaleString("en-IN") : "—"} · {kind === "receipts" ? record.receivedByUsername : record.processedByUsername}</small>
              <small>{record.reason}</small></div>
            <div className="pos-procurement-history-lines">{(record.items || []).map((item) => <span key={item.purchaseOrderItemId}>
              {item.sku}: {item.quantity} × {money(item.unitCost)}
            </span>)}</div>
          </article>)}
        {hasMore && <div className="pos-procurement-history-actions">
          <button type="button" className="pos-button secondary compact"
            onClick={() => loadHistory(kind, page + 1, true)} disabled={loading}>
            {loading ? "Loading…" : "Load more history"}
          </button>
        </div>}
        {loading && rows.length > 0 && <p>Loading more audit records…</p>}
      </section>}
    </div>
  );
}

export default ProcurementHistory;
