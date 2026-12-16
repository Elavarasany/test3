import React, { useEffect, useMemo, useState } from "react";
import { apiRequest } from "./api";
import { RefreshCw, CalendarDays, TrendingUp, ReceiptText, Wallet, Package, ArrowUpRight, AlertTriangle } from "lucide-react";
import "./StoreAnalyticsOverview.css";

const currency = (value) => Number(value || 0).toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compactMoney = (value) => {
  const n = Number(value || 0);
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `₹${(n / 1000).toFixed(0)}k`;
  return `₹${Math.round(n)}`;
};
const localDateKey = (date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
const dateLabel = (value, mode) => {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  if (mode === "monthly") return date.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};
const groupDaily = (rows, mode) => {
  const grouped = new Map();
  (rows || []).forEach((row) => {
    const date = new Date(`${row.date}T00:00:00`);
    let key = row.date;
    if (mode === "weekly") {
      const monday = new Date(date);
      monday.setDate(date.getDate() - ((date.getDay() + 6) % 7));
      key = localDateKey(monday);
    } else if (mode === "monthly") key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
    const current = grouped.get(key) || { date: key, gross: 0, net: 0, bills: 0 };
    current.gross += Number(row.netSales || 0);
    current.net += Number(row.netAfterRefunds ?? row.netSales ?? 0);
    current.bills += Number(row.transactionCount || 0);
    grouped.set(key, current);
  });
  return [...grouped.values()].sort((a, b) => a.date.localeCompare(b.date));
};

function SalesTrend({ rows }) {
  const [mode, setMode] = useState("daily");
  const points = useMemo(() => groupDaily(rows, mode).slice(-15), [rows, mode]);
  const max = Math.max(1, ...points.map((p) => Math.max(p.gross, p.net)));
  const coords = (key) => points.map((p, index) => {
    const x = points.length < 2 ? 56 : 56 + index * (644 / (points.length - 1));
    const y = 194 - (p[key] / max) * 166;
    return [x, y];
  });
  const totalPoints = coords("gross");
  const netPoints = coords("net");
  const line = (values) => values.map(([x, y]) => `${x},${y}`).join(" ");
  const area = totalPoints.length ? `56,194 ${line(totalPoints)} ${totalPoints[totalPoints.length - 1][0]},194` : "";
  return <article className="sa-card sa-trend-card">
    <header className="sa-card-header sa-trend-header"><div><h2>Sales Trends</h2><p>POS sales vs. net sales over the selected period</p></div>
      <div className="sa-trend-tools"><div className="sa-legend"><span><i className="sa-dot total"/>Total sales</span><span><i className="sa-dot net"/>Net sales</span></div>
        <div className="sa-chart-modes" role="tablist" aria-label="Sales trend granularity">{["daily","weekly","monthly"].map((item) => <button key={item} type="button" role="tab" aria-selected={mode===item} className={mode===item?"active":""} onClick={() => setMode(item)}>{item[0].toUpperCase()+item.slice(1)}</button>)}</div>
      </div>
    </header>
    {points.length ? <div className="sa-chart-wrap"><svg viewBox="0 0 720 230" role="img" aria-label="POS sales and net sales trend chart">
      {[28,69,111,152,194].map((y,index)=><g key={y}><line x1="56" y1={y} x2="700" y2={y} stroke="#d5d8e0" strokeDasharray={index===4?"0":"3 4"}/><text x="46" y={y+4} textAnchor="end" fill="#687386" fontSize="11">{compactMoney(max*(194-y)/166)}</text></g>)}
      <polygon points={area} fill="#022448" opacity=".09"/>
      <polyline points={line(totalPoints)} fill="none" stroke="#022448" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round"/>
      <polyline points={line(netPoints)} fill="none" stroke="#687386" strokeWidth="2.2" strokeDasharray="5 4" strokeLinecap="round" strokeLinejoin="round"/>
      {totalPoints.map(([x,y],index)=><circle key={index} cx={x} cy={y} r="3" fill="#fff" stroke="#022448" strokeWidth="2"/>)}
      {points.map((p,index)=>{const step=Math.max(1,Math.ceil(points.length/6));return index%step===0||index===points.length-1?<text key={p.date} x={points.length<2?56:56+index*(644/(points.length-1))} y="220" textAnchor="middle" fill="#687386" fontSize="11">{dateLabel(p.date,mode)}</text>:null;})}
    </svg></div> : <div className="sa-empty-chart">No POS sales recorded in this date range.</div>}
  </article>;
}

export default function StoreAnalyticsOverview({ locationId, from, to, onFromChange, onToChange, salesReport, costingReport, customerSummary, reportLoading, onRefresh, inventoryReport, inventoryReportLoading, onLoadInventory }) {\n  const [lowStockRows, setLowStockRows] = useState(null);\n  useEffect(() => {\n    let current = true;\n    if (!locationId) { setLowStockRows([]); return () => { current = false; }; }\n    apiRequest(`/admin/inventory/low-stock?locationId=${encodeURIComponent(locationId)}`)\n      .then((rows) => { if (current) setLowStockRows(Array.isArray(rows) ? rows : []); })\n      .catch(() => { if (current) setLowStockRows(null); });\n    return () => { current = false; };\n  }, [locationId]);
  const posSales = Number(salesReport?.netSalesAfterRefunds ?? 0);
  const onlineGrossSales = Number(costingReport?.onlineSales ?? 0);
  const onlineRefunds = Number(costingReport?.onlineRefunds ?? 0);
  const onlineSales = Math.max(0, onlineGrossSales - onlineRefunds);
  const totalSales = posSales + onlineSales;
  const bills = Number(salesReport?.transactionCount || 0);
  const averageBill = bills ? Number(salesReport?.netSalesBeforeRefunds || 0) / bills : 0;
  const inventoryValue = costingReport?.inventoryValuationComplete ? costingReport.inventoryValue : null;
  const activeCustomers = Number(customerSummary?.activeCustomers || 0);
  const newCustomers = Number(customerSummary?.newCustomers || 0);
  const repeatCustomers = Number(customerSummary?.repeatCustomers || 0);
  const repeatShare = activeCustomers > 0 ? (repeatCustomers / activeCustomers) * 100 : 0;
  const grossProfit = costingReport?.profitabilityComplete ? costingReport.grossProfit : null;
  const grossMargin = grossProfit != null && totalSales > 0 ? (Number(grossProfit) / totalSales) * 100 : null;
  const posShare = totalSales > 0 ? (posSales / totalSales) * 100 : 0;
  const onlineShare = totalSales > 0 ? (onlineSales / totalSales) * 100 : 0;
  const products = [...(salesReport?.topProducts || [])].sort((a,b)=>Number(b.grossLineTotal||0)-Number(a.grossLineTotal||0)).slice(0,6);
  const refresh = () => { onRefresh(); onLoadInventory(); if (locationId) apiRequest(`/admin/inventory/low-stock?locationId=${encodeURIComponent(locationId)}`).then((rows) => setLowStockRows(Array.isArray(rows) ? rows : [])).catch(() => setLowStockRows(null)); };

  return <main className="sa-dashboard">
    <div className="sa-page-heading"><div><h1>Store Analytics — Overview</h1><p>Quick picture of overall store performance · {from} to {to}</p></div>
      <div className="sa-actions"><label className="sa-date-field"><CalendarDays size={16}/><span>From</span><input type="date" value={from} max={to} onChange={(e)=>onFromChange(e.target.value)}/></label>
        <label className="sa-date-field"><CalendarDays size={16}/><span>To</span><input type="date" value={to} min={from} onChange={(e)=>onToChange(e.target.value)}/></label>
        <button className="sa-icon-button" type="button" onClick={refresh} disabled={reportLoading} aria-label="Refresh metrics"><RefreshCw size={17} className={reportLoading?"sa-spin":""}/></button>
      </div>
    </div>

    {reportLoading ? <div className="sa-loading"><RefreshCw className="sa-spin"/> Calculating store metrics…</div> : !salesReport ? <div className="sa-loading">No sales data loaded. Select a valid date range and refresh.</div> : <>
      <section className="sa-kpis" aria-label="Key performance metrics">
        <article className="sa-card sa-kpi"><div className="sa-kpi-top"><div><span>Total Sales</span><strong>{currency(totalSales)}</strong></div><i><Wallet size={19}/></i></div><div className="sa-kpi-foot"><span>Net POS sales</span><b>{currency(posSales)}</b></div></article>
        <article className="sa-card sa-kpi"><div className="sa-kpi-top"><div><span>POS Bills</span><strong>{bills.toLocaleString("en-IN")}</strong></div><i><ReceiptText size={19}/></i></div><div className="sa-kpi-foot"><span>Average POS bill</span><b>{currency(averageBill)}</b></div></article>
        <article className="sa-card sa-kpi"><div className="sa-kpi-top"><div><span>Gross Profit</span><strong>{grossProfit == null ? "Incomplete" : currency(grossProfit)}</strong></div><i><TrendingUp size={19}/></i></div><div className="sa-kpi-foot"><span>{grossMargin == null ? "Costing status" : "Gross profit margin"}</span><b>{grossMargin == null ? (costingReport?.profitabilityComplete ? "—" : "Needs cost data") : `${grossMargin.toFixed(1)}%`}</b></div></article>
        <article className="sa-card sa-kpi"><div className="sa-kpi-top"><div><span>Active Customers</span><strong>{customerSummary ? activeCustomers.toLocaleString("en-IN") : "—"}</strong></div><i><Users size={19}/></i></div><div className="sa-customer-kpi"><div><span>New <b>{newCustomers.toLocaleString("en-IN")}</b></span><span>Repeat <b>{repeatCustomers.toLocaleString("en-IN")}</b></span></div><div className="sa-customer-bar"><span style={{width:`${repeatShare}%`}}/></div><small>{customerSummary ? `${repeatShare.toFixed(1)}% repeat customers` : "Customer summary unavailable"}</small></div></article>
      </section>

      <section className="sa-chart-grid"><SalesTrend rows={salesReport.daily || []}/>
        <article className="sa-card sa-channel-card"><header className="sa-card-header"><div><h2>POS vs. Online Sales</h2><p>Revenue distribution across sales channels</p></div></header>
          <div className="sa-channel-bar" aria-label={`POS ${posShare.toFixed(1)} percent, Online ${onlineShare.toFixed(1)} percent`}><span style={{width:`${posShare}%`}}/><span style={{width:`${onlineShare}%`}}/></div>
          <div className="sa-channel-rows"><div className="sa-channel-row"><div><i className="sa-dot total"/><span><b>POS</b><small>{bills.toLocaleString("en-IN")} bills · {currency(averageBill)} avg</small></span></div><strong>{currency(posSales)}<small>{posShare.toFixed(1)}%</small></strong></div>
            <div className="sa-channel-row"><div><i className="sa-dot net"/><span><b>Online</b><small>Paid online order revenue</small></span></div><strong>{currency(onlineSales)}<small>{onlineShare.toFixed(1)}%</small></strong></div></div>
          <footer className="sa-channel-total"><span>Combined Total</span><b>{currency(totalSales)}</b></footer>
        </article>
      </section>

      <section className="sa-bottom-grid">
        <article className="sa-card sa-products-card"><header className="sa-card-header"><div><h2>Top-Selling Products</h2><p>Highest gross line revenue in POS sales for this period</p></div><span className="sa-subtle-tag">POS data</span></header>
          <div className="sa-table-wrap"><table><thead><tr><th>Product</th><th className="sa-right">Units Sold</th><th className="sa-right">Gross Revenue</th></tr></thead><tbody>
            {products.map((product)=><tr key={product.productId}><td><b>{product.productName}</b></td><td className="sa-right">{Number(product.quantitySold||0).toLocaleString("en-IN")}</td><td className="sa-right"><strong>{currency(product.grossLineTotal)}</strong></td></tr>)}
            {!products.length&&<tr><td colSpan="3" className="sa-empty-cell">No product sales in this period.</td></tr>}
          </tbody></table></div>
        </article>
        <div className="sa-side-stack">
          <article className="sa-card sa-stock-card"><header className="sa-card-header"><div><h2>Stock Status</h2><p>Products requiring reorder attention</p></div><AlertTriangle size={18}/></header>
            {inventoryReportLoading?<p className="sa-muted">Loading stock summary…</p>:inventoryReport?<div className="sa-stock-stats"><div><strong>{Number(inventoryReport.lowStockCount||0).toLocaleString("en-IN")}</strong><span>Low-stock variants</span></div><div><strong>{lowStockRows === null ? "—" : lowStockRows.filter((row) => Number(row.availableQuantity || 0) <= 0).length.toLocaleString("en-IN")}</strong><span>Out-of-stock variants</span></div></div>:<p className="sa-muted">Inventory summary is unavailable.</p>}
            <div className="sa-inventory-value"><span>Current inventory value</span><strong>{inventoryValue == null ? "Incomplete costing" : currency(inventoryValue)}</strong></div><footer className="sa-stock-foot"><span>{inventoryReport?.variantCount ?? "—"} tracked variants</span><button type="button" onClick={onLoadInventory}>Refresh stock <ArrowUpRight size={14}/></button></footer>
          </article>
          <article className="sa-card sa-wastage-card"><header className="sa-card-header"><div><h2>Wastage Summary</h2><p>Recorded inventory loss</p></div><span className="sa-subtle-tag">Not tracked yet</span></header>
            <div className="sa-wastage-empty"><strong>Wastage data is not available</strong><p>Stock adjustments are not automatically treated as wastage. This summary will show verified losses after audited wastage reasons are introduced.</p></div>
          </article>

        </div>
      </section>
      {costingReport && (!costingReport.profitabilityComplete || !costingReport.inventoryValuationComplete) && <p className="sa-costing-note"><AlertTriangle size={16}/> Costing is incomplete. Gross profit and inventory valuation are withheld where cost snapshots are missing. Uncosted variants: {costingReport.uncostedVariants ?? 0}; uncosted sale lines: {costingReport.uncostedSaleLines ?? 0}; uncosted restock lines: {costingReport.uncostedRestockLines ?? 0}.</p>}
      <p className="sa-footnote">Online net revenue is paid online order value less processed online refunds. Inventory value is taken from the existing costing report. Current inventory value is a live snapshot, not historical valuation for the selected end date. POS product rankings and bill counts are POS-only; online orders are shown separately to avoid presenting incomplete combined counts.</p>
    </>}
  </main>;
}
