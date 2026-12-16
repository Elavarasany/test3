import React, { useEffect, useMemo, useState } from "react";
import { CalendarDays, RefreshCw, Download, TrendingUp, ReceiptText, Clock3, BadgePercent, Wallet } from "lucide-react";
import { apiRequest } from "./api";
import "./StoreSalesAnalytics.css";

const money = (value) => Number(value || 0).toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compact = (value) => {
  const n = Number(value || 0);
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `₹${(n / 1000).toFixed(0)}k`;
  return `₹${Math.round(n)}`;
};
const hourLabel = (hour) => {
  const h = Number(hour);
  const suffix = h >= 12 ? "PM" : "AM";
  const display = h % 12 || 12;
  return `${display} ${suffix}`;
};
const dateLabel = (value) => new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

function TrendChart({ rows }) {
  const [period, setPeriod] = useState("daily");
  const points = useMemo(() => {
    const grouped = new Map();
    (rows || []).forEach((row) => {
      const date = new Date(`${row.date}T00:00:00`);
      let key = row.date;
      if (period === "weekly") {
        const monday = new Date(date);
        monday.setDate(date.getDate() - ((date.getDay() + 6) % 7));
        key = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, "0")}-${String(monday.getDate()).padStart(2, "0")}`;
      } else if (period === "monthly") key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
      const entry = grouped.get(key) || { date: key, gross: 0, net: 0 };
      entry.gross += Number(row.netSales || 0);
      entry.net += Number(row.netAfterRefunds ?? row.netSales ?? 0);
      grouped.set(key, entry);
    });
    return [...grouped.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-15);
  }, [rows, period]);
  const max = Math.max(1, ...points.map((p) => Math.max(p.gross, p.net)));
  const xy = (key) => points.map((p, index) => [points.length < 2 ? 56 : 56 + index * 644 / (points.length - 1), 194 - p[key] / max * 166]);
  const gross = xy("gross");
  const net = xy("net");
  const path = (arr) => arr.map(([x, y]) => `${x},${y}`).join(" ");
  return <article className="ssa-card ssa-trend">
    <header className="ssa-card-head ssa-trend-head"><div><h2>Sales Trends</h2><p>Daily, weekly, and monthly gross vs. net sales</p></div>
      <div className="ssa-trend-tools"><div className="ssa-legend"><span><i className="gross"/>Total Sales</span><span><i className="net"/>Net Sales</span></div>
        <div className="ssa-segment" role="tablist" aria-label="Sales trend period">{["daily", "weekly", "monthly"].map((item) => <button key={item} type="button" role="tab" aria-selected={period === item} className={period === item ? "active" : ""} onClick={() => setPeriod(item)}>{item[0].toUpperCase() + item.slice(1)}</button>)}</div>
      </div>
    </header>
    {points.length ? <div className="ssa-chart-wrap"><svg viewBox="0 0 720 230" role="img" aria-label="Sales trend chart">
      {[28, 69, 111, 152, 194].map((y, index) => <g key={y}><line x1="56" y1={y} x2="700" y2={y} stroke="#d5d8e0" strokeDasharray={index === 4 ? "0" : "3 4"}/><text x="46" y={y + 4} textAnchor="end" fill="#687386" fontSize="11">{compact(max * (194 - y) / 166)}</text></g>)}
      <polygon points={gross.length ? `56,194 ${path(gross)} 700,194` : ""} fill="#022448" opacity=".09"/>
      <polyline points={path(gross)} fill="none" stroke="#022448" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round"/>
      <polyline points={path(net)} fill="none" stroke="#555f70" strokeWidth="2.2" strokeDasharray="5 4" strokeLinecap="round"/>
      {gross.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3" fill="#fff" stroke="#022448" strokeWidth="2"/>)}
      {points.map((p, i) => { const step = Math.max(1, Math.ceil(points.length / 6)); return i % step === 0 || i === points.length - 1 ? <text key={p.date} x={points.length < 2 ? 56 : 56 + i * 644 / (points.length - 1)} y="220" textAnchor="middle" fill="#687386" fontSize="11">{dateLabel(p.date)}</text> : null; })}
    </svg></div> : <div className="ssa-empty">No sales recorded in this date range.</div>}
  </article>;
}

export default function StoreSalesAnalytics({ locationId, from, to, onFromChange, onToChange, salesReport, costingReport, reportLoading, onRefresh }) {
  const [extras, setExtras] = useState(null);
  const [extrasLoading, setExtrasLoading] = useState(false);
  const [sortMode, setSortMode] = useState("revenue");
  const [refreshKey, setRefreshKey] = useState(0);
  useEffect(() => {
    let active = true;
    if (!locationId || !from || !to || to < from) { setExtras(null); return () => { active = false; }; }
    setExtrasLoading(true);
    apiRequest(`/admin/pos/reports/sales-analytics?locationId=${encodeURIComponent(locationId)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)
      .then((data) => { if (active) setExtras(data); })
      .catch(() => { if (active) setExtras(null); })
      .finally(() => { if (active) setExtrasLoading(false); });
    return () => { active = false; };
  }, [locationId, from, to, refreshKey]);

  const subtotal = Number(salesReport?.subtotal || 0);
  const netBeforeRefunds = Number(salesReport?.netSalesBeforeRefunds || 0);
  const netAfterRefunds = Number(salesReport?.netSalesAfterRefunds || 0);
  const bills = Number(salesReport?.transactionCount || 0);
  const averageBill = bills ? netBeforeRefunds / bills : 0;
  const discounts = Number(salesReport?.discounts || 0);
  const refunds = Number(salesReport?.refunds || 0);
  const reversals = Number(salesReport?.salesReversals || 0);
  const customerRefunds = Math.max(0, refunds - reversals);
  const deductions = discounts + refunds;
  const onlineGross = Number(costingReport?.onlineSales || 0);
  const onlineRefunds = Number(costingReport?.onlineRefunds || 0);
  const onlineNet = Math.max(0, onlineGross - onlineRefunds);
  const combinedNet = netAfterRefunds + onlineNet;
  const posShare = combinedNet > 0 ? netAfterRefunds / combinedNet * 100 : 0;
  const onlineShare = combinedNet > 0 ? onlineNet / combinedNet * 100 : 0;
  const hourly = extras?.hourlySales || [];
  const peak = hourly.reduce((best, row) => Number(row.revenue) > Number(best?.revenue || 0) ? row : best, null);
  const hourlyMax = Math.max(1, ...hourly.map((row) => Number(row.revenue || 0)));
  const payments = Object.entries(salesReport?.salesByPaymentMethod || {}).sort((a, b) => Number(b[1]) - Number(a[1]));
  const paymentTotal = payments.reduce((sum, [, value]) => sum + Number(value || 0), 0);
  const products = [...(salesReport?.topProducts || [])].sort((a, b) => sortMode === "quantity" ? Number(b.quantitySold) - Number(a.quantitySold) : Number(b.grossLineTotal) - Number(a.grossLineTotal)).slice(0, 10);
  const dateRange = `${from} – ${to}`;

  const exportCsv = () => {
    const rows = [
      ["Store Sales Analytics", dateRange],
      ["Metric", "Value"],
      ["Gross sales subtotal", subtotal],
      ["Net sales before refunds", netBeforeRefunds],
      ["Net POS sales after refunds", netAfterRefunds],
      ["Bills", bills],
      ["Average bill value", averageBill],
      ["Discounts", discounts],
      ["Refunds and reversals", refunds + reversals],
      ["Online paid orders", extras?.onlineOrderCount ?? "Unavailable"],
      ["Online sales after refunds", onlineNet],
      [],
      ["Payment method", "Collected"],
      ...payments,
      [],
      ["Product", "Quantity sold", "Gross revenue"],
      ...products.map((p) => [p.productName, p.quantitySold, p.grossLineTotal]),
      [],
      ["Hour", "Bills", "Sales"],
      ...hourly.map((h) => [hourLabel(h.hourOfDay), h.bills, h.revenue]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `nmk-sales-analytics-${from}-to-${to}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };
  const refresh = () => { onRefresh(); setExtras(null); setRefreshKey((value) => value + 1); };

  return <main className="ssa-page">
    <div className="ssa-page-head"><div><h1>Store Analytics — Sales Analytics</h1><p>Sales performance, channel comparison, peak hours, and payment methods · {dateRange}</p></div>
      <div className="ssa-actions">
        <label className="ssa-date"><CalendarDays size={17}/><span>From</span><input type="date" value={from} max={to} onChange={(e) => onFromChange(e.target.value)}/></label>
        <label className="ssa-date"><CalendarDays size={17}/><span>To</span><input type="date" value={to} min={from} onChange={(e) => onToChange(e.target.value)}/></label>
        <button type="button" className="ssa-icon-btn" onClick={refresh} disabled={reportLoading || extrasLoading} aria-label="Refresh metrics"><RefreshCw size={17} className={reportLoading || extrasLoading ? "ssa-spin" : ""}/></button>
        <button type="button" className="ssa-export" onClick={exportCsv} disabled={!salesReport || reportLoading}><Download size={16}/>Export Report</button>
      </div>
    </div>

    {reportLoading ? <div className="ssa-state"><RefreshCw className="ssa-spin"/> Calculating sales metrics…</div> : !salesReport ? <div className="ssa-state">No sales data loaded. Select a date range and refresh.</div> : <>
      <section className="ssa-kpis" aria-label="Sales summary metrics">
        <article className="ssa-card ssa-kpi"><header><div><h2>Total Sales</h2><strong>{money(subtotal)}</strong></div><span className="ssa-badge neutral">Gross</span></header><footer><span>Net Sales</span><b>{money(netAfterRefunds)}</b></footer></article>
        <article className="ssa-card ssa-kpi"><header><div><h2>Total Bills</h2><strong>{bills.toLocaleString("en-IN")}</strong></div><span className="ssa-badge neutral">POS</span></header><footer><span>Avg Bill Value</span><b>{money(averageBill)}</b></footer></article>
        <article className="ssa-card ssa-kpi"><header><div><h2>Peak Selling Hour</h2><strong>{peak ? `${hourLabel(peak.hourOfDay)} – ${hourLabel((Number(peak.hourOfDay) + 1) % 24)}` : "—"}</strong></div><span className="ssa-badge soft">{peak ? `${peak.bills} bills` : "No data"}</span></header><footer><span>Peak Hour Revenue</span><b>{peak ? money(peak.revenue) : "—"}</b></footer></article>
        <article className="ssa-card ssa-kpi"><header><div><h2>Deductions &amp; Returns</h2><strong>{money(deductions)}</strong></div><span className="ssa-badge warning">{subtotal > 0 ? `${(deductions / subtotal * 100).toFixed(1)}% of gross` : "—"}</span></header><footer><span>Refunds &amp; Returns</span><b className="ssa-danger">{money(customerRefunds)}</b></footer></article>
      </section>

      <section className="ssa-grid ssa-grid-top">
        <TrendChart rows={salesReport.daily || []}/>
        <article className="ssa-card ssa-channel"><header className="ssa-card-head"><div><h2>POS vs. Online Comparison</h2><p>Channel share and paid online order volume</p></div></header>
          <div className="ssa-progress"><span style={{ width: `${posShare}%` }}/><i style={{ width: `${onlineShare}%` }}/></div>
          <div className="ssa-channel-list">
            <div className="ssa-channel-row"><div><i className="pos"/><section><b>POS Counter</b><small>{bills} bills · refunds {money(customerRefunds)}</small></section></div><strong>{money(netAfterRefunds)}<small>{posShare.toFixed(1)}%</small></strong></div>
            <div className="ssa-channel-row"><div><i className="online"/><section><b>Online Orders</b><small>{extras?.onlineOrderCount ?? (extrasLoading ? "Loading…" : "Unavailable")} paid orders · refunds {money(onlineRefunds)}</small></section></div><strong>{money(onlineNet)}<small>{onlineShare.toFixed(1)}%</small></strong></div>
          </div>
          <footer className="ssa-total"><span>Combined Channel Total</span><b>{money(combinedNet)}</b></footer>
        </article>
      </section>

      <section className="ssa-grid ssa-grid-bottom">
        <article className="ssa-card ssa-hourly"><header className="ssa-card-head"><div><h2>Peak Selling Hours</h2><p>Hourly sales distribution from completed POS bills</p></div><span className="ssa-badge soft">{peak ? `Peak: ${hourLabel(peak.hourOfDay)}` : "No sales"}</span></header>
          {hourly.length ? <div className="ssa-bars">{Array.from({ length: 12 }, (_, i) => i + 9).map((hour) => { const row = hourly.find((item) => Number(item.hourOfDay) === hour); const amount = Number(row?.revenue || 0); return <div className="ssa-bar-col" key={hour} title={`${hourLabel(hour)}: ${money(amount)}`}><div className={peak && Number(peak.hourOfDay) === hour ? "ssa-bar peak" : "ssa-bar"} style={{ height: `${Math.max(3, amount / hourlyMax * 100)}%` }}/><span>{hourLabel(hour).replace(" ", "")}</span></div>; })}</div> : <div className="ssa-empty">{extrasLoading ? "Loading hourly sales…" : "No hourly sales data for this period."}</div>}
          <footer className="ssa-total"><span>Selected-period POS sales</span><b>{money(netBeforeRefunds)}</b></footer>
        </article>
        <article className="ssa-card ssa-payments"><header className="ssa-card-head"><div><h2>Payment Method Breakdown</h2><p>POS collection split by payment method</p></div></header>
          <div className="ssa-payment-list">{payments.length ? payments.map(([method, amount]) => { const share = paymentTotal > 0 ? Number(amount) / paymentTotal * 100 : 0; return <div className="ssa-payment" key={method}><div><b>{method.replace(/_/g, " ")}</b><strong>{money(amount)} <small>({share.toFixed(1)}%)</small></strong></div><div className="ssa-payment-track"><span style={{ width: `${share}%` }}/></div></div>; }) : <div className="ssa-empty">No payment collections recorded.</div>}</div>
          <footer className="ssa-total"><span>Settled POS collections</span><b>{money(paymentTotal)}</b></footer>
        </article>
      </section>

      <section className="ssa-grid ssa-products-grid">
        <article className="ssa-card ssa-products"><header className="ssa-card-head"><div><h2>Top-Selling Products</h2><p>Ranked by revenue and unit quantity sold · POS sales</p></div><div className="ssa-segment"><button type="button" className={sortMode === "revenue" ? "active" : ""} onClick={() => setSortMode("revenue")}>By Revenue</button><button type="button" className={sortMode === "quantity" ? "active" : ""} onClick={() => setSortMode("quantity")}>By Quantity</button></div></header>
          <div className="ssa-table-wrap"><table><thead><tr><th>Product</th><th>Qty Sold</th><th>Gross Revenue</th><th>Avg Price</th></tr></thead><tbody>
            {products.length ? products.map((product) => <tr key={product.productId}><td>{product.productName}</td><td>{Number(product.quantitySold || 0).toLocaleString("en-IN")}</td><td>{money(product.grossLineTotal)}</td><td>{money(Number(product.quantitySold) ? Number(product.grossLineTotal) / Number(product.quantitySold) : 0)}</td></tr>) : <tr><td colSpan="4" className="ssa-empty-cell">No product sales in this period.</td></tr>}
          </tbody></table></div>
        </article>
        <article className="ssa-card ssa-deductions"><header className="ssa-card-head"><div><h2>Discounts, Refunds &amp; Returns</h2><p>Gross-to-net revenue adjustments</p></div></header>
          <div className="ssa-deduction-list">
            <div><section><b>Discounts Given</b><small>Applied to completed POS bills</small></section><strong>{money(discounts)}</strong></div>
            <div><section><b>Refunds Issued</b><small>{Number(salesReport.returnCount || 0)} customer return records</small></section><strong className="ssa-warning-text">{money(customerRefunds)}</strong></div>
            <div><section><b>Sales Reversals</b><small>Voided or reversed sales</small></section><strong className="ssa-danger">{money(reversals)}</strong></div>
          </div>
          <footer className="ssa-total"><span>Total Gross-to-Net Deductions</span><b>{money(deductions)}</b></footer>
        </article>
      </section>
    </>}
  </main>;
}
