import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";

function SettlementReconciliationPage({ api, endpoints, formatINR, formatDateTime, EmptyRow }) {
  const now = new Date();
  const [year, setYear] = useState(String(now.getFullYear()));
  const [month, setMonth] = useState(String(now.getMonth() + 1));
  const [day, setDay] = useState("");
  const [settlements, setSettlements] = useState([]);
  const [pageInfo, setPageInfo] = useState({ number: 0, totalPages: 0, totalElements: 0, first: true, last: true });
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState(null);
  const [entries, setEntries] = useState([]);
  const [entriesPageInfo, setEntriesPageInfo] = useState({ number: 0, totalPages: 0, totalElements: 0, last: true });
  const [entriesLoading, setEntriesLoading] = useState(false);
  const settlementRequestRef = useRef(0);
  const entriesRequestRef = useRef(0);

  const loadSettlements = useCallback(async (page = 0) => {
    const requestId = ++settlementRequestRef.current;
    setLoading(true);
    try {
      const data = await api.getJson(
        `${endpoints.settlements}?page=${page}&size=50`,
        "Unable to load Razorpay settlements"
      );
      if (requestId !== settlementRequestRef.current) return;
      setSettlements(Array.isArray(data?.content) ? data.content : []);
      setPageInfo({
        number: Number(data?.number || 0),
        totalPages: Number(data?.totalPages || 0),
        totalElements: Number(data?.totalElements || 0),
        first: Boolean(data?.first),
        last: Boolean(data?.last),
      });
      setError("");
    } catch (err) {
      if (requestId === settlementRequestRef.current) {
        setError(err.message || "Unable to load Razorpay settlements");
      }
    } finally {
      if (requestId === settlementRequestRef.current) setLoading(false);
    }
  }, [api.getJson]);

  useEffect(() => {
    loadSettlements(0);
  }, [loadSettlements]);

  const syncSettlements = async () => {
    if (syncing) return;
    setSyncing(true);
    setError("");
    setNotice("");
    try {
      const params = new URLSearchParams({ year, month });
      if (day) params.set("day", day);
      const result = await api.postJson(
        `${endpoints.settlements}/sync?${params.toString()}`,
        {},
        null,
        "Unable to synchronize Razorpay settlements"
      );
      if (!result) return;
      entriesRequestRef.current += 1;
      setSelected(null);
      setEntries([]);
      setEntriesPageInfo({ number: 0, totalPages: 0, totalElements: 0, last: true });
      setNotice(result.message || "Razorpay settlement report synchronized.");
      await loadSettlements(0);
    } catch (err) {
      setError(err.message || "Unable to synchronize Razorpay settlements");
    } finally {
      setSyncing(false);
    }
  };

  const viewEntries = async (settlement) => {
    const requestId = ++entriesRequestRef.current;
    setSelected(settlement);
    setEntries([]);
    setEntriesPageInfo({ number: 0, totalPages: 0, totalElements: 0, last: true });
    setEntriesLoading(true);
    setError("");
    try {
      const data = await api.getJson(
        `${endpoints.settlements}/${settlement.id}/entries?page=0&size=100`,
        "Unable to load settlement entries"
      );
      if (requestId !== entriesRequestRef.current) return;
      setEntries(Array.isArray(data?.content) ? data.content : []);
      setEntriesPageInfo({
        number: Number(data?.number || 0),
        totalPages: Number(data?.totalPages || 0),
        totalElements: Number(data?.totalElements || 0),
        last: Boolean(data?.last),
      });
    } catch (err) {
      if (requestId === entriesRequestRef.current) {
        setError(err.message || "Unable to load settlement entries");
      }
    } finally {
      if (requestId === entriesRequestRef.current) setEntriesLoading(false);
    }
  };

  const loadMoreEntries = async () => {
    if (!selected || entriesLoading || entriesPageInfo.last) return;
    const settlementId = selected.id;
    const requestId = ++entriesRequestRef.current;
    setEntriesLoading(true);
    try {
      const nextPage = entriesPageInfo.number + 1;
      const data = await api.getJson(
        `${endpoints.settlements}/${settlementId}/entries?page=${nextPage}&size=100`,
        "Unable to load more settlement entries"
      );
      if (requestId !== entriesRequestRef.current) return;
      setEntries((current) => [...current, ...(Array.isArray(data?.content) ? data.content : [])]);
      setEntriesPageInfo({
        number: Number(data?.number || nextPage),
        totalPages: Number(data?.totalPages || 0),
        totalElements: Number(data?.totalElements || 0),
        last: Boolean(data?.last),
      });
    } catch (err) {
      if (requestId === entriesRequestRef.current) {
        setError(err.message || "Unable to load more settlement entries");
      }
    } finally {
      if (requestId === entriesRequestRef.current) setEntriesLoading(false);
    }
  };

  const statusClass = (status) => {
    if (status === "PROVIDER_RECONCILED" || status === "MATCHED") return "available";
    if (status === "FAILED" || status === "REVIEW_REQUIRED" || status === "MISMATCH" || status === "UNMATCHED" || status === "MANUAL_REVIEW") return "inactive";
    return "pending";
  };

  return (
    <section className="admin-content settlement-page">
      <div className="admin-section-header">
        <div>
          <h2>Razorpay settlement reconciliation</h2>
          <p>Fetch provider settlement reports and match payment/refund rows against NMK orders.</p>
        </div>
        <button type="button" className="admin-secondary-button" onClick={() => loadSettlements(0)} disabled={loading || syncing}>
          <RefreshCw size={16} aria-hidden="true" /> Refresh
        </button>
      </div>

      <div className="admin-table-card settlement-sync-card">
        <div className="admin-table-heading">
          <div>
            <h3>Synchronize provider report</h3>
            <p>Choose a month or a single day. The sync is read-only against Razorpay.</p>
          </div>
        </div>
        <div className="admin-form-grid settlement-sync-form">
          <label className="admin-form-group">
            <span>Year</span>
            <input type="number" min="2020" max={now.getFullYear()} value={year} onChange={(event) => setYear(event.target.value)} />
          </label>
          <label className="admin-form-field">
            <span>Month</span>
            <select value={month} onChange={(event) => setMonth(event.target.value)}>
              {Array.from({ length: 12 }, (_, index) => index + 1).map((value) => (
                <option key={value} value={value}>{String(value).padStart(2, "0")}</option>
              ))}
            </select>
          </label>
          <label className="admin-form-field">
            <span>Day (optional)</span>
            <input type="number" min="1" max="31" placeholder="Whole month" value={day} onChange={(event) => setDay(event.target.value)} />
          </label>
          <div className="settlement-sync-action">
            <button type="button" className="admin-primary-button" onClick={syncSettlements} disabled={syncing || loading || !year || !month}>
              {syncing ? "Synchronizing…" : "Sync Razorpay report"}
            </button>
          </div>
        </div>
        {notice && <p className="admin-success-message settlement-feedback" role="status">{notice}</p>}
        {error && <p className="admin-error-message settlement-feedback" role="alert">{error}</p>}
      </div>

      <div className="admin-table-card settlement-batches-card">
        <div className="admin-table-heading">
          <div>
            <h3>Settlement batches</h3>
            <p>{pageInfo.totalElements.toLocaleString("en-IN")} batches · newest first</p>
          </div>
          <span className="admin-help-text">Provider report records only</span>
        </div>
        <div className="admin-table-scroll settlement-table-scroll">
          <table className="admin-table settlement-table">
            <thead>
              <tr>
                <th>Settlement / date</th><th>Provider status</th><th>Net amount</th>
                <th>Fees</th><th>Tax</th><th>UTR</th><th>Provider reconciliation</th><th>Rows</th><th></th>
              </tr>
            </thead>
            <tbody>
              {loading ? <EmptyRow colSpan={9}>Loading settlement batches…</EmptyRow>
                : settlements.length === 0 ? <EmptyRow colSpan={9}>No settlement batches imported yet. Synchronize a report above.</EmptyRow>
                  : settlements.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.providerSettlementId}</strong>
                        <div className="admin-help-text">{formatDateTime(item.providerCreatedAt)}</div>
                      </td>
                      <td><span className="admin-status">{item.status}</span></td>
                      <td>{formatINR(Number(item.amountPaise || 0) / 100, true)}</td>
                      <td>{formatINR(Number(item.feesPaise || 0) / 100, true)}</td>
                      <td>{formatINR(Number(item.taxPaise || 0) / 100, true)}</td>
                      <td className="od-mono">{item.utr || "—"}</td>
                      <td><span className={`admin-status ${statusClass(item.reconciliationStatus)}`}>{item.reconciliationStatus}</span></td>
                      <td>
                        {Number(item.matchedEntries || 0)} / {Number(item.totalEntries || 0)} matched
                        {Number(item.unmatchedEntries || 0) + Number(item.manualReviewEntries || 0) + Number(item.pendingEntries || 0) > 0 && (
                          <div className="admin-help-text">
                            {Number(item.unmatchedEntries || 0)} unmatched · {Number(item.manualReviewEntries || 0)} review · {Number(item.pendingEntries || 0)} pending
                          </div>
                        )}
                      </td>
                      <td>
                        <button type="button" className="admin-secondary-button" onClick={() => viewEntries(item)}>
                          View rows
                        </button>
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
        <div className="admin-table-heading settlement-pagination">
          <span className="admin-help-text">Page {pageInfo.totalPages === 0 ? 0 : pageInfo.number + 1} of {pageInfo.totalPages}</span>
          <div className="settlement-pagination-actions">
            <button type="button" className="admin-secondary-button" disabled={loading || pageInfo.first || pageInfo.number === 0} onClick={() => loadSettlements(pageInfo.number - 1)}>Previous</button>
            <button type="button" className="admin-secondary-button" disabled={loading || pageInfo.last} onClick={() => loadSettlements(pageInfo.number + 1)}>Next</button>
          </div>
        </div>
      </div>

      {selected && (
        <div className="admin-table-card settlement-entries-card">
          <div className="admin-table-heading">
            <div>
              <h3>Settlement rows · {selected.providerSettlementId}</h3>
              <p>{selected.utr || "No UTR returned"} · {entriesPageInfo.totalElements.toLocaleString("en-IN")} provider entries</p>
            </div>
            <button type="button" className="admin-secondary-button" onClick={() => { entriesRequestRef.current += 1; setSelected(null); setEntries([]); setEntriesPageInfo({ number: 0, totalPages: 0, totalElements: 0, last: true }); setEntriesLoading(false); }}>Close</button>
          </div>
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr><th>Type / entity</th><th>Order / payment</th><th>Amount</th><th>Debit</th><th>Credit</th><th>Fee + tax</th><th>Match</th></tr>
              </thead>
              <tbody>
                {entriesLoading && entries.length === 0 ? <EmptyRow colSpan={7}>Loading settlement rows…</EmptyRow>
                  : entries.length === 0 ? <EmptyRow colSpan={7}>No entries found for this settlement.</EmptyRow>
                    : entries.map((entry) => (
                      <tr key={entry.id}>
                        <td><strong>{entry.entryType}</strong><div className="admin-help-text od-mono">{entry.providerEntityId}</div></td>
                        <td><div>{entry.orderId || "—"}</div><div className="admin-help-text od-mono">{entry.paymentId || "—"}</div>{entry.localDisputeId && <div className="admin-help-text">Dispute #{entry.localDisputeId}</div>}</td>
                        <td>{formatINR(Number(entry.amountPaise || 0) / 100, true)}</td>
                        <td>{formatINR(Number(entry.debitPaise || 0) / 100, true)}</td>
                        <td>{formatINR(Number(entry.creditPaise || 0) / 100, true)}</td>
                        <td>{formatINR((Number(entry.feePaise || 0) + Number(entry.taxPaise || 0)) / 100, true)}</td>
                        <td><span className={`admin-status ${statusClass(entry.matchStatus)}`}>{entry.matchStatus}</span><div className="admin-help-text">{entry.matchMessage}</div></td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
          {!entriesPageInfo.last && (
            <div className="settlement-load-more">
              <button type="button" className="admin-secondary-button" disabled={entriesLoading} onClick={loadMoreEntries}>
                {entriesLoading ? "Loading…" : "Load more rows"}
              </button>
            </div>
          )}
        </div>
      )}

      <p className="admin-help-text settlement-disclaimer">
        “Provider reconciled” means Razorpay’s settlement totals and payment/refund entries match the local order/refund ledgers. It does not confirm that the UTR credit appears in the shop’s bank statement. Bank-statement matching is a separate step and requires the client’s bank statement format.
      </p>
    </section>
  );
}

function PaymentDisputesPage({ api, endpoints, formatINR, formatDateTime, EmptyRow }) {
  const [disputes, setDisputes] = useState([]);
  const [pageInfo, setPageInfo] = useState({ number: 0, totalPages: 0, totalElements: 0, first: true, last: true });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const disputeRequestRef = useRef(0);

  const loadDisputes = useCallback(async (page = 0) => {
    const requestId = ++disputeRequestRef.current;
    setLoading(true);
    try {
      const data = await api.getJson(
        `${endpoints.disputes}?page=${page}&size=50`,
        "Unable to load Razorpay disputes"
      );
      if (requestId !== disputeRequestRef.current) return;
      setDisputes(Array.isArray(data?.content) ? data.content : []);
      setPageInfo({
        number: Number(data?.number || 0),
        totalPages: Number(data?.totalPages || 0),
        totalElements: Number(data?.totalElements || 0),
        first: Boolean(data?.first),
        last: Boolean(data?.last),
      });
      setError("");
    } catch (err) {
      if (requestId === disputeRequestRef.current) {
        setError(err.message || "Unable to load Razorpay disputes");
      }
    } finally {
      if (requestId === disputeRequestRef.current) setLoading(false);
    }
  }, [api.getJson]);

  useEffect(() => {
    loadDisputes(0);
  }, [loadDisputes]);

  const statusClass = (status) => {
    if (status === "WON" || status === "MATCHED") return "available";
    if (status === "LOST" || status === "ACTION_REQUIRED" || status === "UNMATCHED" || status === "MISMATCH" || status === "MANUAL_REVIEW") return "inactive";
    return "pending";
  };

  return (
    <section className="admin-content">
      <div className="admin-section-header">
        <div>
          <h2>Razorpay payment disputes</h2>
          <p>Track chargeback status, response deadlines and disputed amounts from signed provider webhooks.</p>
        </div>
        <button type="button" className="admin-secondary-button" onClick={() => loadDisputes(0)} disabled={loading}>
          <RefreshCw size={16} aria-hidden="true" /> Refresh
        </button>
      </div>

      {error && <p className="admin-error-message" role="alert">{error}</p>}

      <div className="admin-table-card">
        <div className="admin-table-heading">
          <div>
            <h3>Dispute ledger</h3>
            <p>{pageInfo.totalElements.toLocaleString("en-IN")} disputes · response deadlines first</p>
          </div>
          <span className="admin-help-text">Webhook-driven · no automatic order or stock changes</span>
        </div>
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Dispute / payment</th><th>Local order</th><th>Disputed amount</th>
                <th>Amount deducted</th><th>Reason</th><th>Phase / status</th>
                <th>Respond by</th><th>Local match</th>
              </tr>
            </thead>
            <tbody>
              {loading ? <EmptyRow colSpan={8}>Loading disputes…</EmptyRow>
                : disputes.length === 0 ? <EmptyRow colSpan={8}>No Razorpay disputes received yet.</EmptyRow>
                  : disputes.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong className="od-mono">{item.providerDisputeId}</strong>
                        <div className="admin-help-text od-mono">{item.providerPaymentId}</div>
                      </td>
                      <td>{item.localOrderId ? `#${item.localOrderId}` : "Unmatched"}</td>
                      <td>{formatINR(Number(item.amountPaise || 0) / 100, true)}</td>
                      <td>{formatINR(Number(item.amountDeductedPaise || 0) / 100, true)}</td>
                      <td>
                        <strong>{item.reasonCode || "—"}</strong>
                        <div className="admin-help-text">{item.reasonDescription || "No provider description"}</div>
                      </td>
                      <td>
                        <span className={`admin-status ${statusClass(item.status)}`}>{item.status}</span>
                        <div className="admin-help-text">{item.phase || "—"}</div>
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {item.respondBy ? formatDateTime(item.respondBy) : "—"}
                        {item.status === "ACTION_REQUIRED" && <div className="admin-help-text">Action required in Razorpay</div>}
                      </td>
                      <td>
                        <span className={`admin-status ${statusClass(item.matchStatus)}`}>{item.matchStatus}</span>
                        <div className="admin-help-text">{item.matchMessage}</div>
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
        <div className="admin-table-heading" style={{ borderTop: "1px solid var(--admin-border, #e5e7eb)" }}>
          <span className="admin-help-text">Page {pageInfo.totalPages === 0 ? 0 : pageInfo.number + 1} of {pageInfo.totalPages}</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="admin-secondary-button" disabled={loading || pageInfo.first || pageInfo.number === 0} onClick={() => loadDisputes(pageInfo.number - 1)}>Previous</button>
            <button type="button" className="admin-secondary-button" disabled={loading || pageInfo.last} onClick={() => loadDisputes(pageInfo.number + 1)}>Next</button>
          </div>
        </div>
      </div>

      <p className="admin-help-text" style={{ marginTop: 14 }}>
        Dispute status and deadlines are updated from signed Razorpay webhooks. Evidence submission and accept/contest decisions must be handled in Razorpay Dashboard. This screen does not submit evidence, change dispute outcomes, cancel orders or adjust inventory.
      </p>
    </section>
  );
}


export { SettlementReconciliationPage, PaymentDisputesPage };