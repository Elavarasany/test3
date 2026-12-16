import React,{useEffect,useMemo,useState} from "react";
import {createPortal} from "react-dom";
import {CalendarDays,RefreshCw,Download,Plus,Wallet,TrendingUp,ReceiptText,Landmark,X,AlertCircle} from "lucide-react";
import {apiRequest} from "./api";
import "./StoreFinancialReports.css";

const money=value=>value==null?"—":Number(value||0).toLocaleString("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:2,maximumFractionDigits:2});
const count=value=>Number(value||0).toLocaleString("en-IN");
const dateText=value=>{if(!value)return "—";const d=new Date(value+"T00:00:00");return Number.isNaN(d.getTime())?String(value):d.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"});};
const categoryOptions=[
 ["FIXED_PAYROLL","Fixed · Payroll"],["FIXED_RENT","Fixed · Rent"],["UTILITIES","Utilities"],["OPERATIONS","Operations"],["MAINTENANCE","Maintenance"],["OTHER","Other"]
];
const paymentOptions=[["CASH","Cash"],["UPI","UPI"],["CARD","Card"],["BANK_TRANSFER","Bank transfer"],["CHEQUE","Cheque"]];
const categoryLabel=code=>categoryOptions.find(x=>x[0]===code)?.[1]||code||"—";
const paymentLabel=code=>paymentOptions.find(x=>x[0]===code)?.[1]||code||"—";
const operationKey=()=>globalThis.crypto?.randomUUID?.()||("expense-"+Date.now()+"-"+Math.random().toString(36).slice(2));
const localToday=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};

function TrendChart({rows}){
 const data=rows||[];
 const max=Math.max(1,...data.flatMap(x=>[Number(x.grossProfit)||0,Number(x.netOperatingProfit)||0]));
 const x=i=>data.length<2?50:50+i*540/(data.length-1);
 const y=v=>155-(Math.max(0,Number(v)||0)/max)*118;
 const path=key=>data.map((r,i)=>(i?"L":"M")+" "+x(i)+" "+y(r[key])).join(" ");
 return <div className="sfr-chart-wrap">
  {data.length?<svg viewBox="0 0 620 195" className="sfr-chart" role="img" aria-label="Monthly gross profit and net operating profit">
   {[35,75,115,155].map((n,i)=><g key={n}><line x1="50" y1={n} x2="590" y2={n} stroke="#d5d8e0" strokeDasharray="3 4"/><text x="43" y={n+4} textAnchor="end" fill="#687386" fontSize="10">{i===0?"₹"+(max/100000).toFixed(1)+"L":i===3?"₹0":"₹"+(max*(3-i)/4/100000).toFixed(1)+"L"}</text></g>)}
   {data.some(x=>x.grossProfit==null||x.netOperatingProfit==null)?null:<><path d={path("grossProfit")} fill="none" stroke="#022448" strokeWidth="2.6" strokeLinecap="round"/><path d={path("netOperatingProfit")} fill="none" stroke="#7b5823" strokeWidth="2.6" strokeLinecap="round"/>
   {data.map((r,i)=><g key={r.periodStart}><circle cx={x(i)} cy={y(r.grossProfit)} r="3.5" fill="#fff" stroke="#022448" strokeWidth="2"/><circle cx={x(i)} cy={y(r.netOperatingProfit)} r="3.5" fill="#fff" stroke="#7b5823" strokeWidth="2"/></g>)}</>}
   {data.map((r,i)=><text key={r.periodStart} x={x(i)} y="180" textAnchor="middle" fill="#687386" fontSize="10">{new Date(r.periodStart+"T00:00:00").toLocaleDateString("en-IN",{month:"short",year:"2-digit"})}</text>)}
  </svg>:<div className="sfr-empty">No financial activity in this date range.</div>}
  <div className="sfr-legend"><span><i className="gross"/>Gross profit</span><span><i className="net"/>Net operating profit</span></div>
 </div>;
}

function ExpenseModal({locationId,onClose,onSaved}){
 const [item,setItem]=useState(""),[category,setCategory]=useState("FIXED_PAYROLL"),[paymentMode,setPaymentMode]=useState("CASH");
 const [amount,setAmount]=useState(""),[expenseDate,setExpenseDate]=useState(localToday()),[notes,setNotes]=useState("");
 const [saving,setSaving]=useState(false),[error,setError]=useState("");
 const [idempotencyKey]=useState(()=>operationKey());
 const save=async e=>{
  e.preventDefault();setError("");
  if(!item.trim()||!Number.isFinite(Number(amount))||Number(amount)<=0){setError("Enter an expense description and a valid positive amount.");return;}
  setSaving(true);
  try{await apiRequest("/admin/pos/reports/operating-expenses",{method:"POST",body:JSON.stringify({locationId:Number(locationId),item:item.trim(),category,paymentMode,amount:Number(amount),expenseDate,notes:notes.trim(),idempotencyKey})});onSaved();}
  catch(err){setError(err?.message||"Unable to record expense.");}
  finally{setSaving(false);}
 };
 return createPortal(<div className="sfr-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)onClose();}}>
  <section className="sfr-modal" role="dialog" aria-modal="true" aria-labelledby="sfr-expense-title">
   <header><div><span className="sfr-modal-icon"><Wallet size={19}/></span><div><h2 id="sfr-expense-title">Record operating expense</h2><p>Record a store expense against the selected location.</p></div></div><button type="button" className="sfr-close" onClick={onClose} disabled={saving}><X size={18}/></button></header>
   <form onSubmit={save}>
    <label className="sfr-field">Expense item<input value={item} onChange={e=>setItem(e.target.value)} maxLength="180" placeholder="e.g. Electricity bill, staff salary" required/></label>
    <div className="sfr-form-row"><label className="sfr-field">Category<select value={category} onChange={e=>setCategory(e.target.value)}>{categoryOptions.map(x=><option key={x[0]} value={x[0]}>{x[1]}</option>)}</select></label><label className="sfr-field">Payment mode<select value={paymentMode} onChange={e=>setPaymentMode(e.target.value)}>{paymentOptions.map(x=><option key={x[0]} value={x[0]}>{x[1]}</option>)}</select></label></div>
    <div className="sfr-form-row"><label className="sfr-field">Amount (₹)<input type="number" min="0.01" step="0.01" max="999999999.99" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0.00" required/></label><label className="sfr-field">Expense date<input type="date" max={localToday()} value={expenseDate} onChange={e=>setExpenseDate(e.target.value)} required/></label></div>
    <label className="sfr-field">Notes <span>(optional)</span><textarea rows="3" maxLength="500" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Voucher reference or additional details…"/></label>
    {error&&<p className="sfr-form-error" role="alert">{error}</p>}
    <p className="sfr-modal-note"><AlertCircle size={15}/> Expense entries are retained in the audit ledger. This screen does not allow editing or deleting recorded expenses.</p>
    <footer><button type="button" className="sfr-btn sfr-btn-light" onClick={onClose} disabled={saving}>Cancel</button><button type="submit" className="sfr-btn sfr-btn-primary" disabled={saving}>{saving?<RefreshCw size={15} className="sfr-spin"/>:<Plus size={15}/>}Save expense</button></footer>
   </form>
  </section>
 </div>,document.body);
}

export default function StoreFinancialReports({locationId,from,to,onFromChange,onToChange}){
 const [data,setData]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState(""),[reload,setReload]=useState(0);
 const [plView,setPlView]=useState("statement"),[expenseFilter,setExpenseFilter]=useState("ALL"),[showExpense,setShowExpense]=useState(false);
 const load=()=>setReload(x=>x+1);
 useEffect(()=>{
  let active=true;
  if(!locationId||!from||!to||to<from){setData(null);return()=>{active=false;};}
  setLoading(true);setError("");
  apiRequest("/admin/pos/reports/financial-reports?locationId="+encodeURIComponent(locationId)+"&from="+encodeURIComponent(from)+"&to="+encodeURIComponent(to))
   .then(r=>{if(active)setData(r);}).catch(e=>{if(active){setData(null);setError(e?.message||"Unable to load financial reports.");}})
   .finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[locationId,from,to,reload]);
 const entries=data?.expenseEntries||[];
 const filtered=useMemo(()=>expenseFilter==="ALL"?entries:entries.filter(e=>e.category===expenseFilter),[entries,expenseFilter]);
 const exportCsv=()=>{
  if(!data)return;
  const rows=[["NMK OPTICALS — Profit & Loss",from+" to "+to],["Metric","Amount"],["Gross sales",data.grossSales],["Discounts",data.discounts],["Refunds",data.refunds],["Net sales",data.netSales],["Net cost of goods sold",data.netCogs],["Gross profit",data.grossProfit],["Operating expenses",data.operatingExpenses],["Net operating profit",data.netOperatingProfit],["Inventory value",data.inventoryValue],[],["Expense item","Voucher","Category","Payment mode","Amount","Expense date","Recorded by"],...entries.map(e=>[e.item,e.voucher,categoryLabel(e.category),paymentLabel(e.paymentMode),e.amount,e.expenseDate,e.recordedBy])];
  const csv=rows.map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const a=document.createElement("a");a.href=url;a.download="nmk-financial-report-"+from+"-to-"+to+".csv";a.click();URL.revokeObjectURL(url);
 };
 const expenses=Number(data?.operatingExpenses||0),netSales=Number(data?.netSales||0);
 const margin=data?.grossProfit==null||!netSales?null:Number(data.grossProfit)/netSales*100;
 const netMargin=data?.netOperatingProfit==null||!netSales?null:Number(data.netOperatingProfit)/netSales*100;
 const breakdown=data?.expenseBreakdown||[];
 return <main className="sfr-page">
  <div className="sfr-page-head"><div><h1>Store Analytics — Financial Reports</h1><p>Profit &amp; loss, recorded operating expenses and inventory valuation · {from} – {to}</p></div>
   <div className="sfr-actions"><label className="sfr-date"><CalendarDays size={15}/>From<input type="date" value={from} max={to} onChange={e=>onFromChange(e.target.value)}/></label><label className="sfr-date"><CalendarDays size={15}/>To<input type="date" value={to} min={from} onChange={e=>onToChange(e.target.value)}/></label>
    <button type="button" className="sfr-icon-btn" onClick={load} disabled={loading} aria-label="Refresh financial reports"><RefreshCw size={16} className={loading?"sfr-spin":""}/></button>
    <button type="button" className="sfr-btn sfr-btn-primary" onClick={exportCsv} disabled={!data||loading}><Download size={15}/>Export P&amp;L</button>
   </div>
  </div>
  {loading?<div className="sfr-state"><RefreshCw size={18} className="sfr-spin"/> Loading financial records…</div>:error?<div className="sfr-state sfr-error">{error}<button type="button" onClick={load}>Retry</button></div>:!data?<div className="sfr-state">Choose a valid date range to load the financial report.</div>:<>
   {!data.profitabilityComplete&&<div className="sfr-warning"><AlertCircle size={16}/><span>Profitability is incomplete because {count(Number(data.uncostedSaleLines||0)+Number(data.uncostedRestockLines||0))} sale or returned-stock cost records are missing. Gross profit and net operating profit are withheld rather than treating unknown costs as zero.</span></div>}
   <section className="sfr-kpis" aria-label="Financial summary metrics">
    <article className="sfr-card sfr-kpi"><header><div><h2>Net Sales</h2><strong>{money(data.netSales)}</strong></div><span className="sfr-pill">Gross {money(data.grossSales)}</span></header><footer><span>Discounts &amp; refunds</span><b className="sfr-negative">−{money(Number(data.discounts||0)+Number(data.refunds||0))}</b></footer></article>
    <article className="sfr-card sfr-kpi"><header><div><h2>Gross Profit</h2><strong>{money(data.grossProfit)}</strong></div><span className="sfr-pill">{margin==null?"Costing pending":margin.toFixed(1)+"% margin"}</span></header><footer><span>Net cost of goods sold</span><b>{money(data.netCogs)}</b></footer></article>
    <article className="sfr-card sfr-kpi"><header><div><h2>Operating Expenses</h2><strong>{money(expenses)}</strong></div><span className="sfr-pill">{count(data.expenseCount)} entries</span></header><footer><span>Expense share of net sales</span><b>{netSales?((expenses/netSales)*100).toFixed(1)+"%":"—"}</b></footer></article>
    <article className="sfr-card sfr-kpi"><header><div><h2>Net Operating Profit</h2><strong>{money(data.netOperatingProfit)}</strong></div><span className="sfr-pill">{netMargin==null?"Costing pending":netMargin.toFixed(1)+"% net"}</span></header><footer><span>Inventory value at cost</span><b>{money(data.inventoryValue)}</b></footer></article>
   </section>
   {(!data.inventoryValuationComplete)&&<p className="sfr-cost-note">Inventory valuation is partial: {count(data.uncostedInventoryVariants)} tracked variants have no initialized unit cost. Known inventory value: {money(data.knownInventoryValue)}. Complete inventory value is not reported.</p>}
   <section className="sfr-middle-grid">
    <article className="sfr-card sfr-pl"><header className="sfr-card-head"><div><h2>Profit &amp; Loss Summary</h2><p>From gross sales to net operating profit after recorded expenses</p></div><div className="sfr-segment" role="tablist" aria-label="P and L view"><button type="button" role="tab" aria-selected={plView==="statement"} className={plView==="statement"?"active":""} onClick={()=>setPlView("statement")}>Statement</button><button type="button" role="tab" aria-selected={plView==="trend"} className={plView==="trend"?"active":""} onClick={()=>setPlView("trend")}>Trend</button></div></header>
     {plView==="statement"?<div className="sfr-statement">
      <div><span>Total Gross Sales</span><b>{money(data.grossSales)}</b></div><div className="muted"><span>Less: Discounts</span><b className="sfr-negative">−{money(data.discounts)}</b></div><div className="muted"><span>Less: Returns &amp; refunds</span><b className="sfr-negative">−{money(data.refunds)}</b></div><div className="strong"><span>Net Sales</span><b>{money(data.netSales)}</b></div><div className="muted"><span>Less: Net Cost of Goods Sold</span><b>−{money(data.netCogs)}</b></div><div className="strong"><span>Gross Profit</span><b>{money(data.grossProfit)}</b></div><div className="muted"><span>Less: Recorded Operating Expenses</span><b className="sfr-negative">−{money(data.operatingExpenses)}</b></div><div className="profit"><span>Net Operating Profit</span><b>{money(data.netOperatingProfit)}</b></div>
     </div>:<TrendChart rows={data.monthlyTrends}/>}
     <footer className="sfr-panel-foot"><span>Operating expenses are recorded separately from inventory purchases.</span><span>{data.profitabilityComplete?"Cost coverage complete":"Profit figures withheld"}</span></footer>
    </article>
    <article className="sfr-card sfr-breakdown"><header className="sfr-card-head"><div><h2>Operating Expenses</h2><p>Recorded store overheads by category</p></div><button type="button" className="sfr-btn sfr-btn-primary" onClick={()=>setShowExpense(true)}><Plus size={15}/>Add expense</button></header>
     {breakdown.length?<div className="sfr-breakdown-list">{breakdown.map(r=>{const pct=expenses?Number(r.amount)/expenses*100:0;return <div className="sfr-breakdown-row" key={r.category}><div><b>{categoryLabel(r.category)}</b><span>{money(r.amount)} · {pct.toFixed(1)}%</span></div><div className="sfr-progress"><i style={{width:pct+"%"}}/></div></div>;})}</div>:<div className="sfr-empty">No operating expenses recorded in this period.</div>}
     <footer className="sfr-panel-foot"><span>Current inventory value (at cost)</span><b>{money(data.inventoryValue)}</b></footer>
    </article>
   </section>
   <section className="sfr-card sfr-ledger">
    <header className="sfr-card-head"><div><h2>Recorded Operating Expenses</h2><p>Verified expense entries included in the profit &amp; loss statement</p></div><div className="sfr-ledger-actions"><div className="sfr-filter-tabs" role="tablist" aria-label="Expense category filter">{[["ALL","All"],...categoryOptions].map(([v,label])=><button key={v} type="button" role="tab" aria-selected={expenseFilter===v} className={expenseFilter===v?"active":""} onClick={()=>setExpenseFilter(v)}>{label}{v==="ALL"?" ("+entries.length+")":""}</button>)}</div><button type="button" className="sfr-btn sfr-btn-light" onClick={()=>setShowExpense(true)}><Plus size={15}/>Record expense</button></div></header>
    <div className="sfr-table-wrap"><table><thead><tr><th>Expense item</th><th>Voucher</th><th>Category</th><th>Payment mode</th><th className="right">Amount</th><th className="right">Recorded</th></tr></thead><tbody>
     {filtered.length?filtered.map(e=><tr key={e.id}><td><b>{e.item}</b>{e.notes&&<small>{e.notes}</small>}</td><td className="sfr-mono">{e.voucher}</td><td><span className="sfr-category">{categoryLabel(e.category)}</span></td><td>{paymentLabel(e.paymentMode)}</td><td className="right">{money(e.amount)}</td><td className="right">{dateText(e.expenseDate)}<small>{e.recordedBy||"—"}</small></td></tr>):<tr><td colSpan="6" className="sfr-empty-cell">No expense entries match this category and date range.</td></tr>}
    </tbody></table></div><footer className="sfr-ledger-foot"><span>Showing {filtered.length} of {entries.length} entries (maximum 500).</span><span>Expense ledger is append-only.</span></footer>
   </section>
   <p className="sfr-footnote">This is an operational management report, not a statutory or GST return. Net sales include completed POS sales and paid online orders, less discounts and processed refunds. Profit figures require cost snapshots for all relevant sale and restocked-return lines. Operating expenses are only those explicitly recorded in this ledger; supplier purchases and owner withdrawals are not automatically treated as expenses.</p>
  </>}
  {showExpense&&<ExpenseModal locationId={locationId} onClose={()=>setShowExpense(false)} onSaved={()=>{setShowExpense(false);load();}}/>}
 </main>;
}
