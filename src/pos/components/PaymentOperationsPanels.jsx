import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, RefreshCw, X } from "lucide-react";

function WebhookReviewPanel({ apiRequest, money }) {
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retryTarget, setRetryTarget] = useState(null);
  const [retryReason, setRetryReason] = useState("");
  const [retrying, setRetrying] = useState(false);
  const [historyTarget, setHistoryTarget] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadQueue = useCallback(async (nextPage = 0) => {
    setLoading(true);
    setError("");
    try {
      const result = await apiRequest(`/admin/pos/payments/webhook-review?page=${nextPage}&size=25`);
      setData(result);
      setPage(nextPage);
    } catch (err) {
      setError(err.message || "Unable to load payment exceptions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadQueue(0); }, [loadQueue]);

  const submitRetry = async () => {
    const reason = retryReason.trim();
    if (!retryTarget || reason.length < 10 || reason.length > 500) {
      setError("Enter an investigation reason between 10 and 500 characters.");
      return;
    }
    setRetrying(true);
    setError("");
    setNotice("");
    try {
      const reviewedEvent = retryTarget;
      await apiRequest(`/admin/pos/payments/webhook-review/${reviewedEvent.id}/retry`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      setNotice(`Retry scheduled for event ${reviewedEvent.eventId}. The event will be reprocessed by the webhook worker.`);
      setRetryTarget(null);
      setRetryReason("");
      setHistoryTarget(reviewedEvent);
      try {
        const reviewActions = await apiRequest(`/admin/pos/payments/webhook-review/${reviewedEvent.id}/history`);
        setHistory(Array.isArray(reviewActions) ? reviewActions : []);
      } catch {
        setHistory([]);
      }
      await loadQueue(0);
    } catch (err) {
      setError(err.message || "Unable to schedule webhook retry.");
    } finally {
      setRetrying(false);
    }
  };

  const loadReviewHistory = async (item) => {
    setHistoryTarget(item);
    setHistory([]);
    setHistoryLoading(true);
    setError("");
    try {
      const result = await apiRequest(`/admin/pos/payments/webhook-review/${item.id}/history`);
      setHistory(Array.isArray(result) ? result : []);
    } catch (err) {
      setError(err.message || "Unable to load review history.");
    } finally {
      setHistoryLoading(false);
    }
  };

  return (
    <section className="pos-history-panel pos-webhook-review">
      <div className="pos-panel-heading">
        <div><h2>Payment exceptions</h2><p>Razorpay webhook events requiring manual reconciliation. Manager/admin review can schedule a controlled retry; it never directly changes payment or refund status.</p></div>
        <button type="button" className="pos-button secondary compact" onClick={() => loadQueue(page)} disabled={loading || retrying}>
          <RefreshCw size={15} className={loading ? "pos-spin" : ""} /> Refresh
        </button>
      </div>
      <div className="pos-webhook-warning">
        <AlertCircle size={17} />
        <span>Investigate the event in the Razorpay merchant dashboard and verify the local order/refund mapping before retrying. A retry reprocesses the original signed event; it is not proof of settlement and does not create a refund.</span>
      </div>
      {notice && <div className="pos-alert success" role="status"><CheckCircle2 size={16} /><span>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Dismiss notice"><X size={15} /></button></div>}
      {error && <div className="pos-alert error" role="alert"><AlertCircle size={17} /><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss error"><X size={15} /></button></div>}
      {loading && !data ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Loading payment exceptions…</span></div>
        : !data?.content?.length ? <div className="pos-empty-state"><CheckCircle2 /><strong>No payment exceptions in this queue</strong><span>Events requiring manual reconciliation will appear here.</span></div>
          : <>
            <div className="pos-webhook-summary"><strong>{data.totalElements || 0} event(s) awaiting review</strong><span>Oldest events are listed first · Page {data.totalPages ? page + 1 : 0} of {data.totalPages || 0}</span></div>
            <div className="pos-history-table-wrap">
              <table className="pos-history-table">
                <thead><tr><th>Event / received</th><th>Provider refund / payment</th><th>Order</th><th>Amount</th><th>Provider status</th><th>Attempts / reason</th><th>Review</th></tr></thead>
                <tbody>{data.content.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.eventType || "Unknown event"}</strong><small>{item.eventId}</small><small>{item.receivedAt ? new Date(item.receivedAt).toLocaleString("en-IN") : "—"}</small></td>
                    <td><strong>{item.resourceId || "—"}</strong><small>Payment: {item.paymentId || "—"}</small></td>
                    <td>{item.orderId || "—"}</td>
                    <td>{item.amountPaise != null ? money(Number(item.amountPaise) / 100) : "—"}<small>{item.currency || ""}</small></td>
                    <td><span className="pos-webhook-status">{item.providerStatus || item.status}</span></td>
                    <td>{item.attemptCount}<small>{item.processingError || "Requires manual review"}</small></td>
                    <td><div className="pos-webhook-review-actions">
                      <button type="button" className="pos-button secondary compact" onClick={() => { setRetryTarget(item); setRetryReason(""); setHistoryTarget(null); }}>Review & retry</button>
                      <button type="button" className="pos-button secondary compact" onClick={() => loadReviewHistory(item)}>History</button>
                    </div></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="pos-pagination">
              <span>{data.totalElements || 0} total events</span>
              <div>
                <button type="button" disabled={page <= 0 || loading} onClick={() => loadQueue(page - 1)} aria-label="Previous review page"><ChevronLeft size={18} /></button>
                <button type="button" disabled={page + 1 >= (data.totalPages || 0) || loading} onClick={() => loadQueue(page + 1)} aria-label="Next review page"><ChevronRight size={18} /></button>
              </div>
            </div>
          </>}
      {retryTarget && <section className="pos-webhook-retry-form" aria-label="Confirm webhook retry">
        <div className="pos-panel-heading"><div><h3>Review event before retry</h3><p>{retryTarget.eventType} · {retryTarget.eventId}</p></div><button type="button" className="pos-button secondary compact" onClick={() => setRetryTarget(null)} disabled={retrying}>Cancel</button></div>
        <label htmlFor="webhook-retry-reason">Investigation reason (10–500 characters)</label>
        <textarea id="webhook-retry-reason" rows={3} maxLength={500} value={retryReason} onChange={(event) => setRetryReason(event.target.value)} placeholder="Explain what you verified in Razorpay and why reprocessing is appropriate." />
        <div className="pos-webhook-retry-footer"><small>{retryReason.trim().length}/500 · This action is recorded with your staff account.</small><button type="button" className="pos-button primary compact" onClick={submitRetry} disabled={retrying || retryReason.trim().length < 10 || retryReason.trim().length > 500}>{retrying ? "Scheduling…" : "Confirm retry"}</button></div>
      </section>}
      {historyTarget && <section className="pos-webhook-review-history" aria-label="Webhook review history">
        <div className="pos-panel-heading"><div><h3>Review history · {historyTarget.eventId}</h3><p>Recorded operator actions for this webhook event.</p></div><button type="button" className="pos-button secondary compact" onClick={() => setHistoryTarget(null)}>Close</button></div>
        {historyLoading ? <p>Loading review history…</p> : history.length === 0 ? <p>No manual review actions have been recorded for this event.</p> : <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>When</th><th>Action</th><th>Reviewer</th><th>Reason</th></tr></thead><tbody>{history.map((action) => <tr key={action.id}><td>{action.createdAt ? new Date(action.createdAt).toLocaleString("en-IN") : "—"}</td><td>{action.action}</td><td>{action.actorUsername}</td><td>{action.reason}</td></tr>)}</tbody></table></div>}
      </section>}
    </section>
  );
}

function StalePaymentCreationReviewPanel({ apiRequest, money }) {
  const [page, setPage] = useState(0);
  const [olderThanMinutes, setOlderThanMinutes] = useState(10);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [providerReview, setProviderReview] = useState(null);
  const [providerReviewOrderId, setProviderReviewOrderId] = useState(null);
  const [providerLoadingOrderId, setProviderLoadingOrderId] = useState(null);
  const [providerError, setProviderError] = useState("");

  const loadProviderStatus = async (localOrderId) => {
    setProviderLoadingOrderId(localOrderId);
    setProviderError("");
    setProviderReview(null);
    setProviderReviewOrderId(localOrderId);
    try {
      const result = await apiRequest("/admin/pos/payments/stale-creation-review/" + localOrderId + "/provider-status");
      setProviderReview(result);
    } catch (err) {
      setProviderError(err.message || "Unable to verify Razorpay status.");
    } finally {
      setProviderLoadingOrderId(null);
    }
  };


  const loadQueue = useCallback(async (nextPage = 0, threshold = olderThanMinutes) => {
    setLoading(true);
    setError("");
    try {
      const result = await apiRequest("/admin/pos/payments/stale-creation-review?page=" + nextPage + "&size=25&olderThanMinutes=" + threshold);
      setData(result);
      setPage(nextPage);
    } catch (err) {
      setError(err.message || "Unable to load expired payment reservations.");
    } finally {
      setLoading(false);
    }
  }, [olderThanMinutes]);

  useEffect(() => { loadQueue(0, olderThanMinutes); }, [loadQueue, olderThanMinutes]);

  return (
    <section className="pos-history-panel pos-webhook-review">
      <div className="pos-panel-heading">
        <div><h2>Expired payment review</h2><p>Pending orders with expired stock reservations and unresolved Razorpay payment creation. Review these before taking any recovery action.</p></div>
        <button type="button" className="pos-button secondary compact" onClick={() => loadQueue(page)} disabled={loading}>
          <RefreshCw size={15} className={loading ? "pos-spin" : ""} /> Refresh
        </button>
      </div>
      <div className="pos-webhook-warning">
        <AlertCircle size={17} />
        <span>Read-only queue. Do not release reserved stock or retry payment creation solely because an order is old. First verify the Razorpay order and all payment attempts in the merchant account.</span>
      </div>
      <div className="pos-report-filters">
        <label>Older than
          <select value={olderThanMinutes} onChange={(event) => setOlderThanMinutes(Number(event.target.value))}>
            <option value={5}>5 minutes</option>
            <option value={10}>10 minutes</option>
            <option value={15}>15 minutes</option>
            <option value={30}>30 minutes</option>
            <option value={60}>1 hour</option>
            <option value={1440}>24 hours</option>
          </select>
        </label>
      </div>
      {error && <div className="pos-alert error" role="alert"><AlertCircle size={17} /><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss error"><X size={15} /></button></div>}
      {loading && !data ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Loading expired payment reservations…</span></div>
        : !data?.content?.length ? <div className="pos-empty-state"><CheckCircle2 /><strong>No expired payment reservations</strong><span>There are no expired pending payment reservations older than {olderThanMinutes} minutes.</span></div>
          : <>
            <div className="pos-webhook-summary"><strong>{data.totalElements || 0} order(s) awaiting review</strong><span>Oldest orders first · Page {data.totalPages ? page + 1 : 0} of {data.totalPages || 0}</span></div>
            <div className="pos-history-table-wrap">
              <table className="pos-history-table">
                <thead><tr><th>Order / created</th><th>Razorpay order</th><th>Amount</th><th>Payment / order status</th><th>Stock reservation</th><th>Age / expiry</th><th>Provider check</th></tr></thead>
                <tbody>{data.content.map((item) => (
                  <tr key={item.orderId}>
                    <td><strong>#{item.orderId}</strong><small>{item.orderDate ? new Date(item.orderDate).toLocaleString("en-IN") : "—"}</small></td>
                    <td>{item.razorpayOrderId || "Not recorded"}</td>
                    <td><strong>{money(item.totalAmount)}</strong></td>
                    <td><strong>{item.paymentCreationStatus}</strong><small>{item.paymentStatus} · {item.orderStatus}</small></td>
                    <td><strong>{item.stockReserved ? "Reserved" : "Not reserved"}</strong><small>Location: {item.inventoryLocationId ?? "—"}</small></td>
                    <td><strong>{item.ageMinutes} min</strong><small>Expires: {item.reservationExpiresAt ? new Date(item.reservationExpiresAt).toLocaleString("en-IN") : "—"}</small></td>
                    <td><button type="button" className="pos-button secondary compact" onClick={() => loadProviderStatus(item.orderId)} disabled={providerLoadingOrderId !== null || !item.razorpayOrderId}>{providerLoadingOrderId === item.orderId ? "Checking…" : "Check Razorpay"}</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {providerReviewOrderId && (
              <div className="pos-webhook-detail">
                <div className="pos-panel-heading">
                  <div><h3>Razorpay provider status · Local order #{providerReviewOrderId}</h3><p>Checked {providerReview?.checkedAt ? new Date(providerReview.checkedAt).toLocaleString("en-IN") : "—"}</p></div>
                  <button type="button" className="pos-button secondary compact" onClick={() => { setProviderReview(null); setProviderReviewOrderId(null); setProviderError(""); }}>Close</button>
                </div>
                {providerLoadingOrderId === providerReviewOrderId && <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Fetching Razorpay order and payment attempts…</span></div>}
                {providerError && <div className="pos-alert error" role="alert"><AlertCircle size={17} /><span>{providerError}</span></div>}
                {providerReview && <>
                  <div className="pos-webhook-warning"><AlertCircle size={17} /><span>{providerReview.reviewWarning}</span></div>
                  <div className="pos-webhook-summary">
                    <strong>Provider order: {providerReview.providerOrderStatus || "Unknown"}</strong>
                    <span>Attempts: {providerReview.providerAttempts ?? "—"} · Currency: {providerReview.providerCurrency || "—"} · Amount matches local: {providerReview.providerAmountMatchesLocal ? "Yes" : "No"}</span>
                  </div>
                  <div className="pos-webhook-summary">
                    <span>Amount: {providerReview.providerAmountPaise == null ? "—" : "₹" + (providerReview.providerAmountPaise / 100).toFixed(2)}</span>
                    <span>Paid: {providerReview.providerAmountPaidPaise == null ? "—" : "₹" + (providerReview.providerAmountPaidPaise / 100).toFixed(2)}</span>
                    <span>Due: {providerReview.providerAmountDuePaise == null ? "—" : "₹" + (providerReview.providerAmountDuePaise / 100).toFixed(2)}</span>
                  </div>
                  <div className="pos-history-table-wrap">
                    <table className="pos-history-table">
                      <thead><tr><th>Payment ID</th><th>Status</th><th>Amount</th><th>Currency</th><th>Captured</th></tr></thead>
                      <tbody>{(providerReview.paymentAttempts || []).length ? providerReview.paymentAttempts.map((attempt) => (
                        <tr key={attempt.paymentId}><td>{attempt.paymentId || "—"}</td><td>{attempt.status || "—"}</td><td>{attempt.amountPaise == null ? "—" : "₹" + (attempt.amountPaise / 100).toFixed(2)}</td><td>{attempt.currency || "—"}</td><td>{attempt.captured == null ? "—" : attempt.captured ? "Yes" : "No"}</td></tr>
                      )) : <tr><td colSpan={5}>No payment attempts returned by Razorpay.</td></tr>}</tbody>
                    </table>
                  </div>
                </>}
              </div>
            )}
            <div className="pos-pagination">
              <span>{data.totalElements || 0} total orders</span>
              <div>
                <button type="button" disabled={page <= 0 || loading} onClick={() => loadQueue(page - 1)} aria-label="Previous expired payment page"><ChevronLeft size={18} /></button>
                <button type="button" disabled={page + 1 >= (data.totalPages || 0) || loading} onClick={() => loadQueue(page + 1)} aria-label="Next expired payment page"><ChevronRight size={18} /></button>
              </div>
            </div>
          </>}
    </section>
  );
}


export { WebhookReviewPanel, StalePaymentCreationReviewPanel };
