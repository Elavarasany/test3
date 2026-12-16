import React,{useEffect,useMemo,useState} from "react";
import {createPortal} from "react-dom";
import {CalendarDays,RefreshCw,Download,Plus,Trash2,AlertTriangle,X,Package,ClipboardList} from "lucide-react";
import {apiRequest} from "./api";
import "./StoreWastageControl.css";

const REASONS=[
 {value:"DAMAGED",label:"Damaged",description:"Damage during handling, fitting, edging or storage"},
 {value:"EXPIRED",label:"Expired",description:"Expired or past-use stock"},
 {value:"LOST_MISSING",label:"Lost / Missing",description:"Stock physically missing after verification"},
 {value:"SUPPLIER_DAMAGED",label:"Supplier-Damaged",description:"Damaged goods received from a supplier"}
];
const money=v=>v==null?"—":Number(v||0).toLocaleString("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:2,maximumFractionDigits:2});
const qty=v=>Number(v||0).toLocaleString("en-IN");
const dateLabel=v=>{if(!v)return "—";const d=new Date(v);return Number.isNaN(d.getTime())?String(v):d.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"});};
const dateTimeLabel=v=>{if(!v)return "—";const d=new Date(v);return Number.isNaN(d.getTime())?String(v):d.toLocaleString("en-IN",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"});};
const newOperationKey=()=>globalThis.crypto?.randomUUID?.()||("wastage-"+Date.now()+"-"+Math.random().toString(36).slice(2));

function WastageTrend({rows,metric,onMetricChange}){
 const values=rows||[];
 const numbers=values.map(r=>Number(metric==="cost"?r.knownCost:r.quantity)||0);
 const max=Math.max(1,...numbers);
 const x=i=>values.length<2?50:50+i*535/(values.length-1);
 const y=v=>145-(Number(v||0)/max)*112;
 const points=numbers.map((v,i)=>x(i)+","+y(v)).join(" ");
 const area=numbers.length?points+" "+x(numbers.length-1)+",145 50,145":"";
 const ticks=[0,.33,.66,1].map(f=>Math.round(max*f));
 return <article className="swc-card swc-trend">
  <header className="swc-card-head"><div><h2>Monthly Wastage Trends</h2><p>Audited stock loss recorded in the selected date range</p></div>
   <div className="swc-segment"><button type="button" className={metric==="cost"?"active":""} onClick={()=>onMetricChange("cost")}>Cost (₹)</button><button type="button" className={metric==="quantity"?"active":""} onClick={()=>onMetricChange("quantity")}>Quantity</button></div>
  </header>
  {values.length?<svg className="swc-chart" viewBox="0 0 610 180" role="img" aria-label={"Monthly wastage by "+metric}>
   {[33,70,107,145].map((n,i)=><g key={n}><line x1="50" y1={n} x2="585" y2={n} stroke="#d5d8e0" strokeDasharray="3 4"/><text x="43" y={n+4} textAnchor="end" fill="#687386" fontSize="10">{metric==="cost"?"₹"+(ticks[3-i]>=1000?(ticks[3-i]/1000).toFixed(1)+"k":ticks[3-i]):ticks[3-i]}</text></g>)}
   <polygon points={area} fill="#022448" opacity=".08"/><polyline points={points} fill="none" stroke="#022448" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"/>
   {numbers.map((v,i)=><circle key={i} cx={x(i)} cy={y(v)} r="3.5" fill="#fff" stroke="#022448" strokeWidth="2"/>)}
   {values.map((r,i)=><text key={r.periodStart} x={x(i)} y="169" textAnchor="middle" fill="#687386" fontSize="10">{new Date(r.periodStart+"T00:00:00").toLocaleDateString("en-IN",{month:"short",year:"2-digit"})}</text>)}
  </svg>:<div className="swc-empty">No wastage entries were recorded in this date range.</div>}
  <footer className="swc-trend-foot"><span>{values.length} month{values.length===1?"":"s"} represented</span><b>{metric==="cost"?"Known cost: "+money(numbers.reduce((a,b)=>a+b,0)):"Quantity: "+qty(numbers.reduce((a,b)=>a+b,0))+" units"}</b></footer>
 </article>;
}

function RecordWastageModal({variants,onClose,onSaved}){
 const [variantId,setVariantId]=useState("");
 const [quantity,setQuantity]=useState("1");
 const [reasonCode,setReasonCode]=useState("DAMAGED");
 const [reasonDetail,setReasonDetail]=useState("");
 const [saving,setSaving]=useState(false);
 const [idempotencyKey]=useState(()=>newOperationKey());
 const [error,setError]=useState("");
 const selected=variants.find(v=>String(v.variantId)===String(variantId));
 const save=async event=>{
  event.preventDefault();setError("");
  if(!selected){setError("Select a product and SKU.");return;}
  if(!Number.isInteger(Number(quantity))||Number(quantity)<=0){setError("Enter a whole-number quantity greater than zero.");return;}
  if(Number(quantity)>Number(selected.availableQuantity)){setError("Quantity exceeds unreserved stock available at this location.");return;}
  setSaving(true);
  try{
   await apiRequest("/admin/pos/reports/wastage",{method:"POST",body:JSON.stringify({
    locationId:selected.locationId||undefined,variantId:Number(variantId),quantity:Number(quantity),reasonCode,
    reasonDetail:reasonDetail.trim(),idempotencyKey
   })});
   onSaved();
  }catch(e){setError(e?.message||"Unable to record wastage.");}
  finally{setSaving(false);}
 };
 return createPortal(<div className="swc-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)onClose();}}>
  <section className="swc-modal" role="dialog" aria-modal="true" aria-labelledby="swc-modal-title">
   <header><div><span className="swc-modal-icon"><Trash2 size={19}/></span><div><h2 id="swc-modal-title">Record stock wastage</h2><p>Write off damaged, expired, missing or supplier-damaged stock.</p></div></div><button type="button" className="swc-close" onClick={onClose} disabled={saving} aria-label="Close"><X size={18}/></button></header>
   <form onSubmit={save}>
    <label className="swc-field">Product / SKU
     <select value={variantId} onChange={e=>setVariantId(e.target.value)} required>
      <option value="">Select a tracked product variant</option>
      {variants.map(v=><option key={v.variantId} value={v.variantId}>{v.productName} · {v.variantName} · {v.sku} (available: {qty(v.availableQuantity)})</option>)}
     </select>
    </label>
    {selected&&<div className="swc-stock-preview"><span>On hand <b>{qty(selected.onHandQuantity)}</b></span><span>Reserved <b>{qty(selected.reservedQuantity)}</b></span><span>Available <b>{qty(selected.availableQuantity)}</b></span></div>}
    <div className="swc-form-row">
     <label className="swc-field">Wastage quantity<input type="number" min="1" step="1" max={selected?.availableQuantity||undefined} value={quantity} onChange={e=>setQuantity(e.target.value)} required/></label>
     <label className="swc-field">Reason<select value={reasonCode} onChange={e=>setReasonCode(e.target.value)}>{REASONS.map(r=><option key={r.value} value={r.value}>{r.label}</option>)}</select></label>
    </div>
    <p className="swc-reason-help">{REASONS.find(r=>r.value===reasonCode)?.description}</p>
    <label className="swc-field">Audit note <span>(optional)</span><textarea rows="3" maxLength="500" value={reasonDetail} onChange={e=>setReasonDetail(e.target.value)} placeholder="Add damage details, supplier reference or verification note…"/></label>
    {error&&<p className="swc-form-error" role="alert">{error}</p>}
    <div className="swc-modal-note"><AlertTriangle size={16}/> Saving this entry immediately reduces unreserved stock and creates an immutable stock-ledger record. It cannot be edited or deleted here.</div>
    <footer><button type="button" className="swc-btn swc-btn-light" onClick={onClose} disabled={saving}>Cancel</button><button type="submit" className="swc-btn swc-btn-primary" disabled={saving||!variants.length}>{saving?<RefreshCw size={15} className="swc-spin"/>:<Plus size={15}/>}Record wastage</button></footer>
   </form>
  </section>
 </div>,document.body);
}

export default function StoreWastageControl({locationId,from,to,onFromChange,onToChange}){
 const [data,setData]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState(""),[reload,setReload]=useState(0);
 const [metric,setMetric]=useState("cost"),[reasonFilter,setReasonFilter]=useState("ALL"),[showModal,setShowModal]=useState(false);
 const load=()=>setReload(v=>v+1);
 useEffect(()=>{
  let live=true;
  if(!locationId||!from||!to||to<from){setData(null);return()=>{live=false;};}
  setLoading(true);setError("");
  apiRequest("/admin/pos/reports/wastage-analytics?locationId="+encodeURIComponent(locationId)+"&from="+encodeURIComponent(from)+"&to="+encodeURIComponent(to))
   .then(result=>{if(live)setData(result);})
   .catch(e=>{if(live){setData(null);setError(e?.message||"Unable to load wastage analytics.");}})
   .finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[locationId,from,to,reload]);
 const rows=data?.entries||[];
 const filteredRows=useMemo(()=>reasonFilter==="ALL"?rows:rows.filter(r=>r.reasonCode===reasonFilter),[rows,reasonFilter]);
 const reasons=data?.reasonBreakdown||[];
 const reasonTotals=useMemo(()=>Object.fromEntries(reasons.map(r=>[r.reasonCode,r])),[reasons]);
 const exportCsv=()=>{
  if(!data)return;
  const values=[["NMK Wastage Audit Log",from+" – "+to],["Product","SKU","Reason","Note","Quantity","Unit Cost","Estimated Cost","Recorded By","Recorded At"],
   ...rows.map(r=>[r.productName,r.sku,REASONS.find(x=>x.value===r.reasonCode)?.label||r.reasonCode,r.reasonDetail,r.quantity,r.unitCost,r.estimatedCost,r.recordedBy,r.recordedAt])];
  const csv=values.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));
  const a=document.createElement("a");a.href=url;a.download="nmk-wastage-audit-"+from+"-to-"+to+".csv";a.click();URL.revokeObjectURL(url);
 };
 const reasonQuantity=code=>Number(reasonTotals[code]?.quantity||0);
 const reasonCost=code=>reasonTotals[code]?.knownCost;
 const totalCost=Number(data?.knownLossCost||0);
 const uncosted=Number(data?.uncostedQuantity||0);
 const reasonPercent=code=>{const denominator=Number(data?.totalQuantity||0);return denominator?reasonQuantity(code)/denominator*100:0;};
 return <main className="swc-page">
  <div className="swc-page-head"><div><h1>Store Analytics — Wastage Control</h1><p>Audited stock losses by reason and product · Ordinary stock corrections excluded · {from} – {to}</p></div>
   <div className="swc-actions">
    <label className="swc-date"><CalendarDays size={15}/>From<input type="date" value={from} max={to} onChange={e=>onFromChange(e.target.value)}/></label>
    <label className="swc-date"><CalendarDays size={15}/>To<input type="date" value={to} min={from} onChange={e=>onToChange(e.target.value)}/></label>
    <button type="button" className="swc-icon-btn" onClick={load} disabled={loading} aria-label="Refresh wastage metrics"><RefreshCw size={16} className={loading?"swc-spin":""}/></button>
    <button type="button" className="swc-btn swc-btn-primary" onClick={()=>setShowModal(true)} disabled={!data?.variants?.length}><Plus size={15}/>Record wastage</button>
    <button type="button" className="swc-btn swc-btn-light" onClick={exportCsv} disabled={!data||loading}><Download size={15}/>Export audit log</button>
   </div>
  </div>
  {loading?<div className="swc-state"><RefreshCw size={18} className="swc-spin"/> Loading audited wastage records…</div>:error?<div className="swc-state swc-error">{error}<button type="button" onClick={load}>Retry</button></div>:!data?<div className="swc-state">Choose a valid date range to load wastage control.</div>:<>
   <section className="swc-kpis" aria-label="Wastage summary metrics">
    <article className="swc-card swc-kpi"><header><div><h2>Estimated Wastage Cost</h2><strong>{uncosted? "Partial · "+money(totalCost):money(totalCost)}</strong></div><span className="swc-pill">{uncosted?"Partial costing":"Costed"}</span></header><footer><span>Total wastage quantity</span><b>{qty(data.totalQuantity)} units</b></footer></article>
    <article className="swc-card swc-kpi"><header><div><h2>Damaged Products</h2><strong>{qty(reasonQuantity("DAMAGED"))} units</strong></div><span className="swc-pill swc-pill-danger">{reasonPercent("DAMAGED").toFixed(1)}% qty</span></header><footer><span>Known loss value</span><b>{money(reasonCost("DAMAGED"))}</b></footer></article>
    <article className="swc-card swc-kpi"><header><div><h2>Expired Products</h2><strong>{qty(reasonQuantity("EXPIRED"))} units</strong></div><span className="swc-pill swc-pill-warning">{reasonPercent("EXPIRED").toFixed(1)}% qty</span></header><footer><span>Known loss value</span><b>{money(reasonCost("EXPIRED"))}</b></footer></article>
    <article className="swc-card swc-kpi"><header><div><h2>Missing & Supplier-Damaged</h2><strong>{qty(reasonQuantity("LOST_MISSING")+reasonQuantity("SUPPLIER_DAMAGED"))} units</strong></div><span className="swc-pill">{money(Number(reasonCost("LOST_MISSING")||0)+Number(reasonCost("SUPPLIER_DAMAGED")||0))}</span></header><footer><span>Missing: <b>{qty(reasonQuantity("LOST_MISSING"))}</b></span><span>Supplier: <b>{qty(reasonQuantity("SUPPLIER_DAMAGED"))}</b></span></footer></article>
   </section>
   {uncosted>0&&<p className="swc-cost-note">Costing is incomplete for {qty(uncosted)} written-off units. The cost total above includes only entries with an initialized weighted-average unit cost; unknown cost is not treated as ₹0.</p>}
   <section className="swc-middle-grid">
    <WastageTrend rows={data.monthlyTrends} metric={metric} onMetricChange={setMetric}/>
    <article className="swc-card swc-reasons"><header className="swc-card-head"><div><h2>Wastage by Reason</h2><p>Explicit audited categories for stock write-offs</p></div></header>
     <div className="swc-reason-list">{REASONS.map(r=>{const amount=reasonQuantity(r.value);const pct=reasonPercent(r.value);return <div className="swc-reason" key={r.value}><div className="swc-reason-label"><b>{r.label}</b><span>{money(reasonCost(r.value))} · {qty(amount)} units</span></div><div className="swc-progress"><i style={{width:pct+"%"}}/></div></div>;})}</div>
     <footer><span>All recorded write-offs</span><b>{money(totalCost)} known cost</b></footer>
    </article>
   </section>
   <section className="swc-card swc-audit">
    <header className="swc-card-head"><div><h2>Wastage by Product & Audited Reason</h2><p>Immutable wastage entries recorded against inventory stock</p></div>
     <div className="swc-filter-tabs" role="tablist" aria-label="Wastage reason filter">
      {[["ALL","All"],...REASONS.map(r=>[r.value,r.label])].map(([value,label])=><button key={value} type="button" role="tab" aria-selected={reasonFilter===value} className={reasonFilter===value?"active":""} onClick={()=>setReasonFilter(value)}>{label}{value==="ALL"?" ("+rows.length+")":""}</button>)}
     </div>
    </header>
    <div className="swc-table-wrap"><table><thead><tr><th>Product</th><th>SKU</th><th>Audited reason</th><th className="right">Qty</th><th className="right">Est. cost</th><th>Recorded</th></tr></thead><tbody>
     {filteredRows.length?filteredRows.map(r=><tr key={r.id}><td><b>{r.productName}</b>{r.reasonDetail&&<small className="swc-note-cell">{r.reasonDetail}</small>}</td><td className="swc-sku">{r.sku}</td><td><span className={"swc-reason-tag "+String(r.reasonCode).toLowerCase()}>{REASONS.find(x=>x.value===r.reasonCode)?.label||r.reasonCode}</span></td><td className="right">{qty(r.quantity)}</td><td className="right">{money(r.estimatedCost)}</td><td><span>{dateTimeLabel(r.recordedAt)}</span><small className="swc-note-cell">{r.recordedBy||"—"}</small></td></tr>):<tr><td colSpan="6" className="swc-empty-cell">No wastage entries match this reason and date range.</td></tr>}
    </tbody></table></div>
    <footer className="swc-audit-foot"><span>Showing {filteredRows.length} of {rows.length} entries (maximum 500 per report).</span><span>Ordinary inventory corrections are not included.</span></footer>
   </section>
   <p className="swc-footnote">Every wastage record reduces unreserved stock and creates a matching WASTAGE stock movement in the same database transaction. Entries are append-only; this screen does not permit editing or deleting audit history. Estimated cost uses the weighted-average cost snapshot at the time of write-off. Unknown costs remain unvalued.</p>
  </>}
  {showModal&&<RecordWastageModal variants={(data?.variants||[]).map(v=>({...v,locationId}))} onClose={()=>setShowModal(false)} onSaved={()=>{setShowModal(false);load();}}/>}
 </main>;
}
