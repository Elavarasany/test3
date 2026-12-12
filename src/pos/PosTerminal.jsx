import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import html2canvas from "html2canvas";
import {
  ArrowLeft, Search, RefreshCw, Plus, Minus, Trash2, Receipt,
  History, ShoppingCart, Store, Printer, X, CheckCircle2, Clock3, FileText,
  AlertCircle, UserRound, CreditCard, LogOut,
  ChevronLeft, ChevronRight, Package, Boxes, AlertTriangle, ScanLine, ClipboardCheck, Truck, BarChart3, Maximize2, Minimize2, ArrowUpDown
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import "./PosTerminal.css";
import "./PosTerminal.visual.css";
import { API_BASE_URL } from "../config/api";
import { apiRequest } from "./api";
import { WebhookReviewPanel, StalePaymentCreationReviewPanel } from "./components/PaymentOperationsPanels";
import ProductImage from "./components/ProductImage";
import ProcurementHistory from "./components/ProcurementHistory";
import { POS_PRODUCT_CATEGORIES, POS_PRODUCT_GENDERS, POS_PRODUCT_SPECIFICATIONS, POS_VARIANT_SIZES } from "./productCatalogConfig";
import SupplierManagementPage from "../admin/SupplierManagementPage";
import { expirePendingCheckoutIfNeeded } from "../admin/session";

const API_BASE = API_BASE_URL;
const money = (value) => Number(value || 0).toLocaleString("en-IN", {
  style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2
});
const amount = (value) => Number(value || 0).toFixed(2);
const newIdempotencyKey = () => globalThis.crypto?.randomUUID?.() ||
  `pos-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const PENDING_CHECKOUT_STORAGE_KEY = "nmk.pos.pending-checkout.v1";
function readPendingCheckout() {
  expirePendingCheckoutIfNeeded();
  try {
    const stored = sessionStorage.getItem(PENDING_CHECKOUT_STORAGE_KEY);
    if (!stored) return null;
    const record = JSON.parse(stored);
    const username = sessionStorage.getItem("adminUsername") || "";
    if (!record?.payload?.idempotencyKey || !record?.payload?.shiftId ||
        !Array.isArray(record.payload.items) || !Array.isArray(record.payload.payments)) return null;
    if (!username || record.username !== username) {
      sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
      return null;
    }
    return record.payload;
  } catch {
    sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
    return null;
  }
}

function readPendingOperation(key, valid) {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const record = JSON.parse(raw);
    const username = sessionStorage.getItem("adminUsername") || "";
    if (!username || record?.username !== username || !valid(record.payload)) {
      sessionStorage.removeItem(key);
      return null;
    }
    return record.payload;
  } catch {
    sessionStorage.removeItem(key);
    return null;
  }
}
function savePendingOperation(key, payload) {
  sessionStorage.setItem(key, JSON.stringify({
    username: sessionStorage.getItem("adminUsername") || "",
    payload,
  }));
}

function readPendingProcurementAction(key, valid) {
  try {
    const record = JSON.parse(sessionStorage.getItem(key) || "null");
    const username = sessionStorage.getItem("adminUsername") || "";
    if (!username || record?.username !== username || !Number.isInteger(Number(record.purchaseOrderId)) || !valid(record.payload)) {
      if (record) sessionStorage.removeItem(key);
      return null;
    }
    return { purchaseOrderId: Number(record.purchaseOrderId), payload: record.payload };
  } catch {
    sessionStorage.removeItem(key);
    return null;
  }
}
function savePendingProcurementAction(key, purchaseOrderId, payload) {
  sessionStorage.setItem(key, JSON.stringify({
    username: sessionStorage.getItem("adminUsername") || "",
    purchaseOrderId: Number(purchaseOrderId),
    payload,
  }));
}

function readPendingFinancialAction(key) {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const record = JSON.parse(raw);
    const username = sessionStorage.getItem("adminUsername") || "";
    if (!username || record?.username !== username || !Number.isInteger(Number(record.saleId)) ||
        !record?.payload?.idempotencyKey) {
      sessionStorage.removeItem(key);
      return null;
    }
    return { saleId: Number(record.saleId), payload: record.payload };
  } catch {
    sessionStorage.removeItem(key);
    return null;
  }
}
function savePendingFinancialAction(key, saleId, payload) {
  sessionStorage.setItem(key, JSON.stringify({
    username: sessionStorage.getItem("adminUsername") || "",
    saleId: Number(saleId),
    payload,
  }));
}

async function authorizePosAction(action, password) {
  if (!password?.trim()) throw new Error("Enter your staff password to authorize this action.");
  const result = await apiRequest("/admin/auth/authorize-action", {
    method: "POST",
    body: JSON.stringify({ action, password }),
  });
  return result.authorizationToken;
}


const POS_POWER_OPTIONS=Array.from({length:161},(_,i)=>{const n=(i-80)/4;return n>0?"+"+n.toFixed(2):n.toFixed(2);});
const POS_CYL_OPTIONS=Array.from({length:25},(_,i)=>(-i/4).toFixed(2));
const POS_ADD_OPTIONS=["0.00",...Array.from({length:12},(_,i)=>"+"+((i+3)/4).toFixed(2))];
const POS_EMPTY_EYE={sph:"",cyl:"",axis:"",add:""};
const POS_EMPTY_CONTACT={sph:"",cyl:"",axis:"",boxes:"1"};
const isPosPowerProduct=(item)=>{const c=String(item?.category||"").toLowerCase();return c.includes("eyeglass")||c.includes("contact lens")||c.includes("power sunglasses")||(c.includes("lens")&&!c.includes("contact lens"));};

function PosPowerDetailsModal({item,onClose,onSave}) {
 const category=String(item.category||"").toLowerCase(),contact=category.includes("contact lens"),lensOnlyProduct=category.includes("lens")&&!contact,powerSunglasses=category.includes("power sunglasses"),old=item.prescription||{};
 const [powerType,setPowerType]=useState(item.prescriptionType||(contact?"Contact Lens":"Single Vision"));
 const [step,setStep]=useState(1);
 const [coatings,setCoatings]=useState(Array.isArray(item.coatings)?item.coatings:[]);
 const [lensDetails,setLensDetails]=useState({brand:item.lensDetails?.brand||"",material:item.lensDetails?.material||"",index:item.lensDetails?.index||""});
 const framePrice=Number(item.framePrice ?? item.unitPrice ?? 0);
 const coatingTotal=coatings.reduce((sum,row)=>sum+(Number(row.price)||0),0);
 const addCoating=()=>setCoatings(rows=>[...rows,{type:"",brand:"",material:"",index:"",price:""}]);
 const updateCoating=(index,field,value)=>setCoatings(rows=>rows.map((row,i)=>i===index?{...row,[field]:value}:row));
 const removeCoating=index=>setCoatings(rows=>rows.filter((_,i)=>i!==index));
 const commit=details=>onSave({...details,saleType:lensOnlyProduct?"LENS_ONLY":contact?"CONTACT_LENS":details.prescriptionType==="Frame Only"?"FRAME_ONLY":"FRAME_AND_LENS",lensDetails:lensOnlyProduct?lensDetails:null,coatings,framePrice,unitPrice:framePrice+coatingTotal});
 const [mode,setMode]=useState(old.mode==="image"?"image":"manual"),[same,setSame]=useState(Boolean(old.sameForBothEyes));
 const [cylinder,setCylinder]=useState(old.hasCylinder!==false);
 const [manual,setManual]=useState({right:{...POS_EMPTY_EYE,...(old.right||{})},left:{...POS_EMPTY_EYE,...(old.left||{})}});
 const [eyes,setEyes]=useState({right:old.mode==="contact"?Boolean(old.right):true,left:old.mode==="contact"?Boolean(old.left):true});
 const [sameContact,setSameContact]=useState(Boolean(old.sameForBothEyes));
 const [contactCylinder,setContactCylinder]=useState(old.hasCylinder!==false);
 const [contactRx,setContactRx]=useState({right:{...POS_EMPTY_CONTACT,...(old.right||{}),boxes:String(old.right?.boxes||1)},left:{...POS_EMPTY_CONTACT,...(old.left||{}),boxes:String(old.left?.boxes||1)}});
 const [asset,setAsset]=useState(old.mode==="image"?old:null),[fileName,setFileName]=useState(old.imageName||"");
 const [consent,setConsent]=useState(Boolean(item.prescription)),[uploading,setUploading]=useState(false),[error,setError]=useState("");
 const addition=powerType==="Progressive"||powerType==="Bifocal";
 const units=["right","left"].filter(e=>eyes[e]).reduce((n,e)=>n+(Number(contactRx[e].boxes)||0),0);
 const updateManual=(eye,field,value)=>setManual(cur=>{const row={...cur[eye],[field]:value},next={...cur,[eye]:row};if(same&&eye==="right")next.left={...row};return next;});
 const updateContact=(eye,field,value)=>setContactRx(cur=>{const row={...cur[eye],[field]:value},next={...cur,[eye]:row};if(sameContact&&eye==="right"&&field!=="boxes")next.left={...next.left,[field]:value};return next;});
 const upload=async(event)=>{const file=event.target.files?.[0];event.target.value="";if(!file)return;
  if(!["image/jpeg","image/png","image/webp","application/pdf"].includes(file.type)){setError("Only JPG, PNG, WEBP or PDF files are allowed.");return;}
  if(file.size>5*1024*1024){setError("The prescription file must be smaller than 5 MB.");return;}
  setUploading(true);setError("");try{const fd=new FormData();fd.append("file",file);const token=sessionStorage.getItem("adminToken");
   const res=await fetch(API_BASE+"/prescriptions/upload",{method:"POST",headers:token?{Authorization:"Bearer "+token}:{},body:fd});
   const raw=await res.text();let data=null;try{data=raw?JSON.parse(raw):null;}catch{}
   if(!res.ok||!data?.publicId||!data?.signature)throw new Error(data?.message||"Prescription upload failed.");
   setAsset(data);setFileName(data.imageName||file.name);
  }catch(e){setError(e.message||"Unable to upload prescription.");}finally{setUploading(false);}};
 const saveFrameOnly=()=>{setError("");if(powerSunglasses||lensOnlyProduct){setError("This product requires lens details and cannot be sold as Frame Only.");return;}if(coatings.some(row=>!String(row.type||"").trim()||!String(row.brand||"").trim()||row.price===""||!Number.isFinite(Number(row.price))||Number(row.price)<0)){setError("Complete each coating type, lens brand and valid price, or remove the empty row.");return;}commit({prescriptionType:"Frame Only",lensKind:"eyeglasses",prescription:null,prescriptionFileName:null,quantity:item.quantity});};
 const save=()=>{setError("");if(contact){const chosen=["right","left"].filter(e=>eyes[e]);if(!chosen.length){setError("Select at least one eye.");return;}
  for(const eye of chosen){const row=contactRx[eye];if(!row.sph){setError("Select SPH for the "+eye+" eye.");return;}
   if(contactCylinder&&(Boolean(row.cyl)!==Boolean(row.axis)||(row.axis&&(!/^\d+$/.test(String(row.axis))||Number(row.axis)>180)))){setError("Select both CYL and a valid Axis (0–180), or leave both empty for the "+eye+" eye.");return;}
   if(!row.boxes||Number(row.boxes)<1){setError("Select boxes for the "+eye+" eye.");return;}}
  if(units>Number(item.availableQuantity||0)){setError("Selected boxes exceed available stock.");return;}
  const clean=e=>eyes[e]?{sph:contactRx[e].sph,cyl:contactCylinder?contactRx[e].cyl:"",axis:contactCylinder?contactRx[e].axis:"",boxes:Number(contactRx[e].boxes)}:null;
  commit({prescriptionType:"Contact Lens",lensKind:"contact",prescription:{mode:"contact",sameForBothEyes:sameContact,hasCylinder:contactCylinder,right:clean("right"),left:clean("left")},prescriptionFileName:null,quantity:units});return;}
  if(powerType==="Frame Only"){commit({prescriptionType:"Frame Only",lensKind:"eyeglasses",prescription:null,prescriptionFileName:null,quantity:item.quantity});return;}
  if(mode==="image"){if(!asset?.publicId){setError("Upload the prescription image or PDF first.");return;}if(!consent){setError("Confirm the prescription belongs to this customer.");return;}
   commit({prescriptionType:powerType,lensKind:"eyeglasses",prescription:{mode:"image",confirmedByCashier:true,...asset},prescriptionFileName:fileName||"Prescription upload",quantity:item.quantity});return;}
  for(const eye of (same?["right"]:["right","left"])){const row=manual[eye];if(!row.sph){setError("Select SPH for the "+eye+" eye.");return;}
   if(cylinder&&(!row.cyl||!/^\d+$/.test(String(row.axis))||Number(row.axis)>180)){setError("Select CYL and a valid Axis for the "+eye+" eye.");return;}
   if(addition&&!row.add){setError("Select ADD for the "+eye+" eye.");return;}}
  if(!consent){setError("Confirm the prescription details are correct.");return;}
  const clean=row=>({sph:row.sph,cyl:cylinder?row.cyl:"",axis:cylinder?String(row.axis):"",add:addition?row.add:""});
  commit({prescriptionType:powerType,lensKind:"eyeglasses",prescription:{mode:"manual",sameForBothEyes:same,hasCylinder:cylinder,needsAddition:addition,confirmedByCashier:true,right:clean(manual.right),left:clean(same?manual.right:manual.left)},prescriptionFileName:null,quantity:item.quantity});
 };
 return createPortal(<div className="pos-modal-backdrop pos-power-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!uploading)onClose();}}>
  <section className="pos-power-modal" role="dialog" aria-modal="true" aria-labelledby="pos-power-title">
   <div className="pos-modal-toolbar"><div><span className="pos-eyebrow">CUSTOMER PRESCRIPTION</span><h2 id="pos-power-title">Power details</h2><p>{item.productName} · {item.variantName||item.sku}</p></div><button type="button" className="pos-icon-button" onClick={onClose} disabled={uploading} aria-label="Close power details"><X/></button></div>
   {!contact && <div className="pos-power-steps"><span className={step===1?"active":""}>1. Power type</span><span className={step===2?"active":""}>2. Coatings</span><span className={step===3?"active":""}>3. Prescription & confirm</span></div>}
   {!contact && step===1 && <div className="pos-power-step-panel">
    <label className="pos-power-type">Power type<select value={powerType} onChange={e=>setPowerType(e.target.value)}>{!powerSunglasses&&!lensOnlyProduct&&<option>Frame Only</option>}<option>Single Vision</option><option>Progressive</option><option>Bifocal</option></select></label>
    <p className="pos-power-help">{lensOnlyProduct?"Configure the prescription for the lens product. No frame will be added or charged.":"Choose the lens / power category for this frame."}</p>
   </div>}
   {!contact && step===2 && <div className="pos-power-step-panel">
    <div className="pos-power-section-heading"><div><span className="pos-power-section-kicker">LENS CONFIGURATION</span><h3>{lensOnlyProduct?"Lens details & coatings":"Coatings & lens options"}</h3><p>{lensOnlyProduct?"The selected lens product price is the lens price. Add brand, material and any coatings.":"Add each coating separately. Each price is added to the frame price."}</p></div><span className="pos-power-count">{coatings.length} added</span></div>
    {lensOnlyProduct&&<div className="pos-coating-row pos-lens-details-fields"><label>Lens brand<input value={lensDetails.brand} maxLength={100} placeholder="e.g. Essilor" onChange={e=>setLensDetails(cur=>({...cur,brand:e.target.value}))}/></label><label>Lens material<input value={lensDetails.material} maxLength={100} placeholder="e.g. Polycarbonate" onChange={e=>setLensDetails(cur=>({...cur,material:e.target.value}))}/></label><label>Index (optional)<input value={lensDetails.index} maxLength={30} placeholder="e.g. 1.56" onChange={e=>setLensDetails(cur=>({...cur,index:e.target.value}))}/></label></div>}
    {coatings.length===0&&<div className="pos-coating-empty"><strong>No coatings added yet</strong><span>{lensOnlyProduct?"Continue with the lens product price only, or add one or more coatings.":"Continue with the frame price only, or add one or more lens coatings."}</span></div>}
    {coatings.map((row,index)=><div className="pos-coating-row" key={index}>
      <label>Coating type<input value={row.type} maxLength={100} placeholder="e.g. Anti-reflective" onChange={e=>updateCoating(index,"type",e.target.value)}/></label>
      <label>Lens brand<input value={row.brand} maxLength={100} placeholder="e.g. Crizal" onChange={e=>updateCoating(index,"brand",e.target.value)}/></label>
      <label>Coating material (optional)<input value={row.material || ""} maxLength={100} placeholder="e.g. Hydrophobic" onChange={e=>updateCoating(index,"material",e.target.value)}/></label>
      <label>Index (optional)<input value={row.index || ""} maxLength={30} placeholder="e.g. 1.56" onChange={e=>updateCoating(index,"index",e.target.value)}/></label>
      <label>Price (₹)<input type="number" min="0" step="0.01" value={row.price} placeholder="0.00" onChange={e=>updateCoating(index,"price",e.target.value)}/></label>
      <button type="button" className="pos-icon-button" onClick={()=>removeCoating(index)} aria-label="Remove coating"><X size={16}/></button>
    </div>)}
    <button type="button" className="pos-button secondary compact" onClick={addCoating}><Plus size={15}/> Add another coating</button>
    <div className="pos-power-price-breakdown"><div><span>{lensOnlyProduct?"Lens product price":"Frame price"}</span><strong>{money(framePrice)}</strong></div><div><span>Coatings</span><strong>{money(coatingTotal)}</strong></div><div className="grand"><span>{lensOnlyProduct?"Lens total":"Item total"}</span><strong>{money(framePrice+coatingTotal)}</strong></div></div>
   </div>}
   {(contact || step===3) && (contact?<><p className="pos-power-help">Enter contact lens power and boxes separately for each eye. Total boxes becomes sale quantity.</p>
    <div className="pos-power-options">
      <label><input type="checkbox" checked={sameContact} onChange={ev=>{setSameContact(ev.target.checked);if(ev.target.checked)setContactRx(cur=>({...cur,left:{...cur.left,sph:cur.right.sph,cyl:cur.right.cyl,axis:cur.right.axis}}));}}/> Same power for both eyes</label>
      <label><input type="checkbox" checked={contactCylinder} onChange={ev=>setContactCylinder(ev.target.checked)}/> Include CYL and Axis</label>
     </div>
    <div className="pos-contact-eye-toggles">{["right","left"].map(e=><label key={e}><input type="checkbox" checked={eyes[e]} onChange={ev=>setEyes(cur=>({...cur,[e]:ev.target.checked}))}/>{e==="right"?"RIGHT EYE":"LEFT EYE"}</label>)}</div>
    <div className="pos-power-eye-grid">{["right","left"].filter(e=>eyes[e]).map(e=><div className="pos-power-eye-card" key={e}><h3>{e==="right"?"Right eye":"Left eye"}</h3>
     <label>SPH<select value={contactRx[e].sph} disabled={e==="left"&&sameContact} onChange={ev=>updateContact(e,"sph",ev.target.value)}><option value="">Select SPH</option>{POS_POWER_OPTIONS.map(v=><option key={v}>{v}</option>)}</select></label>
     {contactCylinder&&<><label>CYL<select value={contactRx[e].cyl} disabled={e==="left"&&sameContact} onChange={ev=>updateContact(e,"cyl",ev.target.value)}><option value="">No CYL</option>{POS_CYL_OPTIONS.map(v=><option key={v}>{v}</option>)}</select></label>
     <label>Axis (0–180)<input type="number" min="0" max="180" value={contactRx[e].axis} disabled={e==="left"&&sameContact} onChange={ev=>updateContact(e,"axis",ev.target.value)}/></label></>}
     <label>Number of boxes<select value={contactRx[e].boxes} onChange={ev=>updateContact(e,"boxes",ev.target.value)}>{[1,2,3,4,5,6].map(v=><option key={v}>{v}</option>)}</select></label>
    </div>)}</div><div className="pos-power-total">Total boxes <strong>{units}</strong><span>Available: {item.availableQuantity}</span></div>
   </>:<>
    {powerType!=="Frame Only"&&<>
     <div className="pos-power-mode"><button type="button" className={mode==="manual"?"active":""} onClick={()=>setMode("manual")}>Enter manually</button><button type="button" className={mode==="image"?"active":""} onClick={()=>setMode("image")}>Upload prescription</button></div>
     {mode==="manual"?<>
      <div className="pos-power-options"><label><input type="checkbox" checked={same} onChange={e=>{setSame(e.target.checked);if(e.target.checked)setManual(cur=>({...cur,left:{...cur.right}}));}}/> Same power for both eyes</label><label><input type="checkbox" checked={cylinder} onChange={e=>setCylinder(e.target.checked)}/> Include CYL and Axis</label></div>
      <div className="pos-power-eye-grid">{["right","left"].map(e=><div className="pos-power-eye-card" key={e}><h3>{e==="right"?"Right eye":"Left eye"}</h3>
       <label>SPH<select value={manual[e].sph} disabled={e==="left"&&same} onChange={ev=>updateManual(e,"sph",ev.target.value)}><option value="">Select SPH</option>{POS_POWER_OPTIONS.map(v=><option key={v}>{v}</option>)}</select></label>
       {cylinder&&<><label>CYL<select value={manual[e].cyl} disabled={e==="left"&&same} onChange={ev=>updateManual(e,"cyl",ev.target.value)}><option value="">Select CYL</option>{POS_CYL_OPTIONS.map(v=><option key={v}>{v}</option>)}</select></label>
       <label>Axis (0–180)<input type="number" min="0" max="180" value={manual[e].axis} disabled={e==="left"&&same} onChange={ev=>updateManual(e,"axis",ev.target.value)}/></label></>}
       {addition&&<label>ADD<select value={manual[e].add} disabled={e==="left"&&same} onChange={ev=>updateManual(e,"add",ev.target.value)}><option value="">Select ADD</option>{POS_ADD_OPTIONS.map(v=><option key={v}>{v}</option>)}</select></label>}
      </div>)}</div>
     </>:<label className="pos-power-upload"><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={upload} disabled={uploading}/><strong>{uploading?"Uploading…":fileName||"Choose prescription image or PDF"}</strong><small>JPG, PNG, WEBP or PDF · up to 5 MB</small></label>}
     <label className="pos-power-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I confirm these prescription details are correct.</label>
    </>}
   </>)}
   {error&&<p className="pos-return-error" role="alert">{error}</p>}
   <div className="pos-modal-actions"><button type="button" className="pos-button secondary" onClick={step===1?onClose:()=>setStep(value=>value-1)} disabled={uploading}>{step===1?"Cancel":"Back"}</button>
    {contact && <button type="button" className="pos-button primary" onClick={save} disabled={uploading}>{uploading?"Uploading…":"Save power details"}</button>}
    {!contact && step===1 && <button type="button" className="pos-button primary" onClick={()=>setStep(2)}>Next: Coatings</button>}
    {!contact && step===2 && (powerType==="Frame Only" ? <button type="button" className="pos-button primary" onClick={saveFrameOnly}>Save frame details</button> : <button type="button" className="pos-button primary" onClick={()=>{setError("");if(lensOnlyProduct&&(!lensDetails.brand.trim()||!lensDetails.material.trim())){setError("Enter the lens brand and material.");return;}if(coatings.some(row=>!row.type.trim()||!row.brand.trim()||row.price===""||!Number.isFinite(Number(row.price))||Number(row.price)<0)){setError("Complete each coating type, lens brand and valid price, or remove the empty row.");return;}setStep(3);}}>Next: Prescription</button>)}
    {!contact && step===3 && <button type="button" className="pos-button primary" onClick={save} disabled={uploading}>{uploading?"Uploading…":"Confirm power details"}</button>}
   </div>
  </section>
 </div>, document.body);
}

function PosCustomerHistoryModal({phone,data,loading,error,onClose,onUseCustomer}) {
 const [links,setLinks]=useState({}),[fileLoading,setFileLoading]=useState(""),[fileError,setFileError]=useState("");
 const posSales=data?.posSales?.content||[],onlineOrders=data?.onlineOrders?.content||[];
 const records=[...posSales.map(s=>({source:"POS",id:s.id,title:s.invoiceNumber||"POS sale #"+s.id,date:s.createdAt,amount:s.grandTotal,status:s.status,customerName:s.customerName,items:s.items||[]})),
  ...onlineOrders.map(o=>({source:"Online",id:o.id,title:"Online order #"+o.id,date:o.orderDate,amount:o.totalAmount,status:o.orderStatus,customerName:o.customerName,items:o.items||[]}))].sort((a,b)=>new Date(b.date||0)-new Date(a.date||0));
 const customerName=records.find(r=>r.customerName)?.customerName||"";
 const openFile=async(record,item)=>{const key=record.source+"-"+record.id+"-"+item.id;if(links[key])return;setFileLoading(key);setFileError("");
  try{const path=record.source==="POS"?"/admin/pos/sales/"+record.id+"/items/"+item.id+"/prescription":"/admin/orders/"+record.id+"/items/"+item.id+"/prescription";
   const result=await apiRequest(path);if(!result?.url)throw new Error("Prescription file unavailable.");setLinks(cur=>({...cur,[key]:result.url}));
  }catch(e){setFileError(e.message||"Unable to open prescription.");}finally{setFileLoading("");}};
 const eyeText=(rx,eye)=>{const row=rx?.[eye];if(!row)return null;const values=["SPH "+(row.sph||"—")];if(row.cyl)values.push("CYL "+row.cyl);if(row.axis!==""&&row.axis!=null)values.push("Axis "+row.axis);if(row.add)values.push("ADD "+row.add);if(row.boxes!=null)values.push(row.boxes+" box(es)");return (eye==="right"?"Right: ":"Left: ")+values.join(" · ");};
 return <div className="pos-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section className="pos-customer-history-modal" role="dialog" aria-modal="true" aria-labelledby="pos-customer-history-title">
   <div className="pos-modal-toolbar"><div><span className="pos-eyebrow">CUSTOMER RECORD</span><h2 id="pos-customer-history-title">Purchase & power history</h2><p>{phone}</p></div>
    <div className="pos-history-modal-actions">{customerName&&<button type="button" className="pos-button secondary compact" onClick={()=>onUseCustomer(customerName)}>Use customer</button>}<button type="button" className="pos-icon-button" onClick={onClose} aria-label="Close customer history"><X/></button></div>
   </div>
   {loading?<div className="pos-empty-state"><RefreshCw className="pos-spin"/><span>Loading purchases and prescriptions…</span></div>:<>
    {error&&<div className="pos-alert error" role="alert"><AlertCircle size={16}/><span>{error}</span></div>}
    <div className="pos-customer-history-summary"><strong>{records.length} purchase(s) found</strong><span>{posSales.length} POS · {onlineOrders.length} online</span></div>
    {!records.length?<div className="pos-empty-state"><History/><strong>No purchase history found</strong><span>Check the mobile number or continue as a new customer.</span></div>:
     <div className="pos-customer-history-list">{records.map(record=><article className="pos-customer-history-record" key={record.source+"-"+record.id}>
      <div className="pos-customer-history-record-head"><div><span className="pos-history-source">{record.source}</span><strong>{record.title}</strong><small>{record.date?new Date(record.date).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"}):"—"} · {record.status||"—"}</small></div><strong>{money(record.amount)}</strong></div>
      {record.items.map(item=>{const rx=item.prescription,key=record.source+"-"+record.id+"-"+item.id;return <div className="pos-customer-history-item" key={item.id}>
       <div><strong>{item.productName||"Product"}</strong><small>Qty {item.quantity||1} · {item.saleType==="LENS_ONLY"?"Lens Only":item.saleType==="CONTACT_LENS"?"Contact Lens":item.saleType==="FRAME_ONLY"?"Frame Only":item.saleType==="STANDARD"?"Standard item":"Frame + Lens"}</small>{item.lensDetails&&<small>{item.lensDetails.brand||"—"} · {item.lensDetails.material||"—"}{item.lensDetails.index?" · "+item.lensDetails.index:""}</small>}</div>
       <div className="pos-customer-history-power">{rx?.mode==="image"?<><span>Uploaded prescription · {rx.imageName||"Image/PDF"}</span>
        {links[key]?<a href={links[key]} target="_blank" rel="noreferrer">Open prescription file</a>:<button type="button" className="pos-text-button" onClick={()=>openFile(record,item)} disabled={fileLoading===key}>{fileLoading===key?"Preparing file…":"View prescription file"}</button>}
       </>:rx?<>{eyeText(rx,"right")&&<span>{eyeText(rx,"right")}</span>}{eyeText(rx,"left")&&<span>{eyeText(rx,"left")}</span>}<small>{rx.mode==="contact"?"Contact lens prescription":item.prescriptionType||"Eyeglass prescription"}</small></>:<span>{item.prescriptionType||"No power details saved"}</span>}</div>
      </div>;})}
     </article>)}</div>}
    {fileError&&<p className="pos-return-error" role="alert">{fileError}</p>}
   </>}
  </section>
 </div>;
}

function PosCustomerTerminal({ initialCustomerPhone, onInitialCustomerPhoneHandled }) {
  const [directorySearch, setDirectorySearch] = useState("");
  const [customerPeriod, setCustomerPeriod] = useState("ALL");
  const [customerSort, setCustomerSort] = useState({ key: null, direction: "desc" });
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [pageInfo, setPageInfo] = useState({ number: 0, last: true, totalElements: 0 });
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerProfileOpen, setCustomerProfileOpen] = useState(false);
  const [customerProfilePhone, setCustomerProfilePhone] = useState("");
  const [history, setHistory] = useState({ online: [], offline: [] });
  const [historyTab, setHistoryTab] = useState("offline");
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyPageLoading, setHistoryPageLoading] = useState("");
  const historyRequestRef = useRef(0);
  const [historyPages, setHistoryPages] = useState({
    online: { number: 0, totalPages: 0, totalElements: 0, last: true },
    offline: { number: 0, totalPages: 0, totalElements: 0, last: true },
  });
  const [historyError, setHistoryError] = useState("");
  const [prescriptionLoading, setPrescriptionLoading] = useState("");
  const [prescriptionError, setPrescriptionError] = useState("");
  const initialLookupRef = useRef("");

  const loadCustomers = async (page = 0, append = false, period = customerPeriod) => {
    if (!append) setCustomerSort({ key: null, direction: "desc" });
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest("/admin/pos/customers?page=" + page + "&size=100&period=" + encodeURIComponent(period));
      const rows = Array.isArray(data?.content) ? data.content : [];
      setCustomers((previous) => append
        ? [...previous, ...rows.filter((row) => !previous.some((existing) => existing.id === row.id))]
        : rows);
      setPageInfo({
        number: Number(data?.number || 0),
        last: Boolean(data?.last ?? true),
        totalElements: Number(data?.totalElements || rows.length),
      });
    } catch (requestError) {
      setError(requestError.message || "Unable to load customer directory.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadCustomers(); }, []);

  const loadCustomerHistoryPage = async (customer, channel, page, requestId) => {
    const phone = encodeURIComponent(customer.phone || customer.customerKey || "");
    const endpoint = channel === "online" ? "/admin/pos/customers/online-history" : "/admin/pos/customers/history";
    const result = await apiRequest(endpoint + "?phone=" + phone + "&page=" + page + "&size=50");
    if (historyRequestRef.current !== requestId) return;
    setHistory((current) => ({
      ...current,
      [channel]: Array.isArray(result?.content) ? result.content : [],
    }));
    setHistoryPages((current) => ({
      ...current,
      [channel]: {
        number: Number(result?.number || 0),
        totalPages: Number(result?.totalPages || 0),
        totalElements: Number(result?.totalElements || 0),
        last: Boolean(result?.last ?? true),
      },
    }));
  };

  const openCustomerProfile = (customer) => {
    const phone = String(customer?.phone || customer?.customerKey || "").trim();
    if (!phone) {
      setError("This customer record has no primary mobile number. Customer details cannot be loaded.");
      return;
    }
    setCustomerProfilePhone(phone);
    setCustomerProfileOpen(true);
  };

  const openCustomerDetails = async (customer) => {
    const requestId = ++historyRequestRef.current;
    setSelectedCustomer(customer);
    setCustomerProfileOpen(false);
    setHistory({ online: [], offline: [] });
    setHistoryPageLoading("");
    setHistoryPages({
      online: { number: 0, totalPages: 0, totalElements: 0, last: true },
      offline: { number: 0, totalPages: 0, totalElements: 0, last: true },
    });
    setHistoryTab("offline");
    setHistoryError("");
    setPrescriptionError("");
    setHistoryLoading(true);
    try {
      await Promise.all([
        loadCustomerHistoryPage(customer, "online", 0, requestId),
        loadCustomerHistoryPage(customer, "offline", 0, requestId),
      ]);
    } catch (requestError) {
      if (historyRequestRef.current === requestId) {
        setHistoryError(requestError.message || "Unable to load this customer's purchase history.");
      }
    } finally {
      if (historyRequestRef.current === requestId) setHistoryLoading(false);
    }
  };

  const closeCustomerDetails = () => {
    historyRequestRef.current += 1;
    setSelectedCustomer(null);
    setHistoryLoading(false);
    setHistoryPageLoading("");
  };

  useEffect(() => {
    const digits = String(initialCustomerPhone || "").replace(/[^0-9]/g, "");
    if (!digits) {
      initialLookupRef.current = "";
      return;
    }
    if (initialLookupRef.current === digits) return;
    initialLookupRef.current = digits;
    let cancelled = false;

    const findCustomer = async () => {
      setError("");
      setLoading(true);
      try {
        const target = digits.slice(-10);
        let page = 0;
        let totalPages = 1;
        let match = null;
        while (page < totalPages && !match) {
          const result = await apiRequest("/admin/pos/customers?page=" + page + "&size=100&period=ALL");
          const rows = Array.isArray(result?.content) ? result.content : [];
          match = rows.find((row) => String(row.phone || "").replace(/[^0-9]/g, "").slice(-10) === target);
          totalPages = Number(result?.totalPages || 0);
          page += 1;
        }
        if (cancelled) return;
        if (match) {
          await openCustomerDetails(match);
        } else {
          setError("This phone number has purchase history, but the customer is not available in your accessible Customer Details directory.");
        }
      } catch (requestError) {
        if (!cancelled) setError(requestError.message || "Unable to open this customer's details.");
      } finally {
        if (!cancelled) {
          setLoading(false);
          onInitialCustomerPhoneHandled?.();
        }
      }
    };
    findCustomer();
    return () => { cancelled = true; };
  }, [initialCustomerPhone]);

  const changeCustomerHistoryPage = async (channel, page) => {
    if (!selectedCustomer || historyPageLoading) return;
    const requestId = historyRequestRef.current;
    setHistoryPageLoading(channel);
    setHistoryError("");
    try {
      await loadCustomerHistoryPage(selectedCustomer, channel, page, requestId);
    } catch (requestError) {
      if (historyRequestRef.current === requestId) {
        setHistoryError(requestError.message || "Unable to load this purchase-history page.");
      }
    } finally {
      if (historyRequestRef.current === requestId) setHistoryPageLoading("");
    }
  };

  const term = directorySearch.trim().toLowerCase();
  const visibleCustomers = customers.filter((customer) =>
    !term || [customer.customerId, customer.customerName, customer.phone, customer.email]
      .some((value) => String(value || "").toLowerCase().includes(term))
  ).sort((a, b) => {
    const { key, direction } = customerSort;
    // The API already returns customers by most recent purchase; preserve that order
    // until the user explicitly chooses a column sort.
    if (!key) return 0;
    const numericKeys = new Set(["onlineOrders", "inStoreSales", "totalSpent", "pendingBalance"]);
    let comparison;
    if (numericKeys.has(key)) {
      comparison = Number(a?.[key] || 0) - Number(b?.[key] || 0);
    } else {
      const left = key === "channel" ? String(a?.[key] || "").toUpperCase() : String(a?.[key] || "");
      const right = key === "channel" ? String(b?.[key] || "").toUpperCase() : String(b?.[key] || "");
      comparison = left.localeCompare(right, "en", { numeric: true, sensitivity: "base" });
    }
    return comparison * (direction === "asc" ? 1 : -1);
  });
  const toggleCustomerSort = (key) => setCustomerSort((current) => ({
    key,
    direction: current.key === key && current.direction === "asc" ? "desc" : "asc",
  }));
  const customerSortHeader = (label, key) => (
    <th aria-sort={customerSort.key === key ? (customerSort.direction === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="pos-customer-sort-button" onClick={() => toggleCustomerSort(key)}
        aria-label={`Sort by ${label} ${customerSort.key === key && customerSort.direction === "asc" ? "descending" : "ascending"}`}>
        {label}<ArrowUpDown size={13} /><span className="pos-customer-sort-direction">{customerSort.key === key ? (customerSort.direction === "asc" ? "↑" : "↓") : ""}</span>
      </button>
    </th>
  );

  const formatDate = (value) => value
    ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
    : "—";
  const formatPower = (eye) => {
    if (!eye || typeof eye !== "object") return "Not recorded";
    const fields = [["SPH", "sph"], ["CYL", "cyl"], ["AXIS", "axis"], ["ADD", "add"], ["Boxes", "boxes"]];
    const values = fields.filter(([, key]) => eye[key] !== undefined && eye[key] !== null && eye[key] !== "")
      .map(([label, key]) => label + ": " + eye[key]);
    return values.length ? values.join(" · ") : "Not recorded";
  };
  const renderPrescription = (item, channel, purchase) => {
    const prescription = item?.prescription;
    if (!prescription) return <span className="pos-customer-muted">No prescription saved for this item</span>;
    if (prescription.mode === "image") {
      const canOpenFile = purchase?.id && item?.id;
      return <div className="pos-customer-prescription-file">
        <span>{prescription.imageName || "Uploaded prescription"}</span>
        {canOpenFile && <button type="button" className="pos-button secondary compact"
          disabled={prescriptionLoading === channel + ":" + String(purchase.id) + ":" + String(item.id)}
          onClick={async () => {
            const key = channel + ":" + String(purchase.id) + ":" + String(item.id);
            setPrescriptionLoading(key); setPrescriptionError("");
            try {
              const endpoint = channel === "online"
                ? "/admin/orders/" + purchase.id + "/items/" + item.id + "/prescription"
                : "/admin/pos/sales/" + purchase.id + "/items/" + item.id + "/prescription";
              const result = await apiRequest(endpoint);
              if (result?.url) window.open(result.url, "_blank", "noopener,noreferrer");
              else throw new Error("The prescription file link was not returned.");
            } catch (err) { setPrescriptionError(err.message || "Unable to open prescription file."); }
            finally { setPrescriptionLoading(""); }
          }}>{prescriptionLoading === channel + ":" + String(purchase.id) + ":" + String(item.id) ? "Preparing…" : "View file"}</button>}
      </div>;
    }
    return <div className="pos-customer-power-grid">
      <div><strong>Right eye (OD)</strong><span>{formatPower(prescription.right)}</span></div>
      <div><strong>Left eye (OS)</strong><span>{formatPower(prescription.left)}</span></div>
    </div>;
  };
  const renderPurchase = (purchase, channel) => {
    const isOnline = channel === "online";
    const reference = isOnline ? "Online order #" + purchase.id : (purchase.invoiceNumber || "POS sale #" + purchase.id);
    const date = isOnline ? purchase.orderDate : purchase.createdAt;
    const total = isOnline ? purchase.totalAmount : purchase.grandTotal;
    const status = isOnline
      ? [purchase.orderStatus, purchase.paymentStatus].filter(Boolean).join(" · ")
      : purchase.status;
    return <article className="pos-customer-purchase" key={channel + "-" + purchase.id}>
      <div className="pos-customer-purchase-heading">
        <div><strong>{reference}</strong><small>{formatDate(date)}</small></div>
        <div className="pos-customer-purchase-total"><strong>{money(total)}</strong><small>{status || "—"}</small></div>
      </div>
      <div className="pos-customer-purchase-items">
        {(purchase.items || []).length ? purchase.items.map((item, index) => (
          <div className="pos-customer-purchase-item" key={item.id || index}>
            <div className="pos-customer-purchase-product">
              <strong>{item.productName || "Product"}</strong>
              <small>Qty {item.quantity || 1} · {item.saleType === "LENS_ONLY" ? "Lens Only" : item.saleType === "CONTACT_LENS" ? "Contact Lens" : item.saleType === "FRAME_ONLY" ? "Frame Only" : item.saleType === "STANDARD" ? "Standard item" : "Frame + Lens"}{item.lensType ? " · " + item.lensType : ""}{item.prescriptionType ? " · " + item.prescriptionType : ""}</small>{item.lensDetails && <small>{item.lensDetails.brand || "—"} · {item.lensDetails.material || "—"}{item.lensDetails.index ? " · " + item.lensDetails.index : ""}</small>}
            </div>
            <div className="pos-customer-prescription">
              <span className="pos-customer-prescription-label">OPTICAL POWER / PRESCRIPTION</span>
              {renderPrescription(item, channel, purchase)}
            </div>
          </div>
        )) : <p className="pos-customer-muted">No item details were returned for this purchase.</p>}
      </div>
    </article>;
  };

  return (
    <section className="pos-customer-terminal">
      <div className="pos-panel-heading">
        <div>
          <span className="pos-eyebrow">CUSTOMER MANAGEMENT</span>
          <h2>Customer Details Terminal</h2>
          <p>Combined directory of customers from online orders and completed in-store POS sales.</p>
        </div>
        <button type="button" className="pos-button secondary compact" onClick={() => loadCustomers(0, false)} disabled={loading}>
          <RefreshCw size={15} className={loading ? "pos-spin" : ""} /> Refresh
        </button>
      </div>
      <div className="pos-customer-directory">
        <div className="pos-panel-heading">
          <div><h3>All customers</h3><p>{customers.length} loaded of {pageInfo.totalElements} · Online and in-store</p></div>
          <div className="pos-customer-directory-filters">
            <select aria-label="Filter customers by purchase period" value={customerPeriod}
              onChange={(event) => {
                const nextPeriod = event.target.value;
                setCustomerPeriod(nextPeriod);
                loadCustomers(0, false, nextPeriod);
              }}>
              <option value="ALL">All Time</option>
              <option value="WEEK">Last Week (7 Days)</option>
              <option value="MONTH">Last 1 Month</option>
              <option value="6MONTHS">Last 6 Months</option>
              <option value="YEAR">Last 1 Year</option>
            </select>
            <input aria-label="Filter customer directory" type="search" placeholder="Filter name, phone or email"
              value={directorySearch} onChange={(event) => setDirectorySearch(event.target.value)} />
          </div>
        </div>
        {loading && customers.length === 0 ? (
          <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Loading customers…</span></div>
        ) : error ? (
          <div className="pos-alert error" role="alert"><AlertCircle size={16} /><span>{error}</span>
            <button type="button" className="pos-button secondary compact" onClick={() => loadCustomers(0, false)}>Retry</button></div>
        ) : visibleCustomers.length === 0 ? (
          <div className="pos-empty-state"><UserRound /><strong>No matching customers</strong><span>Customers with a valid mobile number appear here after an online order or completed POS sale.</span></div>
        ) : (
          <div className="pos-history-table-wrap">
            <table className="pos-history-table pos-customer-directory-table">
              <thead><tr>{customerSortHeader("Customer ID", "customerId")}{customerSortHeader("Customer", "customerName")}{customerSortHeader("Phone", "phone")}{customerSortHeader("Purchase mode", "channel")}{customerSortHeader("Online orders", "onlineOrders")}{customerSortHeader("POS sales", "inStoreSales")}{customerSortHeader("Total spent", "totalSpent")}{customerSortHeader("Pending balance", "pendingBalance")}{customerSortHeader("Wallet balance", "walletBalance")}<th>Action</th></tr></thead>
              <tbody>{visibleCustomers.map((customer) => {
                const mode = String(customer.channel || "").toUpperCase();
                const label = mode === "BOTH" ? "Both" : mode === "ONLINE" ? "Online" : "Offline";
                return <tr key={customer.id || customer.customerKey}>
                  <td><strong className="pos-customer-id">{customer.customerId || "—"}</strong></td>
                  <td><strong>{customer.customerName || "Customer"}</strong><small>{customer.email || "No email"}</small></td>
                  <td>{customer.phone || "—"}</td>
                  <td><span className={"pos-customer-mode " + label.toLowerCase()}>{label}</span></td>
                  <td>{Number(customer.onlineOrders || 0)}</td>
                  <td>{Number(customer.inStoreSales || 0)}</td>
                  <td><strong>{money(customer.totalSpent)}</strong></td>
                  <td><strong className={Number(customer.pendingBalance || 0) > 0 ? "pos-customer-balance-due" : ""}>{money(customer.pendingBalance || 0)}</strong></td>
                  <td><strong>{money(customer.walletBalance || 0)}</strong></td>
                  <td><button type="button" className="pos-button secondary compact"
                    onClick={() => openCustomerDetails(customer)}>View details</button></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        )}
        {!pageInfo.last && (
          <div className="pos-pagination">
            <span>{customers.length} of {pageInfo.totalElements} customers</span>
            <button type="button" className="pos-button secondary compact" onClick={() => loadCustomers(pageInfo.number + 1, true)} disabled={loading}>
              {loading ? "Loading…" : "Load more customers"}
            </button>
          </div>
        )}
      </div>
      {selectedCustomer && createPortal((
        <div className="pos-modal-backdrop pos-customer-details-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeCustomerDetails();
        }}>
          <section className="pos-procurement-modal pos-customer-details-modal" role="dialog" aria-modal="true" aria-labelledby="pos-customer-history-title">
            <div className="pos-modal-toolbar">
              <div><span className="pos-eyebrow">CUSTOMER PURCHASE RECORD</span>
                <div className="pos-customer-details-title-row">
                  <h2 id="pos-customer-history-title">{selectedCustomer.customerName || "Customer"}</h2>
                  <button type="button" className="pos-button secondary compact pos-customer-personal-details-top" onClick={() => openCustomerProfile(selectedCustomer)}>Personal Details</button>
                </div>
                <p>{selectedCustomer.phone || "No phone"} · {selectedCustomer.email || "No email"}</p></div>
              <button type="button" className="pos-icon-button" onClick={closeCustomerDetails} aria-label="Close customer details"><X /></button>
            </div>
            <div className="pos-customer-history-summary">
              <div><span>Customer ID</span><strong className="pos-customer-id">{selectedCustomer.customerId || "—"}</strong></div>
              <div><span>Purchase mode</span><strong>{String(selectedCustomer.channel || "").toUpperCase() === "BOTH" ? "Online + Offline" : String(selectedCustomer.channel || "").toUpperCase() === "ONLINE" ? "Online" : "Offline"}</strong></div>
              <div><span>Online orders</span><strong>{selectedCustomer.onlineOrders || 0}</strong></div>
              <div><span>POS sales</span><strong>{selectedCustomer.inStoreSales || 0}</strong></div>
              <div><span>Combined spend</span><strong>{money(selectedCustomer.totalSpent)}</strong></div>
              <div><span>Pending balance</span><strong className={Number(selectedCustomer.pendingBalance || 0) > 0 ? "pos-customer-balance-due" : ""}>{money(selectedCustomer.pendingBalance || 0)}</strong></div>
              <div><span>Wallet balance</span><strong>{money(selectedCustomer.walletBalance || 0)}</strong></div>
            </div>
            {historyError && <div className="pos-alert error" role="alert"><AlertCircle size={16} /><span>{historyError}</span><button type="button" className="pos-icon-button" onClick={() => openCustomerDetails(selectedCustomer)} aria-label="Retry purchase history"><RefreshCw size={15} /></button></div>}
            {prescriptionError && <div className="pos-alert error" role="alert"><AlertCircle size={16} /><span>{prescriptionError}</span><button type="button" className="pos-icon-button" onClick={() => setPrescriptionError("")} aria-label="Dismiss prescription error"><X size={15} /></button></div>}
            <div className="pos-customer-history-tabs" role="tablist" aria-label="Purchase history type">
              <button type="button" role="tab" aria-selected={historyTab === "online"} className={historyTab === "online" ? "active" : ""}
                onClick={() => setHistoryTab("online")}>Online orders <span>{history.online.length}</span></button>
              <button type="button" role="tab" aria-selected={historyTab === "offline"} className={historyTab === "offline" ? "active" : ""}
                onClick={() => setHistoryTab("offline")}>In-store POS <span>{history.offline.length}</span></button>
            </div>
            <div className="pos-customer-history-content">
            
            {historyLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Loading purchase history…</span></div> : (
                <section className="pos-customer-history-section" role="tabpanel">
                  <div className="pos-customer-history-section-heading">
                    <div><h3>{historyTab === "online" ? "Online order history" : "In-store POS sale history"}</h3>
                      <p>{historyTab === "online" ? "Orders placed through the NMK customer website" : "Completed sales recorded at the shop counter"}</p></div>
                    <strong>{historyTab === "online" ? history.online.length : history.offline.length} records</strong>
                  </div>
                  {(historyTab === "online" ? history.online : history.offline).length
                    ? (historyTab === "online" ? history.online : history.offline).map((purchase) => renderPurchase(purchase, historyTab))
                    : <div className="pos-customer-history-empty"><UserRound size={22} /><strong>No {historyTab === "online" ? "online orders" : "in-store sales"} found</strong><span>This customer has no records in this channel.</span></div>}
                  {historyPages[historyTab].totalPages > 1 && (
                    <div className="pos-pagination pos-customer-history-pagination">
                      <span>Page {historyPages[historyTab].number + 1} of {historyPages[historyTab].totalPages} · {historyPages[historyTab].totalElements} records</span>
                      <div>
                        <button type="button" className="pos-button secondary compact"
                          disabled={historyPages[historyTab].number <= 0 || historyPageLoading !== ""}
                          onClick={() => changeCustomerHistoryPage(historyTab, historyPages[historyTab].number - 1)}>
                          Previous
                        </button>
                        <button type="button" className="pos-button secondary compact"
                          disabled={historyPages[historyTab].last || historyPageLoading !== ""}
                          onClick={() => changeCustomerHistoryPage(historyTab, historyPages[historyTab].number + 1)}>
                          {historyPageLoading === historyTab ? "Loading…" : "Next"}
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>
            <div className="pos-modal-actions pos-customer-details-footer"><button type="button" className="pos-button primary" onClick={closeCustomerDetails}>Done</button></div>
          </section>
        </div>
      ), document.body)}
      {customerProfileOpen && <PosCustomerDetailsModal phone={customerProfilePhone} onClose={() => setCustomerProfileOpen(false)} onSaved={() => setCustomerProfileOpen(false)} />}
    </section>
  );
}


async function captureReceiptAsPng(element) {
  if (!element?.isConnected) throw new Error("Invoice preview is not ready.");

  // Capture only after the browser has finished laying out the exact invoice
  // that the cashier sees. Do not create a second, export-only invoice layout.
  if (document.fonts?.ready) await document.fonts.ready;
  const images = Array.from(element.querySelectorAll("img"));
  await Promise.all(images.map(async (image) => {
    if (!image.complete) {
      await new Promise((resolve) => {
        image.addEventListener("load", resolve, { once: true });
        image.addEventListener("error", resolve, { once: true });
      });
    }
    if (image.decode) {
      try { await image.decode(); } catch {
        if (!image.naturalWidth) throw new Error("An invoice image could not be loaded. Reopen the invoice and try again.");
      }
    }
    if (!image.naturalWidth) {
      throw new Error("An invoice image could not be loaded. Reopen the invoice and try again.");
    }
  }));

  // Re-measure after fonts and images settle. scrollHeight captures every
  // invoice row even when the preview is shown inside a scrollable dialog.
  const rect = element.getBoundingClientRect();
  const style = window.getComputedStyle(element);
  const width = Math.ceil(rect.width);
  const height = Math.ceil(Math.max(element.scrollHeight, rect.height)
    + (parseFloat(style.borderTopWidth) || 0)
    + (parseFloat(style.borderBottomWidth) || 0));
  if (!width || !height || height > 24000) {
    throw new Error("Invoice dimensions are invalid or exceed the supported full-invoice capture height.");
  }

  // Keep the same CSS width and natural content height as the visible HTML.
  // A higher pixel density improves WhatsApp readability without changing
  // the invoice's aspect ratio or forcing it onto a 5:8 page.
  const pixelScale = Math.min(2, Math.sqrt(12000000 / (width * height)));
  const canvas = await html2canvas(element, {
    backgroundColor: "#ffffff",
    scale: Math.max(1, pixelScale),
    width,
    height,
    windowWidth: document.documentElement.clientWidth,
    windowHeight: document.documentElement.clientHeight,
    scrollX: 0,
    scrollY: 0,
    useCORS: true,
    allowTaint: false,
    imageTimeout: 15000,
    logging: false,
    removeContainer: true,
    onclone: (clonedDocument) => {
      // html2canvas clones the whole page. Remove only ancestor clipping from
      // the receipt modal; leave the invoice node and every invoice descendant
      // untouched so its original computed CSS is what gets painted.
      const clonedReceipt = clonedDocument.querySelector(".pos-receipt-print");
      for (let ancestor = clonedReceipt?.parentElement; ancestor && ancestor !== clonedDocument.body;
        ancestor = ancestor.parentElement) {
        const computed = clonedDocument.defaultView.getComputedStyle(ancestor);
        if (/(hidden|auto|scroll|clip)/.test(computed.overflow + " " + computed.overflowY + " " + computed.overflowX)) {
          ancestor.style.setProperty("overflow", "visible", "important");
          ancestor.style.setProperty("overflow-x", "visible", "important");
          ancestor.style.setProperty("overflow-y", "visible", "important");
        }
        if (ancestor.classList?.contains("pos-receipt-modal")) {
          ancestor.style.setProperty("max-height", "none", "important");
          ancestor.style.setProperty("height", "auto", "important");
        }
      }
    },
  });

  if (!canvas?.width || !canvas?.height) {
    throw new Error("Browser could not render the invoice for image capture.");
  }
  // No intermediate fixed-size canvas: preserve the rendered pixels and full
  // height exactly as html2canvas produced them.
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((value) => {
      if (value) resolve(value);
      else reject(new Error("Browser could not export the invoice image."));
    }, "image/png");
  });
  if (!blob.size || blob.size > 5 * 1024 * 1024) {
    throw new Error("The full-resolution invoice image exceeds WhatsApp's 5 MB limit. Reduce the invoice's visual density or use fewer items per sale.");
  }
  return blob;
}

function ReceiptView({ sale, onClose }) {
  const receiptElementRef = useRef(null);
  const uploadStartedForSaleRef = useRef(null);
  const [whatsAppImageState, setWhatsAppImageState] = useState("CHECKING");
  const [whatsAppImageError, setWhatsAppImageError] = useState("");
  const uploadExactReceiptImage = async () => {
    setWhatsAppImageState("CHECKING");
    setWhatsAppImageError("");
    try {
      // The backend creates an outbox row only when WhatsApp is enabled.
      // AWAITING_IMAGE is created only when the customer has recorded opt-in.
      // Check eligibility before doing expensive DOM capture or uploading bytes.
      const eligibility = await apiRequest("/admin/pos/sales/" + sale.id + "/whatsapp-status");
      const whatsappStatus = String(eligibility?.status || "NOT_QUEUED").toUpperCase();
      // A PENDING outbox row with an attached image is already dispatchable.
      // Do not capture and upload the same receipt again when it is reopened.
      if (whatsappStatus === "PENDING" && eligibility?.imageAttached === true) {
        setWhatsAppImageState("QUEUED");
        return;
      }
      if (!["AWAITING_IMAGE", "PENDING"].includes(whatsappStatus)) {
        setWhatsAppImageState("NOT_QUEUED");
        return;
      }
      setWhatsAppImageState("CAPTURING");
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const imageBlob = await captureReceiptAsPng(receiptElementRef.current);
      const form = new FormData();
      form.append("file", imageBlob, String(sale.invoiceNumber || sale.id || "nmk-invoice") + ".png");
      const result = await apiRequest("/admin/pos/sales/" + sale.id + "/whatsapp-invoice-image", { method: "POST", body: form });
      setWhatsAppImageState(result?.queued ? "QUEUED" : "NOT_QUEUED");
    } catch (error) {
      setWhatsAppImageError(error?.message || "Could not attach the POS invoice image.");
      setWhatsAppImageState("FAILED");
    }
  };
  const [receiptCustomerProfile, setReceiptCustomerProfile] = useState(null);
  const [receiptProfileLoadedForSale, setReceiptProfileLoadedForSale] = useState(null);
  useEffect(() => {
    let active = true;
    setReceiptCustomerProfile(null);
    setReceiptProfileLoadedForSale(null);
    if (!sale?.id || !sale?.customerPhone) {
      if (sale?.id) setReceiptProfileLoadedForSale(sale.id);
      return () => { active = false; };
    }
    apiRequest("/admin/pos/customers/profile?phone=" + encodeURIComponent(sale.customerPhone))
      .then((profile) => { if (active) setReceiptCustomerProfile(profile || null); })
      .catch(() => { if (active) setReceiptCustomerProfile(null); })
      .finally(() => { if (active) setReceiptProfileLoadedForSale(sale.id); });
    return () => { active = false; };
  }, [sale?.id, sale?.customerPhone]);

  useEffect(() => {
    if (!sale?.id) {
      uploadStartedForSaleRef.current = null;
      return;
    }
    if (receiptProfileLoadedForSale !== sale.id || uploadStartedForSaleRef.current === sale.id) return;
    // Wait for customer address/remarks so the WhatsApp image matches the printed invoice.
    uploadStartedForSaleRef.current = sale.id;
    uploadExactReceiptImage();
  }, [sale?.id, receiptProfileLoadedForSale]);
  if (!sale) return null;
  const print = () => window.print();
  const closeReceipt = () => { if (!["CHECKING", "CAPTURING"].includes(whatsAppImageState)) onClose(); };
  const renderInvoicePower = (item) => {
    const prescription = item.prescription || null;
    const mode = String(prescription?.mode || "").toLowerCase();
    const coatings = Array.isArray(prescription?.coatings) ? prescription.coatings : [];
    const powerType = item.prescriptionType || (mode === "contact" ? "Contact Lens" : "");
    const lensDetails = item.lensDetails || null;
    const isOptical = Boolean(powerType || mode === "contact" || coatings.length || item.saleType === "LENS_ONLY" || lensDetails);
    if (!isOptical) return null;

    const eyeFields = mode === "contact"
      ? [["SPH", "sph"], ["CYL", "cyl"], ["AXIS", "axis"], ["Boxes", "boxes"]]
      : [["SPH", "sph"], ["CYL", "cyl"], ["AXIS", "axis"], ["ADD", "add"]];
    const eyeRows = ["right", "left"]
      .filter((side) => prescription?.[side] && typeof prescription[side] === "object")
      .map((side) => ({
        eye: side === "right" ? "Right (OD)" : "Left (OS)",
        ...Object.fromEntries(eyeFields.map(([label, key]) => [
          key,
          prescription[side][key] === undefined || prescription[side][key] === null || prescription[side][key] === ""
            ? "—" : prescription[side][key]
        ]))
      }));

    return (
      <div className="pos-receipt-power-details">
        <div className="pos-receipt-power-heading">
          <strong>{item.saleType === "LENS_ONLY" ? "Lens-only sale details" : "Power details"}</strong>
          <span>{item.saleType === "LENS_ONLY" ? "Lens Only" : powerType}</span>
        </div>
        {lensDetails && <table className="pos-receipt-detail-table"><tbody><tr><th>Lens brand</th><td>{lensDetails.brand || "—"}</td></tr><tr><th>Material</th><td>{lensDetails.material || "—"}</td></tr>{lensDetails.index && <tr><th>Index</th><td>{lensDetails.index}</td></tr>}</tbody></table>}
        {mode === "image" ? (
          <table className="pos-receipt-detail-table">
            <tbody><tr><th>Prescription</th><td>{prescription.imageName || "Uploaded prescription"}</td></tr></tbody>
          </table>
        ) : eyeRows.length > 0 ? (
          <table className="pos-receipt-detail-table">
            <thead><tr><th>Eye</th>{eyeFields.map(([label]) => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>{eyeRows.map((row) => (
              <tr key={row.eye}>
                <th>{row.eye}</th>
                {eyeFields.map(([label, key]) => <td key={key}>{row[key]}</td>)}
              </tr>
            ))}</tbody>
          </table>
        ) : mode === "none" && powerType !== "Frame Only" ? (
          <p className="pos-receipt-power-empty">Prescription details not recorded</p>
        ) : null}
      </div>
    );
  };
  const receiptItems = sale.items || [];
  const powerSections = receiptItems.map((item) => ({ item, content: renderInvoicePower(item) })).filter((entry) => entry.content);
  const customerAddress = String(sale.customerAddress || receiptCustomerProfile?.address || "").trim();
  const nextTestDue = sale.nextTestDue || receiptCustomerProfile?.nextTestDue || "Not recorded";
  const clinicalRemarks = String(sale.clinicalRemarks || receiptCustomerProfile?.additionalDescription || "").trim();
  const dispensedDetails = receiptItems.flatMap((item) => {
    const details = item.lensDetails || {};
    const coatings = Array.isArray(item.prescription?.coatings) ? item.prescription.coatings : [];
    const values = [];
    const lensType = details.type || details.lensType || item.lensType || item.prescriptionType;
    if (lensType && lensType !== "Frame Only") values.push(["Lens Type", lensType]);
    if (details.material) values.push(["Lens Material", details.material]);
    if (details.brand) values.push(["Lens Brand", details.brand]);
    if (details.index) values.push(["Refractive Index", details.index]);
    if (coatings.length) values.push(["Coating", coatings.map((coating) => [coating.type, coating.brand, coating.material, coating.index].filter(Boolean).join(" · ")).join(", ")]);
    return values;
  });
  const paidNow = (sale.payments || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  return (
    <div className="pos-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeReceipt(); }}>
      <section className="pos-receipt-modal pos-receipt-dialog" role="dialog" aria-modal="true" aria-labelledby="pos-receipt-title">
        <div className="pos-modal-toolbar"><div><span className="pos-eyebrow">SALE COMPLETED</span><h2 id="pos-receipt-title">Invoice preview</h2></div><button className="pos-icon-button" type="button" onClick={closeReceipt} disabled={["CHECKING", "CAPTURING"].includes(whatsAppImageState)} aria-label="Close receipt"><X /></button></div>
        <div className="pos-receipt-print pos-receipt-document" ref={receiptElementRef}>
          <div className="pos-invoice-main">
            <header className="pos-invoice-masthead">
              <img className="pos-receipt-logo-image" src="/nmk-invoice-logo.png" alt="NMK Opticals — Karthikeyan Vision Center" />
              <div className="pos-invoice-store">
                <h1>NMK OPTICALS</h1>
                <p className="pos-invoice-store-name">Karthikeyan Vision Center</p>
                <p>Chetpet Rd, Opp to Govt Boys School, Avalurpet, Villupuram Dt 604201, Tamil Nadu, India</p>
                <p>Email: nmkoptical@gmail.com · Phone: 7305108539</p>
                <strong>POS SALES RECEIPT</strong>
              </div>
              <div className="pos-invoice-reference">
                <div><span>POS RECEIPT REFERENCE</span><strong>{sale.invoiceNumber || "—"}</strong></div>
                <div><span>Date</span><strong>{sale.createdAt ? new Date(sale.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—"}</strong></div>
              </div>
            </header>

            <section className="pos-invoice-customer" aria-label="Customer details">
              <div><span>Customer</span><strong>{sale.customerName || "Walk-in customer"}</strong></div>
              <div><span>Customer ID</span><strong>{sale.customerId || "—"}</strong></div>
              <div><span>Phone</span><strong>{sale.customerPhone || "—"}</strong></div>
              <div><span>Cashier</span><strong>{sale.cashierUsername || "—"}</strong></div>
              <div className="pos-invoice-customer-address"><span>Address</span><strong>{customerAddress || "Not recorded"}</strong></div>
            </section>

            {powerSections.length > 0 && <section className="pos-invoice-power-section" aria-label="Power details">
              <div className="pos-invoice-section-heading"><h2>Power details</h2></div>
              {powerSections.map(({ item, content }, index) => <div className="pos-invoice-power-block" key={item.id || item.variantId || index}>{content}</div>)}
            </section>}

            <section className="pos-invoice-items" aria-label="Itemized sales">
              <table className="pos-receipt-table">
                <thead><tr><th>ITEM</th><th>CATEGORY</th><th>QTY</th><th>RATE</th><th>TOTAL</th></tr></thead>
                <tbody>{receiptItems.map((item, index) => {
                  const coatings = Array.isArray(item.prescription?.coatings) ? item.prescription.coatings : [];
                  const coatingTotal = coatings.reduce((sum, coating) => sum + (Number(coating.price) || 0), 0);
                  const frameUnitPrice = Math.max(0, Number(item.unitPrice || 0) - coatingTotal);
                  const quantity = Number(item.quantity || 0);
                  return <Fragment key={item.id || `${item.variantId}-${index}`}>
                    <tr>
                      <td><div className="pos-invoice-item-name"><strong>{item.productName}</strong><span>{item.sku || "—"}</span><em>{item.saleType === "LENS_ONLY" ? "LENS ONLY" : item.saleType === "FRAME_ONLY" ? "FRAME" : item.saleType === "CONTACT_LENS" ? "CONTACT LENS" : item.saleType === "FRAME_AND_LENS" ? "FRAME + LENS" : "ITEM"}</em></div></td>
                      <td>{item.category || "—"}</td><td>{quantity}</td><td>{money(frameUnitPrice)}</td><td>{money(frameUnitPrice * quantity)}</td>
                    </tr>
                    {coatings.map((coating, coatingIndex) => <tr className="pos-receipt-coating-row" key={`coating-${coatingIndex}`}>
                      <td><div className="pos-invoice-item-name"><strong>{coating.type || "Coating"}</strong><span>{[coating.brand && `Lens brand: ${coating.brand}`, coating.material && `Material: ${coating.material}`, coating.index && `Index: ${coating.index}`].filter(Boolean).join(" · ")}</span></div></td>
                      <td>Coating</td><td>{quantity}</td><td>{money(coating.price)}</td><td>{money(Number(coating.price || 0) * quantity)}</td>
                    </tr>)}
                  </Fragment>;
                })}</tbody>
              </table>
            </section>
          </div>

          <div className="pos-invoice-lower">
            <section className="pos-invoice-payment-total" aria-label="Payment and totals">
              <article className="pos-invoice-payment-card">
                <h2>Payment details</h2>
                {(sale.payments || []).map((payment, index) => <div className="pos-invoice-payment-row" key={index}><span>{payment.paymentMethod}</span><strong>{money(payment.amount)}</strong></div>)}
                {Number(sale.exchangeCreditApplied || 0) > 0 && <div className="pos-invoice-payment-row"><span>Exchange credit applied</span><strong>{money(sale.exchangeCreditApplied)}</strong></div>}
                {Number(sale.exchangeActualRefund || 0) > 0 && <div className="pos-invoice-payment-row"><span>Refund issued on original sale</span><strong>{money(sale.exchangeActualRefund)}</strong></div>}
                {sale.exchangeReference && <div className="pos-invoice-payment-row"><span>Exchange reference</span><strong>EX-{sale.exchangeReference}</strong></div>}
                {(sale.payments || []).filter((payment) => payment.paymentMethod === "CASH" && Number(payment.changeAmount) > 0).map((payment, index) => <div className="pos-invoice-payment-row" key={`change-${index}`}><span>Change</span><strong>{money(payment.changeAmount)}</strong></div>)}
                <div className="pos-invoice-paid"><span>Paid now</span><strong>{money(paidNow)}</strong></div>
              </article>
              <div className="pos-invoice-totals">
                <div><span>Subtotal</span><strong>{money(sale.subtotal)}</strong></div>
                <div><span>Discount</span><strong>− {money(sale.discountAmount)}</strong></div>
                {Number(sale.walletAmountRedeemed || 0) > 0 && <div><span>Wallet redeemed</span><strong>− {money(sale.walletAmountRedeemed)}</strong></div>}
                {Number(sale.walletAmountEarned || 0) > 0 && <div><span>Wallet credited</span><strong>+ {money(sale.walletAmountEarned)}</strong></div>}
                <div className="pos-invoice-grand"><span>Grand total</span><strong>{money(sale.grandTotal)}</strong></div>
                {Number(sale.balanceDue || 0) > 0 && <div className="pos-invoice-balance"><span>Balance due</span><strong>{money(sale.balanceDue)}</strong></div>}
              </div>
            </section>

            <section className="pos-invoice-bottom-details" aria-label="Dispensed details and clinical assessment">
              <article>
                <h2>DISPENSED DETAILS</h2>
                {dispensedDetails.length ? <dl>{dispensedDetails.map(([label, value], index) => <div key={index}><dt>{label}:</dt><dd>{value}</dd></div>)}</dl> : <p>No dispensing details recorded for this sale.</p>}
              </article>
              <article>
                <h2>CLINICAL ASSESSMENT</h2>
                <dl>
                  <div><dt>Next Test Due:</dt><dd>{nextTestDue}</dd></div>
                  <div className="pos-invoice-remarks"><dt>Remarks:</dt><dd>{clinicalRemarks || "No clinical remarks recorded."}</dd></div>
                </dl>
              </article>
            </section>

            <footer className="pos-invoice-footer">
              <div><strong>Thank you for shopping with NMK Opticals.</strong><span>POS-generated receipt · No GST charged</span></div>
              <ul>
                <li>* This is a system-generated digital ophthalmic prescription from Karthikeyan Vision Center.</li>
                <li>* Valid for 12 months from the date of examination. For any clinical queries or adjustments, please visit our Avalurpet clinic.</li>
              </ul>
            </footer>
          </div>
        </div>
        <div className="pos-receipt-whatsapp-status" role="status" aria-live="polite">
          {whatsAppImageState === "CHECKING" && "Checking WhatsApp settings and customer consent…"}{whatsAppImageState === "CAPTURING" && "Preparing the exact POS invoice image for WhatsApp…"}{whatsAppImageState === "QUEUED" && "Exact POS invoice image attached. WhatsApp delivery is queued."}{whatsAppImageState === "NOT_QUEUED" && "WhatsApp invoice image skipped: WhatsApp is disabled or customer opt-in is not recorded."}{whatsAppImageState === "FAILED" && <><span>{whatsAppImageError}</span><button type="button" className="pos-button secondary" onClick={uploadExactReceiptImage}>Retry image upload</button></>}
        </div>
        <div className="pos-modal-actions"><button type="button" className="pos-button secondary" onClick={closeReceipt} disabled={["CHECKING", "CAPTURING"].includes(whatsAppImageState)}>Close</button><button type="button" className="pos-button primary" onClick={print}><Printer size={17} /> Print receipt</button></div>
      </section>
    </div>
  );
}



function InventoryPanel({ locationId, setLocationId, catalog, staffRole, onRefreshCatalog, onNotice, onError, navHost, view = "inventory", inventoryReport, inventoryReportLoading, inventoryReportMoreLoading, loadInventoryReport, loadMoreInventoryReportEntries, shift, loadCurrentShift, onOpenProductEditor }) {
  const [activeInventorySection, setActiveInventorySection] = useState(view === "suppliers" ? "supplier-management" : "inventory-stock-count");
  useEffect(() => {
    setActiveInventorySection(view === "suppliers" ? "supplier-management" : "inventory-stock-count");
  }, [view]);
  useEffect(() => {
    if (view === "inventory" && !inventoryReport && !inventoryReportLoading) loadInventoryReport();
  }, [view, inventoryReport, inventoryReportLoading, loadInventoryReport]);
  const [products, setProducts] = useState([]);
  const [inventoryBalances, setInventoryBalances] = useState([]);
  const [inventoryBalancesLoading, setInventoryBalancesLoading] = useState(false);
  const [openingCostVariantId, setOpeningCostVariantId] = useState("");
  const [openingCostUnitCost, setOpeningCostUnitCost] = useState("");
  const [openingCostReason, setOpeningCostReason] = useState("Verified opening stock cost from supplier records");
  const [openingCostPassword, setOpeningCostPassword] = useState("");
  const [openingCostSaving, setOpeningCostSaving] = useState(false);
  const [reconstructingCostVariantId, setReconstructingCostVariantId] = useState(null);
  const inventoryRequestRef = useRef({ balances: 0, lowStock: 0, movements: 0, stockCount: 0 });
  const [productSearch, setProductSearch] = useState("");
  const [productSort, setProductSort] = useState({ key: "name", direction: "asc" });
  const [archivedSearch, setArchivedSearch] = useState("");
  const [archivedSort, setArchivedSort] = useState({ key: "name", direction: "asc" });
  const [inventoryReportSearch, setInventoryReportSearch] = useState("");

  // Keep report search comprehensive by loading all report pages while a search is active.
  useEffect(() => {
    if (inventoryReportSearch.trim() && inventoryReport?.itemsHasNext
      && !inventoryReportLoading && !inventoryReportMoreLoading) {
      loadMoreInventoryReportEntries();
    }
  }, [inventoryReportSearch, inventoryReport?.itemsHasNext, inventoryReport?.itemsPage,
    inventoryReportLoading, inventoryReportMoreLoading, loadMoreInventoryReportEntries]);
  const [productEditTarget, setProductEditTarget] = useState(null);
  const [productEditForm, setProductEditForm] = useState({ name: "", category: "", gender: "", description: "", price: "", active: true });
  const [productEditSaving, setProductEditSaving] = useState(false);
  const [productStatusUpdatingId, setProductStatusUpdatingId] = useState(null);
  const [removeProductTarget, setRemoveProductTarget] = useState(null);
  const [removeProductReason, setRemoveProductReason] = useState("");
  const [removeProductPassword, setRemoveProductPassword] = useState("");
  const [removeProductSaving, setRemoveProductSaving] = useState(false);
  const [archivedProducts, setArchivedProducts] = useState([]);
  const [archivedProductsLoading, setArchivedProductsLoading] = useState(false);
  const [archivedProductsLoaded, setArchivedProductsLoaded] = useState(false);
  const [archivedRestoreId, setArchivedRestoreId] = useState(null);
  const [productEditVariants, setProductEditVariants] = useState([]);
  const [productEditVariantsLoading, setProductEditVariantsLoading] = useState(false);
  const [productEditStockVariantId, setProductEditStockVariantId] = useState("");
  const [productEditVariantForm, setProductEditVariantForm] = useState({ size: "", color: "" });
  const [productEditStockDelta, setProductEditStockDelta] = useState("");
  const [productEditStockReason, setProductEditStockReason] = useState("POS inventory correction");
  const [productEditStockPassword, setProductEditStockPassword] = useState("");
  const [productEditStockSaving, setProductEditStockSaving] = useState(false);
  const [productsLoading, setProductsLoading] = useState(true);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [productSaving, setProductSaving] = useState(false);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [variantModalProduct, setVariantModalProduct] = useState(null);
  const [variantForm, setVariantForm] = useState({ size: "", color: "", barcode: "", stockQuantity: "", unitCost: "" });
  const [variantSaving, setVariantSaving] = useState(false);
  const [productForm, setProductForm] = useState({
    category: "", gender: "", description: "", price: "", imageUrl: "", active: true, specifications: {}
  });
  const [initialVariant, setInitialVariant] = useState({ size: "", color: "", stockQuantity: "", unitCost: "" });
  const [variants, setVariants] = useState([]);
  const [variantsLoading, setVariantsLoading] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [directGrnForm, setDirectGrnForm] = useState({ supplierId: "", variantId: "", receivedQuantity: "1", expectedQuantity: "1", acceptedQuantity: "1", damagedQuantity: "", missingQuantity: "", unitCost: "", reason: "Supplier delivery", batchNumber: "", serialNumber: "" });
  const [directGrnExtraItems, setDirectGrnExtraItems] = useState([]);
  const [directGrnDraft, setDirectGrnDraft] = useState(null);

  // Cancels a DRAFT goods receipt on the server. A draft never posts stock, so
  // cancelling it only changes its status; it requires the same GOODS_RECEIPT
  // authorization as confirmation.
  const cancelDirectGoodsReceiptDraft = async () => {
    if (!directGrnDraft) return;
    setDirectGrnSaving(true);
    try {
      const token = await authorizePosAction("GOODS_RECEIPT", directGrnPassword);
      await apiRequest("/admin/procurement/direct-receipts/" + directGrnDraft.id + "/cancel", {
        method: "POST", headers: { "X-Admin-Action-Authorization": token }
      });
      directGrnPendingRef.current = null; setDirectGrnPendingPayload(null);
      sessionStorage.removeItem("nmk.pos.pending-direct-grn.v1");
      setDirectGrnDraft(null);
      setDirectGrnPassword("");
      setDirectGrnExtraItems([]);
      await loadDirectGoodsReceipts();
      onNotice("Goods receipt draft cancelled. No stock was posted.");
    } catch (err) {
      onError(err.message || "Unable to cancel the goods receipt draft.");
    } finally {
      setDirectGrnSaving(false);
    }
  };
  const directGrnPendingRef = useRef(readPendingOperation("nmk.pos.pending-direct-grn.v1", payload =>
    Boolean(payload?.idempotencyKey && payload?.supplierId && payload?.locationId && Array.isArray(payload.items) && payload.items.length)));
  const [directGrnPendingPayload, setDirectGrnPendingPayload] = useState(directGrnPendingRef.current);
  const [directGrnPassword, setDirectGrnPassword] = useState("");
  const [directGrnSaving, setDirectGrnSaving] = useState(false);
  const [directGoodsReceipts, setDirectGoodsReceipts] = useState([]);
  const [directGoodsReceiptsLoading, setDirectGoodsReceiptsLoading] = useState(false);
  const [selectedDirectReceipt, setSelectedDirectReceipt] = useState(null);
  const [directReturnQuantities, setDirectReturnQuantities] = useState({});
  const [directReturnReason, setDirectReturnReason] = useState("Supplier return");
  const [directReturnPassword, setDirectReturnPassword] = useState("");
  const [directReturnSaving, setDirectReturnSaving] = useState(false);
  const directReturnPendingRef = useRef(readPendingOperation("nmk.pos.pending-direct-return.v1", payload =>
    Boolean(payload?.idempotencyKey && payload?.directGoodsReceiptId && Array.isArray(payload.items) && payload.items.length)));
  const [directReturnPendingPayload, setDirectReturnPendingPayload] = useState(directReturnPendingRef.current);
  const [directSupplierReturns, setDirectSupplierReturns] = useState([]);
  const [directSupplierReturnsLoading, setDirectSupplierReturnsLoading] = useState(false);
  const [procurementReportFrom, setProcurementReportFrom] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString().slice(0, 10);
  });
  const [procurementReportTo, setProcurementReportTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [directProcurementReport, setDirectProcurementReport] = useState(null);
  const [directProcurementReportLoading, setDirectProcurementReportLoading] = useState(false);
  const [quantity, setQuantity] = useState("1");
  const [receiptUnitCost, setReceiptUnitCost] = useState("");
  const [reason, setReason] = useState("Supplier stock receipt");
  const [receiptSaving, setReceiptSaving] = useState(false);
  const receiptPayload = useRef(readPendingOperation("nmk.pos.pending-inventory-receipt.v1", (payload) =>
    Boolean(payload?.idempotencyKey && payload.locationId && payload.variantId && payload.quantity && payload.unitCost)));
  const [receiptRetry, setReceiptRetry] = useState(Boolean(receiptPayload.current));
  const [receiptPassword, setReceiptPassword] = useState("");
  const [adjustmentDelta, setAdjustmentDelta] = useState("");
  const [adjustmentReason, setAdjustmentReason] = useState("Physical stock count correction");
  const [adjustmentSaving, setAdjustmentSaving] = useState(false);
  const adjustmentPayload = useRef(readPendingOperation("nmk.pos.pending-inventory-adjustment.v1", (payload) =>
    Boolean(payload?.idempotencyKey && payload.locationId && payload.variantId
      && Number.isInteger(payload.quantityDelta) && payload.quantityDelta !== 0)));
  const [adjustmentRetry, setAdjustmentRetry] = useState(Boolean(adjustmentPayload.current));
  const [adjustmentPassword, setAdjustmentPassword] = useState("");
  const [stockCount, setStockCount] = useState(null);
  const [stockCountLoading, setStockCountLoading] = useState(false);
  const [stockCountSaving, setStockCountSaving] = useState(false);
  const [stockCountReason, setStockCountReason] = useState("");
  const [stockCountPostPassword, setStockCountPostPassword] = useState("");
  const [stockCountCancelPassword, setStockCountCancelPassword] = useState("");
  const [stockCountDrafts, setStockCountDrafts] = useState({});
  const [reorderDrafts, setReorderDrafts] = useState({});
  const [lowStockAlerts, setLowStockAlerts] = useState([]);
  const [lowStockLoading, setLowStockLoading] = useState(false);
  const [movementRows, setMovementRows] = useState([]);
  const [movementPage, setMovementPage] = useState(0);
  const [movementPages, setMovementPages] = useState(0);
  const [movementLoading, setMovementLoading] = useState(false);
  const [movementSearch, setMovementSearch] = useState("");
  const stockCountActive = stockCount && ["COUNTING", "READY_FOR_REVIEW"].includes(stockCount.status);
  const currentStaffUsername = sessionStorage.getItem("adminUsername") || "";
  const currentStaffPreparedCount = Boolean(stockCount && currentStaffUsername && (
    [stockCount.startedByUsername, stockCount.submittedByUsername]
      .some((username) => username && username.toLowerCase() === currentStaffUsername.toLowerCase())
    || (stockCount.lines || []).some((line) => line.countedByUsername
      && line.countedByUsername.toLowerCase() === currentStaffUsername.toLowerCase())
  ));

  const [suppliers, setSuppliers] = useState([]);
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [supplierPage, setSupplierPage] = useState(0);
  const [supplierHasMore, setSupplierHasMore] = useState(false);
  const [orderPage, setOrderPage] = useState(0);
  const [orderHasMore, setOrderHasMore] = useState(false);
  const [procurementMoreLoading, setProcurementMoreLoading] = useState(false);
  const [procurementLoading, setProcurementLoading] = useState(false);
  const [procurementSaving, setProcurementSaving] = useState(false);
  const [supplierName, setSupplierName] = useState("");
  const [supplierDirectorySearch, setSupplierDirectorySearch] = useState("");
  const [supplierDirectoryTab, setSupplierDirectoryTab] = useState("registered");
  const [supplierDetailsTarget, setSupplierDetailsTarget] = useState(null);
  const [supplierDetailsHistory, setSupplierDetailsHistory] = useState([]);
  const [supplierDetailsLoading, setSupplierDetailsLoading] = useState(false);
  const [supplierDetailsError, setSupplierDetailsError] = useState("");
  const [supplierContact, setSupplierContact] = useState("");
  const [supplierPhone, setSupplierPhone] = useState("");
  const [supplierEmail, setSupplierEmail] = useState("");
  const [supplierAddress, setSupplierAddress] = useState("");
  const [supplierGstin, setSupplierGstin] = useState("");
  const [supplierPaymentTerms, setSupplierPaymentTerms] = useState("");
  const [supplierBankName, setSupplierBankName] = useState("");
  const [supplierBankAccountName, setSupplierBankAccountName] = useState("");
  const [supplierBankAccountNumber, setSupplierBankAccountNumber] = useState("");
  const [supplierBankIfsc, setSupplierBankIfsc] = useState("");
  const [supplierNotes, setSupplierNotes] = useState("");
  const [supplierEditId, setSupplierEditId] = useState(null);
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [supplierPayablesTab, setSupplierPayablesTab] = useState("bills");
  const [supplierBills, setSupplierBills] = useState([]);
  const [supplierBillFilter, setSupplierBillFilter] = useState("ALL");
  const [supplierBillSupplierFilter, setSupplierBillSupplierFilter] = useState("ALL");
  const [supplierBillItemsTarget, setSupplierBillItemsTarget] = useState(null);
  const [supplierBillItems, setSupplierBillItems] = useState([]);
  const [supplierBillItemsLoading, setSupplierBillItemsLoading] = useState(false);
  const [supplierBillsLoading, setSupplierBillsLoading] = useState(false);
  const [supplierPayablesAging, setSupplierPayablesAging] = useState(null);
  const [supplierPayablesAgingLoading, setSupplierPayablesAgingLoading] = useState(false);
  const [supplierPaymentHistoryBillId, setSupplierPaymentHistoryBillId] = useState(null);
  const [supplierPaymentHistory, setSupplierPaymentHistory] = useState([]);
  const [supplierPaymentHistoryLoading, setSupplierPaymentHistoryLoading] = useState(false);
  const [supplierCreditNoteTarget, setSupplierCreditNoteTarget] = useState(null);
  const [supplierCreditNoteForm, setSupplierCreditNoteForm] = useState({ creditNoteNumber: "", issueDate: "", amount: "", reason: "", supplierReturnId: "" });
  const [supplierCreditNotePassword, setSupplierCreditNotePassword] = useState("");
  const [supplierCreditNoteSaving, setSupplierCreditNoteSaving] = useState(false);
  const pendingSupplierCreditNoteRecord = useRef(readPendingOperation("nmk.pos.pending-supplier-credit-note.v1", (payload) =>
    Boolean(payload?.idempotencyKey && payload.billId && payload.creditNoteNumber && payload.amount)));
  const [supplierCreditNotePayload, setSupplierCreditNotePayload] = useState(pendingSupplierCreditNoteRecord.current);
  const [supplierCreditNotesBillId, setSupplierCreditNotesBillId] = useState(null);
  const [supplierCreditNotes, setSupplierCreditNotes] = useState([]);
  const [supplierCreditNotesLoading, setSupplierCreditNotesLoading] = useState(false);
  const [supplierBillForm, setSupplierBillForm] = useState(() => {
    const today = new Date();
    return { invoiceNumber: "", invoiceDate: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`, amount: "", billType: "OTHER", billTypeLabel: "", purchaseOrderId: "" };
  });
  const [supplierBillPassword, setSupplierBillPassword] = useState("");
  const [supplierBillSaving, setSupplierBillSaving] = useState(false);
  const pendingSupplierBillRecord = useRef(readPendingOperation("nmk.pos.pending-supplier-bill.v1", (payload) =>
    Boolean(payload?.idempotencyKey && payload.supplierId && payload.invoiceNumber && payload.amount)));
  const [supplierBillPayload, setSupplierBillPayload] = useState(pendingSupplierBillRecord.current);
  const [supplierPaymentTarget, setSupplierPaymentTarget] = useState(null);
  const [supplierPaymentAmount, setSupplierPaymentAmount] = useState("");
  const [supplierPaymentMethod, setSupplierPaymentMethod] = useState("BANK");
  const [supplierPaymentReference, setSupplierPaymentReference] = useState("");
  const [supplierPaymentPassword, setSupplierPaymentPassword] = useState("");
  const [supplierPaymentSaving, setSupplierPaymentSaving] = useState(false);
  const pendingSupplierPaymentRecord = useRef(readPendingOperation("nmk.pos.pending-supplier-payment.v1", (payload) =>
    Boolean(payload?.idempotencyKey && payload.billId && payload.amount)));
  const [supplierPaymentPayload, setSupplierPaymentPayload] = useState(pendingSupplierPaymentRecord.current);
  const [landedCostBillId, setLandedCostBillId] = useState(null);
  const [landedCostAllocations, setLandedCostAllocations] = useState([]);
  const [landedCostLoading, setLandedCostLoading] = useState(false);
  const [purchaseOrderNotes, setPurchaseOrderNotes] = useState("");
  const [purchaseOrderItems, setPurchaseOrderItems] = useState([{ variantId: "", orderedQuantity: "1", unitCost: "" }]);
  const [purchaseOrderPayload, setPurchaseOrderPayload] = useState(() => readPendingOperation("nmk.pos.pending-purchase-order.v1", (payload) =>
    Boolean(payload?.idempotencyKey && payload.supplierId && payload.locationId && Array.isArray(payload.items) && payload.items.length)));
  const purchaseOrderPending = useRef(purchaseOrderPayload?.idempotencyKey || null);
  const [purchaseOrderRetry, setPurchaseOrderRetry] = useState(Boolean(purchaseOrderPayload));
  const [purchaseOrderSubmitTarget, setPurchaseOrderSubmitTarget] = useState(null);
  const [purchaseOrderSubmitPassword, setPurchaseOrderSubmitPassword] = useState("");
  const [receivingOrder, setReceivingOrder] = useState(null);
  const [goodsReceiptReason, setGoodsReceiptReason] = useState("");
  const [goodsReceiptQuantities, setGoodsReceiptQuantities] = useState({});
  const [goodsReceiptSaving, setGoodsReceiptSaving] = useState(false);
  const [goodsReceiptRetry, setGoodsReceiptRetry] = useState(false);
  const pendingGoodsReceiptRecord = useRef(readPendingProcurementAction("nmk.pos.pending-goods-receipt.v1", (payload) =>
    Boolean(payload?.idempotencyKey && Array.isArray(payload.items) && payload.items.length && payload.reason)));
  const [goodsReceiptPassword, setGoodsReceiptPassword] = useState("");
  const [goodsReceiptPayload, setGoodsReceiptPayload] = useState(pendingGoodsReceiptRecord.current?.payload || null);
  const [procurementActionError, setProcurementActionError] = useState("");
  const goodsReceiptPending = useRef(goodsReceiptPayload?.idempotencyKey || null);
  const [supplierReturnOrder, setSupplierReturnOrder] = useState(null);
  const [supplierReturnReason, setSupplierReturnReason] = useState("");
  const [supplierReturnQuantities, setSupplierReturnQuantities] = useState({});
  const [supplierReturnSaving, setSupplierReturnSaving] = useState(false);
  const [supplierReturnRetry, setSupplierReturnRetry] = useState(false);
  const [supplierReturnPassword, setSupplierReturnPassword] = useState("");
  const pendingSupplierReturnRecord = useRef(readPendingProcurementAction("nmk.pos.pending-supplier-return.v1", (payload) =>
    Boolean(payload?.idempotencyKey && Array.isArray(payload.items) && payload.items.length && payload.reason)));
  const [supplierReturnPayload, setSupplierReturnPayload] = useState(pendingSupplierReturnRecord.current?.payload || null);
  const supplierReturnPending = useRef(supplierReturnPayload?.idempotencyKey || null);

  const loadProcurement = useCallback(async () => {
    setProcurementLoading(true);
    try {
      const supplierData = await apiRequest("/admin/procurement/suppliers?page=0&size=50");
      const supplierList = Array.isArray(supplierData?.content) ? supplierData.content : [];
      setSuppliers(supplierList);
      setSupplierPage(Number(supplierData?.number || 0));
      setSupplierHasMore(Boolean(supplierData?.hasNext));
      setSelectedSupplierId((current) => current && supplierList.some((supplier) => String(supplier.id) === String(current) && supplier.active)
        ? current : (supplierList.find((supplier) => supplier.active)?.id ? String(supplierList.find((supplier) => supplier.active).id) : ""));
    } catch (err) { onError(err.message); }
    finally { setProcurementLoading(false); }
  }, [onError]);

  const loadMoreSuppliers = async () => {
    if (!supplierHasMore || procurementMoreLoading) return;
    setProcurementMoreLoading(true);
    try {
      const data = await apiRequest("/admin/procurement/suppliers?page=" + (supplierPage + 1) + "&size=50");
      const content = Array.isArray(data?.content) ? data.content : [];
      setSuppliers((current) => [...current, ...content.filter((item) => !current.some((existing) => existing.id === item.id))]);
      setSupplierPage(Number(data?.number || supplierPage + 1));
      setSupplierHasMore(Boolean(data?.hasNext));
    } catch (err) { onError(err.message); }
    finally { setProcurementMoreLoading(false); }
  };

  const loadMorePurchaseOrders = async () => {
    if (!orderHasMore || procurementMoreLoading) return;
    setProcurementMoreLoading(true);
    try {
      const data = await apiRequest("/admin/procurement/purchase-orders?page=" + (orderPage + 1) + "&size=25");
      const content = Array.isArray(data?.content) ? data.content : [];
      setPurchaseOrders((current) => [...current, ...content.filter((item) => !current.some((existing) => existing.id === item.id))]);
      setOrderPage(Number(data?.number || orderPage + 1));
      setOrderHasMore(Boolean(data?.hasNext));
    } catch (err) { onError(err.message); }
    finally { setProcurementMoreLoading(false); }
  };

  const loadSupplierBills = useCallback(async () => {
    if (staffRole !== "ADMIN") { setSupplierBills([]); return; }
    setSupplierBillsLoading(true);
    onError("");
    try {
      const rows = [];
      let page = 0;
      let hasNext = true;
      while (hasNext) {
        const data = await apiRequest(`/admin/procurement/supplier-bills?page=${page}&size=100`);
        const content = Array.isArray(data?.content) ? data.content : [];
        rows.push(...content);
        hasNext = Boolean(data?.hasNext);
        page += 1;
      }
      setSupplierBills(rows);
      const pendingCreditNote = pendingSupplierCreditNoteRecord.current;
      if (pendingCreditNote?.billId) {
        const target = rows.find((bill) => Number(bill.id) === Number(pendingCreditNote.billId));
        if (target) {
          setSupplierCreditNoteTarget(target);
          setSupplierCreditNoteForm({
            creditNoteNumber: pendingCreditNote.creditNoteNumber || "",
            issueDate: pendingCreditNote.issueDate || "",
            amount: String(pendingCreditNote.amount || ""),
            reason: pendingCreditNote.reason || "",
            supplierReturnId: pendingCreditNote.supplierReturnId ? String(pendingCreditNote.supplierReturnId) : "",
          });
        }
      }
      const pendingPayment = pendingSupplierPaymentRecord.current;
      if (pendingPayment?.billId) {
        const target = rows.find((bill) => Number(bill.id) === Number(pendingPayment.billId));
        if (target) {
          setSupplierPaymentTarget(target);
          setSupplierPaymentAmount(String(pendingPayment.amount));
          setSupplierPaymentMethod(pendingPayment.paymentMethod || "BANK");
          setSupplierPaymentReference(pendingPayment.reference || "");
        }
      }
    } catch (err) { onError(err.message); }
    finally { setSupplierBillsLoading(false); }
  }, [staffRole]);

  const submitSupplierBill = async (event) => {
    event.preventDefault();
    if (staffRole !== "ADMIN") { onError("Only an administrator can post supplier bills."); return; }
    if (!supplierBillPayload && (!selectedSupplierId || !supplierBillForm.amount)) {
      onError("Choose a registered supplier and enter the bill amount."); return;
    }
    let payload = supplierBillPayload;
    if (!payload) {
      payload = {
        supplierId: Number(selectedSupplierId),
        purchaseOrderId: null,
        locationId: locationId ? Number(locationId) : null,
        directGoodsReceiptId: supplierBillForm.directGoodsReceiptId ? Number(supplierBillForm.directGoodsReceiptId) : null,
        cgst: Number(supplierBillForm.cgst || 0), sgst: Number(supplierBillForm.sgst || 0), igst: Number(supplierBillForm.igst || 0),
        discount: Number(supplierBillForm.discount || 0), charges: Number(supplierBillForm.charges || 0), attachmentUrl: supplierBillForm.attachmentUrl.trim() || null,
        invoiceNumber: supplierBillForm.invoiceNumber.trim() || ("MANUAL-" + newIdempotencyKey().replace(/[^A-Za-z0-9]/g, "").slice(0, 24)),
        invoiceDate: supplierBillForm.invoiceDate,
        amount: Number(supplierBillForm.amount),
        billType: "OTHER",
        billTypeLabel: supplierBillForm.billTypeLabel.trim() || null,
        idempotencyKey: newIdempotencyKey(),
      };
      pendingSupplierBillRecord.current = payload;
      setSupplierBillPayload(payload);
      savePendingOperation("nmk.pos.pending-supplier-bill.v1", payload);
    }
    setSupplierBillSaving(true);
    onError("");
    try {
      const authorizationToken = await authorizePosAction("SUPPLIER_BILL_POST", supplierBillPassword);
      const created = await apiRequest("/admin/procurement/supplier-bills", {
        method: "POST",
        body: JSON.stringify(payload),
        headers: { "X-Admin-Action-Authorization": authorizationToken },
      });
      pendingSupplierBillRecord.current = null;
      setSupplierBillPayload(null);
      sessionStorage.removeItem("nmk.pos.pending-supplier-bill.v1");
      setSupplierBillPassword("");
      setSupplierBillForm((current) => ({ ...current, invoiceNumber: "", amount: "", billType: "OTHER", billTypeLabel: "", purchaseOrderId: "", directGoodsReceiptId: "", cgst: "", sgst: "", igst: "", discount: "", charges: "", attachmentUrl: "" }));
      await loadSupplierBills();
      setSupplierPayablesTab("bills");
      onNotice(`Supplier bill ${created.invoiceNumber} posted. Outstanding: ${money(created.outstandingAmount)}.`);
    } catch (err) {
      if (err.status === 400 || (err.status === 409 && String(err.message || "").toLowerCase().includes("invoice number"))) {
        pendingSupplierBillRecord.current = null;
        setSupplierBillPayload(null);
        sessionStorage.removeItem("nmk.pos.pending-supplier-bill.v1");
      }
      onError(`${err.message}${!err.status || err.status >= 500 || err.status === 409 ? " Retry the exact same bill; its idempotency key is retained." : ""}`);
    } finally { setSupplierBillSaving(false); }
  };

  const loadSupplierBillItems = async (bill) => {
    setSupplierBillItemsTarget(bill);
    setSupplierBillItems([]);
    setSupplierBillItemsLoading(true);
    try {
      const rows = await apiRequest(`/admin/procurement/supplier-bills/${bill.id}/items`);
      setSupplierBillItems(Array.isArray(rows) ? rows : []);
    } catch (err) { onError(err.message); }
    finally { setSupplierBillItemsLoading(false); }
  };

  const loadSupplierCreditNotes = async (billId) => {
    setSupplierCreditNotesBillId(billId);
    setSupplierCreditNotes([]);
    setSupplierCreditNotesLoading(true);
    try {
      const rows = await apiRequest(`/admin/procurement/supplier-bills/${billId}/credit-notes`);
      setSupplierCreditNotes(Array.isArray(rows) ? rows : []);
    } catch (err) { onError(err.message); }
    finally { setSupplierCreditNotesLoading(false); }
  };

  const beginSupplierCreditNote = (bill) => {
    const today = new Date();
    setSupplierCreditNoteTarget(bill);
    setSupplierCreditNoteForm({
      creditNoteNumber: "",
      issueDate: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`,
      amount: String(bill.outstandingAmount),
      reason: "",
      supplierReturnId: "",
    });
    setSupplierCreditNotePassword("");
    setSupplierCreditNotePayload(null);
    pendingSupplierCreditNoteRecord.current = null;
    sessionStorage.removeItem("nmk.pos.pending-supplier-credit-note.v1");
  };

  const submitSupplierCreditNote = async (event) => {
    event.preventDefault();
    if (staffRole !== "ADMIN" || !supplierCreditNoteTarget) { onError("Only an administrator can record supplier credit notes."); return; }
    let payload = supplierCreditNotePayload;
    if (!payload) {
      const amount = Number(supplierCreditNoteForm.amount);
      if (!supplierCreditNoteForm.creditNoteNumber.trim() || !supplierCreditNoteForm.issueDate || !supplierCreditNoteForm.reason.trim() || !Number.isFinite(amount) || amount <= 0) {
        onError("Enter the supplier credit note number, date, amount and reason."); return;
      }
      payload = {
        billId: supplierCreditNoteTarget.id,
        supplierId: supplierCreditNoteTarget.supplierId,
        creditNoteNumber: supplierCreditNoteForm.creditNoteNumber.trim(),
        issueDate: supplierCreditNoteForm.issueDate,
        amount,
        reason: supplierCreditNoteForm.reason.trim(),
        supplierReturnId: supplierCreditNoteForm.supplierReturnId ? Number(supplierCreditNoteForm.supplierReturnId) : null,
        idempotencyKey: newIdempotencyKey(),
      };
      pendingSupplierCreditNoteRecord.current = payload;
      setSupplierCreditNotePayload(payload);
      savePendingOperation("nmk.pos.pending-supplier-credit-note.v1", payload);
    }
    setSupplierCreditNoteSaving(true);
    onError("");
    try {
      const authorizationToken = await authorizePosAction("SUPPLIER_CREDIT_NOTE", supplierCreditNotePassword);
      const saved = await apiRequest(`/admin/procurement/supplier-bills/${payload.billId}/credit-notes`, {
        method: "POST",
        body: JSON.stringify({
          creditNoteNumber: payload.creditNoteNumber, issueDate: payload.issueDate,
          amount: payload.amount, reason: payload.reason,
          supplierReturnId: payload.supplierReturnId, idempotencyKey: payload.idempotencyKey,
        }),
        headers: { "X-Admin-Action-Authorization": authorizationToken },
      });
      pendingSupplierCreditNoteRecord.current = null;
      setSupplierCreditNotePayload(null);
      sessionStorage.removeItem("nmk.pos.pending-supplier-credit-note.v1");
      setSupplierCreditNoteTarget(null);
      setSupplierCreditNotePassword("");
      await loadSupplierBills();
      onNotice(`Supplier credit note ${saved.creditNoteNumber} recorded for ${money(saved.amount)}.`);
    } catch (err) {
      if (err.status === 400 || (err.status === 409 && String(err.message || "").toLowerCase().includes("credit note number"))) {
        pendingSupplierCreditNoteRecord.current = null;
        setSupplierCreditNotePayload(null);
        sessionStorage.removeItem("nmk.pos.pending-supplier-credit-note.v1");
      }
      onError(`${err.message}${!err.status || err.status >= 500 || err.status === 409 ? " Retry the exact same credit note; its idempotency key is retained." : ""}`);
    } finally { setSupplierCreditNoteSaving(false); }
  };

  const loadSupplierPayablesAging = useCallback(async () => {
    if (!selectedSupplierId || staffRole !== "ADMIN") { setSupplierPayablesAging(null); return; }
    setSupplierPayablesAging(null);
    setSupplierPayablesAgingLoading(true);
    try {
      const data = await apiRequest(`/admin/procurement/suppliers/${encodeURIComponent(selectedSupplierId)}/payables-aging`);
      setSupplierPayablesAging(data);
    } catch (err) { onError(err.message); }
    finally { setSupplierPayablesAgingLoading(false); }
  }, [selectedSupplierId, staffRole]);

  const loadSupplierPaymentHistory = async (billId) => {
    setSupplierPaymentHistoryBillId(billId);
    setSupplierPaymentHistory([]);
    setSupplierPaymentHistoryLoading(true);
    try {
      const rows = await apiRequest(`/admin/procurement/supplier-bills/${billId}/payments`);
      setSupplierPaymentHistory(Array.isArray(rows) ? rows : []);
    } catch (err) { onError(err.message); }
    finally { setSupplierPaymentHistoryLoading(false); }
  };

  const beginSupplierPayment = (bill) => {
    setSupplierPaymentTarget(bill);
    setSupplierPaymentAmount(String(bill.outstandingAmount));
    setSupplierPaymentMethod("BANK");
    setSupplierPaymentReference("");
    setSupplierPaymentPassword("");
    setSupplierPaymentPayload(null);
    pendingSupplierPaymentRecord.current = null;
    sessionStorage.removeItem("nmk.pos.pending-supplier-payment.v1");
  };

  const submitSupplierPayment = async (event) => {
    event.preventDefault();
    if (staffRole !== "ADMIN" || !supplierPaymentTarget) { onError("Only an administrator can record supplier payments."); return; }
    let payload = supplierPaymentPayload;
    if (!payload) {
      const amount = Number(supplierPaymentAmount);
      if (!Number.isFinite(amount) || amount <= 0) { onError("Enter a valid payment amount."); return; }
      if (supplierPaymentMethod === "CASH" && (!shift || shift.status !== "OPEN")) { onError("Open a cashier shift before recording a supplier cash payment."); return; }
      payload = {
        billId: supplierPaymentTarget.id,
        supplierId: supplierPaymentTarget.supplierId,
        amount,
        paymentMethod: supplierPaymentMethod,
        reference: supplierPaymentReference.trim() || null,
        shiftId: supplierPaymentMethod === "CASH" ? shift.id : null,
        idempotencyKey: newIdempotencyKey(),
      };
      pendingSupplierPaymentRecord.current = payload;
      setSupplierPaymentPayload(payload);
      savePendingOperation("nmk.pos.pending-supplier-payment.v1", payload);
    }
    setSupplierPaymentSaving(true);
    onError("");
    try {
      const authorizationToken = await authorizePosAction("SUPPLIER_PAYMENT", supplierPaymentPassword);
      const saved = await apiRequest(`/admin/procurement/supplier-bills/${payload.billId}/payments`, {
        method: "POST",
        body: JSON.stringify({
          amount: payload.amount, paymentMethod: payload.paymentMethod,
          reference: payload.reference, shiftId: payload.shiftId,
          idempotencyKey: payload.idempotencyKey,
        }),
        headers: { "X-Admin-Action-Authorization": authorizationToken },
      });
      pendingSupplierPaymentRecord.current = null;
      setSupplierPaymentPayload(null);
      sessionStorage.removeItem("nmk.pos.pending-supplier-payment.v1");
      setSupplierPaymentTarget(null);
      setSupplierPaymentPassword("");
      await loadSupplierBills();
      if (payload.paymentMethod === "CASH") await loadCurrentShift();
      onNotice(`Supplier payment ${money(saved.amount)} recorded.`);
    } catch (err) {
      if (err.status === 400) {
        pendingSupplierPaymentRecord.current = null;
        setSupplierPaymentPayload(null);
        sessionStorage.removeItem("nmk.pos.pending-supplier-payment.v1");
      }
      onError(`${err.message}${!err.status || err.status >= 500 || err.status === 409 ? " Retry the exact same payment; its idempotency key is retained." : ""}`);
    } finally { setSupplierPaymentSaving(false); }
  };

  const loadLandedCostAllocations = async (billId) => {
    setLandedCostLoading(true);
    setLandedCostBillId(billId);
    setLandedCostAllocations([]);
    try {
      const rows = await apiRequest(`/admin/procurement/supplier-bills/${billId}/landed-cost-allocations`);
      setLandedCostAllocations(Array.isArray(rows) ? rows : []);
    } catch (err) { onError(err.message); }
    finally { setLandedCostLoading(false); }
  };

  const createSupplier = async (event) => {
    event.preventDefault();
    if (!supplierName.trim()) { onError("Supplier name is required."); return; }
    const wasEditing = Boolean(supplierEditId);
    setProcurementSaving(true);
    onError("");
    try {
      const supplierPayload = {
          name: supplierName.trim(),
          contactName: supplierContact.trim() || null,
          phone: supplierPhone.trim() || null,
          email: supplierEmail.trim() || null,
          address: supplierAddress.trim() || null,
          gstin: supplierGstin.trim() || null,
          paymentTerms: supplierPaymentTerms.trim() || null,
          bankName: supplierBankName.trim() || null,
          bankAccountName: supplierBankAccountName.trim() || null,
          bankAccountNumber: supplierBankAccountNumber.trim() || null,
          bankIfsc: supplierBankIfsc.trim() || null,
          notes: supplierNotes.trim() || null,
      };
      const created = await apiRequest(supplierEditId ? "/admin/procurement/suppliers/" + supplierEditId : "/admin/procurement/suppliers", {
        method: supplierEditId ? "PUT" : "POST",
        body: JSON.stringify(supplierPayload),
      });
      setSupplierEditId(null);
      setSupplierDirectoryTab("registered");
      setSupplierName(""); setSupplierContact(""); setSupplierPhone(""); setSupplierEmail(""); setSupplierAddress(""); setSupplierGstin(""); setSupplierPaymentTerms(""); setSupplierBankName(""); setSupplierBankAccountName(""); setSupplierBankAccountNumber(""); setSupplierBankIfsc(""); setSupplierNotes("");
      await loadProcurement();
      setSelectedSupplierId(String(created.id));
      onNotice(`Supplier ${created.name} ${wasEditing ? "updated" : "created"}.`);
    } catch (err) { onError(err.message); }
    finally { setProcurementSaving(false); }
  };

  const createPurchaseOrder = async (event) => {
    event.preventDefault();
    if (!purchaseOrderPayload && (!selectedSupplierId || !locationId)) { onError("Choose an active supplier and store location."); return; }
    if (!purchaseOrderPayload) {
      const validPurchaseCosts = purchaseOrderItems.every((item) => {
        const rawCost = String(item.unitCost ?? "").trim();
        return /^\d{1,10}(?:\.\d{1,2})?$/.test(rawCost)
          && Number.isFinite(Number(rawCost)) && Number(rawCost) > 0;
      });
      const items = purchaseOrderItems.map((item) => ({
        variantId: Number(item.variantId),
        orderedQuantity: Number(item.orderedQuantity),
        unitCost: Number(item.unitCost),
      }));
      if (!items.length || !validPurchaseCosts || items.some((item) => !item.variantId || !Number.isInteger(item.orderedQuantity) || item.orderedQuantity <= 0 || !Number.isFinite(item.unitCost) || item.unitCost <= 0)) {
        onError("Every purchase order line needs a variant, positive whole quantity and a positive purchase cost with no more than two decimal places.");
        return;
      }
      if (new Set(items.map((item) => item.variantId)).size !== items.length) {
        onError("Each variant can appear only once in a purchase order.");
        return;
      }
      purchaseOrderPending.current = purchaseOrderPending.current || newIdempotencyKey();
      setPurchaseOrderPayload({
        supplierId: Number(selectedSupplierId),
        locationId: Number(locationId),
        notes: purchaseOrderNotes.trim() || null,
        items,
        idempotencyKey: purchaseOrderPending.current,
      });
      savePendingOperation("nmk.pos.pending-purchase-order.v1", {
        supplierId: Number(selectedSupplierId), locationId: Number(locationId),
        notes: purchaseOrderNotes.trim() || null, items,
        idempotencyKey: purchaseOrderPending.current,
      });
    }
    const payload = purchaseOrderPayload || {
      supplierId: Number(selectedSupplierId),
      locationId: Number(locationId),
      notes: purchaseOrderNotes.trim() || null,
      items: purchaseOrderItems.map((item) => ({
        variantId: Number(item.variantId),
        orderedQuantity: Number(item.orderedQuantity),
        unitCost: Number(item.unitCost),
      })),
      idempotencyKey: purchaseOrderPending.current,
    };
    setProcurementSaving(true);
    onError("");
    try {
      const created = await apiRequest("/admin/procurement/purchase-orders", {
        method: "POST", body: JSON.stringify(payload),
      });
      setPurchaseOrderNotes("");
      setPurchaseOrderItems([{ variantId: "", orderedQuantity: "1", unitCost: "" }]);
      setPurchaseOrderPayload(null);
      purchaseOrderPending.current = null;
      sessionStorage.removeItem("nmk.pos.pending-purchase-order.v1");
      setPurchaseOrderRetry(false);
      await loadProcurement();
      onNotice(`Draft purchase order ${created.orderNumber} created.`);
    } catch (err) {
      const uncertain = !err.status || err.status >= 500 || err.status === 409;
      setPurchaseOrderRetry(uncertain);
      if (!uncertain) {
        setPurchaseOrderPayload(null); purchaseOrderPending.current = null;
        sessionStorage.removeItem("nmk.pos.pending-purchase-order.v1");
      }
      onError(`${err.message}${uncertain ? " Retry the exact same draft purchase order; its idempotency key is retained." : ""}`);
    } finally { setProcurementSaving(false); }
  };

  const openPurchaseOrderSubmit = (order) => {
    setProcurementActionError("");
    setPurchaseOrderSubmitPassword("");
    setPurchaseOrderSubmitTarget(order);
  };

  const closePurchaseOrderSubmit = () => {
    if (procurementSaving) return;
    setPurchaseOrderSubmitTarget(null);
    setPurchaseOrderSubmitPassword("");
    setProcurementActionError("");
  };

  const submitPurchaseOrder = async () => {
    if (!purchaseOrderSubmitTarget) return;
    setProcurementSaving(true);
    onError("");
    try {
      const authorizationToken = await authorizePosAction("PURCHASE_ORDER_SUBMIT", purchaseOrderSubmitPassword);
      await apiRequest(`/admin/procurement/purchase-orders/${purchaseOrderSubmitTarget.id}/submit`, {
        method: "POST", headers: { "X-Admin-Action-Authorization": authorizationToken },
      });
      const submittedNumber = purchaseOrderSubmitTarget.orderNumber;
      setPurchaseOrderSubmitTarget(null);
      setPurchaseOrderSubmitPassword("");
      await loadProcurement();
      onNotice(`Purchase order ${submittedNumber} submitted to supplier.`);
    } catch (err) { onError(err.message); }
    finally { setProcurementSaving(false); }
  };

  const openGoodsReceipt = (order) => {
    setProcurementActionError("");
    setReceivingOrder(order);
    setGoodsReceiptReason("Supplier delivery checked against purchase order");
    setGoodsReceiptQuantities({});
    setGoodsReceiptRetry(false);
    setGoodsReceiptPassword("");
    setGoodsReceiptPayload(null);
    goodsReceiptPending.current = null;
  };

  const receivePurchaseOrderGoods = async () => {
    if (!receivingOrder || !goodsReceiptReason.trim()) { setProcurementActionError("Goods receipt reason is required."); onError("Goods receipt reason is required."); return; }
    if (!goodsReceiptPayload && stockCountActive) { setProcurementActionError("Inventory is frozen during a physical stock count."); onError("Inventory is frozen during a physical stock count."); return; }
    if (!goodsReceiptPayload) {
      const items = receivingOrder.items
        .filter((item) => Number(goodsReceiptQuantities[item.id] || 0) > 0)
        .map((item) => ({ purchaseOrderItemId: item.id, quantity: Number(goodsReceiptQuantities[item.id]) }));
      if (!items.length) { onError("Enter at least one received quantity."); return; }
      if (items.some((item) => !Number.isInteger(item.quantity))) { onError("Received quantities must be whole numbers."); return; }
      goodsReceiptPending.current = goodsReceiptPending.current || newIdempotencyKey();
      setGoodsReceiptPayload({
        reason: goodsReceiptReason.trim(),
        idempotencyKey: goodsReceiptPending.current,
        items,
      });
      savePendingProcurementAction("nmk.pos.pending-goods-receipt.v1", receivingOrder.id, {
        reason: goodsReceiptReason.trim(), idempotencyKey: goodsReceiptPending.current, items,
      });
    }
    const payload = goodsReceiptPayload || {
      reason: goodsReceiptReason.trim(),
      idempotencyKey: goodsReceiptPending.current,
      items: receivingOrder.items
        .filter((item) => Number(goodsReceiptQuantities[item.id] || 0) > 0)
        .map((item) => ({ purchaseOrderItemId: item.id, quantity: Number(goodsReceiptQuantities[item.id]) })),
    };
    setGoodsReceiptSaving(true);
    onError("");
    try {
      const authorizationToken = await authorizePosAction("GOODS_RECEIPT", goodsReceiptPassword);
      const receipt = await apiRequest(`/admin/procurement/purchase-orders/${receivingOrder.id}/receive`, {
        method: "POST", headers: { "X-Admin-Action-Authorization": authorizationToken }, body: JSON.stringify(payload),
      });
      setReceivingOrder(null);
      setGoodsReceiptPayload(null);
      goodsReceiptPending.current = null;
      sessionStorage.removeItem("nmk.pos.pending-goods-receipt.v1");
      pendingGoodsReceiptRecord.current = null;
      setGoodsReceiptRetry(false);
      setGoodsReceiptPassword("");
      setProcurementActionError("");
      await Promise.all([loadProcurement(), onRefreshCatalog()]);
      onNotice(`Goods receipt ${receipt.receiptNumber} saved and stock updated.`);
    } catch (err) {
      const uncertain = !err.status || err.status >= 500 || err.status === 409;
      setGoodsReceiptRetry(uncertain);
      setProcurementActionError(`${err.message}${uncertain ? " Retry the exact same receipt; its idempotency key is retained." : ""}`);
      if (!uncertain) {
        setGoodsReceiptPayload(null); goodsReceiptPending.current = null;
        sessionStorage.removeItem("nmk.pos.pending-goods-receipt.v1");
        pendingGoodsReceiptRecord.current = null;
      }
      onError(err.message);
    } finally { setGoodsReceiptSaving(false); }
  };

  const openSupplierReturn = (order) => {
    setProcurementActionError("");
    setSupplierReturnOrder(order);
    setSupplierReturnReason("Goods returned to supplier");
    setSupplierReturnQuantities({});
    setSupplierReturnRetry(false);
    setSupplierReturnPassword("");
    setSupplierReturnPayload(null);
    supplierReturnPending.current = null;
  };

  const returnPurchaseOrderGoods = async () => {
    if (!supplierReturnOrder || !supplierReturnReason.trim()) { setProcurementActionError("Supplier return reason is required."); onError("Supplier return reason is required."); return; }
    if (!supplierReturnPayload && stockCountActive) { setProcurementActionError("Inventory is frozen during a physical stock count."); onError("Inventory is frozen during a physical stock count."); return; }
    if (!supplierReturnPayload) {
      const items = supplierReturnOrder.items
        .filter((item) => Number(supplierReturnQuantities[item.id] || 0) > 0)
        .map((item) => ({ purchaseOrderItemId: item.id, quantity: Number(supplierReturnQuantities[item.id]) }));
      if (!items.length || items.some((item) => !Number.isInteger(item.quantity))) {
        onError("Enter at least one whole supplier return quantity.");
        return;
      }
      supplierReturnPending.current = supplierReturnPending.current || newIdempotencyKey();
      setSupplierReturnPayload({
        reason: supplierReturnReason.trim(),
        idempotencyKey: supplierReturnPending.current,
        items,
      });
      savePendingProcurementAction("nmk.pos.pending-supplier-return.v1", supplierReturnOrder.id, {
        reason: supplierReturnReason.trim(), idempotencyKey: supplierReturnPending.current, items,
      });
    }
    const payload = supplierReturnPayload || {
      reason: supplierReturnReason.trim(),
      idempotencyKey: supplierReturnPending.current,
      items: supplierReturnOrder.items
        .filter((item) => Number(supplierReturnQuantities[item.id] || 0) > 0)
        .map((item) => ({ purchaseOrderItemId: item.id, quantity: Number(supplierReturnQuantities[item.id]) })),
    };
    setSupplierReturnSaving(true);
    onError("");
    try {
      const authorizationToken = await authorizePosAction("SUPPLIER_RETURN", supplierReturnPassword);
      const result = await apiRequest(`/admin/procurement/purchase-orders/${supplierReturnOrder.id}/supplier-returns`, {
        method: "POST", headers: { "X-Admin-Action-Authorization": authorizationToken }, body: JSON.stringify(payload),
      });
      setSupplierReturnOrder(null);
      setSupplierReturnPayload(null);
      supplierReturnPending.current = null;
      sessionStorage.removeItem("nmk.pos.pending-supplier-return.v1");
      pendingSupplierReturnRecord.current = null;
      setSupplierReturnRetry(false);
      setSupplierReturnPassword("");
      setProcurementActionError("");
      await Promise.all([loadProcurement(), onRefreshCatalog()]);
      onNotice(`Supplier return ${result.returnNumber} recorded and stock reduced.`);
    } catch (err) {
      const uncertain = !err.status || err.status >= 500 || err.status === 409;
      setSupplierReturnRetry(uncertain);
      setProcurementActionError(`${err.message}${uncertain ? " Retry the exact same supplier return; its idempotency key is retained." : ""}`);
      if (!uncertain) {
        setSupplierReturnPayload(null); supplierReturnPending.current = null;
        sessionStorage.removeItem("nmk.pos.pending-supplier-return.v1");
        pendingSupplierReturnRecord.current = null;
      }
      onError(err.message);
    } finally { setSupplierReturnSaving(false); }
  };

  const loadLowStock = useCallback(async () => {
    const requestId = ++inventoryRequestRef.current.lowStock;
    const requestedLocationId = locationId;
    if (!requestedLocationId) { setLowStockAlerts([]); setLowStockLoading(false); return; }
    setLowStockLoading(true);
    try {
      const data = await apiRequest(`/admin/inventory/low-stock?locationId=${encodeURIComponent(requestedLocationId)}`);
      if (requestId === inventoryRequestRef.current.lowStock) setLowStockAlerts(Array.isArray(data) ? data : []);
    } catch (err) {
      if (requestId === inventoryRequestRef.current.lowStock) onError(err.message);
    } finally {
      if (requestId === inventoryRequestRef.current.lowStock) setLowStockLoading(false);
    }
  }, [locationId, onError]);

  const loadMovementHistory = useCallback(async (page = 0) => {
    const requestId = ++inventoryRequestRef.current.movements;
    const requestedLocationId = locationId;
    const requestedSearch = movementSearch.trim();
    if (!requestedLocationId) {
      setMovementRows([]); setMovementPage(0); setMovementPages(0); setMovementLoading(false);
      return;
    }
    setMovementLoading(true);
    try {
      const searchFilter = requestedSearch ? `&search=${encodeURIComponent(requestedSearch)}` : "";
      const data = await apiRequest(
        `/admin/inventory/movements?locationId=${encodeURIComponent(requestedLocationId)}${searchFilter}&page=${page}&size=20`
      );
      if (requestId === inventoryRequestRef.current.movements) {
        setMovementRows(Array.isArray(data?.content) ? data.content : []);
        setMovementPage(Number(data?.number || 0));
        setMovementPages(Number(data?.totalPages || 0));
      }
    } catch (err) {
      if (requestId === inventoryRequestRef.current.movements) onError(err.message);
    } finally {
      if (requestId === inventoryRequestRef.current.movements) setMovementLoading(false);
    }
  }, [locationId, movementSearch, onError]);

  const updateReorderLevel = async (variantId, currentLevel) => {
    const raw = reorderDrafts[variantId] ?? currentLevel;
    const reorderLevel = Number(raw);
    if (!Number.isInteger(reorderLevel) || reorderLevel < 0 || reorderLevel > 1000000) {
      onError("Reorder level must be a whole number from 0 to 1,000,000.");
      return;
    }
    try {
      await apiRequest("/admin/inventory/reorder-level", {
        method: "PATCH",
        body: JSON.stringify({ locationId: Number(locationId), variantId: Number(variantId), reorderLevel }),
      });
      setReorderDrafts((current) => { const next = { ...current }; delete next[variantId]; return next; });
      await Promise.all([onRefreshCatalog(), loadLowStock()]);
      onNotice(reorderLevel === 0 ? "Low stock alert disabled for this variant." : `Reorder alert set to ${reorderLevel} available units.`);
    } catch (err) { onError(err.message); }
  };

  const loadStockCount = useCallback(async () => {
    const requestId = ++inventoryRequestRef.current.stockCount;
    const requestedLocationId = locationId;
    if (!requestedLocationId) { setStockCount(null); setStockCountLoading(false); return; }
    setStockCountLoading(true);
    try {
      const data = await apiRequest(`/admin/inventory/stock-counts/current?locationId=${encodeURIComponent(requestedLocationId)}`);
      if (requestId === inventoryRequestRef.current.stockCount) { setStockCount(data || null); setStockCountDrafts({}); }
    } catch (err) {
      if (requestId === inventoryRequestRef.current.stockCount) onError(err.message);
    } finally {
      if (requestId === inventoryRequestRef.current.stockCount) setStockCountLoading(false);
    }
  }, [locationId, onError]);

  const startStockCount = async () => {
    if (!locationId || !stockCountReason.trim()) {
      onError("Enter a reason before starting the physical stock count.");
      return;
    }
    setStockCountSaving(true);
    onError("");
    try {
      const data = await apiRequest("/admin/inventory/stock-counts/start", {
        method: "POST",
        body: JSON.stringify({ locationId: Number(locationId), reason: stockCountReason.trim() }),
      });
      setStockCount(data);
      setStockCountDrafts({});
      setStockCountReason("");
      await onRefreshCatalog();
      onNotice("Physical stock count started. Stock movements are frozen until it is posted or cancelled.");
    } catch (err) {
      onError(err.message);
      await loadStockCount();
    } finally { setStockCountSaving(false); }
  };

  const saveStockCountLine = async (line) => {
    const raw = stockCountDrafts[line.id] ?? line.countedQuantity;
    const countedQuantity = Number(raw);
    if (!Number.isInteger(countedQuantity) || countedQuantity < 0) {
      onError("Counted quantity must be a non-negative whole number.");
      return;
    }
    setStockCountSaving(true);
    onError("");
    try {
      const updated = await apiRequest(`/admin/inventory/stock-counts/${stockCount.id}/lines/${line.id}`, {
        method: "PATCH",
        body: JSON.stringify({ countedQuantity }),
      });
      setStockCount((current) => ({
        ...current,
        lines: current.lines.map((item) => item.id === updated.id ? updated : item),
        countedLineCount: current.lines.filter((item) => item.id === updated.id || item.countedQuantity != null).length,
      }));
      setStockCountDrafts((current) => { const next = { ...current }; delete next[line.id]; return next; });
    } catch (err) { onError(err.message); }
    finally { setStockCountSaving(false); }
  };

  const submitStockCount = async () => {
    if (!stockCount?.id) return;
    setStockCountSaving(true);
    onError("");
    try {
      const data = await apiRequest(`/admin/inventory/stock-counts/${stockCount.id}/submit`, { method: "POST" });
      setStockCount(data);
      onNotice("Stock count submitted for review.");
    } catch (err) { onError(err.message); }
    finally { setStockCountSaving(false); }
  };

  const postStockCount = async () => {
    if (!stockCount?.id) return;
    if (!window.confirm("Post all stock count variances? This will create permanent stock ledger movements.")) return;
    setStockCountSaving(true);
    onError("");
    try {
      const authorizationToken = await authorizePosAction("STOCK_COUNT_POST", stockCountPostPassword);
      const data = await apiRequest(`/admin/inventory/stock-counts/${stockCount.id}/post`, { method: "POST", headers: { "X-Admin-Action-Authorization": authorizationToken } });
      setStockCount(data);
      setStockCountDrafts({});
      setStockCountPostPassword("");
      await onRefreshCatalog();
      onNotice(`Stock count #${data.id} posted. ${data.varianceLineCount} stock variances were applied.`);
    } catch (err) { onError(err.message); }
    finally { setStockCountSaving(false); }
  };

  const cancelStockCount = async () => {
    if (!stockCount?.id || !window.confirm("Cancel this stock count and unfreeze inventory? No stock adjustments will be posted.")) return;
    setStockCountSaving(true);
    onError("");
    try {
      const authorizationToken = await authorizePosAction("STOCK_COUNT_CANCEL", stockCountCancelPassword);
      const data = await apiRequest(`/admin/inventory/stock-counts/${stockCount.id}/cancel`, { method: "POST", headers: { "X-Admin-Action-Authorization": authorizationToken } });
      setStockCount(data);
      setStockCountDrafts({});
      setStockCountCancelPassword("");
      await onRefreshCatalog();
      onNotice("Stock count cancelled. Inventory operations are available again.");
    } catch (err) { onError(err.message); }
    finally { setStockCountSaving(false); }
  };

  const loadProducts = useCallback(async () => {
    setProductsLoading(true);
    try {
      // Admin product listing is paginated by Spring Data. Load every page so
      // POS inventory can select any catalogue product, not just the first 100.
      let page = 0;
      let totalPages = 1;
      const rows = [];
      do {
        const data = await apiRequest(`/admin/products?page=${page}&size=100`);
        if (Array.isArray(data)) {
          rows.push(...data);
          totalPages = 1;
        } else {
          rows.push(...(Array.isArray(data?.content) ? data.content : []));
          totalPages = Math.max(1, Number(data?.totalPages) || 1);
        }
        page += 1;
      } while (page < totalPages);
      const list = rows;
      setProducts(list);
      const activeList = list.filter((product) => product.active !== false);
      setSelectedProductId((current) => current && activeList.some((p) => String(p.id) === String(current))
        ? current : (activeList[0]?.id ? String(activeList[0].id) : ""));
    } catch (err) { onError(err.message); }
    finally { setProductsLoading(false); }
  }, [onError]);

  const loadArchivedProducts = useCallback(async () => {
    setArchivedProductsLoading(true);
    try {
      const data = await apiRequest("/admin/products/archived?page=0&size=100");
      const rows = Array.isArray(data) ? data : (Array.isArray(data?.content) ? data.content : []);
      setArchivedProducts(rows);
      setArchivedProductsLoaded(true);
    } catch (err) {
      onError(err.message || "Unable to load archived products.");
    } finally {
      setArchivedProductsLoading(false);
    }
  }, [onError]);

  const restoreArchivedProduct = async (product) => {
    const productName = product.name || product.specifications?.brand || product.category || "this product";
    if (!window.confirm("Restore \"" + productName + "\" to the active POS and website catalogue? Archived available stock was written off; any units reserved for existing orders remain reserved. Receive new stock before accepting new sales.")) return;
    setArchivedRestoreId(product.id);
    onError("");
    try {
      await apiRequest("/admin/products/" + product.id + "/restore", {
        method: "POST",
        body: JSON.stringify({}),
      });
      await Promise.all([loadArchivedProducts(), loadProducts(), onRefreshCatalog()]);
      onNotice("Product restored. Archived available stock was written off; existing order reservations remain. Receive stock before new sales.");
    } catch (err) {
      onError(err.message || "Unable to restore product.");
    } finally {
      setArchivedRestoreId(null);
    }
  };

  const uncostedOpeningBalances = inventoryBalances.filter((balance) =>
    Number(balance.onHandQuantity || 0) > 0 && !balance.costInitialized
  );

  const reconstructHistoricalOpeningCost = async (balance) => {
    if (staffRole !== "ADMIN") {
      onError("Only an admin can reconstruct historical inventory cost.");
      return;
    }
    if (!locationId || !balance?.variantId || !openingCostPassword.trim() || !openingCostReason.trim()) {
      onError("Enter the admin password and a reconciliation reason before reconstructing cost.");
      return;
    }
    if (!window.confirm("Reconstruct weighted-average cost for " + (balance.productName || "this variant")
      + " from its complete stock movement history? If the ledger is incomplete or ambiguous, no cost will be changed.")) return;
    setReconstructingCostVariantId(String(balance.variantId));
    try {
      const authorizationToken = await authorizePosAction("INVENTORY_ADJUSTMENT", openingCostPassword);
      const params = new URLSearchParams({
        locationId: String(locationId),
        variantId: String(balance.variantId),
        idempotencyKey: newIdempotencyKey(),
        reason: openingCostReason.trim(),
      });
      const result = await apiRequest("/admin/inventory/reconstruct-cost?" + params.toString(), {
        method: "POST",
        headers: { "X-Admin-Action-Authorization": authorizationToken },
      });
      setOpeningCostPassword("");
      await loadInventoryBalances();
      onNotice("Historical cost reconstructed from verified receipt movements. Average cost: ₹"
        + Number(result?.averageUnitCost || 0).toFixed(4));
    } catch (error) {
      onError(error.message || "Historical cost could not be reconstructed. Use verified admin opening-cost reconciliation.");
    } finally {
      setReconstructingCostVariantId(null);
    }
  };

  const initializeOpeningCost = async (event) => {
    event.preventDefault();
    if (staffRole !== "ADMIN") {
      onError("Only an admin can initialize opening inventory cost.");
      return;
    }
    const selected = uncostedOpeningBalances.find((balance) => String(balance.variantId) === String(openingCostVariantId));
    if (!selected || !locationId || !openingCostUnitCost || Number(openingCostUnitCost) <= 0
      || !/^[0-9]{1,10}(?:\.[0-9]{1,4})?$/.test(openingCostUnitCost) || !openingCostReason.trim()) {
      onError("Choose an uncosted stock balance and enter a valid positive unit cost and reason.");
      return;
    }
    setOpeningCostSaving(true);
    try {
      const authorizationToken = await authorizePosAction("INVENTORY_ADJUSTMENT", openingCostPassword);
      await apiRequest("/admin/inventory/opening-cost", {
        method: "POST",
        headers: { "X-Admin-Action-Authorization": authorizationToken },
        body: JSON.stringify({
          locationId: Number(locationId),
          variantId: Number(openingCostVariantId),
          unitCost: Number(openingCostUnitCost).toFixed(4),
          idempotencyKey: newIdempotencyKey(),
          reason: openingCostReason.trim(),
        }),
      });
      setOpeningCostUnitCost("");
      setOpeningCostPassword("");
      await loadInventoryBalances();
      onNotice("Opening inventory cost initialized and recorded in the stock audit trail.");
    } catch (error) {
      onError(error.message || "Unable to initialize opening inventory cost.");
    } finally {
      setOpeningCostSaving(false);
    }
  };

  const loadInventoryBalances = useCallback(async () => {
    const requestId = ++inventoryRequestRef.current.balances;
    const requestedLocationId = locationId;
    if (!requestedLocationId) {
      setInventoryBalances([]);
      setInventoryBalancesLoading(false);
      return;
    }
    setInventoryBalancesLoading(true);
    try {
      const data = await apiRequest(
        `/admin/inventory/balances?locationId=${encodeURIComponent(requestedLocationId)}`
      );
      if (requestId === inventoryRequestRef.current.balances) {
        setInventoryBalances(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      if (requestId === inventoryRequestRef.current.balances) onError(err.message || "Unable to load inventory stock balances.");
    } finally {
      if (requestId === inventoryRequestRef.current.balances) setInventoryBalancesLoading(false);
    }
  }, [locationId, onError]);

  const getProductStockSummary = (productId) => {
    const rows = inventoryBalances.filter((balance) => String(balance.productId) === String(productId));
    return {
      onHand: rows.reduce((total, balance) => total + Number(balance.onHandQuantity || 0), 0),
      reserved: rows.reduce((total, balance) => total + Number(balance.reservedQuantity || 0), 0),
      available: rows.reduce((total, balance) => total + Number(balance.availableQuantity ?? (
        Number(balance.onHandQuantity || 0) - Number(balance.reservedQuantity || 0)
      )), 0),
      variants: rows.map((balance) => ({
        label: [balance.variantName, balance.sku].filter(Boolean).join(" · ") || "Variant " + balance.variantId,
        onHand: Number(balance.onHandQuantity || 0),
        reserved: Number(balance.reservedQuantity || 0),
        available: Number(balance.availableQuantity ?? (
          Number(balance.onHandQuantity || 0) - Number(balance.reservedQuantity || 0)
        )),
      })),
    };
  };


  const filteredProducts = products.filter((product) => {
    if (product.archivedAt != null) return false;
    const query = productSearch.trim().toLowerCase();
    if (!query) return true;
    return [product.name, product.id, product.category, product.gender, product.specifications?.gender]
      .some((value) => String(value ?? "").toLowerCase().includes(query));
  }).sort((a, b) => {
    const key = productSort.key;
    const left = key === "stock" ? getProductStockSummary(a.id).available : key === "gender"
      ? (a.gender || a.specifications?.gender || "") : a[key];
    const right = key === "stock" ? getProductStockSummary(b.id).available : key === "gender"
      ? (b.gender || b.specifications?.gender || "") : b[key];
    const numeric = key === "price" || key === "stock";
    const result = numeric ? Number(left || 0) - Number(right || 0)
      : String(left ?? "").localeCompare(String(right ?? ""), "en", { numeric: true, sensitivity: "base" });
    return result * (productSort.direction === "asc" ? 1 : -1);
  });
  const toggleProductSort = (key) => setProductSort((current) => ({
    key, direction: current.key === key && current.direction === "asc" ? "desc" : "asc",
  }));
  const productSortHeader = (label, key) => (
    <button type="button" className="pos-inventory-sort-button" onClick={() => toggleProductSort(key)}>
      {label} <ArrowUpDown size={12} />{productSort.key === key ? (productSort.direction === "asc" ? " ↑" : " ↓") : ""}
    </button>
  );
  const filteredArchivedProducts = archivedProducts.filter((product) => {
    const query = archivedSearch.trim().toLowerCase();
    return !query || [product.name, product.id, product.category, product.gender, product.archiveReason]
      .some((value) => String(value ?? "").toLowerCase().includes(query));
  }).sort((a, b) => {
    const key = archivedSort.key;
    const numeric = key === "price" || key === "archivedStockQuantity";
    const left = numeric ? Number(a[key] || 0) : (a[key] || "");
    const right = numeric ? Number(b[key] || 0) : (b[key] || "");
    const result = numeric ? left - right : String(left).localeCompare(String(right), "en", { numeric: true, sensitivity: "base" });
    return result * (archivedSort.direction === "asc" ? 1 : -1);
  });
  const toggleArchivedSort = (key) => setArchivedSort((current) => ({
    key, direction: current.key === key && current.direction === "asc" ? "desc" : "asc",
  }));
  const archivedSortHeader = (label, key) => (
    <button type="button" className="pos-inventory-sort-button" onClick={() => toggleArchivedSort(key)}>
      {label} <ArrowUpDown size={12} />{archivedSort.key === key ? (archivedSort.direction === "asc" ? " ↑" : " ↓") : ""}
    </button>
  );
  const inventoryReportRows = (inventoryReport?.items || []).filter((row) => {
    const query = inventoryReportSearch.trim().toLowerCase();
    return !query || [row.productName, row.variantName, row.sku, row.status]
      .some((value) => String(value ?? "").toLowerCase().includes(query));
  });

  const openProductEditor = async (product) => {
    setProductEditTarget(product);
    setProductEditForm({
      name: product.name || "", category: product.category || "",
      gender: product.gender || "", description: product.description || "",
      price: String(product.price ?? ""), active: product.active !== false,
    });
    setProductEditVariants([]);
    setProductEditStockVariantId("");
    setProductEditVariantForm({ size: "", color: "" });
    setProductEditStockDelta("");
    setProductEditStockReason("POS inventory correction");
    setProductEditStockPassword("");
    if (!product?.id || product.active === false) return;
    setProductEditVariantsLoading(true);
    try {
      const data = await apiRequest(`/admin/products/${product.id}/variants`);
      const activeVariants = (Array.isArray(data) ? data : []).filter((variant) => variant.active !== false);
      setProductEditVariants(activeVariants);
      setProductEditStockVariantId(activeVariants[0]?.id ? String(activeVariants[0].id) : "");
      setProductEditVariantForm({
        size: String(activeVariants[0]?.attributes?.size || ""),
        color: String(activeVariants[0]?.attributes?.color || ""),
      });
    } catch (err) {
      onError(err.message || "Unable to load product variants for stock editing.");
    } finally {
      setProductEditVariantsLoading(false);
    }
  };

  const togglePosProductStatus = async (product) => {
    if (!product?.id || productStatusUpdatingId != null) return;
    const nextActive = product.active === false;
    setProductStatusUpdatingId(product.id);
    onError("");
    try {
      await apiRequest(`/admin/products/${product.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: product.name,
          category: product.category,
          gender: product.gender || product.specifications?.gender || "",
          description: product.description || "",
          price: Number(product.price || 0),
          active: nextActive,
          websiteVisible: nextActive,
          version: product.version,
          imageUrl: product.imageUrl || null,
          specifications: product.specifications || {},
        }),
      });
      await loadProducts();
      await onRefreshCatalog();
      onNotice(nextActive ? "Product activated for POS and customer website." : "Product deactivated for POS and hidden from the customer website.");
    } catch (err) {
      onError(err.message || "Unable to update POS product status.");
    } finally {
      setProductStatusUpdatingId(null);
    }
  };


  const openProductRemoval = (product) => {
    if (!product?.id || product.archivedAt != null || stockCountActive || removeProductSaving) return;
    setRemoveProductTarget(product);
    setRemoveProductReason("Product discontinued");
    setRemoveProductPassword("");
    onError("");
  };

  const confirmProductRemoval = async (event) => {
    event.preventDefault();
    if (!removeProductTarget?.id || removeProductSaving) return;
    if (stockCountActive) { onError("Cancel or post the active stock count before archiving a product."); return; }
    if (!removeProductReason.trim()) { onError("Enter a reason for archiving this product."); return; }
    if (!removeProductPassword.trim()) { onError("Enter your staff password to authorize product archiving."); return; }

    setRemoveProductSaving(true);
    setProductStatusUpdatingId(removeProductTarget.id);
    onError("");
    try {
      const authorizationToken = await authorizePosAction("INVENTORY_ADJUSTMENT", removeProductPassword);
      const result = await apiRequest("/admin/inventory/products/" + removeProductTarget.id + "/archive", {
        method: "POST",
        headers: { "X-Admin-Action-Authorization": authorizationToken },
        body: JSON.stringify({ idempotencyKey: newIdempotencyKey(), reason: removeProductReason.trim() }),
      });
      const removedName = removeProductTarget.name || "Product";
      setRemoveProductTarget(null);
      setRemoveProductPassword("");
      setRemoveProductReason("");
      await Promise.all([loadProducts(), loadInventoryBalances(), loadArchivedProducts(), onRefreshCatalog()]);
      onNotice(removedName + " archived. " + Number(result.archivedOnHandQuantity || 0) + " on-hand unit(s) and " + Number(result.preservedReservedQuantity || 0) + " reserved unit(s) were preserved. No stock was deducted.");
    } catch (err) {
      onError(err.message || "Unable to archive product.");
    } finally {
      setRemoveProductSaving(false);
      setProductStatusUpdatingId(null);
    }
  };

  const adjustProductEditStock = async (event) => {
    event.preventDefault();
    onError("");
    if (!productEditTarget?.id) { onError("Choose a product first."); return; }
    if (stockCountActive) { onError("Cancel or post the active stock count before adjusting inventory."); return; }
    if (!locationId) { onError("Choose an active POS inventory location first."); return; }
    if (!productEditStockVariantId) { onError("Choose a product variant."); return; }
    const quantityDelta = Number(productEditStockDelta);
    if (!Number.isInteger(quantityDelta) || quantityDelta === 0 || Math.abs(quantityDelta) > 1000000) {
      onError("Enter a non-zero whole-number stock adjustment. Use a positive number to add stock or a negative number to remove stock.");
      return;
    }
    if (!productEditStockReason.trim()) { onError("Enter a reason for this stock adjustment."); return; }
    if (!productEditStockPassword.trim()) { onError("Enter your staff password to authorize the stock adjustment."); return; }

    setProductEditStockSaving(true);
    try {
      const authorizationToken = await authorizePosAction("INVENTORY_ADJUSTMENT", productEditStockPassword);
      const result = await apiRequest("/admin/inventory/adjust", {
        method: "POST",
        headers: { "X-Admin-Action-Authorization": authorizationToken },
        body: JSON.stringify({
          locationId: Number(locationId),
          variantId: Number(productEditStockVariantId),
          quantityDelta,
          idempotencyKey: newIdempotencyKey(),
          reason: productEditStockReason.trim(),
        }),
      });
      setProductEditStockDelta("");
      setProductEditStockPassword("");
      await Promise.all([onRefreshCatalog(), loadInventoryBalances()]);
      onNotice(`Stock adjusted. On hand: ${result.onHandQuantity}; available: ${result.availableQuantity}.`);
    } catch (err) {
      onError(err.message || "Unable to adjust product stock.");
    } finally {
      setProductEditStockSaving(false);
    }
  };

  const deleteProduct = async (product) => {
    if (!product?.id || !window.confirm(`Delete "${product.name || "this product"}" from the product catalogue? This may deactivate it while retaining inventory and sales history.`)) return;
    try {
      await apiRequest(`/admin/products/${product.id}`, { method: "DELETE" });
      onNotice("Product deleted from the POS product list.");
      await loadProducts();
      await onRefreshCatalog();
    } catch (err) {
      onError(err.message || "Unable to delete product.");
    }
  };

  const loadVariants = useCallback(async (productId) => {
    if (!productId) { setVariants([]); return; }
    setVariantsLoading(true);
    try {
      const data = await apiRequest(`/admin/products/${productId}/variants`);
      const list = Array.isArray(data) ? data : [];
      setVariants(list);
      setSelectedVariantId((current) => current && list.some((v) => String(v.id) === String(current) && v.active)
        ? current : (list.find((v) => v.active)?.id ? String(list.find((v) => v.active).id) : ""));
    } catch (err) { onError(err.message); }
    finally { setVariantsLoading(false); }
  }, [onError]);

  useEffect(() => {
    const refresh = () => { loadProducts(); loadInventoryBalances(); };
    window.addEventListener("nmk:pos-products-updated", refresh);
    return () => window.removeEventListener("nmk:pos-products-updated", refresh);
  }, [loadProducts, loadInventoryBalances]);
  useEffect(() => {
    if (staffRole === "ADMIN" || staffRole === "MANAGER") loadInventoryBalances();
    else setInventoryBalances([]);
  }, [loadInventoryBalances, staffRole]);
  useEffect(() => {
    if (staffRole === "ADMIN" || staffRole === "MANAGER") loadProducts();
    else { setProducts([]); setSelectedProductId(""); setVariants([]); setSelectedVariantId(""); }
  }, [loadProducts, staffRole]);
  useEffect(() => {
    if ((staffRole === "ADMIN" || staffRole === "MANAGER") && selectedProductId) loadVariants(selectedProductId);
    else setVariants([]);
  }, [selectedProductId, loadVariants, staffRole]);
  useEffect(() => { loadStockCount(); }, [loadStockCount]);
  useEffect(() => { loadLowStock(); }, [loadLowStock]);
  useEffect(() => { loadMovementHistory(0); }, [loadMovementHistory]);
  useEffect(() => { loadProcurement(); }, [loadProcurement]);
  useEffect(() => {
    if (supplierBillPayload?.supplierId) {
      setSelectedSupplierId(String(supplierBillPayload.supplierId));
      setSupplierBillForm({
        invoiceNumber: supplierBillPayload.invoiceNumber || "",
        invoiceDate: supplierBillPayload.invoiceDate || "",
        amount: String(supplierBillPayload.amount || ""),
        billType: supplierBillPayload.billType || "GOODS",
        purchaseOrderId: supplierBillPayload.purchaseOrderId ? String(supplierBillPayload.purchaseOrderId) : "",
      });
    }
  }, [supplierBillPayload]);
  useEffect(() => {
    if (pendingSupplierPaymentRecord.current?.supplierId) {
      setSelectedSupplierId(String(pendingSupplierPaymentRecord.current.supplierId));
    }
    if (pendingSupplierCreditNoteRecord.current?.supplierId) {
      setSelectedSupplierId(String(pendingSupplierCreditNoteRecord.current.supplierId));
    }
  }, []);
  useEffect(() => {
    if (staffRole === "ADMIN") loadSupplierBills();
  }, [staffRole, loadSupplierBills]);
  useEffect(() => {
    if (!purchaseOrderPayload) return;
    setSelectedSupplierId(String(purchaseOrderPayload.supplierId));
    setLocationId(String(purchaseOrderPayload.locationId));
    setPurchaseOrderNotes(purchaseOrderPayload.notes || "");
    setPurchaseOrderItems(purchaseOrderPayload.items.map((item) => ({
      variantId: String(item.variantId),
      orderedQuantity: String(item.orderedQuantity),
      unitCost: String(item.unitCost),
    })));
  }, [purchaseOrderPayload]);


  const updateProductSpec = (key, value) => setProductForm((current) => ({ ...current, specifications: { ...current.specifications, [key]: value } }));

  const createProduct = async (event) => {
    event.preventDefault();
    onError("");
    if (stockCountActive) { onError("Cancel or post the active stock count before changing the catalogue."); return; }
    if (!productForm.category || (!String(productForm.category).toLowerCase().includes("lens") && !productForm.gender)) { onError("Choose a category and gender."); return; }
    const isContactLens = String(productForm.category || "").trim().toLowerCase().includes("contact lens");
    const isLensProduct = String(productForm.category || "").trim().toLowerCase().includes("lens");
    const isAccessory = productForm.category === "Accessories";
    const needsSizeAndColor = !isLensProduct && !isAccessory;
    const power = String(productForm.specifications?.power || "").trim();
    if (isContactLens && !power) { onError("Enter the contact lens power."); return; }
    if (needsSizeAndColor && (!initialVariant.size || !initialVariant.color.trim())) { onError("Choose the first variant size and enter its colour."); return; }
    if (!Number.isInteger(Number(initialVariant.stockQuantity)) || Number(initialVariant.stockQuantity) < 0) { onError("Opening stock must be a whole number of 0 or more."); return; }
    if (Number(initialVariant.stockQuantity) > 0 && (!locationId || !receiptPassword.trim() || !initialVariant.unitCost || Number(initialVariant.unitCost) <= 0 || !/^[0-9]{1,10}(?:\.[0-9]{1,4})?$/.test(initialVariant.unitCost))) { onError("Choose a POS location, enter a positive unit cost (up to four decimals), and authorize the opening-stock receipt."); return; }
    if (!Number.isFinite(Number(productForm.price)) || Number(productForm.price) < 0) { onError("Enter a valid selling price."); return; }
    const specifications = Object.fromEntries(Object.entries(productForm.specifications || {}).filter(([, value]) => value != null && value !== "" && !(Array.isArray(value) && value.length === 0)));
    const productName = String(specifications.brand || specifications.productType || productForm.category).trim();
    const body = { name: productName, category: productForm.category, gender: isLensProduct ? null : productForm.gender, description: productForm.description.trim() || null, price: Number(productForm.price), imageUrl: productForm.imageUrl.trim() || null, stockQuantity: 0, specifications, active: productForm.active !== false };
    setProductSaving(true);
    try {
      const created = await apiRequest("/admin/products", { method: "POST", body: JSON.stringify(body) });
      if (!created?.id) throw new Error("Product was created, but the server did not return its ID. Check the product before retrying to avoid duplicates.");
      const slug = (value) => String(value || "").trim().toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 18) || "STANDARD";
      const attributes = isContactLens ? { power } : isLensProduct ? {} : {
        ...(initialVariant.size ? { size: initialVariant.size } : {}),
        ...(initialVariant.color.trim() ? { color: initialVariant.color.trim() } : {}),
      };
      const variantName = isContactLens ? "Power " + power
        : isLensProduct ? "Standard"
        : [initialVariant.size, initialVariant.color.trim()].filter(Boolean).join(" / ") || "Standard";
      const sku = ("NMK-" + created.id + "-" + (isContactLens ? "POWER-" + slug(power) : isLensProduct ? "UNIT" : slug(initialVariant.size) + "-" + slug(initialVariant.color)) + "-" + Date.now()).slice(0, 100);
      try {
        const createdVariant = await apiRequest("/admin/products/" + created.id + "/variants", { method: "POST", body: JSON.stringify({ sku, variantName, attributes }) });
        if (Number(initialVariant.stockQuantity) > 0) {
          const authorizationToken = await authorizePosAction("INVENTORY_RECEIPT", receiptPassword);
          await apiRequest("/admin/inventory/receive", { method: "POST", headers: { "X-Admin-Action-Authorization": authorizationToken }, body: JSON.stringify({ locationId: Number(locationId), variantId: Number(createdVariant.id), quantity: Number(initialVariant.stockQuantity), unitCost: Number(initialVariant.unitCost).toFixed(4), idempotencyKey: newIdempotencyKey(), reason: "Opening stock during product creation" }) });
        }
      } catch (variantError) {
        await loadProducts();
        throw new Error("The product was created, but the first variant or its opening-stock receipt failed. Check the product and variant before trying again to avoid duplicates. If the variant exists, use the POS Stock Receipt section to add its stock. " + variantError.message);
      }
      setProductForm({ category: "", gender: "", description: "", price: "", imageUrl: "", active: true, specifications: {} });
      setInitialVariant({ size: "", color: "", stockQuantity: "", unitCost: "" });
      setReceiptPassword("");
      await loadProducts();
      setSelectedProductId(String(created.id));
      setVariants([]);
      setSelectedVariantId("");
      await onRefreshCatalog();
      setProductModalOpen(false);
      onNotice(Number(initialVariant.stockQuantity) > 0 ? "Product, first variant and opening stock created for the selected POS location." : "Product and first variant created with zero opening stock.");
    } catch (err) { onError(err.message || "Unable to create product."); }
    finally { setProductSaving(false); }
  };

  const createVariant = async (event) => {
    event.preventDefault();
    onError("");
    if (stockCountActive) { onError("Cancel or post the active stock count before changing the catalogue."); return; }
    if (!selectedProductId) { onError("Choose an existing product before creating a variant."); return; }
    if (!variantForm.size || !variantForm.color.trim()) { onError("Choose a size and enter a colour."); return; }
    if (!Number.isInteger(Number(variantForm.stockQuantity)) || Number(variantForm.stockQuantity) < 0) { onError("Variant stock must be a whole number of 0 or more."); return; }
    if (Number(variantForm.stockQuantity) > 0 && (!locationId || !receiptPassword.trim() || !variantForm.unitCost || Number(variantForm.unitCost) <= 0 || !/^[0-9]{1,10}(?:\.[0-9]{1,4})?$/.test(variantForm.unitCost))) { onError("Choose a POS location, enter a positive unit cost (up to four decimals), and authorize this variant receipt."); return; }
    const slug = (value) => String(value).trim().toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 18);
    const sku = "NMK-" + selectedProductId + "-" + slug(variantForm.size) + "-" + slug(variantForm.color) + "-" + Date.now();
    const variantName = variantForm.size + " / " + variantForm.color.trim();
    const body = { sku, barcode: variantForm.barcode.trim() || null, variantName, attributes: { size: variantForm.size, color: variantForm.color.trim() } };
    setVariantSaving(true);
    try {
      const created = await apiRequest("/admin/products/" + selectedProductId + "/variants", { method: "POST", body: JSON.stringify(body) });
      if (created?.id) setSelectedVariantId(String(created.id));
      await loadVariants(selectedProductId);
      setVariantForm({ size: "", color: "", barcode: "", stockQuantity: "", unitCost: "" });
      if (Number(variantForm.stockQuantity) > 0) {
        try {
          const authorizationToken = await authorizePosAction("INVENTORY_RECEIPT", receiptPassword);
          await apiRequest("/admin/inventory/receive", { method: "POST", headers: { "X-Admin-Action-Authorization": authorizationToken }, body: JSON.stringify({ locationId: Number(locationId), variantId: Number(created.id), quantity: Number(variantForm.stockQuantity), unitCost: Number(variantForm.unitCost).toFixed(4), idempotencyKey: newIdempotencyKey(), reason: "Opening stock during variant creation" }) });
        } catch (stockError) {
          throw new Error(`Variant ${created.variantName || variantName} was created, but its stock was not recorded. Do not create it again; use the Stock Receipt section to add stock. ${stockError.message}`);
        }
      }
      setReceiptPassword("");
      await loadVariants(selectedProductId);
      if (created?.id) setSelectedVariantId(String(created.id));
      await onRefreshCatalog();
      setVariantModalProduct(null);
      onNotice(Number(variantForm.stockQuantity) > 0 ? "Variant " + (created?.variantName || variantName) + " and its stock were added to the selected POS location." : "Variant " + (created?.variantName || variantName) + " created with zero opening stock.");
    } catch (err) { onError(err.message || "Unable to create variant."); }
    finally { setVariantSaving(false); }
  };
  const receiveStock = async (event) => {
    event.preventDefault();
    onError("");
    if (!receiptPayload.current && stockCountActive) { onError("Inventory is frozen while a physical stock count is active."); return; }
    if (!receiptPayload.current && !locationId) { onError("Choose an active inventory location."); return; }
    if (!receiptPayload.current && !selectedVariantId) { onError("Create or select an active variant first."); return; }
    if (!receiptPayload.current && (!Number.isInteger(Number(quantity)) || Number(quantity) <= 0)) {
      onError("Stock quantity must be a positive whole number."); return;
    }
    if (!receiptPayload.current && !reason.trim()) { onError("A stock receipt reason is required."); return; }
    const rawReceiptUnitCost = String(receiptUnitCost ?? "").trim();
    if (!receiptPayload.current && (!/^[0-9]{1,10}(?:\.[0-9]{1,4})?$/.test(rawReceiptUnitCost)
      || !Number.isFinite(Number(rawReceiptUnitCost)) || Number(rawReceiptUnitCost) <= 0)) {
      onError("Enter a positive purchase unit cost with no more than four decimal places.");
      return;
    }

    if (!receiptPayload.current) {
      receiptPayload.current = {
        locationId: Number(locationId),
        variantId: Number(selectedVariantId),
        quantity: Number(quantity),
        unitCost: Number(receiptUnitCost).toFixed(4),
        idempotencyKey: newIdempotencyKey(),
        reason: reason.trim(),
      };
      savePendingOperation("nmk.pos.pending-inventory-receipt.v1", receiptPayload.current);
    }
    setReceiptSaving(true);
    try {
      const authorizationToken = await authorizePosAction("INVENTORY_RECEIPT", receiptPassword);
      const result = await apiRequest("/admin/inventory/receive", {
        method: "POST", headers: { "X-Admin-Action-Authorization": authorizationToken }, body: JSON.stringify(receiptPayload.current)
      });
      receiptPayload.current = null;
      sessionStorage.removeItem("nmk.pos.pending-inventory-receipt.v1");
      setReceiptRetry(false);
      setReceiptPassword("");
      setQuantity("1");
      setReceiptUnitCost("");
      await onRefreshCatalog();
      onNotice(`Stock received. Available quantity is now ${result.availableQuantity}.`);
    } catch (err) {
      if (!err.status || err.status >= 500 || err.status === 409) {
        setReceiptRetry(true);
        onError(`${err.message} Retry this exact receipt to safely reuse its idempotency key.`);
      } else {
        receiptPayload.current = null;
        sessionStorage.removeItem("nmk.pos.pending-inventory-receipt.v1");
        setReceiptRetry(false);
        onError(err.message);
      }
    } finally { setReceiptSaving(false); }
  };

  const loadDirectProcurementReport = useCallback(async () => {
    if (!locationId || !procurementReportFrom || !procurementReportTo) return;
    setDirectProcurementReportLoading(true);
    try {
      const report = await apiRequest("/admin/procurement/direct-receipts/report?locationId=" + encodeURIComponent(locationId)
        + "&from=" + encodeURIComponent(procurementReportFrom) + "&to=" + encodeURIComponent(procurementReportTo));
      setDirectProcurementReport(report);
    } catch (err) { onError(err.message); }
    finally { setDirectProcurementReportLoading(false); }
  }, [locationId, procurementReportFrom, procurementReportTo, onError]);

  const loadDirectSupplierReturns = useCallback(async () => {
    if (!locationId) { setDirectSupplierReturns([]); return; }
    setDirectSupplierReturnsLoading(true);
    try {
      const rows = await apiRequest("/admin/procurement/direct-returns?locationId=" + encodeURIComponent(locationId));
      setDirectSupplierReturns(Array.isArray(rows) ? rows : []);
    } catch (err) { onError(err.message); }
    finally { setDirectSupplierReturnsLoading(false); }
  }, [locationId, onError]);

  const loadDirectGoodsReceipts = useCallback(async () => {
    if (!locationId) { setDirectGoodsReceipts([]); return; }
    setDirectGoodsReceiptsLoading(true);
    try {
      const rows = await apiRequest("/admin/procurement/direct-receipts?locationId=" + encodeURIComponent(locationId));
      setDirectGoodsReceipts(Array.isArray(rows) ? rows : []);
    } catch (err) { onError(err.message); }
    finally { setDirectGoodsReceiptsLoading(false); }
  }, [locationId, onError]);

  const openDirectGoodsReceipt = async (receiptId) => {
    try {
      const detail = await apiRequest("/admin/procurement/direct-receipts/" + receiptId);
      setSelectedDirectReceipt(detail);
    } catch (err) { onError(err.message); }
  };

  useEffect(() => { loadDirectGoodsReceipts(); loadDirectSupplierReturns(); }, [loadDirectGoodsReceipts, loadDirectSupplierReturns]);
  useEffect(() => {
    const pending = directReturnPendingPayload;
    if (pending?.directGoodsReceiptId) {
      setDirectReturnQuantities(Object.fromEntries((pending.items || []).map(item => [item.variantId, String(item.quantity)])));
      setDirectReturnReason(pending.reason || "Supplier return");
      if (!selectedDirectReceipt) {
        apiRequest("/admin/procurement/direct-receipts/" + pending.directGoodsReceiptId)
          .then(setSelectedDirectReceipt).catch(err => onError(err.message));
      }
    }
  }, [directReturnPendingPayload, selectedDirectReceipt, onError]);
  useEffect(() => {
    const payload = directGrnPendingPayload;
    const item = payload?.items?.[0];
    if (payload && item) setDirectGrnForm(v => ({ ...v, supplierId: String(payload.supplierId), variantId: String(item.variantId),
      expectedQuantity: String(item.expectedQuantity), receivedQuantity: String(item.receivedQuantity),
      acceptedQuantity: String(item.acceptedQuantity), damagedQuantity: (Number(item.damagedQuantity) === 0 ? "" : String(item.damagedQuantity)),
      missingQuantity: (Number(item.missingQuantity) === 0 ? "" : String(item.missingQuantity)), unitCost: String(item.unitCost || ""),
      reason: payload.reason || "Supplier delivery", batchNumber: item.batchNumber || "", serialNumber: item.serialNumber || "" }));
    setDirectGrnExtraItems((payload?.items || []).slice(1).map(item => ({
      variantId: String(item.variantId), expectedQuantity: String(item.expectedQuantity), receivedQuantity: String(item.receivedQuantity),
      acceptedQuantity: String(item.acceptedQuantity), damagedQuantity: (Number(item.damagedQuantity) === 0 ? "" : String(item.damagedQuantity)),
      missingQuantity: (Number(item.missingQuantity) === 0 ? "" : String(item.missingQuantity)), unitCost: String(item.unitCost || ""),
      batchNumber: item.batchNumber || "", serialNumber: item.serialNumber || ""
    })));
  }, [directGrnPendingPayload]);

  const submitDirectSupplierReturn = async (event) => {
    event.preventDefault();
    if (!selectedDirectReceipt?.id && !directReturnPendingRef.current) return;
    let payload = directReturnPendingRef.current;
    if (!payload) {
      const items = (selectedDirectReceipt.items || [])
        .filter(item => Number(directReturnQuantities[item.variantId] || 0) > 0)
        .map(item => ({ variantId: Number(item.variantId), quantity: Number(directReturnQuantities[item.variantId]) }));
      if (!items.length || items.some(item => !Number.isInteger(item.quantity) || item.quantity < 1)) {
        onError("Enter at least one positive whole-number return quantity."); return;
      }
      payload = { directGoodsReceiptId: selectedDirectReceipt.id, reason: directReturnReason.trim(),
        idempotencyKey: newIdempotencyKey(), items };
      directReturnPendingRef.current = payload;
      setDirectReturnPendingPayload(payload);
      savePendingOperation("nmk.pos.pending-direct-return.v1", payload);
    }
    setDirectReturnSaving(true);
    try {
      const token = await authorizePosAction("SUPPLIER_RETURN", directReturnPassword);
      const result = await apiRequest("/admin/procurement/direct-returns", {
        method: "POST", headers: { "X-Admin-Action-Authorization": token }, body: JSON.stringify(payload)
      });
      directReturnPendingRef.current = null; setDirectReturnPendingPayload(null);
      sessionStorage.removeItem("nmk.pos.pending-direct-return.v1");
      setSelectedDirectReceipt(null); setDirectReturnQuantities({}); setDirectReturnPassword("");
      await loadDirectGoodsReceipts(); await loadDirectSupplierReturns(); await onRefreshCatalog();
      onNotice("Supplier return " + result.returnNumber + " recorded. Returned quantities were removed from available stock.");
    } catch (err) {
      onError(err.message + " Retry the exact same supplier return; its idempotency key is retained.");
    } finally { setDirectReturnSaving(false); }
  };

  const submitDirectGoodsReceipt = async (event) => {
    event.preventDefault();
    onError("");
    if (stockCountActive && !directGrnDraft && !directGrnPendingRef.current) { onError("Inventory is frozen while a physical stock count is active."); return; }
    if (!directGrnDraft) {
      let payload = directGrnPendingRef.current;
      if (!payload) {
        const f = directGrnForm;
        const lines = [f, ...directGrnExtraItems];
        if (!locationId || !f.supplierId || lines.some(line => !line.variantId)) { onError("Choose a store, supplier and an Admin catalogue variant for every GRN line."); return; }
        if (!f.reason.trim()) { onError("A receipt reason is required."); return; }
        const items = [];
        for (const line of lines) {
          const expected = Number(line.expectedQuantity), received = Number(line.receivedQuantity);
          const accepted = Number(line.acceptedQuantity), damaged = Number(line.damagedQuantity);
          const missing = Math.max(0, expected - received);
          if (![expected, received, accepted, damaged].every(Number.isInteger) || expected < 1 || received < 0 || received > expected
              || accepted < 0 || damaged < 0 || received !== accepted + damaged) {
            onError("Every GRN line must have expected ≥ received, and received = accepted + damaged."); return;
          }
          items.push({ variantId: Number(line.variantId), expectedQuantity: expected, receivedQuantity: received,
            acceptedQuantity: accepted, damagedQuantity: damaged, missingQuantity: missing,
            unitCost: Number(line.unitCost || 0), batchNumber: (line.batchNumber || "").trim() || null,
            serialNumber: (line.serialNumber || "").trim() || null });
        }
        if (new Set(items.map(item => item.variantId)).size !== items.length) { onError("Each variant can appear only once in a goods receipt."); return; }
        payload = { supplierId: Number(f.supplierId), locationId: Number(locationId), reason: f.reason.trim(),
          idempotencyKey: newIdempotencyKey(), items };
        directGrnPendingRef.current = payload;
        setDirectGrnPendingPayload(payload);
        savePendingOperation("nmk.pos.pending-direct-grn.v1", payload);
      }
      setDirectGrnSaving(true);
      try {
        const draft = await apiRequest("/admin/procurement/direct-receipts", { method: "POST", body: JSON.stringify(payload) });
        directGrnPendingRef.current = null; setDirectGrnPendingPayload(null);
        sessionStorage.removeItem("nmk.pos.pending-direct-grn.v1");
        setDirectGrnDraft(draft);
        onNotice("Goods receipt draft created. Review the quantities, then confirm it to post accepted stock.");
        setDirectGrnSaving(false);
        return;
      } catch (err) {
        if (err.status && err.status < 500 && err.status !== 409) {
          directGrnPendingRef.current = null; setDirectGrnPendingPayload(null);
          sessionStorage.removeItem("nmk.pos.pending-direct-grn.v1");
          onError(err.message);
        } else onError(err.message + " Retry the exact same GRN draft; its idempotency key is retained.");
        setDirectGrnSaving(false); return;
      }
    }
    setDirectGrnSaving(true);
    try {
      const token = await authorizePosAction("GOODS_RECEIPT", directGrnPassword);
      const confirmed = await apiRequest("/admin/procurement/direct-receipts/" + directGrnDraft.id + "/confirm", {
        method: "POST", headers: { "X-Admin-Action-Authorization": token }
      });
      setDirectGrnDraft(null);
      setDirectGrnPassword("");
      setDirectGrnForm({ supplierId: directGrnForm.supplierId, variantId: "", expectedQuantity: "1", receivedQuantity: "1", acceptedQuantity: "1", damagedQuantity: "", missingQuantity: "", unitCost: "", reason: "Supplier delivery", batchNumber: "", serialNumber: "" });
      setDirectGrnExtraItems([]);
      await onRefreshCatalog();
      await loadDirectGoodsReceipts();
      onNotice("Goods receipt " + confirmed.receiptNumber + " confirmed. Accepted stock has been posted to inventory.");
    } catch (err) { onError(err.message); }
    finally { setDirectGrnSaving(false); }
  };

  const adjustStock = async (event) => {
    event.preventDefault();
    onError("");
    const delta = Number(adjustmentDelta);
    if (!adjustmentPayload.current && stockCountActive) { onError("Inventory is frozen while a physical stock count is active."); return; }
    if (!adjustmentPayload.current && !locationId) { onError("Choose an active inventory location."); return; }
    if (!adjustmentPayload.current && !selectedVariantId) { onError("Choose an active variant before adjusting stock."); return; }
    if (!adjustmentPayload.current && (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 1000000)) {
      onError("Adjustment must be a non-zero whole number between -1,000,000 and 1,000,000.");
      return;
    }
    if (!adjustmentPayload.current && !adjustmentReason.trim()) { onError("A stock adjustment reason is required."); return; }

    if (!adjustmentPayload.current) {
      adjustmentPayload.current = {
        locationId: Number(locationId),
        variantId: Number(selectedVariantId),
        quantityDelta: delta,
        idempotencyKey: newIdempotencyKey(),
        reason: adjustmentReason.trim(),
      };
      savePendingOperation("nmk.pos.pending-inventory-adjustment.v1", adjustmentPayload.current);
    }
    setAdjustmentSaving(true);
    try {
      const authorizationToken = await authorizePosAction("INVENTORY_ADJUSTMENT", adjustmentPassword);
      const result = await apiRequest("/admin/inventory/adjust", {
        method: "POST", headers: { "X-Admin-Action-Authorization": authorizationToken }, body: JSON.stringify(adjustmentPayload.current)
      });
      adjustmentPayload.current = null;
      sessionStorage.removeItem("nmk.pos.pending-inventory-adjustment.v1");
      setAdjustmentRetry(false);
      setAdjustmentPassword("");
      setAdjustmentDelta("");
      await onRefreshCatalog();
      onNotice(`Stock adjusted. On hand: ${result.onHandQuantity}; available: ${result.availableQuantity}.`);
    } catch (err) {
      if (!err.status || err.status >= 500 || err.status === 409) {
        setAdjustmentRetry(true);
        onError(`${err.message} Retry the exact same adjustment to safely reuse its idempotency key.`);
      } else {
        adjustmentPayload.current = null;
        sessionStorage.removeItem("nmk.pos.pending-inventory-adjustment.v1");
        setAdjustmentRetry(false);
        onError(err.message);
      }
    } finally { setAdjustmentSaving(false); }
  };

  const openSupplierDetails = async (supplier) => {
    setSupplierDetailsTarget(supplier);
    setSupplierDetailsHistory([]);
    setSupplierDetailsError("");
    setSupplierDetailsLoading(true);
    try {
      let bills = [];
      let page = 0;
      let hasNext = true;
      while (hasNext) {
        const response = await apiRequest(`/admin/procurement/suppliers/${encodeURIComponent(supplier.id)}/bills?page=${page}&size=100`);
        const rows = Array.isArray(response?.content) ? response.content : Array.isArray(response) ? response : [];
        bills = bills.concat(rows);
        hasNext = Boolean(response?.hasNext);
        page += 1;
        if (!response?.content) hasNext = false;
      }
      const history = await Promise.all(bills.map(async (bill) => {
        const [paymentResult, itemResult] = await Promise.allSettled([
          apiRequest(`/admin/procurement/supplier-bills/${bill.id}/payments`),
          bill.directGoodsReceiptId ? apiRequest(`/admin/procurement/supplier-bills/${bill.id}/items`) : Promise.resolve([]),
        ]);
        return {
          ...bill,
          payments: paymentResult.status === "fulfilled" && Array.isArray(paymentResult.value) ? paymentResult.value : [],
          paymentHistoryUnavailable: paymentResult.status === "rejected",
          supplyItems: itemResult.status === "fulfilled" && Array.isArray(itemResult.value) ? itemResult.value : [],
        };
      }));
      setSupplierDetailsHistory(history);
    } catch (err) {
      setSupplierDetailsError(err.message || "Unable to load supplier history.");
    } finally {
      setSupplierDetailsLoading(false);
    }
  };

  const selectedProduct = products.find((product) => String(product.id) === String(selectedProductId));
  const stockRows = catalog.find((product) => String(product.productId) === String(selectedProductId))?.variants || [];
  const procurementVariants = catalog.flatMap((product) => (product.variants || []).map((variant) => ({
    ...variant, productName: product.name,
  })));
  const visibleSuppliers = suppliers.filter((supplier) => [supplier.name, supplier.contactName, supplier.phone, supplier.email, supplier.gstin, supplier.address, supplier.paymentTerms]
    .filter(Boolean).join(" ").toLowerCase().includes(supplierDirectorySearch.trim().toLowerCase()));
  const supplierBillSupplierOptions = [...new Map([
    ...suppliers.map((supplier) => [String(supplier.id), { id: supplier.id, name: supplier.name }]),
    ...supplierBills.filter((bill) => bill.supplierId != null).map((bill) => [String(bill.supplierId), { id: bill.supplierId, name: bill.supplierName || "Supplier" }]),
  ]).values()].sort((a, b) => a.name.localeCompare(b.name));
  const filteredSupplierBills = supplierBills.filter((bill) => {
    const outstanding = Number(bill.outstandingAmount || 0);
    const settled = Number(bill.paidAmount || 0) + Number(bill.creditedAmount || 0);
    const matchesSupplier = supplierBillSupplierFilter === "ALL" ||
      String(bill.supplierId) === String(supplierBillSupplierFilter);
    if (!matchesSupplier) return false;
    if (supplierBillFilter === "FINISHED") return outstanding <= 0;
    if (supplierBillFilter === "PENDING") return outstanding > 0 && settled <= 0;
    if (supplierBillFilter === "NON_FINISHED") return outstanding > 0;
    return true;
  });

  return (
    <>
      {supplierDetailsTarget && createPortal(
        <div className="pos-supplier-details-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSupplierDetailsTarget(null); }}>
          <section className="pos-supplier-details-modal" role="dialog" aria-modal="true" aria-labelledby="supplier-details-title">
            <header className="pos-supplier-details-header">
              <div><span>SUPPLIER PROFILE</span><h2 id="supplier-details-title">{supplierDetailsTarget.name}</h2><p>{supplierDetailsTarget.active ? "Active supplier" : "Inactive supplier"} · {supplierDetailsTarget.phone || "Mobile number not recorded"}</p></div>
              <button type="button" className="pos-button secondary compact" onClick={() => setSupplierDetailsTarget(null)}><X size={16}/> Close</button>
            </header>
            <div className="pos-supplier-details-body">
              <h3>Supplier information</h3>
              <div className="pos-supplier-details-grid">
                {[
                  ["Contact person", supplierDetailsTarget.contactName], ["Mobile number", supplierDetailsTarget.phone],
                  ["Email", supplierDetailsTarget.email], ["Address", supplierDetailsTarget.address],
                  ["GSTIN", supplierDetailsTarget.gstin], ["Payment terms", supplierDetailsTarget.paymentTerms],
                  ["Bank name", supplierDetailsTarget.bankName], ["Account holder", supplierDetailsTarget.bankAccountName],
                  ["Account number", supplierDetailsTarget.bankAccountNumber], ["IFSC", supplierDetailsTarget.bankIfsc],
                  ["Notes", supplierDetailsTarget.notes], ["Supplier status", supplierDetailsTarget.active ? "Active" : "Inactive"],
                ].map(([label, value]) => <div key={label}><small>{label}</small><strong>{value || "—"}</strong></div>)}
              </div>
              <div className="pos-supplier-details-history-heading"><div><h3>Supply and bill history</h3><p>Supplier bills, linked stock receipts and recorded payments.</p></div><span>{supplierDetailsHistory.length} bills</span></div>
              {supplierDetailsLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin"/><span>Loading supplier history…</span></div>
                : supplierDetailsError ? <p className="pos-report-note">{supplierDetailsError}</p>
                : !supplierDetailsHistory.length ? <div className="pos-empty-state"><FileText/><span>No supplier bills or recorded supply history found.</span></div>
                : supplierDetailsHistory.map((bill) => <article className="pos-supplier-details-bill" key={bill.id}>
                  <div className="pos-supplier-details-bill-top"><div><strong>{bill.invoiceNumber || `Bill #${bill.id}`}</strong><small>{bill.invoiceDate || "Date unavailable"} · {bill.directGoodsReceiptId ? `Stock receipt #${bill.directGoodsReceiptId}` : "Manual supplier bill"}</small></div><strong>{money(bill.amount)}</strong></div>
                  <div className="pos-supplier-details-bill-totals"><span>Paid: {money(bill.paidAmount)}</span><span>Credited: {money(bill.creditedAmount)}</span><span>Outstanding: {money(bill.outstandingAmount)}</span><b>{Number(bill.outstandingAmount || 0) <= 0 ? "Finished" : Number(bill.paidAmount || 0) + Number(bill.creditedAmount || 0) > 0 ? "Non-finished" : "Pending"}</b></div>
                  {bill.supplyItems?.length > 0 && <div className="pos-supplier-details-supply"><strong>Received supply</strong>{bill.supplyItems.map((item) => <div key={item.id}><span>{item.productName || "Product"} · {item.variantName || item.sku || "—"}</span><b>Qty {item.acceptedQuantity ?? "—"}</b></div>)}</div>}
                  {bill.payments?.length ? <div className="pos-supplier-details-payments"><strong>Payments</strong>{bill.payments.map((payment) => <div key={payment.id}><span>{payment.paidAt ? new Date(payment.paidAt).toLocaleString("en-IN") : "Date unavailable"} · {payment.paymentMethod || "—"}</span><b>{money(payment.amount)}</b><small>{payment.reference || "No reference"}{payment.recordedByUsername ? ` · ${payment.recordedByUsername}` : ""}</small></div>)}</div>
                    : <small className="pos-supplier-details-no-payments">{bill.paymentHistoryUnavailable ? "Payment history could not be loaded." : "No confirmed payments recorded."}</small>}
                </article>)}
            </div>
          </section>
        </div>, document.body
      )}
      {createPortal(
              <nav className="pos-inventory-subnav" aria-label={view === "suppliers" ? "Supplier management sections" : "Inventory sections"}>
                <div className="pos-inventory-subnav-inner">
                  {(view === "suppliers" ? [
                    { id: "supplier-management", label: "Supplier Directory", icon: Truck },
                    { id: "supplier-stock-receiving", label: "Receive Stock", icon: Package },
                    ...(staffRole === "ADMIN" ? [{ id: "supplier-accounts-payable", label: "Supplier Accounts Payable", icon: FileText }] : []),
                    { id: "supplier-procurement-reports", label: "Procurement Reports", icon: BarChart3 },
                  ] : [
                    { id: "inventory-stock-count", label: "Physical Stock Count", icon: ClipboardCheck },
                    { id: "inventory-products", label: "Product Management", icon: Package },
                    { id: "inventory-archived-products", label: "Archived Products", icon: Package },
                    { id: "inventory-low-stock", label: "Low Stock Alerts", icon: AlertTriangle },
                    { id: "inventory-reports", label: "Inventory Reports", icon: BarChart3 },
                    ...(staffRole === "ADMIN" ? [{ id: "inventory-opening-cost", label: "Opening Cost Setup", icon: FileText }] : []),
                    { id: "inventory-movements", label: "Stock Movement History", icon: History },
                  ]).map((item, index, items) => {
                    const Icon = item.icon;
                    return <span key={item.id} className="pos-inventory-subnav-item"><button type="button"
                      className={`pos-inventory-subnav-link ${activeInventorySection === item.id ? "active" : ""}`}
                      aria-current={activeInventorySection === item.id ? "location" : undefined}
                      onClick={() => {
                        setActiveInventorySection(item.id);
                        if (item.id === "inventory-archived-products" && !archivedProductsLoaded) loadArchivedProducts();
                        // The inventory workspace is a single-view terminal: render only the selected section.
                      }}>
                      <Icon size={14} /> <span>{item.label}</span>
                    </button>{index < items.length - 1 && <span className="pos-inventory-subnav-separator">/</span>}</span>;
                  })}
                </div>
              </nav>
      , navHost || document.body)}
    <section className="pos-inventory-workspace">


      <section id="inventory-stock-count" style={{ display: view === "suppliers" || activeInventorySection !== "inventory-stock-count" ? "none" : undefined }} className="pos-inventory-card pos-stock-count-card">
        <div className="pos-inventory-card-heading"><ClipboardCheck size={18} /><div><h3>Physical stock count</h3><p>Freeze stock movements, count every sellable variant and post verified variances to the stock ledger.</p></div></div>
        {stockCountLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Checking active stock count…</span></div>
          : !stockCount ? (
            <div className="pos-stock-count-start">
              <label>Reason for count<input value={stockCountReason} onChange={(event) => setStockCountReason(event.target.value)} maxLength={400} placeholder="Monthly physical inventory count" /></label>
              <button type="button" className="pos-button primary" onClick={startStockCount} disabled={stockCountSaving || !locationId || !stockCountReason.trim()}>
                {stockCountSaving ? "Starting…" : "Start physical count"}
              </button>
            </div>
          ) : (
            <>
              <div className="pos-stock-count-summary">
                <span>Session #{stockCount.id} · {String(stockCount.status || "IN_PROGRESS").replaceAll("_", " ")}</span>
                <strong>{Number(stockCount.countedLineCount || 0)} / {Number(stockCount.lineCount || 0)} counted · {Number(stockCount.varianceLineCount || 0)} variances</strong>
              </div>
              {stockCount.status === "POSTED" && <p className="pos-retry-note">Posted by {stockCount.postedByUsername || "—"} · {stockCount.postedAt ? new Date(stockCount.postedAt).toLocaleString("en-IN") : "time unavailable"}</p>}
              {stockCount.status === "CANCELLED" && <p className="pos-retry-note">Cancelled by {stockCount.cancelledByUsername || "—"} · {stockCount.cancelledAt ? new Date(stockCount.cancelledAt).toLocaleString("en-IN") : "time unavailable"}</p>}
              <div className="pos-stock-count-table">
                <table><thead><tr><th>Product / SKU</th><th>Expected</th><th>Counted</th><th>Variance</th><th></th></tr></thead>
                  <tbody>{(stockCount.lines || []).map((line) => <tr key={line.id}>
                    <td><strong>{line.productName}</strong><small>{line.variantName} · {line.sku}</small></td>
                    <td>{line.snapshotOnHand}</td>
                    <td>{stockCount.status === "COUNTING"
                      ? <>
                          <input type="number" min="0" step="1" value={stockCountDrafts[line.id] ?? (line.countedQuantity ?? "")}
                            onChange={(event) => setStockCountDrafts((current) => ({ ...current, [line.id]: event.target.value }))}
                            disabled={stockCountSaving || Boolean(line.countedByUsername && line.countedByUsername.toLowerCase() !== currentStaffUsername.toLowerCase())} />
                          {line.countedByUsername && <small>Counted by {line.countedByUsername}</small>}
                        </>
                      : <>{line.countedQuantity}{line.countedByUsername && <small>Counted by {line.countedByUsername}</small>}</>}</td>
                    <td>{line.variance == null ? "—" : <strong className={line.variance === 0 ? "" : line.variance > 0 ? "pos-count-positive" : "pos-count-negative"}>{line.variance > 0 ? "+" : ""}{line.variance}</strong>}</td>
                    <td>{stockCount.status === "COUNTING" && <button type="button" className="pos-button secondary compact" onClick={() => saveStockCountLine(line)} disabled={stockCountSaving || stockCountDrafts[line.id] == null || Boolean(line.countedByUsername && line.countedByUsername.toLowerCase() !== currentStaffUsername.toLowerCase())}>Save</button>}</td>
                  </tr>)}</tbody>
                </table>
              </div>
              <div className="pos-stock-count-actions">
                {stockCount.status === "READY_FOR_REVIEW" && <label className="pos-action-password">Password to post
                  <input type="password" autoComplete="current-password" value={stockCountPostPassword}
                    onChange={(event) => setStockCountPostPassword(event.target.value)} disabled={stockCountSaving} />
                </label>}
                {stockCountActive && <label className="pos-action-password">Password to cancel
                  <input type="password" autoComplete="current-password" value={stockCountCancelPassword}
                    onChange={(event) => setStockCountCancelPassword(event.target.value)} disabled={stockCountSaving} />
                </label>}
                {stockCount.status === "COUNTING" && <button type="button" className="pos-button primary" onClick={submitStockCount} disabled={stockCountSaving || stockCount.countedLineCount !== stockCount.lineCount}>Submit for review</button>}
                {stockCount.status === "READY_FOR_REVIEW" && <button type="button" className="pos-button primary" onClick={postStockCount} disabled={stockCountSaving || currentStaffPreparedCount || !stockCountPostPassword.trim()}>Post stock variances</button>}
                {stockCountActive && <button type="button" className="pos-button secondary" onClick={cancelStockCount} disabled={stockCountSaving || !stockCountCancelPassword.trim()}>Cancel count</button>}
                {["POSTED", "CANCELLED"].includes(stockCount.status) && <button type="button" className="pos-button secondary" onClick={() => setStockCount(null)}>Start another count</button>}
              </div>
              {stockCount.status === "READY_FOR_REVIEW" && (
                <p className="pos-retry-note">
                  {currentStaffPreparedCount
                    ? "You started, counted or submitted this session. A different manager or administrator must review and post it."
                    : `Submitted by ${stockCount.submittedByUsername || "staff"}. You can independently review and post this count.`}
                </p>
              )}
              <p className="pos-retry-note">Stock receiving, adjustments, online reservations and POS sales are blocked until this count is posted or cancelled.</p>
            </>
          )}
      </section>

      <section id="inventory-procurement" style={{ display: view === "inventory" ? "none" : undefined }} className="pos-inventory-card pos-procurement-card">
        <div id="supplier-management-directory" style={{ display: activeInventorySection === "supplier-management" ? undefined : "none" }}>
          <div className="pos-inventory-card-heading"><Truck size={18} /><div><h3>Supplier Directory</h3><p>Register suppliers and search or inspect their saved contact, tax and bank details.</p></div>
            <button type="button" className="pos-button secondary compact" onClick={loadProcurement} disabled={procurementLoading}><RefreshCw size={14} /> Refresh</button>
          </div>
          <div className="pos-supplier-workspace-tabs" role="tablist" aria-label="Supplier directory sections">
            <button type="button" role="tab" aria-selected={supplierDirectoryTab === "register"} className={supplierDirectoryTab === "register" ? "active" : ""} onClick={() => { setSupplierDirectoryTab("register"); setSupplierDetailsTarget(null); }}>Register Supplier</button>
            <button type="button" role="tab" aria-selected={supplierDirectoryTab === "registered"} className={supplierDirectoryTab === "registered" ? "active" : ""} onClick={() => setSupplierDirectoryTab("registered")}>Registered Suppliers <span>{suppliers.length}</span></button>
          </div>
          <div className="pos-procurement-grid">
          <form className="pos-procurement-form" style={{ display: supplierDirectoryTab === "register" ? undefined : "none" }} onSubmit={createSupplier}>
            <h4>Suppliers · {supplierEditId ? "Edit supplier" : "Register supplier"}</h4>
            <label>Supplier name<input value={supplierName} onChange={(event) => setSupplierName(event.target.value)} maxLength={200} required placeholder="Supplier business name" /></label>
            <div className="pos-inventory-fields">
              <label>Contact person<input value={supplierContact} onChange={(event) => setSupplierContact(event.target.value)} maxLength={120} placeholder="Optional" /></label>
              <label>Mobile number<input type="tel" value={supplierPhone} onChange={(event) => setSupplierPhone(event.target.value.replace(/\D/g, "").slice(0, 10))} inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} minLength={10} required placeholder="10-digit mobile number" /></label>
              <label>Email<input type="email" value={supplierEmail} onChange={(event) => setSupplierEmail(event.target.value)} maxLength={160} placeholder="Optional" /></label>
              <label>Address<input value={supplierAddress} onChange={(event) => setSupplierAddress(event.target.value)} maxLength={500} placeholder="Optional" /></label>
              <label>GSTIN<input value={supplierGstin} onChange={e=>setSupplierGstin(e.target.value.toUpperCase())} maxLength={20} /></label>
              <label>Payment terms<input value={supplierPaymentTerms} onChange={e=>setSupplierPaymentTerms(e.target.value)} maxLength={120} placeholder="e.g. Net 30" /></label>
              <label>Bank name<input value={supplierBankName} onChange={e=>setSupplierBankName(e.target.value)} maxLength={120} /></label>
              <label>Account holder<input value={supplierBankAccountName} onChange={e=>setSupplierBankAccountName(e.target.value)} maxLength={160} /></label>
              <label>Account number<input value={supplierBankAccountNumber} onChange={e=>setSupplierBankAccountNumber(e.target.value)} maxLength={40} /></label>
              <label>IFSC<input value={supplierBankIfsc} onChange={e=>setSupplierBankIfsc(e.target.value.toUpperCase())} maxLength={20} /></label>
              <label>Notes<input value={supplierNotes} onChange={e=>setSupplierNotes(e.target.value)} maxLength={1000} /></label>
            </div>
            <button type="submit" className="pos-button secondary" disabled={procurementSaving}>{procurementSaving ? "Saving…" : supplierEditId ? "Update supplier" : "Save supplier"}</button>
          </form>
          <section className="pos-supplier-bills" style={{ display: supplierDirectoryTab === "registered" ? undefined : "none" }}>
            <h4>Registered suppliers</h4>
            <label className="pos-supplier-directory-search">Search suppliers<input value={supplierDirectorySearch} onChange={(event) => setSupplierDirectorySearch(event.target.value)} placeholder="Search name, contact, phone, email or GSTIN" /></label>
            {suppliers.length === 0 ? <p>No suppliers registered yet.</p> : visibleSuppliers.length === 0 ? <p>No suppliers match this search.</p> : visibleSuppliers.map((supplier) => <article className="pos-supplier-bill-card" key={supplier.id}>
              <div><strong>{supplier.name}</strong><span>{supplier.contactName || "No contact"} · {supplier.phone || "No phone"} · {supplier.gstin || "GSTIN not added"}</span><span>{supplier.paymentTerms || "Payment terms not set"}</span></div>
              <div className="pos-procurement-form-actions">
                <button type="button" className="pos-button secondary compact" onClick={() => openSupplierDetails(supplier)}>View details</button>
                <button type="button" className="pos-button secondary compact" onClick={() => {
                  setSupplierDirectoryTab("register"); setSupplierDetailsTarget(null);
                  setSupplierEditId(supplier.id); setSupplierName(supplier.name || ""); setSupplierContact(supplier.contactName || "");
                  setSupplierPhone(supplier.phone || ""); setSupplierEmail(supplier.email || ""); setSupplierAddress(supplier.address || "");
                  setSupplierGstin(supplier.gstin || ""); setSupplierPaymentTerms(supplier.paymentTerms || "");
                  setSupplierBankName(supplier.bankName || ""); setSupplierBankAccountName(supplier.bankAccountName || "");
                  setSupplierBankAccountNumber(supplier.bankAccountNumber || ""); setSupplierBankIfsc(supplier.bankIfsc || "");
                  setSupplierNotes(supplier.notes || "");
                }}>Edit</button>
                {staffRole === "ADMIN" && <button type="button" className="pos-button secondary compact" onClick={() => { setSelectedSupplierId(String(supplier.id)); setSupplierPayablesTab("bills"); setActiveInventorySection("supplier-accounts-payable"); }}>View bills</button>}
                <button type="button" className="pos-button secondary compact" onClick={async () => {
                  try { await apiRequest("/admin/procurement/suppliers/" + supplier.id + "/active", { method: "PATCH", body: JSON.stringify({ active: !supplier.active }) }); await loadProcurement(); }
                  catch (err) { onError(err.message); }
                }}>{supplier.active ? "Deactivate" : "Activate"}</button>
              </div>
            </article>)}
          </section>
          </div>

        </div>

        <section id="supplier-stock-receiving" style={{ display: activeInventorySection === "supplier-stock-receiving" ? undefined : "none" }} className="pos-inventory-card pos-supplier-management-embedded">
          <SupplierManagementPage
            api={{
              getJson: (url, message) => apiRequest(url.replace(API_BASE_URL, ""), { method: "GET" }),
              postJson: (url, body, authorizationToken, message) => apiRequest(url.replace(API_BASE_URL, ""), {
                method: "POST",
                body: JSON.stringify(body || {}),
                headers: authorizationToken ? { "X-Admin-Action-Authorization": authorizationToken } : {},
              }),
              authorizeAction: (password, action) => authorizePosAction(action, password),
            }}
            onNotice={onNotice}
            onProductCreated={onRefreshCatalog}
          />
        </section>
        {staffRole === "ADMIN" && <section id="inventory-payables" style={{ display: activeInventorySection === "supplier-accounts-payable" ? undefined : "none" }} className="pos-supplier-accounting">
          <div className="pos-panel-heading"><div><h4>Supplier Accounts Payable</h4><p>Record non-stock supplier expenses, settle bills created from accepted stock receipts, and track outstanding balances.</p></div>
            <button type="button" className="pos-button secondary compact" onClick={() => { loadSupplierBills(); }} disabled={supplierBillsLoading || supplierPayablesAgingLoading}><RefreshCw size={14} /> Refresh bills</button>
          </div>
          <div className="pos-supplier-workspace-tabs" role="tablist" aria-label="Supplier accounts payable sections">
            <button type="button" role="tab" aria-selected={supplierPayablesTab === "add"} className={supplierPayablesTab === "add" ? "active" : ""} onClick={() => setSupplierPayablesTab("add")}>Add Payable</button>
            <button type="button" role="tab" aria-selected={supplierPayablesTab === "bills"} className={supplierPayablesTab === "bills" ? "active" : ""} onClick={() => setSupplierPayablesTab("bills")}>Supplier Bills <span>{supplierBills.length}</span></button>
          </div>
          <div className="pos-supplier-accounting-grid">
            <form className="pos-procurement-form" style={{ display: supplierPayablesTab === "add" ? undefined : "none" }} onSubmit={submitSupplierBill}>
              <h5>Other supplier bill · Add payable</h5>
              <label>Supplier<select value={selectedSupplierId} onChange={(event) => setSelectedSupplierId(event.target.value)} disabled={Boolean(supplierBillPayload)} required>
                <option value="">Choose supplier</option>
                {suppliers.filter((supplier) => supplier.active).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
              </select></label>
              <label>Bill type (optional)<input value={supplierBillForm.billTypeLabel} onChange={(event) => setSupplierBillForm((current) => ({ ...current, billTypeLabel: event.target.value }))} maxLength={80} placeholder="e.g. Transport, maintenance, service" disabled={Boolean(supplierBillPayload)} /></label>
              <div className="pos-inventory-fields">
                <label>Bill amount (₹)<input type="number" min="0.01" step="0.01" value={supplierBillForm.amount} onChange={(event) => setSupplierBillForm((current) => ({ ...current, amount: event.target.value }))} required disabled={Boolean(supplierBillPayload)} /></label>
              </div>
              <label className="pos-action-password">Administrator password
                <input type="password" autoComplete="current-password" value={supplierBillPassword} onChange={(event) => setSupplierBillPassword(event.target.value)} disabled={supplierBillSaving} />
              </label>
              <button type="submit" className="pos-button primary" disabled={supplierBillSaving || !selectedSupplierId || !supplierBillPassword.trim()}>
                {supplierBillSaving ? "Posting…" : supplierBillPayload ? "Retry same bill" : "Post supplier bill"}
              </button>
              {supplierBillPayload && <p className="pos-retry-note">Pending retry: {supplierBillPayload.invoiceNumber} · {money(supplierBillPayload.amount)}. Retry the exact same details; editing is locked to prevent duplicate invoices.</p>}
            </form>
            <div className="pos-supplier-bills" style={{ display: supplierPayablesTab === "bills" ? undefined : "none" }}>
              <div className="pos-supplier-bills-heading">
                <div><h5>Supplier Bills</h5><p>All suppliers · Filter by supplier or settlement status</p></div>
                <span>{filteredSupplierBills.length} shown</span>
              </div>

              <div className="pos-report-filters pos-supplier-bill-filter-control">
                <label htmlFor="supplier-bill-supplier-filter">Supplier
                  <select id="supplier-bill-supplier-filter" value={supplierBillSupplierFilter} onChange={(event) => setSupplierBillSupplierFilter(event.target.value)}>
                    <option value="ALL">All suppliers</option>
                    {supplierBillSupplierOptions.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
                  </select>
                </label>
                <label htmlFor="supplier-bill-status-filter">Status
                  <select id="supplier-bill-status-filter" value={supplierBillFilter} onChange={(event) => setSupplierBillFilter(event.target.value)}>
                    <option value="ALL">All bills</option>
                    <option value="PENDING">Pending</option>
                    <option value="NON_FINISHED">Non-finished</option>
                    <option value="FINISHED">Finished</option>
                  </select>
                </label>
                <span>{filteredSupplierBills.length} / {supplierBills.length} bills</span>
              </div>
              {supplierBillsLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Loading supplier bills…</span></div>
                : !supplierBills.length ? <div className="pos-empty-state"><FileText /><span>No supplier bills have been recorded.</span></div>
                  : !filteredSupplierBills.length ? <div className="pos-empty-state"><FileText /><span>No bills in this status.</span></div>
                  : filteredSupplierBills.map((bill) => <article className="pos-supplier-bill-card" key={bill.id}>
                    <div><strong>{bill.invoiceNumber}</strong><span>{bill.supplierName || "Supplier"} · {bill.billTypeLabel || String(bill.billType || "SUPPLIER BILL").replaceAll("_", " ")} · {bill.directGoodsReceiptId ? "Stock receipt " + bill.directGoodsReceiptId : "Manual supplier bill"} · {bill.invoiceDate} · {Number(bill.outstandingAmount) <= 0 ? "Finished" : Number(bill.paidAmount || 0) + Number(bill.creditedAmount || 0) > 0 ? "Partially settled" : "Pending"}</span></div>
                    <div className="pos-supplier-bill-totals"><span>Bill {money(bill.amount)}</span><span>Paid {money(bill.paidAmount)}</span><span>Credited {money(bill.creditedAmount)}</span><strong>Due {money(bill.outstandingAmount)}</strong></div>
                    <div className="pos-procurement-form-actions">
                      {bill.directGoodsReceiptId && <button type="button" className="pos-button secondary compact" onClick={() => loadSupplierBillItems(bill)}>Accepted products</button>}
                      <button type="button" className="pos-button secondary compact" onClick={() => loadSupplierPaymentHistory(bill.id)}>Payment history</button>
                      <button type="button" className="pos-button secondary compact" onClick={() => loadSupplierCreditNotes(bill.id)}>Credit notes</button>
                      {bill.billType === "LANDED_COST" && <button type="button" className="pos-button secondary compact" onClick={() => loadLandedCostAllocations(bill.id)}>View allocations</button>}
                      {Number(bill.outstandingAmount) > 0 && <>
                        <button type="button" className="pos-button secondary compact" onClick={() => beginSupplierCreditNote(bill)}>Record credit note</button>
                        <button type="button" className="pos-button primary compact" onClick={() => beginSupplierPayment(bill)}>Record payment</button>
                      </>}
                    </div>
                  </article>)}
              {supplierBillItemsTarget && createPortal(<div className="pos-supplier-action-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setSupplierBillItemsTarget(null); setSupplierBillItems([]); } }}>
                <section className="pos-supplier-action-modal" role="dialog" aria-modal="true" aria-labelledby="supplier-accepted-products-title">
                  <header><div><span>SUPPLIER BILL</span><h3 id="supplier-accepted-products-title">Accepted products</h3><p>{supplierBillItemsTarget.supplierName || "Supplier"} · {supplierBillItemsTarget.invoiceNumber}</p></div><button type="button" className="pos-button secondary compact" onClick={() => { setSupplierBillItemsTarget(null); setSupplierBillItems([]); }}>Close</button></header>
                  <div className="pos-supplier-action-body">{supplierBillItemsLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin"/>Loading accepted products…</div> : !supplierBillItems.length ? <div className="pos-empty-state"><Package/>No accepted product lines were recorded for this bill.</div> : <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>Product / SKU</th><th>Accepted qty</th><th>Unit cost</th><th>Line amount</th></tr></thead><tbody>{supplierBillItems.map((item) => <tr key={item.id}><td>{item.productName}<small>{item.variantName} · {item.sku}</small></td><td>{item.acceptedQuantity}</td><td>{money(item.unitCost)}</td><td>{money(item.lineAmount)}</td></tr>)}</tbody></table></div>}</div>
                </section>
              </div>, document.body)}
              {supplierPaymentHistoryBillId && createPortal(<div className="pos-supplier-action-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setSupplierPaymentHistoryBillId(null); setSupplierPaymentHistory([]); } }}>
                <section className="pos-supplier-action-modal" role="dialog" aria-modal="true" aria-labelledby="supplier-payment-history-title">
                  <header><div><span>SUPPLIER BILL #{supplierPaymentHistoryBillId}</span><h3 id="supplier-payment-history-title">Payment history</h3><p>Confirmed payments recorded against this bill</p></div><button type="button" className="pos-button secondary compact" onClick={() => { setSupplierPaymentHistoryBillId(null); setSupplierPaymentHistory([]); }}>Close</button></header>
                  <div className="pos-supplier-action-body">{supplierPaymentHistoryLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin"/>Loading payments…</div> : !supplierPaymentHistory.length ? <div className="pos-empty-state"><FileText/>No confirmed payments recorded.</div> : <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>Date</th><th>Method</th><th>Amount</th><th>Reference</th><th>Recorded by</th></tr></thead><tbody>{supplierPaymentHistory.map((payment) => <tr key={payment.id}><td>{payment.paidAt ? new Date(payment.paidAt).toLocaleString("en-IN") : "—"}</td><td>{payment.paymentMethod}</td><td>{money(payment.amount)}</td><td>{payment.reference || (payment.shiftId ? `Cash shift #${payment.shiftId}` : "—")}</td><td>{payment.createdByUsername}</td></tr>)}</tbody></table></div>}</div>
                </section>
              </div>, document.body)}
              {supplierCreditNotesBillId && createPortal(<div className="pos-supplier-action-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setSupplierCreditNotesBillId(null); setSupplierCreditNotes([]); } }}>
                <section className="pos-supplier-action-modal" role="dialog" aria-modal="true" aria-labelledby="supplier-credit-notes-title">
                  <header><div><span>SUPPLIER BILL #{supplierCreditNotesBillId}</span><h3 id="supplier-credit-notes-title">Credit notes</h3><p>Credits recorded against this supplier bill</p></div><button type="button" className="pos-button secondary compact" onClick={() => { setSupplierCreditNotesBillId(null); setSupplierCreditNotes([]); }}>Close</button></header>
                  <div className="pos-supplier-action-body">{supplierCreditNotesLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin"/>Loading credit notes…</div> : !supplierCreditNotes.length ? <div className="pos-empty-state"><FileText/>No credit notes recorded.</div> : <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>Date</th><th>Credit note</th><th>Amount</th><th>Reason</th><th>Supplier return</th></tr></thead><tbody>{supplierCreditNotes.map((note) => <tr key={note.id}><td>{note.issueDate}</td><td>{note.creditNoteNumber}</td><td>{money(note.amount)}</td><td>{note.reason}</td><td>{note.supplierReturnNumber || "—"}</td></tr>)}</tbody></table></div>}</div>
                </section>
              </div>, document.body)}
            </div>
          </div>
          {supplierCreditNoteTarget && createPortal(<div className="pos-supplier-action-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !supplierCreditNoteSaving) { setSupplierCreditNoteTarget(null); setSupplierCreditNotePayload(null); } }}>
            <form className="pos-supplier-action-modal pos-supplier-action-form" onSubmit={submitSupplierCreditNote} role="dialog" aria-modal="true" aria-labelledby="supplier-credit-note-form-title">
            <header><div><span>SUPPLIER BILL · {supplierCreditNoteTarget.invoiceNumber}</span><h3 id="supplier-credit-note-form-title">Record credit note</h3><p>Outstanding balance: {money(supplierCreditNoteTarget.outstandingAmount)}</p></div><button type="button" className="pos-button secondary compact" onClick={() => { if (!supplierCreditNoteSaving && !supplierCreditNotePayload) setSupplierCreditNoteTarget(null); }} disabled={supplierCreditNoteSaving || Boolean(supplierCreditNotePayload)}>Close</button></header><div className="pos-supplier-action-body">
            <div className="pos-inventory-fields">
              <label>Credit note number<input value={supplierCreditNoteForm.creditNoteNumber} onChange={(event) => setSupplierCreditNoteForm((current) => ({ ...current, creditNoteNumber: event.target.value }))} maxLength={100} disabled={Boolean(supplierCreditNotePayload)} required /></label>
              <label>Issue date<input type="date" value={supplierCreditNoteForm.issueDate} onChange={(event) => setSupplierCreditNoteForm((current) => ({ ...current, issueDate: event.target.value }))} disabled={Boolean(supplierCreditNotePayload)} required /></label>
              <label>Credit amount (₹)<input type="number" min="0.01" max={supplierCreditNoteTarget.outstandingAmount} step="0.01" value={supplierCreditNoteForm.amount} onChange={(event) => setSupplierCreditNoteForm((current) => ({ ...current, amount: event.target.value }))} disabled={Boolean(supplierCreditNotePayload)} required /></label>
              <label>Direct supplier return (optional)<select value={supplierCreditNoteForm.supplierReturnId} onChange={(event) => setSupplierCreditNoteForm((current) => ({ ...current, supplierReturnId: event.target.value }))} disabled={Boolean(supplierCreditNotePayload) || directSupplierReturnsLoading}>
                <option value="">No return linked</option>
                {directSupplierReturns.filter(row => String(row.supplierId) === String(suppliers.find(s => String(s.id) === String(selectedSupplierId))?.id)).map(row => <option key={row.id} value={row.id}>{row.returnNumber} · {row.receiptNumber}</option>)}
              </select></label>
            </div>
            <label>Reason<input value={supplierCreditNoteForm.reason} onChange={(event) => setSupplierCreditNoteForm((current) => ({ ...current, reason: event.target.value }))} maxLength={500} disabled={Boolean(supplierCreditNotePayload)} required /></label>
            <label className="pos-action-password">Administrator password
              <input type="password" autoComplete="current-password" value={supplierCreditNotePassword} onChange={(event) => setSupplierCreditNotePassword(event.target.value)} disabled={supplierCreditNoteSaving} />
            </label>
            <div className="pos-procurement-form-actions">
              <button type="button" className="pos-button secondary" onClick={() => { setSupplierCreditNoteTarget(null); setSupplierCreditNotePayload(null); pendingSupplierCreditNoteRecord.current = null; sessionStorage.removeItem("nmk.pos.pending-supplier-credit-note.v1"); }} disabled={supplierCreditNoteSaving || Boolean(supplierCreditNotePayload)}>Cancel</button>
              <button type="submit" className="pos-button primary" disabled={supplierCreditNoteSaving || !supplierCreditNotePassword.trim()}>{supplierCreditNoteSaving ? "Saving…" : supplierCreditNotePayload ? "Retry same credit note" : "Confirm credit note"}</button>
            </div>
            {supplierCreditNotePayload && <p className="pos-retry-note">A credit-note request is pending. Retry the exact same details to avoid duplicate credits.</p>}
            </div>
          </form></div>, document.body)}
          {supplierPaymentTarget && createPortal(<div className="pos-supplier-action-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !supplierPaymentSaving) { setSupplierPaymentTarget(null); setSupplierPaymentPayload(null); } }}>
            <form className="pos-supplier-action-modal pos-supplier-action-form" onSubmit={submitSupplierPayment} role="dialog" aria-modal="true" aria-labelledby="supplier-payment-form-title">
            <header><div><span>SUPPLIER BILL · {supplierPaymentTarget.invoiceNumber}</span><h3 id="supplier-payment-form-title">Record payment</h3><p>Outstanding balance: {money(supplierPaymentTarget.outstandingAmount)}</p></div><button type="button" className="pos-button secondary compact" onClick={() => { if (!supplierPaymentSaving && !supplierPaymentPayload) setSupplierPaymentTarget(null); }} disabled={supplierPaymentSaving || Boolean(supplierPaymentPayload)}>Close</button></header><div className="pos-supplier-action-body">
            <div className="pos-inventory-fields">
              <label>Payment amount (₹)<input type="number" min="0.01" max={supplierPaymentTarget.outstandingAmount} step="0.01" value={supplierPaymentAmount} onChange={(event) => setSupplierPaymentAmount(event.target.value)} disabled={Boolean(supplierPaymentPayload)} required /></label>
              <label>Method<select value={supplierPaymentMethod} onChange={(event) => setSupplierPaymentMethod(event.target.value)} disabled={Boolean(supplierPaymentPayload)}>
                <option value="BANK">Bank transfer</option><option value="UPI">UPI</option><option value="CHEQUE">Cheque</option><option value="CASH">Cash from open drawer</option><option value="OTHER">Other</option>
              </select></label>
              {supplierPaymentMethod !== "CASH" && <label>Payment reference (optional)<input value={supplierPaymentReference} onChange={(event) => setSupplierPaymentReference(event.target.value)} maxLength={160} disabled={Boolean(supplierPaymentPayload)} placeholder="Enter bank / UPI reference if available" /></label>}
            </div>
            {supplierPaymentMethod === "CASH" && <p className="pos-report-note">{shift?.status === "OPEN" ? `Cash payment will be recorded as an OUT movement in shift #${shift.id}.` : "A register shift must be open before a supplier cash payment can be recorded."}</p>}
            <label className="pos-action-password">Administrator password
              <input type="password" autoComplete="current-password" value={supplierPaymentPassword} onChange={(event) => setSupplierPaymentPassword(event.target.value)} disabled={supplierPaymentSaving} />
            </label>
            <div className="pos-procurement-form-actions">
              <button type="button" className="pos-button secondary" onClick={() => { setSupplierPaymentTarget(null); setSupplierPaymentPayload(null); pendingSupplierPaymentRecord.current = null; sessionStorage.removeItem("nmk.pos.pending-supplier-payment.v1"); }} disabled={supplierPaymentSaving || Boolean(supplierPaymentPayload)}>Cancel</button>
              <button type="submit" className="pos-button primary" disabled={supplierPaymentSaving || !supplierPaymentPassword.trim() || (supplierPaymentMethod === "CASH" && shift?.status !== "OPEN")}>{supplierPaymentSaving ? "Saving…" : supplierPaymentPayload ? "Retry same payment" : "Confirm payment"}</button>
            </div>
            {supplierPaymentPayload && <p className="pos-retry-note">A payment request is pending. Retry the exact same payment to avoid duplicate cash movement.</p>}
            </div>
          </form></div>, document.body)}
          {landedCostBillId && createPortal(<div className="pos-supplier-action-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setLandedCostBillId(null); setLandedCostAllocations([]); } }}>
            <section className="pos-supplier-action-modal" role="dialog" aria-modal="true" aria-labelledby="supplier-landed-cost-title">
              <header><div><span>SUPPLIER BILL #{landedCostBillId}</span><h3 id="supplier-landed-cost-title">Landed-cost allocations</h3><p>Cost distribution across received stock lines</p></div><button type="button" className="pos-button secondary compact" onClick={() => { setLandedCostBillId(null); setLandedCostAllocations([]); }}>Close</button></header>
              <div className="pos-supplier-action-body">{landedCostLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin"/>Loading allocations…</div> : <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>SKU</th><th>Received qty</th><th>Base goods value</th><th>Allocated cost</th><th>Derived landed unit cost</th></tr></thead><tbody>{landedCostAllocations.map((row) => <tr key={row.id}><td>{row.sku}</td><td>{row.receivedQuantity}</td><td>{money(row.baseGoodsValue)}</td><td>{money(row.allocatedAmount)}</td><td>{money(row.landedUnitCost)}</td></tr>)}</tbody></table></div>}</div>
            </section>
          </div>, document.body)}
          <p className="pos-report-note">Customer accounts receivable is disabled because POS sales must be fully paid. Landed-cost allocations are receipt-level records only; they do not yet update weighted-average inventory valuation or COGS. Supplier credit notes can be recorded against unpaid bill balances; unallocated supplier credits on fully paid bills and bank-statement reconciliation are not yet supported.</p>
        </section>}
        <section id="supplier-procurement-reports" style={{ display: activeInventorySection === "supplier-procurement-reports" ? undefined : "none" }} className="pos-inventory-card pos-procurement-card">
          <div className="pos-panel-heading"><div><h4>Procurement Reports</h4><p>Direct GRN receipts, damaged/missing quantities, supplier returns and recorded accepted-stock cost.</p></div></div>
          <div className="pos-report-filters">
            <label>From<input type="date" value={procurementReportFrom} onChange={e=>setProcurementReportFrom(e.target.value)} /></label>
            <label>To<input type="date" value={procurementReportTo} onChange={e=>setProcurementReportTo(e.target.value)} /></label>
            <button type="button" className="pos-button secondary compact" onClick={loadDirectProcurementReport} disabled={directProcurementReportLoading}>{directProcurementReportLoading ? "Loading…" : "Run report"}</button>
          </div>
          {directProcurementReport && <>
            <div className="pos-report-summary">
              <article><span>Accepted quantity</span><strong>{directProcurementReport.acceptedQuantity}</strong></article>
              <article><span>Returned quantity</span><strong>{directProcurementReport.returnedQuantity}</strong></article>
              <article><span>Damaged</span><strong>{directProcurementReport.damagedQuantity}</strong></article>
              <article><span>Missing</span><strong>{directProcurementReport.missingQuantity}</strong></article>
              <article><span>Accepted goods cost</span><strong>{money(directProcurementReport.receivedCost)}</strong></article>
              <article><span>Returned cost</span><strong>{money(directProcurementReport.returnedCost)}</strong></article>
              <article><span>Net GRN cost</span><strong>{money(directProcurementReport.netProcurementCost)}</strong></article>
              <article><span>Supplier invoice total</span><strong>{money(directProcurementReport.invoiceAmount)}</strong></article>
              <article><span>GST · CGST / SGST / IGST</span><strong>{money(directProcurementReport.cgst)} / {money(directProcurementReport.sgst)} / {money(directProcurementReport.igst)}</strong></article>
              <article><span>Invoice discounts / charges</span><strong>{money(directProcurementReport.discount)} / {money(directProcurementReport.charges)}</strong></article>
              <article><span>Supplier payments</span><strong>{money(directProcurementReport.supplierPayments)}</strong></article>
              <article><span>Supplier credits</span><strong>{money(directProcurementReport.creditedAmount)}</strong></article>
              <article><span>Outstanding payables</span><strong>{money(directProcurementReport.outstandingAmount)}</strong></article>
            </div>
            <div className="pos-history-table-wrap"><table className="pos-history-table">
              <thead><tr><th>Type</th><th>Reference</th><th>Supplier</th><th>Product / SKU</th><th>Expected</th><th>Received</th><th>Accepted / returned</th><th>Damaged</th><th>Missing</th><th>Unit cost</th><th>Recorded</th></tr></thead>
              <tbody>{(directProcurementReport.entries || []).map((row,index)=><tr key={row.reference + "-" + row.sku + "-" + index}>
                <td>{row.type}</td><td>{row.reference}</td><td>{row.supplierName}</td><td>{row.productName}<small>{row.variantName} · {row.sku}</small></td>
                <td>{row.expectedQuantity}</td><td>{row.receivedQuantity}</td><td>{row.acceptedQuantity}</td><td>{row.damagedQuantity}</td><td>{row.missingQuantity}</td><td>{money(row.unitCost)}</td>
                <td>{row.createdAt ? new Date(row.createdAt).toLocaleString("en-IN") : "—"}</td>
              </tr>)}</tbody>
            </table></div>
          </>}
        </section>
      </section>


      <section id="inventory-products" style={{ display: view === "suppliers" || !(staffRole === "ADMIN" || staffRole === "MANAGER") || activeInventorySection !== "inventory-products" ? "none" : undefined }} className="pos-inventory-card pos-stock-card">
        <div className="pos-inventory-card-heading"><Package size={18} /><div><h3>Product Management</h3><p>View, add, edit and deactivate products. Variant creation is available on each product.</p></div>
          <div className="pos-procurement-form-actions">
            <button type="button" className="pos-button secondary compact" onClick={() => { loadProducts(); loadInventoryBalances(); }} disabled={productsLoading || inventoryBalancesLoading}><RefreshCw size={14} /> Refresh</button>
            <button type="button" className="pos-button primary compact" onClick={() => onOpenProductEditor()} disabled={stockCountActive}><Plus size={14} /> Add Product</button>
          </div>
        </div>
          <div className="pos-product-search" style={{ margin: "12px 0", maxWidth: 420 }}>
            <input type="search" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Search products by name, ID, category or gender…" aria-label="Search POS inventory products" />
          </div>
          {productsLoading ? <p>Loading products…</p> : filteredProducts.length === 0 ? <p>{products.length === 0 ? "No products found." : "No products match your search."}</p> :
            <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>{productSortHeader("Product", "name")}</th><th>{productSortHeader("Category", "category")}</th><th>{productSortHeader("Gender", "gender")}</th><th>{productSortHeader("Price", "price")}</th><th>{productSortHeader("Stock", "stock")}</th><th>Actions</th></tr></thead><tbody>
              {filteredProducts.map((product) => <tr key={product.id}>
                <td><strong>{product.name}</strong><small>ID: {product.id}</small></td><td>{product.category || "—"}</td><td>{product.gender || product.specifications?.gender || "—"}</td><td>{money(product.price)}</td><td>{inventoryBalancesLoading ? "…" : (() => { const stock = getProductStockSummary(product.id); return <><span>Total across variants — On hand: {stock.onHand}</span><small style={{ display: "block" }}>Reserved: {stock.reserved} · Available: {stock.available}</small>{stock.variants.map((variant, index) => <small key={index} style={{ display: "block" }}>{variant.label}: OH {variant.onHand} · R {variant.reserved} · Avail {variant.available}</small>)}</>; })()}</td>
                <td><div className="pos-procurement-form-actions">
                  <button type="button" className="pos-button secondary compact" onClick={() => togglePosProductStatus(product)} disabled={productStatusUpdatingId != null || stockCountActive}>{productStatusUpdatingId === product.id ? "Updating…" : product.active === false ? "Activate" : "Deactivate"}</button>
                  <button type="button" className="pos-button secondary compact" onClick={() => { setSelectedProductId(String(product.id)); setVariantForm({ size: "", color: "", barcode: "", stockQuantity: "", unitCost: "" }); setReceiptPassword(""); setVariantModalProduct({ productId: product.id, name: product.name }); onError(""); }} disabled={product.active === false || stockCountActive}>Add Variant</button>
                  <button type="button" className="pos-button secondary compact" onClick={() => openProductEditor(product)} disabled={stockCountActive}>Edit</button>
                  {product.archivedAt == null && <button type="button" className="pos-product-remove-button" onClick={() => openProductRemoval(product)} disabled={productStatusUpdatingId != null || removeProductSaving || stockCountActive}>Archive Product</button>}
                </div></td>
              </tr>)}
            </tbody></table></div>}
      </section>

      <section id="inventory-archived-products" style={{ display: view === "suppliers" || !(staffRole === "ADMIN" || staffRole === "MANAGER") || activeInventorySection !== "inventory-archived-products" ? "none" : undefined }} className="pos-inventory-card pos-stock-card pos-archived-products">
          <div className="pos-panel-heading"><div><h4>Archived Products</h4><p>Available stock is written off and recorded in the stock ledger. Reservations remain attached to existing orders. Restoring does not recreate written-off stock.</p></div>
            <button type="button" className="pos-button secondary compact" onClick={loadArchivedProducts} disabled={archivedProductsLoading}><RefreshCw size={14} /> Refresh archived</button>
          </div>
          <div className="pos-product-search" style={{ margin: "12px 0", maxWidth: 420 }}>
            <input type="search" value={archivedSearch} onChange={(event) => setArchivedSearch(event.target.value)} placeholder="Search archived products…" aria-label="Search archived products" />
          </div>
          {archivedProductsLoading ? <p>Loading archived products…</p> : filteredArchivedProducts.length === 0 ? <p>{archivedProducts.length ? "No archived products match your search." : "No archived products found."}</p> :
            <div className="pos-history-table-wrap"><table className="pos-history-table">
              <thead><tr><th>{archivedSortHeader("Product", "name")}</th><th>{archivedSortHeader("Category", "category")}</th><th>{archivedSortHeader("Gender", "gender")}</th><th>{archivedSortHeader("Price", "price")}</th><th>{archivedSortHeader("Stock written off", "archivedStockQuantity")}</th><th>{archivedSortHeader("Archived on", "archivedAt")}</th><th>{archivedSortHeader("Reason", "archiveReason")}</th><th>Action</th></tr></thead>
              <tbody>{filteredArchivedProducts.map((product) => <tr key={product.id}>
                <td><strong>{product.name || product.specifications?.brand || product.category || "Product"}</strong><small>ID: {product.id}</small></td>
                <td>{product.category || "—"}</td><td>{product.gender || product.specifications?.gender || "—"}</td>
                <td>{money(product.price)}</td><td>{Number(product.archivedStockQuantity || 0)}</td>
                <td>{product.archivedAt ? new Date(product.archivedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—"}</td>
                <td>{product.archiveReason || "—"}</td>
                <td><button type="button" className="pos-button primary compact" onClick={() => restoreArchivedProduct(product)} disabled={archivedRestoreId != null}>{archivedRestoreId === product.id ? "Restoring…" : "Restore"}</button></td>
              </tr>)}</tbody>
            </table></div>}
          <p className="pos-retry-note">Restored products return to the active catalogue with any remaining order reservations intact. Receive stock before accepting new sales.</p>
      </section>

      {removeProductTarget && <div className="pos-modal-backdrop" role="presentation" onMouseDown={(event) => {
        if (event.target === event.currentTarget && !removeProductSaving) {
          setRemoveProductTarget(null);
          setRemoveProductPassword("");
        }
      }}>
        <section className="pos-procurement-modal pos-product-removal-modal" role="dialog" aria-modal="true" aria-labelledby="pos-remove-product-title">
          <div className="pos-modal-toolbar">
            <div><span className="pos-eyebrow">INVENTORY CONTROL</span><h2 id="pos-remove-product-title">Archive Product</h2></div>
            <button type="button" className="pos-icon-button" onClick={() => { setRemoveProductTarget(null); setRemoveProductPassword(""); }} disabled={removeProductSaving} aria-label="Close remove product"><X /></button>
          </div>
          <div className="pos-product-removal-warning">
            <AlertTriangle size={18} />
            <div><strong>{removeProductTarget.name}</strong><p>This switches the product off across active POS and customer catalogues. Existing on-hand and reserved quantities remain in inventory; no stock is deducted. Existing orders can still consume or release their reservations. Restore the product to make it sellable again.</p></div>
          </div>
          <p className="pos-product-removal-stock">Selected location — on hand: <strong>{getProductStockSummary(removeProductTarget.id).onHand}</strong>, reserved: <strong>{getProductStockSummary(removeProductTarget.id).reserved}</strong>, available: <strong>{getProductStockSummary(removeProductTarget.id).available}</strong>. This summary is for the selected location only. Available stock across all locations will be written off and recorded in the stock ledger. Reserved units remain tied to existing orders.</p>
          <form className="pos-inventory-form" onSubmit={confirmProductRemoval}>
            <label>Archive reason
              <textarea value={removeProductReason} onChange={(event) => setRemoveProductReason(event.target.value)} maxLength={450} rows={3} required disabled={removeProductSaving} placeholder="Why is this product being archived?" />
            </label>
            <label>Staff password
              <input type="password" value={removeProductPassword} onChange={(event) => setRemoveProductPassword(event.target.value)} autoComplete="current-password" required disabled={removeProductSaving} placeholder="Enter password to authorize" />
            </label>
            <div className="pos-procurement-form-actions">
              <button type="button" className="pos-button secondary" onClick={() => { setRemoveProductTarget(null); setRemoveProductPassword(""); }} disabled={removeProductSaving}>Cancel</button>
              <button type="submit" className="pos-button danger" disabled={removeProductSaving || !removeProductReason.trim() || !removeProductPassword.trim()}>{removeProductSaving ? "Archiving…" : "Confirm Archive Product"}</button>
            </div>
          </form>
        </section>
      </div>}
      {productEditTarget && createPortal(<div className="pos-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !productEditSaving && !productEditStockSaving) setProductEditTarget(null); }}>
        <section className="pos-procurement-modal pos-product-edit-workspace" role="dialog" aria-modal="true" aria-labelledby="pos-edit-product-title">
          <div className="pos-modal-toolbar"><div><span className="pos-eyebrow">PRODUCT CATALOGUE</span><h2 id="pos-edit-product-title">Edit Product</h2></div><button type="button" className="pos-icon-button" onClick={() => setProductEditTarget(null)} disabled={productEditSaving || productEditStockSaving} aria-label="Close edit product"><X /></button></div>
          <p>Update the same product details as Add Product. Stock quantity remains protected and is changed only through the password-authorized stock adjustment below.</p>
          <form className="pos-inventory-form" onSubmit={async (event) => {
            event.preventDefault();
            setProductEditSaving(true);
            try {
              await apiRequest(`/admin/products/${productEditTarget.id}`, {
                method: "PUT",
                body: JSON.stringify({
                  ...productEditForm,
                  gender: String(productEditForm.category || "").toLowerCase().includes("lens") ? null : productEditForm.gender,
                  name: String(productEditTarget.specifications?.brand || productEditTarget.specifications?.productType || productEditForm.category).trim(),
                  version: productEditTarget.version,
                  price: Number(productEditForm.price),
                  imageUrl: productEditTarget.imageUrl || null,
                  specifications: productEditTarget.specifications || {},
                }),
              });
              const selectedVariant = productEditVariants.find((variant) => String(variant.id) === String(productEditStockVariantId));
              if (selectedVariant && productEditForm.active && !String(productEditForm.category || "").toLowerCase().includes("lens") && productEditVariantForm.size && productEditVariantForm.color.trim()) {
                await apiRequest(`/admin/products/${productEditTarget.id}/variants/${selectedVariant.id}`, {
                  method: "PUT",
                  body: JSON.stringify({
                    sku: selectedVariant.sku,
                    barcode: selectedVariant.barcode || null,
                    variantName: `${productEditVariantForm.size} / ${productEditVariantForm.color.trim()}`,
                    attributes: { ...(selectedVariant.attributes || {}), size: productEditVariantForm.size, color: productEditVariantForm.color.trim() },
                    sellingPriceOverride: selectedVariant.sellingPriceOverride ?? null,
                  }),
                });
              }
              setProductEditTarget(null);
              await loadProducts();
              await onRefreshCatalog();
              onNotice("Product details and selected variant updated.");
            } catch (error) {
              onError(error.message);
            } finally {
              setProductEditSaving(false);
            }
          }}>
            <div className="pos-inventory-fields">
              {!String(productEditForm.category || "").toLowerCase().includes("lens") && <label>Gender / audience<select value={productEditForm.gender} onChange={(e) => setProductEditForm(v => ({ ...v, gender: e.target.value }))} required disabled={productEditSaving}><option value="">Select gender</option>{POS_PRODUCT_GENDERS.map(item => <option key={item} value={item}>{item}</option>)}</select></label>}
              <label>Category<select value={productEditForm.category} onChange={(e) => {
                const category = e.target.value;
                setProductEditForm(v => ({ ...v, category }));
                setProductEditTarget(current => ({ ...current, category, specifications: {} }));
              }} required disabled={productEditSaving}><option value="">Select category</option>{POS_PRODUCT_CATEGORIES.map(item => <option key={item} value={item}>{item}</option>)}</select></label>
            </div>
            <div className="pos-inventory-fields">
              {(POS_PRODUCT_SPECIFICATIONS[productEditForm.category] || []).map((field) => <label key={field.key}>{field.label}<input list={`pos-edit-spec-${field.key}`} value={productEditTarget.specifications?.[field.key] || ""} onChange={(event) => setProductEditTarget((current) => ({ ...current, specifications: { ...(current.specifications || {}), [field.key]: event.target.value } }))} disabled={productEditSaving} placeholder={`Enter ${field.label.toLowerCase()}`} /><datalist id={`pos-edit-spec-${field.key}`}>{(field.options || []).map((option) => <option key={option} value={option} />)}</datalist></label>)}
            </div>
            <div className="pos-inventory-fields">
              <label>Variant to edit<select value={productEditStockVariantId} onChange={(event) => {
                const nextId = event.target.value;
                const nextVariant = productEditVariants.find((variant) => String(variant.id) === String(nextId));
                setProductEditStockVariantId(nextId);
                setProductEditVariantForm({ size: String(nextVariant?.attributes?.size || ""), color: String(nextVariant?.attributes?.color || "") });
              }} disabled={productEditSaving || productEditVariantsLoading || !productEditVariants.length}>
                <option value="">{productEditVariantsLoading ? "Loading variants…" : "No editable variants"}</option>
                {productEditVariants.map((variant) => <option key={variant.id} value={variant.id}>{variant.variantName || variant.sku}</option>)}
              </select></label>
              {!String(productEditForm.category || "").toLowerCase().includes("lens") && <><label>First variant size<select value={productEditVariantForm.size} onChange={(event) => setProductEditVariantForm(current => ({ ...current, size: event.target.value }))} disabled={productEditSaving || !productEditForm.active || !productEditStockVariantId} required><option value="">Select size</option>{POS_VARIANT_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}</select></label>
              <label>First variant colour<input value={productEditVariantForm.color} onChange={(event) => setProductEditVariantForm(current => ({ ...current, color: event.target.value }))} maxLength={80} placeholder="Enter colour" required disabled={productEditSaving || !productEditForm.active || !productEditStockVariantId} /></label></>}
            </div>
            <div className="pos-inventory-fields">
              <label>Base selling price (₹)<input type="number" min="0" step="0.01" value={productEditForm.price} onChange={(e) => setProductEditForm(v => ({ ...v, price: e.target.value }))} required disabled={productEditSaving} /></label>
              {(() => {
                const stock = getProductStockSummary(productEditTarget.id);
                return (
                  <>
                    <label>On-hand · all variants<input type="number" value={stock.onHand} readOnly disabled /></label>
                    <label>Reserved · all variants<input type="number" value={stock.reserved} readOnly disabled /></label>
                    <label>Available · all variants<input type="number" value={stock.available} readOnly disabled /></label>
                  </>
                );
              })()}
            </div>
            <label>Description<textarea rows={3} maxLength={1000} value={productEditForm.description} onChange={(e) => setProductEditForm(v => ({ ...v, description: e.target.value }))} disabled={productEditSaving} /></label>
            
            <div className="pos-modal-actions"><button type="button" className="pos-button secondary" onClick={() => setProductEditTarget(null)} disabled={productEditSaving || productEditStockSaving}>Cancel</button><button type="submit" className="pos-button primary" disabled={productEditSaving || !productEditForm.category || (!String(productEditForm.category).toLowerCase().includes("lens") && !productEditForm.gender) || !productEditForm.price || (!String(productEditForm.category).toLowerCase().includes("lens") && productEditStockVariantId && (!productEditVariantForm.size || !productEditVariantForm.color.trim()))}>{productEditSaving ? "Saving…" : "Save changes"}</button></div>
          </form>
          <section className="pos-product-edit-stock-card" aria-labelledby="pos-edit-stock-title">
            <div className="pos-product-edit-stock-heading"><span className="pos-eyebrow">INVENTORY CONTROL</span><h3 id="pos-edit-stock-title">Adjust variant stock</h3></div>
            <p>Stock changes are recorded as inventory adjustments. Enter a positive quantity to add stock or a negative quantity to remove stock. A staff password is required for every adjustment.</p>
            {stockCountActive && <p className="pos-return-warning">Stock editing is locked while a physical stock count is active.</p>}
            <form className="pos-product-edit-stock-form" onSubmit={adjustProductEditStock}>
              <div className="pos-inventory-fields">
                <label>Variant
                  <select value={productEditStockVariantId} onChange={(event) => setProductEditStockVariantId(event.target.value)} disabled={productEditStockSaving || productEditVariantsLoading || stockCountActive} required>
                    <option value="">{productEditVariantsLoading ? "Loading variants…" : "Select variant"}</option>
                    {productEditVariants.map((variant) => <option key={variant.id} value={variant.id}>{variant.variantName || variant.sku || `Variant #${variant.id}`}{variant.sku ? ` · ${variant.sku}` : ""}</option>)}
                  </select>
                </label>
                <label>Stock change (+ add / − remove)
                  <input type="number" step="1" min="-1000000" max="1000000" value={productEditStockDelta} onChange={(event) => setProductEditStockDelta(event.target.value)} placeholder="e.g. 5 or -2" disabled={productEditStockSaving || stockCountActive} required />
                </label>
              </div>
              <label>Reason
                <input value={productEditStockReason} onChange={(event) => setProductEditStockReason(event.target.value)} maxLength={500} required disabled={productEditStockSaving || stockCountActive} />
              </label>
              <label>Staff password
                <input type="password" autoComplete="current-password" value={productEditStockPassword} onChange={(event) => setProductEditStockPassword(event.target.value)} placeholder="Password required for stock changes" required disabled={productEditStockSaving || stockCountActive} />
              </label>
              <div className="pos-modal-actions">
                <button type="submit" className="pos-button primary" disabled={productEditStockSaving || stockCountActive || productEditVariantsLoading || !productEditStockVariantId || !productEditStockDelta || !productEditStockPassword.trim()}>
                  {productEditStockSaving ? "Adjusting stock…" : "Confirm stock adjustment"}
                </button>
              </div>
            </form>
          </section>
        </section>
      </div>, document.body)}
      {purchaseOrderSubmitTarget && <div className="pos-modal-backdrop" role="presentation" onMouseDown={(event) => {
        if (event.target === event.currentTarget) closePurchaseOrderSubmit();
      }}>
        <section className="pos-procurement-modal" role="dialog" aria-modal="true" aria-labelledby="purchase-order-submit-title">
          <div className="pos-modal-toolbar"><div><span className="pos-eyebrow">PURCHASE ORDER</span><h2 id="purchase-order-submit-title">{purchaseOrderSubmitTarget.orderNumber}</h2></div>
            <button type="button" className="pos-icon-button" onClick={closePurchaseOrderSubmit} disabled={procurementSaving} aria-label="Close purchase order confirmation"><X /></button></div>
          <p>Submitting changes this draft into an order placed with the supplier. Confirm the order details before continuing.</p>
          <label className="pos-return-field">Confirm staff password<input type="password" autoComplete="current-password"
            value={purchaseOrderSubmitPassword} onChange={(event) => setPurchaseOrderSubmitPassword(event.target.value)}
            disabled={procurementSaving} placeholder="Required to submit purchase order" /></label>
          <div className="pos-modal-actions">
            <button type="button" className="pos-button secondary" onClick={closePurchaseOrderSubmit} disabled={procurementSaving}>Cancel</button>
            <button type="button" className="pos-button primary" onClick={submitPurchaseOrder}
              disabled={procurementSaving || !purchaseOrderSubmitPassword.trim()}>{procurementSaving ? "Submitting…" : "Confirm and submit order"}</button>
          </div>
        </section>
      </div>}

      {receivingOrder && <div className="pos-modal-backdrop" role="presentation" onMouseDown={(event) => {
        if (event.target === event.currentTarget && !goodsReceiptSaving && !goodsReceiptRetry) setReceivingOrder(null);
      }}>
        <section className="pos-procurement-modal" role="dialog" aria-modal="true" aria-labelledby="goods-receipt-title">
          <div className="pos-modal-toolbar"><div><span className="pos-eyebrow">GOODS RECEIPT</span><h2 id="goods-receipt-title">{receivingOrder.orderNumber}</h2></div>
            <button type="button" className="pos-icon-button" onClick={() => setReceivingOrder(null)} disabled={goodsReceiptSaving || goodsReceiptRetry} aria-label="Close goods receipt"><X /></button></div>
          <p>Enter quantities physically received. The backend rejects quantities above the outstanding order balance.</p>
          {procurementActionError && <p className="pos-return-error" role="alert">{procurementActionError}</p>}
          {receivingOrder.items.filter((item) => item.outstandingQuantity > 0).map((item) => <label className="pos-procurement-quantity-row" key={item.id}>
            <span><strong>{item.productName}</strong><small>{item.variantName} · {item.sku} · Outstanding {item.outstandingQuantity}</small></span>
            <input type="number" min="0" max={item.outstandingQuantity} step="1" value={goodsReceiptQuantities[item.id] || ""}
              onChange={(event) => setGoodsReceiptQuantities((current) => ({ ...current, [item.id]: Math.min(item.outstandingQuantity, Math.max(0, Number(event.target.value) || 0)) }))}
              disabled={goodsReceiptSaving || goodsReceiptRetry} />
          </label>)}
          <label className="pos-return-field">Receipt reason<input value={goodsReceiptReason} onChange={(event) => setGoodsReceiptReason(event.target.value)} maxLength={500} disabled={goodsReceiptSaving || goodsReceiptRetry} /></label>
          <label className="pos-return-field">Confirm staff password<input type="password" autoComplete="current-password"
            value={goodsReceiptPassword} onChange={(event) => setGoodsReceiptPassword(event.target.value)} disabled={goodsReceiptSaving}
            placeholder="Required to receive purchase order goods" /></label>
          {goodsReceiptRetry && <p className="pos-retry-note">Retry the exact same receipt. Its original idempotency key is retained.</p>}
          <div className="pos-modal-actions">
            <button type="button" className="pos-button secondary" onClick={() => setReceivingOrder(null)} disabled={goodsReceiptSaving || goodsReceiptRetry}>Cancel</button>
            <button type="button" className="pos-button primary" onClick={receivePurchaseOrderGoods} disabled={goodsReceiptSaving || (!goodsReceiptPayload && stockCountActive) || !goodsReceiptPassword.trim()}>{goodsReceiptSaving ? "Receiving…" : goodsReceiptRetry ? "Retry same receipt" : "Confirm goods receipt"}</button>
          </div>
        </section>
      </div>}

      {supplierReturnOrder && <div className="pos-modal-backdrop" role="presentation" onMouseDown={(event) => {
        if (event.target === event.currentTarget && !supplierReturnSaving && !supplierReturnRetry) setSupplierReturnOrder(null);
      }}>
        <section className="pos-procurement-modal" role="dialog" aria-modal="true" aria-labelledby="supplier-return-title">
          <div className="pos-modal-toolbar"><div><span className="pos-eyebrow">SUPPLIER RETURN</span><h2 id="supplier-return-title">{supplierReturnOrder.orderNumber}</h2></div>
            <button type="button" className="pos-icon-button" onClick={() => setSupplierReturnOrder(null)} disabled={supplierReturnSaving || supplierReturnRetry} aria-label="Close supplier return"><X /></button></div>
          <p>Return received goods to the supplier. The backend prevents returning more than the received quantity or removing reserved stock.</p>
          {procurementActionError && <p className="pos-return-error" role="alert">{procurementActionError}</p>}
          {supplierReturnOrder.items.filter((item) => item.receivedQuantity > item.returnedQuantity).map((item) => {
            const returnable = item.receivedQuantity - item.returnedQuantity;
            return <label className="pos-procurement-quantity-row" key={item.id}>
              <span><strong>{item.productName}</strong><small>{item.variantName} · {item.sku} · Returnable {returnable}</small></span>
              <input type="number" min="0" max={returnable} step="1" value={supplierReturnQuantities[item.id] || ""}
                onChange={(event) => setSupplierReturnQuantities((current) => ({ ...current, [item.id]: Math.min(returnable, Math.max(0, Number(event.target.value) || 0)) }))}
                disabled={supplierReturnSaving || supplierReturnRetry} />
            </label>;
          })}
          <label className="pos-return-field">Supplier return reason<input value={supplierReturnReason} onChange={(event) => setSupplierReturnReason(event.target.value)} maxLength={500} disabled={supplierReturnSaving || supplierReturnRetry} /></label>
          <label className="pos-return-field">Confirm staff password<input type="password" autoComplete="current-password"
            value={supplierReturnPassword} onChange={(event) => setSupplierReturnPassword(event.target.value)} disabled={supplierReturnSaving}
            placeholder="Required to return goods to supplier" /></label>
          {supplierReturnRetry && <p className="pos-retry-note">Retry the exact same supplier return. Its original idempotency key is retained.</p>}
          <div className="pos-modal-actions">
            <button type="button" className="pos-button secondary" onClick={() => setSupplierReturnOrder(null)} disabled={supplierReturnSaving || supplierReturnRetry}>Cancel</button>
            <button type="button" className="pos-button primary" onClick={returnPurchaseOrderGoods} disabled={supplierReturnSaving || (!supplierReturnPayload && stockCountActive) || !supplierReturnPassword.trim()}>{supplierReturnSaving ? "Recording…" : supplierReturnRetry ? "Retry same return" : "Confirm supplier return"}</button>
          </div>
        </section>
      </div>}

      <section id="inventory-low-stock" style={{ display: view === "suppliers" || activeInventorySection !== "inventory-low-stock" ? "none" : undefined }} className="pos-inventory-card pos-stock-card">
        <div className="pos-inventory-card-heading"><AlertTriangle size={18} /><div><h3>Low stock alerts</h3><p>Variants with 5 or fewer available units.</p></div></div>
        <div className="pos-low-stock-alerts">
          <div className="pos-low-stock-heading"><strong>Low stock alerts</strong><span>{lowStockLoading ? "Refreshing…" : `${lowStockAlerts.length} variants with 5 or fewer available units`}</span></div>
          {lowStockLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Loading alerts…</span></div>
            : lowStockAlerts.length === 0 ? <p>No low-stock alerts. Set a reorder level above zero on a variant to enable alerts.</p>
              : <div className="pos-low-stock-list">{lowStockAlerts.map((item) => <div key={item.variantId}>
                <span><strong>{item.productName}</strong><small>{item.variantName} · {item.sku} · {item.locationName}</small></span>
                <span><strong>{item.availableQuantity} available</strong><small>Reorder at {item.reorderLevel}</small></span>
              </div>)}</div>}
        </div>
      </section>
      <section id="inventory-reports" style={{ display: view === "suppliers" || activeInventorySection !== "inventory-reports" ? "none" : undefined }} className="pos-inventory-card pos-stock-card">
        <div className="pos-inventory-card-heading"><BarChart3 size={18} /><div><h3>Inventory Reports</h3><p>On-hand, reserved, available stock and reorder status by product variant.</p></div>
          <button type="button" className="pos-button secondary compact" onClick={loadInventoryReport} disabled={inventoryReportLoading}><RefreshCw size={14} /> Refresh</button>
        </div>
        {inventoryReportLoading ? <p>Loading inventory balances…</p> : !inventoryReport ? <p>No report loaded. Refresh to load this store.</p> : <>
          <div className="pos-report-summary pos-inventory-report-summary">
            <article><span>Variants tracked</span><strong>{inventoryReport.variantCount}</strong></article>
            <article><span>On hand</span><strong>{inventoryReport.onHandQuantity}</strong></article>
            <article><span>Reserved</span><strong>{inventoryReport.reservedQuantity}</strong></article>
            <article><span>Available</span><strong>{inventoryReport.availableQuantity}</strong></article>
            <article><span>Low stock</span><strong>{inventoryReport.lowStockCount}</strong></article>
          </div>
          <div className="pos-product-search" style={{ margin: "12px 0", maxWidth: 420 }}>
            <input type="search" value={inventoryReportSearch} onChange={(event) => setInventoryReportSearch(event.target.value)} placeholder="Search product, variant or SKU…" aria-label="Search inventory report" />
          </div>
          <div className="pos-history-table-wrap"><table className="pos-history-table">
            <thead><tr><th>Product</th><th>Variant / SKU</th><th>On hand</th><th>Reserved</th><th>Available</th><th>Reorder level</th><th>Status</th></tr></thead>
            <tbody>{inventoryReportRows.map(row => <tr key={row.variantId}>
              <td>{row.productName}</td><td>{row.variantName || "—"}<small>{row.sku}</small></td>
              <td>{row.onHandQuantity}</td><td>{row.reservedQuantity}</td><td>{row.availableQuantity}</td>
              <td>{row.reorderLevel}</td><td>{row.lowStock ? "Low stock" : "In range"}</td>
            </tr>)}</tbody>
          </table></div>
          {inventoryReport.itemsHasNext && <button type="button" className="pos-button secondary compact" onClick={loadMoreInventoryReportEntries} disabled={inventoryReportMoreLoading}>{inventoryReportMoreLoading ? "Loading…" : "Load more variants"}</button>}
        </>}
      </section>
      {staffRole === "ADMIN" && <section id="inventory-opening-cost" style={{ display: view === "suppliers" || activeInventorySection !== "inventory-opening-cost" ? "none" : undefined }} className="pos-inventory-card pos-stock-card">
        <div className="pos-inventory-card-heading"><FileText size={18} /><div><h3>Opening inventory cost setup</h3><p>Enter verified historical unit cost for existing stock where receipt history is incomplete. This action is audited and cannot overwrite an initialized cost.</p></div>
          <button type="button" className="pos-button secondary compact" onClick={loadInventoryBalances} disabled={inventoryBalancesLoading}><RefreshCw size={14} /> Refresh balances</button>
        </div>
        {inventoryBalancesLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Checking inventory cost status…</span></div> : <>
          <div className="pos-report-summary">
            <article><span>Uncosted variants</span><strong>{uncostedOpeningBalances.length}</strong></article>
            <article><span>Units awaiting cost</span><strong>{uncostedOpeningBalances.reduce((sum, row) => sum + Number(row.onHandQuantity || 0), 0)}</strong></article>
          </div>
          {!uncostedOpeningBalances.length ? <div className="pos-empty-state"><CheckCircle2 /><strong>All positive stock balances have an initialized cost</strong><span>New supplier receipts will continue updating weighted-average cost automatically.</span></div> : <>
            <form className="pos-inventory-card" onSubmit={initializeOpeningCost} style={{ marginTop: 14 }}>
              <div className="pos-inventory-fields">
                <label>Product / variant
                  <select value={openingCostVariantId} onChange={(event) => setOpeningCostVariantId(event.target.value)} required disabled={openingCostSaving}>
                    <option value="">Select uncosted stock</option>
                    {uncostedOpeningBalances.map((row) => <option key={row.variantId} value={row.variantId}>{row.productName} · {row.variantName || row.sku} · {row.onHandQuantity} units</option>)}
                  </select>
                </label>
                <label>Verified unit cost (₹)
                  <input type="number" min="0.0001" step="0.0001" value={openingCostUnitCost} onChange={(event) => setOpeningCostUnitCost(event.target.value)} required disabled={openingCostSaving} placeholder="Enter verified purchase cost" />
                </label>
                <label>Reason / source
                  <input value={openingCostReason} onChange={(event) => setOpeningCostReason(event.target.value)} maxLength={500} required disabled={openingCostSaving} />
                </label>
                <label>Admin password
                  <input type="password" autoComplete="current-password" value={openingCostPassword} onChange={(event) => setOpeningCostPassword(event.target.value)} required disabled={openingCostSaving} />
                </label>
              </div>
              <p className="pos-retry-note">Use supplier invoices or reconciled historical records. Do not use the selling price. The cost will be applied to the current on-hand quantity at this location only.</p>
              <button type="submit" className="pos-button primary" disabled={openingCostSaving || !openingCostVariantId || !openingCostUnitCost || !openingCostReason.trim() || !openingCostPassword.trim()}>{openingCostSaving ? "Saving verified cost…" : "Initialize opening cost"}</button>
            </form>
            <div className="pos-history-table-wrap"><table className="pos-history-table">
              <thead><tr><th>Product</th><th>Variant / SKU</th><th>On hand</th><th>Cost status</th><th>Historical reconstruction</th></tr></thead>
              <tbody>{uncostedOpeningBalances.map((row) => <tr key={row.variantId}><td>{row.productName}</td><td>{row.variantName || "—"}<small>{row.sku}</small></td><td>{row.onHandQuantity}</td><td><span className="pos-stock-status low">Cost required</span></td><td><button type="button" className="pos-button secondary compact" onClick={() => reconstructHistoricalOpeningCost(row)} disabled={Boolean(reconstructingCostVariantId) || !openingCostPassword.trim() || !openingCostReason.trim()}>{reconstructingCostVariantId === String(row.variantId) ? "Checking ledger…" : "Reconstruct from history"}</button></td></tr>)}</tbody>
            </table></div>
          </>}
        </>}
      </section>}
      <section id="inventory-movements" style={{ display: view === "suppliers" || activeInventorySection !== "inventory-movements" ? "none" : undefined }} className="pos-inventory-card pos-stock-card">
        <div className="pos-inventory-card-heading">
          <ClipboardCheck size={18} />
          <div><h3>Stock movement history</h3><p>Append-only audit ledger for receipts, sales, reservations, returns and adjustments.</p></div>
          <button type="button" className="pos-button secondary compact" onClick={() => loadMovementHistory(movementPage)} disabled={movementLoading}>
            <RefreshCw size={15} className={movementLoading ? "pos-spin" : ""} /> Refresh
          </button>
        </div>
        <div className="pos-product-search" style={{ margin: "12px 0", maxWidth: 460 }}>
          <input type="search" value={movementSearch} onChange={(event) => setMovementSearch(event.target.value)} placeholder="Search product, SKU, movement, reference or reason…" aria-label="Search stock movement history" />
        </div>
        {movementLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Loading stock movements…</span></div>
          : movementRows.length === 0 ? <div className="pos-empty-state"><ClipboardCheck /><strong>No stock movements found</strong><span>Receipts, sales and other stock ledger events will appear here.</span></div>
            : <div className="pos-history-table-wrap"><table className="pos-history-table">
              <thead><tr><th>Date</th><th>Product / SKU</th><th>Movement</th><th>Qty Δ</th><th>Reserved Δ</th><th>On hand after</th><th>Reserved after</th><th>Reference</th><th>Actor</th><th>Reason</th></tr></thead>
              <tbody>{movementRows.map((movement) => <tr key={movement.id}>
                <td>{movement.createdAt ? new Date(movement.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—"}</td>
                <td><strong>{movement.productName}</strong><small>{movement.variantName} · {movement.sku}</small></td>
                <td>{movement.movementType}</td>
                <td><strong>{Number(movement.quantityDelta) > 0 ? "+" : ""}{movement.quantityDelta}</strong></td>
                <td>{Number(movement.reservedDelta) > 0 ? "+" : ""}{movement.reservedDelta}</td>
                <td>{movement.onHandAfter}</td><td>{movement.reservedAfter}</td>
                <td>{movement.referenceType || "—"}{movement.referenceId ? <small>#{movement.referenceId}</small> : null}</td>
                <td>{movement.actorStaffId != null ? `Staff #${movement.actorStaffId}` : "System / online"}</td>
                <td>{movement.reason || "—"}</td>
              </tr>)}</tbody>
            </table></div>}
        <div className="pos-pagination">
          <span>Page {movementPages ? movementPage + 1 : 0} of {movementPages}</span>
          <div>
            <button type="button" disabled={movementPage <= 0 || movementLoading} onClick={() => loadMovementHistory(movementPage - 1)} aria-label="Previous stock movement page"><ChevronLeft size={18} /></button>
            <button type="button" disabled={movementPage + 1 >= movementPages || movementLoading} onClick={() => loadMovementHistory(movementPage + 1)} aria-label="Next stock movement page"><ChevronRight size={18} /></button>
          </div>
        </div>
      </section>
    </section>
      {variantModalProduct && <div className="pos-modal-backdrop" role="presentation" onMouseDown={(event) => {
        if (event.target === event.currentTarget && !variantSaving) setVariantModalProduct(null);
      }}>
        <section className="pos-procurement-modal" role="dialog" aria-modal="true" aria-labelledby="add-variant-title">
          <div className="pos-modal-toolbar">
            <div><span className="pos-eyebrow">PRODUCT VARIANT</span><h2 id="add-variant-title">Add variant · {variantModalProduct.name}</h2></div>
            <button type="button" className="pos-icon-button" onClick={() => setVariantModalProduct(null)} disabled={variantSaving} aria-label="Close add variant"><X /></button>
          </div>
          <p>Create a distinct SKU and optional barcode for this size and colour combination.</p>
          <form onSubmit={createVariant}>
            <div className="pos-inventory-fields">
              <label>Size<select value={variantForm.size} onChange={(event) => setVariantForm(current => ({ ...current, size: event.target.value }))} disabled={variantSaving} required>
                <option value="">Select size</option>{POS_VARIANT_SIZES.map(size => <option key={size} value={size}>{size}</option>)}
              </select></label>
              <label>Colour<input value={variantForm.color} onChange={(event) => setVariantForm(current => ({ ...current, color: event.target.value }))} maxLength={80} placeholder="e.g. Blue" disabled={variantSaving} required /></label>
              <label>Barcode (optional)<input value={variantForm.barcode} onChange={(event) => setVariantForm(current => ({ ...current, barcode: event.target.value }))} maxLength={100} placeholder="Scan or enter barcode" disabled={variantSaving} /></label>
              <label>Opening stock<input type="number" min="0" step="1" value={variantForm.stockQuantity} placeholder="0" onChange={(event) => setVariantForm(current => ({ ...current, stockQuantity: event.target.value }))} disabled={variantSaving} /></label>
                {Number(variantForm.stockQuantity) > 0 && <label>Purchase unit cost (₹)<input type="number" min="0.0001" step="0.0001" value={variantForm.unitCost} placeholder="0.0000" onChange={(event) => setVariantForm(current => ({ ...current, unitCost: event.target.value }))} disabled={variantSaving} required /></label>}
            </div>
            {Number(variantForm.stockQuantity) > 0 && <label className="pos-return-field">Staff password to receive opening stock
              <input type="password" autoComplete="current-password" value={receiptPassword} onChange={(event) => setReceiptPassword(event.target.value)} disabled={variantSaving} required />
            </label>}
            <div className="pos-modal-actions">
              <button type="button" className="pos-button secondary" onClick={() => setVariantModalProduct(null)} disabled={variantSaving}>Cancel</button>
              <button type="submit" className="pos-button primary" disabled={variantSaving || stockCountActive || !variantForm.size || !variantForm.color.trim() || (Number(variantForm.stockQuantity) > 0 && !receiptPassword.trim())}>{variantSaving ? "Creating…" : "Create variant"}</button>
            </div>
          </form>
        </section>
      </div>}
    </>
  );
}

function PosCustomerDetailsModal({ phone, onClose, onSaved }) {
  const emptyEye = { sph: "", cyl: "", axis: "", add: "" };
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [initialProfile, setInitialProfile] = useState(null);
  const [error, setError] = useState("");
  const [profile, setProfile] = useState({
    name: "", age: "", gender: "", profession: "", address: "", additionalDescription: "",
    eyePower: { sameForBothEyes: false, hasCylinder: true, right: { ...emptyEye }, left: { ...emptyEye } },
  });

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const data = await apiRequest("/admin/pos/customers/profile?phone=" + encodeURIComponent(phone));
        let eyePower = { sameForBothEyes: false, hasCylinder: true, right: { ...emptyEye }, left: { ...emptyEye } };
        if (data.eyePowerProfile) {
          try {
            const saved = JSON.parse(data.eyePowerProfile);
            eyePower = {
              sameForBothEyes: Boolean(saved?.sameForBothEyes),
              hasCylinder: saved?.hasCylinder !== false,
              right: { ...emptyEye, ...(saved?.right || {}) },
              left: { ...emptyEye, ...(saved?.left || {}) },
            };
          } catch { /* Ignore legacy or malformed optional profile data. */ }
        }
        if (active) {
          const loadedProfile = {
            name: data.name || "",
            age: data.age == null ? "" : String(data.age),
            gender: data.gender || "",
            profession: data.profession || "",
            address: data.address || "",
            additionalDescription: data.additionalDescription || "",
            eyePower,
          };
          setProfile(loadedProfile);
          setInitialProfile(loadedProfile);
          setEditing(false);
        }
      } catch (e) {
        if (active) setError(e.message || "Unable to load customer details.");
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [phone]);

  const update = (field, value) => setProfile(current => ({ ...current, [field]: value }));
  const updateEye = (eye, field, value) => setProfile(current => {
    const row = { ...current.eyePower[eye], [field]: value };
    const next = { ...current.eyePower, [eye]: row };
    if (current.eyePower.sameForBothEyes && eye === "right") next.left = { ...row };
    return { ...current, eyePower: next };
  });
  const updateEyeOption = (field, value) => setProfile(current => {
    const next = { ...current.eyePower, [field]: value };
    if (field === "sameForBothEyes" && value) next.left = { ...next.right };
    return { ...current, eyePower: next };
  });
  const save = async (event) => {
    event.preventDefault();
    if (profile.age && (!/^\d{1,3}$/.test(profile.age) || Number(profile.age) < 1 || Number(profile.age) > 120)) {
      setError("Age must be a whole number between 1 and 120.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const hasPower = ["right", "left"].some(eye => Object.values(profile.eyePower[eye]).some(value => String(value || "").trim()));
      await apiRequest("/admin/pos/customers/profile?phone=" + encodeURIComponent(phone), {
        method: "PUT",
        body: JSON.stringify({
          name: profile.name.trim(),
          age: profile.age.trim() === "" ? null : Number(profile.age.trim()),
          gender: profile.gender,
          profession: profile.profession,
          address: profile.address,
          eyePowerProfile: hasPower ? JSON.stringify(profile.eyePower) : null,
          additionalDescription: profile.additionalDescription,
        }),
      });
      setInitialProfile(profile);
      setEditing(false);
      onSaved();
    } catch (e) {
      setError(e.message || "Unable to save customer details.");
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="pos-customer-profile-backdrop" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget && !saving) onClose();
    }}>
      <section className="pos-customer-profile-dialog" role="dialog" aria-modal="true" aria-labelledby="pos-customer-profile-title">
        <header className="pos-customer-profile-header">
          <div className="pos-customer-profile-heading">
            <span className="pos-customer-profile-avatar"><UserRound size={22} /></span>
            <div>
              <span className="pos-customer-profile-kicker">CUSTOMER RECORD</span>
              <h2 id="pos-customer-profile-title">Personal details</h2>
              <p>View the saved customer information. Select Edit to make changes.</p>
            </div>
          </div>
          <div className="pos-customer-profile-header-actions">
            <span className={editing ? "pos-customer-profile-mode is-editing" : "pos-customer-profile-mode"}>{editing ? "EDITING" : "READ ONLY"}</span>
            {!editing && <button type="button" className="pos-customer-edit-button" onClick={() => { setError(""); setEditing(true); }} disabled={loading}>
              Edit details
            </button>}
            <button type="button" className="pos-customer-profile-close" onClick={onClose} disabled={saving} aria-label="Close customer details"><X size={19} /></button>
          </div>
        </header>

        {loading ? <div className="pos-customer-profile-loading">Loading customer information…</div> : <form className="pos-customer-profile-form" onSubmit={save}>
          <section className="pos-customer-profile-section">
            <div className="pos-customer-profile-section-heading"><span>01</span><div><h3>Basic information</h3><p>Customer identity and contact details</p></div></div>
            <div className="pos-customer-profile-fields">
              <label>Customer name<input type="text" value={profile.name} disabled={!editing || saving} onChange={event => update("name", event.target.value)} maxLength={150} placeholder="Enter customer name" autoComplete="name" /></label>
              <label>Phone number<input type="text" value={phone} readOnly aria-readonly="true" /></label>
              <label>Age<input type="text" inputMode="numeric" pattern="[0-9]*" maxLength={3} value={profile.age} disabled={!editing || saving} onChange={event => update("age", event.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="Age (1–120)" /></label>
              <label>Gender<select value={profile.gender} disabled={!editing || saving} onChange={event => update("gender", event.target.value)}><option value="">Not specified</option><option>Male</option><option>Female</option><option>Other</option><option>Prefer not to say</option></select></label>
              <label>Profession / field<input list="pos-customer-professions" value={profile.profession} disabled={!editing || saving} onChange={event => update("profession", event.target.value)} maxLength={100} placeholder="Enter profession" /><datalist id="pos-customer-professions"><option value="Medical" /><option value="IT" /><option value="Education" /><option value="Business" /><option value="Government" /><option value="Student" /><option value="Other" /></datalist></label>
              <label className="pos-customer-profile-wide">Address<textarea rows="2" maxLength={1000} value={profile.address} disabled={!editing || saving} onChange={event => update("address", event.target.value)} placeholder="Customer address (optional)" /></label>
            </div>
          </section>

          <section className="pos-customer-profile-section">
            <div className="pos-customer-profile-section-heading"><span>02</span><div><h3>Saved eye-power profile</h3><p>Reusable customer reference. This does not change the prescription for the current sale.</p></div></div>
            <div className="pos-customer-profile-options">
              <label><input type="checkbox" checked={profile.eyePower.sameForBothEyes} disabled={!editing || saving} onChange={event => updateEyeOption("sameForBothEyes", event.target.checked)} /> Same power for both eyes</label>
              <label><input type="checkbox" checked={profile.eyePower.hasCylinder} disabled={!editing || saving} onChange={event => updateEyeOption("hasCylinder", event.target.checked)} /> Include CYL and Axis</label>
            </div>
            <div className="pos-customer-eye-grid">
              {["right", "left"].map(eye => <fieldset key={eye}>
                <legend>{eye === "right" ? "RIGHT EYE" : "LEFT EYE"}</legend>
                {["sph", ...(profile.eyePower.hasCylinder ? ["cyl", "axis"] : []), "add"].map(field => <label key={field}>{field.toUpperCase()}<input value={profile.eyePower[eye][field]} disabled={!editing || saving || (eye === "left" && profile.eyePower.sameForBothEyes)} onChange={event => updateEye(eye, field, event.target.value)} maxLength={20} placeholder="—" /></label>)}
              </fieldset>)}
            </div>
          </section>

          <section className="pos-customer-profile-section">
            <div className="pos-customer-profile-section-heading"><span>03</span><div><h3>Additional notes</h3><p>Optional information about this customer</p></div></div>
            <label className="pos-customer-profile-notes">Additional description<textarea rows="3" maxLength={2000} value={profile.additionalDescription} disabled={!editing || saving} onChange={event => update("additionalDescription", event.target.value)} placeholder="Add any relevant customer notes…" /></label>
          </section>

          {error && <p className="pos-customer-profile-error" role="alert">{error}</p>}
          <footer className="pos-customer-profile-footer">
            {editing ? <>
              <button type="button" className="pos-customer-profile-secondary" onClick={() => { setProfile(initialProfile || profile); setEditing(false); setError(""); }} disabled={saving}>Discard changes</button>
              <button type="submit" className="pos-customer-profile-save" disabled={saving}>{saving ? "Saving…" : "Save changes"}</button>
            </> : <>
              <span>Customer mobile number is fixed and cannot be changed here.</span>
              <button type="button" className="pos-customer-profile-secondary" onClick={onClose}>Close</button>
            </>}
          </footer>
        </form>}
      </section>
    </div>,
    document.body
  );
}

export default function PosTerminal() {
  const navigate = useNavigate();
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const logout = () => {
    sessionStorage.removeItem("adminToken");
    sessionStorage.removeItem("adminUsername");
    sessionStorage.removeItem("adminRole");
    navigate("/admin", { replace: true });
  };
  useEffect(() => {
    const handleExpiredSession = () => navigate("/admin", { replace: true });
    window.addEventListener("nmk:session-expired", handleExpiredSession);
    return () => window.removeEventListener("nmk:session-expired", handleExpiredSession);
  }, [navigate]);
  const staffRole = sessionStorage.getItem("adminRole") || "CASHIER";
  const canManageInventory = staffRole === "ADMIN" || staffRole === "MANAGER";
  const canViewHistory = staffRole === "ADMIN" || staffRole === "MANAGER";
  const canApplyDiscount = staffRole === "ADMIN" || staffRole === "MANAGER";
  const [locations, setLocations] = useState([]);
  const [locationId, setLocationId] = useState(() => String(readPendingCheckout()?.locationId || ""));
  const [locationStockCountLocked, setLocationStockCountLocked] = useState(false);
  const [registers, setRegisters] = useState([]);
  const [registerId, setRegisterId] = useState(() => String(readPendingOperation("nmk.pos.pending-open-shift.v1", (p) => p?.idempotencyKey && p?.registerId)?.registerId || ""));
  const [shift, setShift] = useState(null);
  const [shiftLoading, setShiftLoading] = useState(false);
  const [shiftSaving, setShiftSaving] = useState(false);
  const [openingFloat, setOpeningFloat] = useState("");
  const [openShiftConfirmOpen, setOpenShiftConfirmOpen] = useState(false);
  const [closingCashCount, setClosingCashCount] = useState("");
  const [closingReason, setClosingReason] = useState("");
  const [pendingClosePayload, setPendingClosePayload] = useState(() => readPendingOperation("nmk.pos.pending-close-shift.v1", (p) => p?.shiftId && p?.closingCashCount != null));
  const [cashMovementType, setCashMovementType] = useState("CASH_IN");
  const [cashMovementAmount, setCashMovementAmount] = useState("");
  const [cashMovementReason, setCashMovementReason] = useState("");
  const [newRegisterCode, setNewRegisterCode] = useState("MAIN");
  const [newRegisterName, setNewRegisterName] = useState("Main Register");
  const [catalog, setCatalog] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const catalogLoadingRef = useRef(false);
  catalogLoadingRef.current = catalogLoading;
  const catalogRequestRef = useRef(0);
  // Product and variant editor state belongs to PosTerminal because the editor
  // is opened from the checkout catalogue, not from InventoryPanel.
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [productDetailsTarget, setProductDetailsTarget] = useState(null);
  const [productSaving, setProductSaving] = useState(false);
  const [productForm, setProductForm] = useState({ category: "", gender: "", description: "", price: "", active: true, specifications: {} });
  const [initialVariant, setInitialVariant] = useState({ size: "", color: "", stockQuantity: "", unitCost: "" });
  const [catalogReceiptPassword, setCatalogReceiptPassword] = useState("");
  const [locationsLoading, setLocationsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("checkout");
  const [customerDetailsLookupPhone, setCustomerDetailsLookupPhone] = useState("");
  const [inventoryNavHost, setInventoryNavHost] = useState(null);
  const [supplierNavHost, setSupplierNavHost] = useState(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [selectedVariants, setSelectedVariants] = useState({});
  const [cart, setCart] = useState([]);
  const [billExpanded, setBillExpanded] = useState(false);
  const [lastCompletedSale, setLastCompletedSale] = useState(null);
  useEffect(() => {
    if (!billExpanded) return undefined;
    const closeOnEscape = (event) => { if (event.key === "Escape") setBillExpanded(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [billExpanded]);
  useEffect(() => {
    if (!billExpanded) return undefined;
    const body = document.body;
    const html = document.documentElement;
    const previous = {
      bodyOverflow: body.style.overflow,
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyWidth: body.style.width,
      htmlOverflow: html.style.overflow
    };
    const scrollY = window.scrollY;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";
    return () => {
      html.style.overflow = previous.htmlOverflow;
      body.style.overflow = previous.bodyOverflow;
      body.style.position = previous.bodyPosition;
      body.style.top = previous.bodyTop;
      body.style.width = previous.bodyWidth;
      window.scrollTo(0, scrollY);
    };
  }, [billExpanded]);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [whatsAppInvoiceOptIn, setWhatsAppInvoiceOptIn] = useState(false);
  const [powerItem, setPowerItem] = useState(null);
  const [customerHistoryOpen, setCustomerHistoryOpen] = useState(false);
  const [customerDetailsOpen, setCustomerDetailsOpen] = useState(false);
  const [customerHistoryData, setCustomerHistoryData] = useState(null);
  const [customerHistoryLoading, setCustomerHistoryLoading] = useState(false);
  const [customerHistoryError, setCustomerHistoryError] = useState("");
  const [customerHistoryPhone, setCustomerHistoryPhone] = useState("");
  const [customerHistoryAvailable, setCustomerHistoryAvailable] = useState(false);
  const [customerHistoryLookupStatus, setCustomerHistoryLookupStatus] = useState("");
  const [customerHistoryLookupLoading, setCustomerHistoryLookupLoading] = useState(false);
  const customerHistoryLookupRef = useRef(0);
  const [discountPercent, setDiscountPercent] = useState(0);
  const [discountReason, setDiscountReason] = useState("");
  const [walletCreditPercent, setWalletCreditPercent] = useState(0);
  const [walletBalance, setWalletBalance] = useState(0);
  const [walletBalanceLoading, setWalletBalanceLoading] = useState(false);
  const [useWalletBalance, setUseWalletBalance] = useState(false);
  const [payments, setPayments] = useState([{ paymentMethod: "CASH", amount: "0.00", tenderedAmount: "0.00", transactionReference: "" }]);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutReconcileLoading, setCheckoutReconcileLoading] = useState(false);
  const [pendingPayload, setPendingPayload] = useState(() => readPendingCheckout());
  const [retryPending, setRetryPending] = useState(() => Boolean(readPendingCheckout()));
  const [history, setHistory] = useState([]);
  const [historyPage, setHistoryPage] = useState(0);
  const [historyPages, setHistoryPages] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyLocationFilter, setHistoryLocationFilter] = useState("ALL");
  const [historyFromDate, setHistoryFromDate] = useState("");
  const [historyToDate, setHistoryToDate] = useState("");
  const [historySearch, setHistorySearch] = useState("");

  const [historySort, setHistorySort] = useState({ key: "createdAt", direction: "desc" });
  const [historyTotals, setHistoryTotals] = useState({ amount: 0, paid: 0, pending: 0 });
  const [historyTotalsLoading, setHistoryTotalsLoading] = useState(false);
  const salesHistoryRequestRef = useRef(0);
  const [reportFrom, setReportFrom] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  });
  const [reportTo, setReportTo] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  });
  const [salesReport, setSalesReport] = useState(null);
  const [costingReport, setCostingReport] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const salesReportRequestRef = useRef(0);
  const [inventoryReport, setInventoryReport] = useState(null);
  const [shiftHistory, setShiftHistory] = useState([]);
  const [shiftHistoryPage, setShiftHistoryPage] = useState(0);
  const [shiftHistoryHasMore, setShiftHistoryHasMore] = useState(false);
  const [shiftHistoryLoading, setShiftHistoryLoading] = useState(false);
  const [shiftHistoryMoreLoading, setShiftHistoryMoreLoading] = useState(false);
  const shiftHistoryRequestRef = useRef(0);
  const [cashReconciliationDate, setCashReconciliationDate] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  });
  const [cashReconciliation, setCashReconciliation] = useState(null);
  const [cashReconciliationLoading, setCashReconciliationLoading] = useState(false);
  const cashReconciliationRequestRef = useRef(0);
  const [inventoryReportLoading, setInventoryReportLoading] = useState(false);
  const [inventoryReportMoreLoading, setInventoryReportMoreLoading] = useState(false);
  const inventoryReportRequestRef = useRef(0);
  const [procurementCostReport, setProcurementCostReport] = useState(null);
  const [procurementCostReportLoading, setProcurementCostReportLoading] = useState(false);
  const [procurementCostReportMoreLoading, setProcurementCostReportMoreLoading] = useState(false);
  const procurementCostReportRequestRef = useRef(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cartToast, setCartToast] = useState("");
  const cartToastTimer = useRef(null);

  useEffect(() => {
    if (!cartToast) return undefined;
    if (cartToastTimer.current) window.clearTimeout(cartToastTimer.current);
    cartToastTimer.current = window.setTimeout(() => setCartToast(""), 2200);
    return () => {
      if (cartToastTimer.current) window.clearTimeout(cartToastTimer.current);
      cartToastTimer.current = null;
    };
  }, [cartToast]);

  // Global POS notices must never remain trapped in the scrolling page or behind
  // the Current Bill zoom layer. Transient notices dismiss automatically.
  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(""), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!error) return undefined;
    const timer = window.setTimeout(() => setError(""), 8000);
    return () => window.clearTimeout(timer);
  }, [error]);
  const [receipt, setReceipt] = useState(null);
  const [selectedHistorySale, setSelectedHistorySale] = useState(null);
  const [whatsAppResendLoading, setWhatsAppResendLoading] = useState(false);
  const [selectedSaleReturns, setSelectedSaleReturns] = useState(null);
  const [selectedSaleExchanges, setSelectedSaleExchanges] = useState([]);
  const [saleReturnsLoading, setSaleReturnsLoading] = useState(false);
  const [voidDialogOpen, setVoidDialogOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("Sale cancelled before customer leaves");
  const [voidPassword, setVoidPassword] = useState("");
  const [voidRefunds, setVoidRefunds] = useState([]);
  const [voidSaving, setVoidSaving] = useState(false);
  const [voidRetry, setVoidRetry] = useState(false);
  const [voidPayload, setVoidPayload] = useState(() => readPendingFinancialAction("nmk.pos.pending-void.v1")?.payload || null);
  const [voidError, setVoidError] = useState("");
  const voidPending = useRef(readPendingFinancialAction("nmk.pos.pending-void.v1")?.payload?.idempotencyKey || null);
  const pendingVoidRecord = useRef(readPendingFinancialAction("nmk.pos.pending-void.v1"));
  const [returnSale, setReturnSale] = useState(null);
  const [saleReturns, setSaleReturns] = useState([]);
  const [saleExchanges, setSaleExchanges] = useState([]);
  const [returnReason, setReturnReason] = useState("");
  const [returnPassword, setReturnPassword] = useState("");
  const [returnQuantities, setReturnQuantities] = useState({});
  const [returnDispositions, setReturnDispositions] = useState({});
  const [returnDispositionReasons, setReturnDispositionReasons] = useState({});
  const [returnPaymentMethod, setReturnPaymentMethod] = useState("CASH");
  const [returnPaymentReference, setReturnPaymentReference] = useState("");
  const [returnLoading, setReturnLoading] = useState(false);
  const [returnSaving, setReturnSaving] = useState(false);
  const [returnRetryPending, setReturnRetryPending] = useState(false);
  const [returnPendingPayload, setReturnPendingPayload] = useState(() => readPendingFinancialAction("nmk.pos.pending-return.v1")?.payload || null);
  const returnPendingKey = useRef(readPendingFinancialAction("nmk.pos.pending-return.v1")?.payload?.idempotencyKey || null);
  const pendingReturnRecord = useRef(readPendingFinancialAction("nmk.pos.pending-return.v1"));
  const [exchangeMode, setExchangeMode] = useState(false);
  const [exchangeReason, setExchangeReason] = useState("");
  const [exchangePassword, setExchangePassword] = useState("");
  const [exchangeItems, setExchangeItems] = useState([]);
  const [exchangeSelectedVariantId, setExchangeSelectedVariantId] = useState("");
  const [exchangeDiscount, setExchangeDiscount] = useState("0.00");
  const [exchangeCollectionMethod, setExchangeCollectionMethod] = useState("CASH");
  const [exchangeCollectionTendered, setExchangeCollectionTendered] = useState("");
  const [exchangeCollectionReference, setExchangeCollectionReference] = useState("");
  const [exchangeRefundMethod, setExchangeRefundMethod] = useState("CASH");
  const [exchangeRefundReference, setExchangeRefundReference] = useState("");
  const [exchangeSaving, setExchangeSaving] = useState(false);
  const [exchangeRetryPending, setExchangeRetryPending] = useState(false);
  const [exchangePendingPayload, setExchangePendingPayload] = useState(() => readPendingFinancialAction("nmk.pos.pending-exchange.v1")?.payload || null);
  const exchangePendingKey = useRef(readPendingFinancialAction("nmk.pos.pending-exchange.v1")?.payload?.idempotencyKey || null);
  const pendingExchangeRecord = useRef(readPendingFinancialAction("nmk.pos.pending-exchange.v1"));
  const pendingKey = useRef(pendingPayload?.idempotencyKey || null);
  const openShiftPayload = useRef(readPendingOperation("nmk.pos.pending-open-shift.v1", (p) => p?.idempotencyKey && p?.registerId));
  const closeShiftPayload = useRef(readPendingOperation("nmk.pos.pending-close-shift.v1", (p) => p?.shiftId && p?.closingCashCount != null));
  const cashMovementPayload = useRef(readPendingOperation("nmk.pos.pending-cash-movement.v1", (p) => p?.idempotencyKey && p?.shiftId && p?.amount > 0));
  const searchRef = useRef(null);

  useEffect(() => {
    if (openShiftPayload.current) {
      setNotice("An unfinished shift-opening request was recovered. Retry it to confirm the original request; do not create another shift.");
    } else if (cashMovementPayload.current) {
      setNotice("An unfinished drawer cash movement was recovered. Retry the saved movement to confirm its status; do not enter it again.");
    } else if (closeShiftPayload.current) {
      setNotice("An unfinished shift-close request was recovered. Retry the exact saved cash count to confirm closure; do not open another shift.");
    }
  }, []);

  const loadLocations = useCallback(async () => {
    setLocationsLoading(true);
    setError("");
    try {
      const data = await apiRequest("/admin/pos/locations");
      const list = Array.isArray(data) ? data : [];
      setLocations(list);
      setLocationId((current) => current && list.some((item) => String(item.id) === String(current))
        ? current : (list[0]?.id ? String(list[0].id) : ""));
      if (!list.length) setError("No active store location is configured. Create and activate an inventory location before using POS.");
    } catch (err) { setError(err.message); }
    finally { setLocationsLoading(false); }
  }, []);

  const loadRegisters = useCallback(async () => {
    if (!locationId) {
      setRegisters([]);
      setRegisterId("");
      setShift(null);
      return;
    }
    try {
      const data = await apiRequest(`/admin/pos/registers?locationId=${encodeURIComponent(locationId)}`);
      const list = Array.isArray(data) ? data : [];
      setRegisters(list);
      setRegisterId((current) => current && list.some((item) => String(item.id) === String(current))
        ? current : (list[0]?.id ? String(list[0].id) : ""));
      if (!list.length) setShift(null);
    } catch (err) {
      setRegisters([]);
      setRegisterId("");
      setShift(null);
      setError(err.message);
    }
  }, [locationId]);

  const loadCurrentShift = useCallback(async () => {
    if (!registerId) {
      setShift(null);
      return;
    }
    setShiftLoading(true);
    try {
      const data = await apiRequest(`/admin/pos/shifts/current?registerId=${encodeURIComponent(registerId)}`);
      setShift(data || null);
      const pendingOpen = openShiftPayload.current;
      if (data?.status === "OPEN"
          && pendingOpen
          && Number(data.registerId) === Number(pendingOpen.registerId)
          && data.openedByUsername === sessionStorage.getItem("adminUsername")
          && Number(data.openingFloat) === Number(pendingOpen.openingFloat)) {
        // The server created the shift but the original response may have been lost.
        // The current-shift read confirms success, so discard the stale retry key.
        openShiftPayload.current = null;
        sessionStorage.removeItem("nmk.pos.pending-open-shift.v1");
      }
      setClosingCashCount(data?.expectedCash != null ? amount(data.expectedCash) : "");
    } catch (err) {
      setShift(null);
      setError(err.message);
    } finally {
      setShiftLoading(false);
    }
  }, [registerId]);

  const requestOpenShift = () => {
    if (openShiftPayload.current) { setOpenShiftConfirmOpen(true); return; }
    if (!registerId) { setError("Select a register before opening a shift."); return; }
    const rawFloat = String(openingFloat).trim();
    if (!rawFloat || !/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(rawFloat)) {
      setError("Enter the physical opening cash amount in rupees (up to 2 decimal places). Enter 0 only if the drawer genuinely starts empty.");
      return;
    }
    const float = Number(rawFloat);
    if (!Number.isFinite(float) || float < 0) { setError("Enter a valid non-negative opening cash float."); return; }
    setError("");
    setOpenShiftConfirmOpen(true);
  };

  const openShift = async () => {
    if (!openShiftPayload.current) {
      if (!registerId) { setError("Select a register before opening a shift."); return; }
      const float = Number(openingFloat);
      if (!Number.isFinite(float) || float < 0) { setError("Enter a valid opening cash float."); return; }
      openShiftPayload.current = {
        registerId: Number(registerId),
        openingFloat: Number(amount(float)),
        idempotencyKey: newIdempotencyKey(),
      };
      savePendingOperation("nmk.pos.pending-open-shift.v1", openShiftPayload.current);
    }
    setShiftSaving(true);
    setError("");
    try {
      const opened = await apiRequest("/admin/pos/shifts/open", {
        method: "POST",
        body: JSON.stringify(openShiftPayload.current),
      });
      openShiftPayload.current = null;
      sessionStorage.removeItem("nmk.pos.pending-open-shift.v1");
      setShift(opened);
      setClosingCashCount(amount(opened.expectedCash));
      setNotice("Cashier shift opened.");
      setOpenShiftConfirmOpen(false);
      setOpeningFloat("");
    } catch (err) {
      const uncertain = !err.status || err.status >= 500 || err.status === 409;
      if (!uncertain) {
        openShiftPayload.current = null;
        sessionStorage.removeItem("nmk.pos.pending-open-shift.v1");
        setOpenShiftConfirmOpen(false);
      }
      setError(`${err.message}${uncertain ? " Retry the exact same shift-opening request; its idempotency key is retained." : ""}`);
      if (uncertain) await loadCurrentShift();
    } finally {
      setShiftSaving(false);
    }
  };

  const createRegister = async () => {
    const registerCode = newRegisterCode.trim();
    const registerName = newRegisterName.trim();
    if (!locationId) {
      setError("Select an active store location before creating a register.");
      return;
    }
    if (!registerCode || !registerName) {
      setError("Enter both the register code and register name.");
      return;
    }
    if (registerCode.length < 2 || !/^[A-Za-z0-9_-]+$/.test(registerCode)) {
      setError("Register code must be 2–40 characters and use only letters, numbers, hyphens or underscores.");
      return;
    }
    setShiftSaving(true);
    setError("");
    try {
      await apiRequest("/admin/pos/registers", {
        method: "POST",
        body: JSON.stringify({
          locationId: Number(locationId),
          registerCode,
          name: registerName,
        }),
      });
      await loadRegisters();
      setNotice("Register created. Select it above to open a cashier shift.");
    } catch (err) {
      setError(err.message);
    } finally {
      setShiftSaving(false);
    }
  };

  const addCashMovement = async () => {
    if (!cashMovementPayload.current) {
      if (!shift?.id) { setError("Open a shift before recording drawer cash."); return; }
      const value = Number(cashMovementAmount);
      if (!Number.isFinite(value) || value <= 0 || !cashMovementReason.trim()) {
        setError("Enter a positive amount and a reason for the cash movement.");
        return;
      }
      cashMovementPayload.current = {
        shiftId: Number(shift.id),
        movementType: cashMovementType,
        amount: Number(amount(value)),
        idempotencyKey: newIdempotencyKey(),
        reason: cashMovementReason.trim(),
      };
      savePendingOperation("nmk.pos.pending-cash-movement.v1", cashMovementPayload.current);
    }
    const payload = cashMovementPayload.current;
    setShiftSaving(true);
    setError("");
    try {
      const updated = await apiRequest(`/admin/pos/shifts/${payload.shiftId}/cash-movements`, {
        method: "POST",
        body: JSON.stringify({
          movementType: payload.movementType,
          amount: payload.amount,
          idempotencyKey: payload.idempotencyKey,
          reason: payload.reason,
        }),
      });
      cashMovementPayload.current = null;
      sessionStorage.removeItem("nmk.pos.pending-cash-movement.v1");
      setShift(updated);
      setClosingCashCount(amount(updated.expectedCash));
      setCashMovementAmount("");
      setCashMovementReason("");
      setNotice(payload.movementType === "CASH_IN" ? "Cash added to drawer." : "Cash removed from drawer.");
    } catch (err) {
      const uncertain = !err.status || err.status >= 500 || err.status === 409;
      if (!uncertain) {
        cashMovementPayload.current = null;
        sessionStorage.removeItem("nmk.pos.pending-cash-movement.v1");
      }
      setError(`${err.message}${uncertain ? " Retry the exact same cash movement; its idempotency key is retained." : ""}`);
      if (uncertain) await loadCurrentShift();
    } finally {
      setShiftSaving(false);
    }
  };

  const closeShift = async () => {
    if (!closeShiftPayload.current) {
      if (!shift?.id || shift.status !== "OPEN") return;
      const counted = Number(closingCashCount);
      if (!Number.isFinite(counted) || counted < 0) {
        setError("Enter the actual cash counted in the drawer.");
        return;
      }
      const variance = Number((counted - Number(shift.expectedCash || 0)).toFixed(2));
      if (Math.abs(variance) > 0.001 && !closingReason.trim()) {
        setError("Explain the cash difference before closing the shift.");
        return;
      }
      closeShiftPayload.current = {
        shiftId: shift.id,
        closingCashCount: Number(amount(counted)),
        reason: closingReason.trim() || null,
      };
      setPendingClosePayload(closeShiftPayload.current);
      savePendingOperation("nmk.pos.pending-close-shift.v1", closeShiftPayload.current);
    }
    const payload = closeShiftPayload.current;
    setShiftSaving(true);
    setError("");
    try {
      const closed = await apiRequest(`/admin/pos/shifts/${payload.shiftId}/close`, {
        method: "POST",
        body: JSON.stringify({
          closingCashCount: payload.closingCashCount,
          reason: payload.reason,
        }),
      });
      closeShiftPayload.current = null;
      setPendingClosePayload(null);
      sessionStorage.removeItem("nmk.pos.pending-close-shift.v1");
      setShift(closed);
      setNotice(`Shift closed. Cash variance: ${money(closed.cashVariance)}.`);
    } catch (err) {
      const uncertain = !err.status || err.status >= 500 || err.status === 409;
      if (!uncertain) {
        closeShiftPayload.current = null;
        setPendingClosePayload(null);
        sessionStorage.removeItem("nmk.pos.pending-close-shift.v1");
      }
      setError(`${err.message}${uncertain ? " Retry the exact same shift-close request; its cash count and reason are retained." : ""}`);
      if (uncertain) await loadCurrentShift();
    } finally {
      setShiftSaving(false);
    }
  };

  const loadCatalog = useCallback(async ({ silent = false } = {}) => {
    // A quiet background refresh must not supersede the initial/manual load.
    // Keep loading state in a ref so this callback remains stable across renders.
    if (silent && catalogLoadingRef.current) return;
    const requestId = ++catalogRequestRef.current;
    const requestedLocationId = locationId;
    if (!requestedLocationId) { setCatalog([]); setLocationStockCountLocked(false); setCatalogLoading(false); return; }
    if (!silent) {
      setCatalogLoading(true);
      setError("");
    }
    try {
      const data = await apiRequest(`/admin/pos/catalog?locationId=${encodeURIComponent(requestedLocationId)}`);
      if (requestId !== catalogRequestRef.current) return;
      const activeCatalog = (Array.isArray(data?.products) ? data.products : [])
        .filter((product) => product.active !== false && product.archivedAt == null);
      setCatalog(activeCatalog);
      setLocationStockCountLocked(Boolean(data?.stockCountLocked));
      if (!silent) setSelectedVariants({});
    } catch (err) {
      if (requestId === catalogRequestRef.current && !silent) setError(err.message);
    } finally {
      if (requestId === catalogRequestRef.current && !silent) setCatalogLoading(false);
    }
  }, [locationId]);

  // Other terminals and the customer website can change this location's stock.
  // Refresh quietly while this terminal is visible so the POS display converges
  // without clearing the cashier's current selection or checkout error.
  useEffect(() => {
    if (!locationId) return undefined;
    const refreshIfVisible = () => {
      if (document.visibilityState !== "hidden") loadCatalog({ silent: true });
    };
    const intervalId = window.setInterval(refreshIfVisible, 30_000);
    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [locationId, loadCatalog]);

  const updateCatalogProductSpec = (key, value) => setProductForm((current) => ({
    ...current, specifications: { ...current.specifications, [key]: value }
  }));

  const createCatalogProduct = async (event) => {
    event.preventDefault();
    setError("");
    if (locationStockCountLocked) { setError("Cancel or post the active stock count before changing the catalogue."); return; }
    const isLensProduct = String(productForm.category || "").trim().toLowerCase().includes("lens");
    if (!productForm.category || (!isLensProduct && !productForm.gender)) { setError("Choose a category and gender."); return; }
    const isContactLens = String(productForm.category || "").trim().toLowerCase().includes("contact lens");
    const isAccessory = productForm.category === "Accessories";
    const needsSizeAndColor = !isLensProduct && !isAccessory;
    const power = String(productForm.specifications?.power || "").trim();
    if (isContactLens && !power) { setError("Enter the contact lens power."); return; }
    if (needsSizeAndColor && (!initialVariant.size || !initialVariant.color.trim())) { setError("Choose the first variant size and enter its colour."); return; }
    if (!Number.isInteger(Number(initialVariant.stockQuantity)) || Number(initialVariant.stockQuantity) < 0) { setError("Opening stock must be a whole number of 0 or more."); return; }
    const openingQuantity = Number(initialVariant.stockQuantity);
    if (openingQuantity > 0) {
      if (locationsLoading) { setError("POS locations are still loading. Wait a moment and try again."); return; }
      if (!locationId || !locations.some((location) => String(location.id) === String(locationId))) {
        setError("No active POS location is selected. Refresh the POS page and confirm that your store is active.");
        return;
      }
      const rawUnitCost = String(initialVariant.unitCost ?? "").trim();
      if (!rawUnitCost || !/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,4})?$/.test(rawUnitCost) || !Number.isFinite(Number(rawUnitCost)) || Number(rawUnitCost) <= 0) {
        setError("Enter a positive purchase unit cost with no more than four decimal places.");
        return;
      }
      if (!catalogReceiptPassword.trim()) {
        setError("Enter your staff password to authorize the opening-stock receipt.");
        return;
      }
    }
    if (!Number.isFinite(Number(productForm.price)) || Number(productForm.price) < 0) { setError("Enter a valid selling price."); return; }
    const specifications = Object.fromEntries(Object.entries(productForm.specifications || {}).filter(([, value]) => value != null && value !== "" && !(Array.isArray(value) && value.length === 0)));
    const productName = String(specifications.brand || specifications.productType || productForm.category).trim();
    const body = { name: productName, category: productForm.category, gender: isLensProduct ? null : productForm.gender, description: productForm.description.trim() || null, price: Number(productForm.price), stockQuantity: 0, specifications, active: productForm.active !== false };
    setProductSaving(true);
    try {
      const created = await apiRequest("/admin/products", { method: "POST", body: JSON.stringify(body) });
      if (!created?.id) throw new Error("Product was created, but the server did not return its ID. Check the product before retrying to avoid duplicates.");
      const slug = (value) => String(value || "").trim().toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 18) || "STANDARD";
      const attributes = isContactLens ? { power } : isLensProduct ? {} : {
        ...(initialVariant.size ? { size: initialVariant.size } : {}),
        ...(initialVariant.color.trim() ? { color: initialVariant.color.trim() } : {}),
      };
      const variantName = isContactLens ? "Power " + power
        : isLensProduct ? "Standard"
        : [initialVariant.size, initialVariant.color.trim()].filter(Boolean).join(" / ") || "Standard";
      const sku = ("NMK-" + created.id + "-" + (isContactLens ? "POWER-" + slug(power) : isLensProduct ? "UNIT" : slug(initialVariant.size) + "-" + slug(initialVariant.color)) + "-" + Date.now()).slice(0, 100);
      try {
        const createdVariant = await apiRequest("/admin/products/" + created.id + "/variants", { method: "POST", body: JSON.stringify({ sku, variantName, attributes }) });
        if (Number(initialVariant.stockQuantity) > 0) {
          const authorizationToken = await authorizePosAction("INVENTORY_RECEIPT", catalogReceiptPassword);
          await apiRequest("/admin/inventory/receive", { method: "POST", headers: { "X-Admin-Action-Authorization": authorizationToken }, body: JSON.stringify({ locationId: Number(locationId), variantId: Number(createdVariant.id), quantity: Number(initialVariant.stockQuantity), unitCost: Number(initialVariant.unitCost).toFixed(4), idempotencyKey: newIdempotencyKey(), reason: "Opening stock during product creation" }) });
        }
      } catch (variantError) {
        await loadCatalog();
        throw new Error("The product was created, but the first variant or its opening-stock receipt failed. Check the product and variant before trying again to avoid duplicates. " + variantError.message);
      }
      setProductForm({ category: "", gender: "", description: "", price: "", active: true, specifications: {} });
      setInitialVariant({ size: "", color: "", stockQuantity: "", unitCost: "" });
      setCatalogReceiptPassword("");
      await loadCatalog();
      window.dispatchEvent(new Event("nmk:pos-products-updated"));
      setProductModalOpen(false);
      setNotice(Number(initialVariant.stockQuantity) > 0 ? "Product, first variant and opening stock created for the selected POS location." : "Product and first variant created with zero opening stock.");
    } catch (err) { setError(err.message || "Unable to create product."); }
    finally { setProductSaving(false); }
  };

  const invalidateSalesReport = useCallback(() => {
    salesReportRequestRef.current += 1;
    setSalesReport(null);
    setCostingReport(null);
    setReportLoading(false);
  }, []);

  const loadSalesReport = useCallback(async () => {
    if (!locationId || !reportFrom || !reportTo || reportTo < reportFrom) {
      invalidateSalesReport();
      return;
    }
    const requestId = ++salesReportRequestRef.current;
    const requestedLocationId = String(locationId);
    const requestedFrom = reportFrom;
    const requestedTo = reportTo;
    setSalesReport(null);
    setReportLoading(true);
    setError("");
    try {
      const [data, costingData] = await Promise.all([
        apiRequest(`/admin/pos/reports/sales?locationId=${encodeURIComponent(requestedLocationId)}&from=${encodeURIComponent(requestedFrom)}&to=${encodeURIComponent(requestedTo)}`),
        apiRequest(`/admin/pos/reports/costing?locationId=${encodeURIComponent(requestedLocationId)}&from=${encodeURIComponent(requestedFrom)}&to=${encodeURIComponent(requestedTo)}`),
      ]);
      if (requestId === salesReportRequestRef.current) {
        setSalesReport(data);
        setCostingReport(costingData);
      }
    } catch (err) {
      if (requestId === salesReportRequestRef.current) setError(err.message);
    } finally {
      if (requestId === salesReportRequestRef.current) setReportLoading(false);
    }
  }, [locationId, reportFrom, reportTo, invalidateSalesReport]);

  const loadShiftHistory = useCallback(async () => {
    const requestId = ++shiftHistoryRequestRef.current;
    if (!locationId) {
      setShiftHistory([]);
      setShiftHistoryPage(0);
      setShiftHistoryHasMore(false);
      setShiftHistoryLoading(false);
      setShiftHistoryMoreLoading(false);
      return;
    }
    const requestedLocationId = String(locationId);
    setShiftHistoryLoading(true);
    setShiftHistoryMoreLoading(false);
    setShiftHistory([]);
    setShiftHistoryPage(0);
    setShiftHistoryHasMore(false);
    setError("");
    try {
      const data = await apiRequest(`/admin/pos/shifts/history?locationId=${encodeURIComponent(requestedLocationId)}&page=0&size=25`);
      if (requestId !== shiftHistoryRequestRef.current || requestedLocationId !== String(locationId)) return;
      setShiftHistory(Array.isArray(data?.content) ? data.content : []);
      setShiftHistoryPage(Number(data?.number || 0));
      setShiftHistoryHasMore(Boolean(data?.hasNext));
    } catch (err) {
      if (requestId === shiftHistoryRequestRef.current) setError(err.message);
    } finally {
      if (requestId === shiftHistoryRequestRef.current) setShiftHistoryLoading(false);
    }
  }, [locationId]);

  const loadDailyCashReconciliation = useCallback(async () => {
    if (!locationId || !cashReconciliationDate) return;
    const requestId = ++cashReconciliationRequestRef.current;
    const requestedLocationId = String(locationId);
    setCashReconciliationLoading(true);
    setError("");
    try {
      const data = await apiRequest(`/admin/pos/reports/cash-reconciliation?locationId=${encodeURIComponent(locationId)}&date=${encodeURIComponent(cashReconciliationDate)}`);
      if (requestId === cashReconciliationRequestRef.current && requestedLocationId === String(locationId)) {
        setCashReconciliation(data);
      }
    } catch (err) {
      if (requestId === cashReconciliationRequestRef.current) setError(err.message);
    } finally {
      if (requestId === cashReconciliationRequestRef.current) setCashReconciliationLoading(false);
    }
  }, [locationId, cashReconciliationDate]);

  const loadMoreShiftHistory = async () => {
    if (!locationId || !shiftHistoryHasMore || shiftHistoryLoading || shiftHistoryMoreLoading) return;
    const requestId = shiftHistoryRequestRef.current;
    const requestedLocationId = String(locationId);
    const nextPage = shiftHistoryPage + 1;
    setShiftHistoryMoreLoading(true);
    setError("");
    try {
      const data = await apiRequest(`/admin/pos/shifts/history?locationId=${encodeURIComponent(requestedLocationId)}&page=${nextPage}&size=25`);
      if (requestId !== shiftHistoryRequestRef.current || requestedLocationId !== String(locationId)) return;
      const content = Array.isArray(data?.content) ? data.content : [];
      setShiftHistory((current) => [...current, ...content.filter((item) => !current.some((existing) => existing.id === item.id))]);
      setShiftHistoryPage(Number(data?.number ?? nextPage));
      setShiftHistoryHasMore(Boolean(data?.hasNext));
    } catch (err) {
      if (requestId === shiftHistoryRequestRef.current) setError(err.message);
    } finally {
      if (requestId === shiftHistoryRequestRef.current) setShiftHistoryMoreLoading(false);
    }
  };

  const loadInventoryReport = useCallback(async () => {
    if (!locationId) return;
    const requestId = ++inventoryReportRequestRef.current;
    const requestedLocationId = String(locationId);
    setInventoryReportLoading(true);
    setInventoryReportMoreLoading(false);
    setError("");
    try {
      const data = await apiRequest(`/admin/pos/reports/inventory?locationId=${encodeURIComponent(locationId)}`);
      if (requestId === inventoryReportRequestRef.current && requestedLocationId === String(locationId)) {
        setInventoryReport(data);
      }
    } catch (err) {
      if (requestId === inventoryReportRequestRef.current) setError(err.message);
    } finally {
      if (requestId === inventoryReportRequestRef.current) setInventoryReportLoading(false);
    }
  }, [locationId]);

  const loadMoreInventoryReportEntries = useCallback(async () => {
    if (!locationId || !inventoryReport?.itemsHasNext || inventoryReportMoreLoading) return;
    const requestId = inventoryReportRequestRef.current;
    const requestedLocationId = String(locationId);
    const nextPage = Number(inventoryReport.itemsPage || 0) + 1;
    setInventoryReportMoreLoading(true);
    setError("");
    try {
      const data = await apiRequest(
        `/admin/pos/reports/inventory/entries?locationId=${encodeURIComponent(locationId)}&page=${nextPage}&size=50`
      );
      if (requestId === inventoryReportRequestRef.current && requestedLocationId === String(locationId)) {
        const rows = Array.isArray(data?.content) ? data.content : [];
        setInventoryReport((current) => current ? ({
          ...current,
          items: [...(current.items || []), ...rows.filter((row) => !(current.items || []).some((existing) => existing.variantId === row.variantId))],
          itemsPage: Number(data?.number ?? nextPage),
          itemsSize: Number(data?.size ?? 50),
          itemsHasNext: Boolean(data?.hasNext),
        }) : current);
      }
    } catch (err) {
      if (requestId === inventoryReportRequestRef.current) setError(err.message);
    } finally {
      if (requestId === inventoryReportRequestRef.current) setInventoryReportMoreLoading(false);
    }
  }, [locationId, inventoryReport, inventoryReportMoreLoading]);

  const loadProcurementCostReport = useCallback(async () => {
    if (!locationId || !reportFrom || !reportTo || reportTo < reportFrom) return;
    const requestId = ++procurementCostReportRequestRef.current;
    setProcurementCostReportLoading(true);
    setError("");
    try {
      const data = await apiRequest("/admin/procurement/cost-report?locationId=" + encodeURIComponent(locationId) + "&from=" + encodeURIComponent(reportFrom) + "&to=" + encodeURIComponent(reportTo));
      if (requestId === procurementCostReportRequestRef.current) setProcurementCostReport(data);
    } catch (err) {
      if (requestId === procurementCostReportRequestRef.current) setError(err.message);
    } finally {
      if (requestId === procurementCostReportRequestRef.current) setProcurementCostReportLoading(false);
    }
  }, [locationId, reportFrom, reportTo]);

  const loadMoreProcurementCostReportEntries = useCallback(async () => {
    if (!procurementCostReport?.entriesHasNext || procurementCostReportMoreLoading) return;
    const requestId = procurementCostReportRequestRef.current;
    const nextPage = (procurementCostReport.entriesPage || 0) + 1;
    setProcurementCostReportMoreLoading(true);
    setError("");
    try {
      const data = await apiRequest("/admin/procurement/cost-report/entries?locationId=" + encodeURIComponent(locationId)
        + "&from=" + encodeURIComponent(reportFrom) + "&to=" + encodeURIComponent(reportTo)
        + "&page=" + nextPage + "&size=50");
      if (requestId === procurementCostReportRequestRef.current) {
        setProcurementCostReport((current) => current ? {
          ...current,
          entries: [...(current.entries || []), ...(data.content || [])],
          entriesPage: data.number ?? nextPage,
          entriesSize: data.size ?? 50,
          entriesHasNext: Boolean(data.last === false || data.hasNext === true)
        } : current);
      }
    } catch (err) {
      if (requestId === procurementCostReportRequestRef.current) setError(err.message);
    } finally {
      if (requestId === procurementCostReportRequestRef.current) setProcurementCostReportMoreLoading(false);
    }
  }, [locationId, reportFrom, reportTo, procurementCostReport, procurementCostReportMoreLoading]);

  const invalidateProcurementCostReport = () => {
    procurementCostReportRequestRef.current += 1;
    setProcurementCostReport(null);
    setProcurementCostReportLoading(false);
    setProcurementCostReportMoreLoading(false);
  };

  const openVoidDialog = (sale) => {
    if (selectedSaleReturns === null) {
      setError("Return history could not be verified. Close and reopen this transaction before attempting a full void.");
      return;
    }
    if (selectedSaleReturns.length > 0) {
      setError("A full void is not allowed because this sale already has a return or void record.");
      return;
    }
    setVoidReason("Sale cancelled before customer leaves");
    setVoidPassword("");
    setVoidRefunds((sale.payments || []).map((payment) => ({
      paymentMethod: payment.paymentMethod,
      amount: payment.amount,
      transactionReference: "",
    })));
    setVoidPayload(null);
    voidPending.current = null;
    setVoidRetry(false);
    setVoidError("");
    setVoidDialogOpen(true);
  };

  const submitVoid = async () => {
    if (!selectedHistorySale) return;
    // For an uncertain response, retry the original immutable payload. The backend
    // replays a committed void by idempotency key before checking the shift state.
    if (!voidPayload && (!shift?.id || !voidReason.trim())) {
      setVoidError("An open manager shift and a void reason are required.");
      return;
    }
    if (!voidPayload) {
      voidPending.current = voidPending.current || newIdempotencyKey();
      const nextPayload = {
        shiftId: shift.id,
        reason: voidReason.trim(),
        idempotencyKey: voidPending.current,
        refundPayments: voidRefunds.map((payment) => ({
          paymentMethod: payment.paymentMethod,
          amount: Number(payment.amount),
          transactionReference: payment.transactionReference.trim() || null,
        })),
      };
      setVoidPayload(nextPayload);
      savePendingFinancialAction("nmk.pos.pending-void.v1", selectedHistorySale.id, nextPayload);
    }
    const payload = voidPayload || {
      shiftId: shift.id,
      reason: voidReason.trim(),
      idempotencyKey: voidPending.current,
      refundPayments: voidRefunds.map((payment) => ({
        paymentMethod: payment.paymentMethod,
        amount: Number(payment.amount),
        transactionReference: payment.transactionReference.trim() || null,
      })),
    };
    setVoidSaving(true);
    setVoidError("");
    try {
      const authorizationToken = await authorizePosAction("POS_VOID", voidPassword);
      const result = await apiRequest(`/admin/pos/sales/${selectedHistorySale.id}/void`, {
        method: "POST", headers: { "X-Admin-Action-Authorization": authorizationToken }, body: JSON.stringify(payload),
      });
      setVoidDialogOpen(false);
      setSelectedHistorySale(null);
      setVoidPayload(null);
      voidPending.current = null;
      sessionStorage.removeItem("nmk.pos.pending-void.v1");
      pendingVoidRecord.current = null;
      setVoidRetry(false);
      setVoidPassword("");
      await Promise.all([loadHistory(historyPage), loadCatalog(), loadSalesReport()]);
      const refundedNow = (result.refundPayments || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
      setNotice(`Sale ${result.invoiceNumber} voided. Returned value: ${money(result.refundTotal)}. Actual refund: ${money(refundedNow)}.${Number(selectedHistorySale.balanceDue || 0) > 0 ? ` Original unpaid balance remains ${money(selectedHistorySale.balanceDue)}.` : ""}`);
    } catch (err) {
      const uncertain = !err.status || err.status >= 500 || err.status === 409;
      setVoidRetry(uncertain);
      setVoidError(`${err.message}${uncertain ? " Retry the exact same void request; its idempotency key is retained." : ""}`);
      if (!uncertain) {
        setVoidPayload(null); voidPending.current = null;
        sessionStorage.removeItem("nmk.pos.pending-void.v1");
        pendingVoidRecord.current = null;
      }
    } finally { setVoidSaving(false); }
  };

  const filteredHistory = useMemo(() => {
    const query = historySearch.trim().toLowerCase();
    const rows = history.filter((sale) => {
      const total = Number(sale.grandTotal || 0);
      const due = Math.max(0, Number(sale.balanceDue || 0));
      const paid = Math.max(0, total - due);
      const values = {
        invoiceNumber: [sale.invoiceNumber, sale.id].join(" "),
        createdAt: [sale.createdAt, formatDate(sale.createdAt)].join(" "),
        customerName: [sale.customerName, sale.customerId, sale.customerPhone, sale.cashierUsername].join(" "),
        payment: (sale.payments || []).map((payment) => payment.paymentMethod).join(" + "),
        category: [...new Set((sale.items || []).map((item) => item.category).filter(Boolean))].join(" "),
        amount: total, paid, pending: due, status: sale.status || "UNKNOWN",
      };
      return !query || Object.values(values).some((value) => String(value ?? "").toLowerCase().includes(query));
    });
    const { key, direction } = historySort;
    return [...rows].sort((a, b) => {
      const paidA = Math.max(0, Number(a.grandTotal || 0) - Number(a.balanceDue || 0));
      const paidB = Math.max(0, Number(b.grandTotal || 0) - Number(b.balanceDue || 0));
      const av = key === "paid" ? paidA : key === "pending" ? Number(a.balanceDue || 0)
        : key === "amount" ? Number(a.grandTotal || 0)
        : key === "payment" ? (a.payments || []).map((payment) => payment.paymentMethod).join(" + ")
        : key === "category" ? [...new Set((a.items || []).map((item) => item.category).filter(Boolean))].join(", ") : a[key];
      const bv = key === "paid" ? paidB : key === "pending" ? Number(b.balanceDue || 0)
        : key === "amount" ? Number(b.grandTotal || 0)
        : key === "payment" ? (b.payments || []).map((payment) => payment.paymentMethod).join(" + ")
        : key === "category" ? [...new Set((b.items || []).map((item) => item.category).filter(Boolean))].join(", ") : b[key];
      const numeric = ["amount", "paid", "pending", "id"].includes(key);
      const result = numeric ? Number(av || 0) - Number(bv || 0)
        : key === "createdAt" ? new Date(av || 0) - new Date(bv || 0)
        : String(av ?? "").localeCompare(String(bv ?? ""), undefined, { numeric: true, sensitivity: "base" });
      return direction === "asc" ? result : -result;
    });
  }, [history, historySearch, historySort]);

  const loadHistory = useCallback(async (page = 0) => {
    const requestId = ++salesHistoryRequestRef.current;
    const requestedLocationFilter = String(historyLocationFilter || "ALL");
    const requestedFromDate = historyFromDate;
    const requestedToDate = historyToDate;
    const params = new URLSearchParams({ page: String(page), size: "20" });
    if (requestedLocationFilter !== "ALL") params.set("locationId", requestedLocationFilter);
    if (requestedFromDate) params.set("fromDate", requestedFromDate);
    if (requestedToDate) params.set("toDate", requestedToDate);
    setHistoryLoading(true);
    setError("");
    try {
      const data = await apiRequest(`/admin/pos/sales?${params.toString()}`);
      if (requestId !== salesHistoryRequestRef.current
          || requestedLocationFilter !== String(historyLocationFilter || "ALL")
          || requestedFromDate !== historyFromDate || requestedToDate !== historyToDate) return;
      setHistory(Array.isArray(data?.content) ? data.content : []);
      setHistoryPage(Number(data?.number || 0));
      setHistoryPages(Number(data?.totalPages || 0));
      setHistoryTotalsLoading(true);
      try {
        const totalsParams = new URLSearchParams({ page: "0", size: "100" });
        if (requestedLocationFilter !== "ALL") totalsParams.set("locationId", requestedLocationFilter);
        if (requestedFromDate) totalsParams.set("fromDate", requestedFromDate);
        if (requestedToDate) totalsParams.set("toDate", requestedToDate);
        const first = await apiRequest(`/admin/pos/sales?${totalsParams.toString()}`);
        let amount = 0, paid = 0, pending = 0;
        const addSales = (sales) => (sales || []).forEach((sale) => {
          const total = Number(sale.grandTotal || 0);
          const due = Math.max(0, Number(sale.balanceDue || 0));
          amount += total; pending += due; paid += Math.max(0, total - due);
        });
        addSales(first?.content);
        for (let nextPage = 1; nextPage < Number(first?.totalPages || 0); nextPage += 1) {
          const nextParams = new URLSearchParams(totalsParams);
          nextParams.set("page", String(nextPage));
          const next = await apiRequest(`/admin/pos/sales?${nextParams.toString()}`);
          addSales(next?.content);
        }
        if (requestId === salesHistoryRequestRef.current) setHistoryTotals({ amount, paid, pending });
      } catch (totalsError) {
        if (requestId === salesHistoryRequestRef.current) setError(`Sales loaded, but period totals could not be calculated: ${totalsError.message}`);
      } finally {
        if (requestId === salesHistoryRequestRef.current) setHistoryTotalsLoading(false);
      }
    } catch (err) {
      if (requestId === salesHistoryRequestRef.current) setError(err.message);
    } finally {
      if (requestId === salesHistoryRequestRef.current) setHistoryLoading(false);
    }
  }, [historyLocationFilter, historyFromDate, historyToDate]);

  useEffect(() => {
    const pending = pendingVoidRecord.current || pendingReturnRecord.current || pendingExchangeRecord.current;
    if (!pending) return;
    let cancelled = false;
    (async () => {
      try {
        const sale = await apiRequest(`/admin/pos/sales/${pending.saleId}`);
        const [returns, exchanges] = await Promise.all([
          apiRequest(`/admin/pos/sales/${pending.saleId}/returns`),
          apiRequest(`/admin/pos/sales/${pending.saleId}/exchange`),
        ]);
        if (cancelled) return;
        setSelectedHistorySale(sale);
        setSelectedSaleReturns(Array.isArray(returns) ? returns : []);
        setSelectedSaleExchanges(Array.isArray(exchanges) ? exchanges : []);
        setSaleExchanges(Array.isArray(exchanges) ? exchanges : []);
        if (pendingVoidRecord.current) {
          setVoidDialogOpen(true);
          setVoidPayload(pendingVoidRecord.current.payload);
          setVoidRetry(true);
          setVoidReason(pendingVoidRecord.current.payload.reason || "");
          setVoidRefunds(pendingVoidRecord.current.payload.refundPayments || []);
          setVoidError("An unfinished void was recovered. Verify the transaction and enter a manager password to retry the exact original request.");
        } else if (pendingExchangeRecord.current) {
          setReturnSale(sale);
          setSaleReturns(Array.isArray(returns) ? returns : []);
          setExchangeMode(true);
          setExchangePendingPayload(pendingExchangeRecord.current.payload);
          setExchangeRetryPending(true);
          const payload = pendingExchangeRecord.current.payload;
          setExchangeReason(payload.reason || "");
          setReturnQuantities(Object.fromEntries((payload.returnItems || []).map((item) => [item.saleItemId, item.quantity])));
          setReturnDispositions(Object.fromEntries((payload.returnItems || []).map((item) => [item.saleItemId, item.restockDisposition || "RESTOCK"])));
          setReturnDispositionReasons(Object.fromEntries((payload.returnItems || []).map((item) => [item.saleItemId, item.dispositionReason || ""])));
          setExchangeDiscount(String(payload.replacementDiscountAmount || "0.00"));
          const collection = payload.collectionPayments?.[0];
          if (collection) {
            setExchangeCollectionMethod(collection.paymentMethod || "CASH");
            setExchangeCollectionTendered(String(collection.tenderedAmount ?? ""));
            setExchangeCollectionReference(collection.transactionReference || "");
          }
          const refund = payload.refundPayments?.[0];
          if (refund) {
            setExchangeRefundMethod(refund.paymentMethod || "CASH");
            setExchangeRefundReference(refund.transactionReference || "");
          }
          setError("An unfinished exchange was recovered. Review the original sale and enter a manager password to retry the exact original request.");
        } else if (pendingReturnRecord.current) {
          const payload = pendingReturnRecord.current.payload;
          setReturnSale(sale);
          setSaleReturns(Array.isArray(returns) ? returns : []);
          setReturnPendingPayload(payload);
          setReturnRetryPending(true);
          setReturnReason(payload.reason || "");
          setReturnQuantities(Object.fromEntries((payload.items || []).map((item) => [item.saleItemId, item.quantity])));
          setReturnDispositions(Object.fromEntries((payload.items || []).map((item) => [item.saleItemId, item.restockDisposition || "RESTOCK"])));
          setReturnDispositionReasons(Object.fromEntries((payload.items || []).map((item) => [item.saleItemId, item.dispositionReason || ""])));
          const refund = payload.refundPayments?.[0];
          if (refund) {
            setReturnPaymentMethod(refund.paymentMethod || "CASH");
            setReturnPaymentReference(refund.transactionReference || "");
          }
          setError("An unfinished return was recovered. Review the original sale and enter a manager password to retry the exact original request.");
        }
      } catch (err) {
        if (!cancelled) setError(`A pending financial operation could not be restored: ${err.message}. Its saved request remains available in this tab; refresh after connectivity is restored.`);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!exchangePendingPayload || !catalog.length || exchangeItems.length) return;
    const restored = (exchangePendingPayload.replacementItems || []).map((line) => {
      const product = catalog.find((row) => Number(row.productId) === Number(line.productId));
      const variant = product?.variants?.find((row) => Number(row.variantId) === Number(line.variantId));
      return product && variant ? {
        productId: Number(line.productId), variantId: Number(line.variantId),
        productName: product.name, variantName: variant.variantName || variant.sku,
        sku: variant.sku, unitPrice: Number(variant.sellingPrice), quantity: Number(line.quantity),
      } : null;
    }).filter(Boolean);
    if (restored.length) setExchangeItems(restored);
  }, [exchangePendingPayload, catalog, exchangeItems.length]);

  useEffect(() => { loadLocations(); }, [loadLocations]);
  useEffect(() => { loadRegisters(); }, [loadRegisters]);
  useEffect(() => { if (registerId) loadCurrentShift(); }, [registerId, loadCurrentShift]);
  useEffect(() => { if (locationId) loadCatalog(); }, [locationId, loadCatalog]);
  useEffect(() => { if (activeTab === "history") loadHistory(0); }, [activeTab, loadHistory]);
  useEffect(() => { if (activeTab === "reports") loadSalesReport(); }, [activeTab, loadSalesReport]);
  useEffect(() => { if (activeTab === "inventory-report") loadInventoryReport(); }, [activeTab, loadInventoryReport]);
  useEffect(() => {
    if (activeTab === "shift-history") {
      loadShiftHistory();
      loadDailyCashReconciliation();
    }
  }, [activeTab, loadShiftHistory, loadDailyCashReconciliation]);

  const categories = useMemo(() => ["All", ...new Set(catalog.map((p) => p.category).filter(Boolean))], [catalog]);
  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return catalog.filter((product) => {
      if (product.active === false || product.archivedAt != null) return false;
      if (category !== "All" && product.category !== category) return false;
      if (!term) return true;
      const variants = (product.variants || []).map((v) =>
        [v.sku, v.barcode, v.variantName, ...Object.values(v.attributes || {})].join(" ")
      ).join(" ");
      return [product.name, product.category, product.gender, variants].join(" ").toLowerCase().includes(term);
    });
  }, [catalog, category, search]);

  const subtotal = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const discountValue = Math.max(0, Number((subtotal * discountPercent / 100).toFixed(2)));
  const walletCreditAmount = Math.max(0, Number((subtotal * walletCreditPercent / 100).toFixed(2)));
  const walletRedeemAmount = useWalletBalance ? Math.min(walletBalance, Math.max(0, subtotal - discountValue)) : 0;
  const grandTotal = Math.max(0, Number((subtotal - discountValue - walletRedeemAmount).toFixed(2)));
  const paymentTotal = payments.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  const pendingBalance = Math.max(0, Number((grandTotal - paymentTotal).toFixed(2)));
  const cashChange = payments.filter((p) => p.paymentMethod === "CASH")
    .reduce((sum, p) => sum + Math.max(0, (Number(p.tenderedAmount) || 0) - (Number(p.amount) || 0)), 0);

  const getReturnLineInfo = (item) => {
    if (!returnSale) return { remaining: 0, refund: 0 };
    const toCents = (value) => Math.round((Number(value) || 0) * 100);
    const fromCents = (value) => value / 100;
    const roundMultiplyDivideHalfUp = (amountCents, multiplier, denominator) => {
      const divisor = BigInt(denominator);
      if (divisor <= 0n) return 0;
      const numerator = BigInt(amountCents) * BigInt(multiplier);
      return Number((numerator + divisor / 2n) / divisor);
    };

    const previous = saleReturns.flatMap((record) => record.items || [])
      .filter((returned) => Number(returned.saleItemId) === Number(item.id));
    const returnedQuantity = previous.reduce((sum, returned) => sum + Number(returned.quantity || 0), 0);
    const previouslyRefundedCents = previous.reduce((sum, returned) => sum + toCents(returned.refundAmount), 0);
    const soldQuantity = Math.max(0, Number(item.quantity || 0));
    const remaining = Math.max(0, soldQuantity - returnedQuantity);
    const quantity = Math.min(remaining, Math.max(0, Number(returnQuantities[item.id] || 0)));

    // Match the backend's ordered, cent-precise discount allocation exactly:
    // round each proportional share HALF_UP, cap it at the remaining discount,
    // and assign the final remainder to the last sale line.
    const sorted = [...(returnSale.items || [])].sort((a, b) => Number(a.id) - Number(b.id));
    const subtotalCents = toCents(returnSale.subtotal);
    const totalDiscountCents = toCents(returnSale.discountAmount);
    let allocatedDiscountCents = 0;
    let lineDiscountCents = 0;
    sorted.forEach((saleLine, index) => {
      const lineGrossCents = toCents(saleLine.lineTotal);
      let shareCents = index === sorted.length - 1
        ? totalDiscountCents - allocatedDiscountCents
        : roundMultiplyDivideHalfUp(totalDiscountCents, lineGrossCents, subtotalCents);
      shareCents = Math.max(0, Math.min(shareCents, totalDiscountCents - allocatedDiscountCents));
      if (Number(saleLine.id) === Number(item.id)) lineDiscountCents = shareCents;
      allocatedDiscountCents += shareCents;
    });

    const netLineCents = Math.max(0, toCents(item.lineTotal) - lineDiscountCents);
    const refundCents = quantity === 0 ? 0
      : quantity === remaining
        ? Math.max(0, netLineCents - previouslyRefundedCents)
        : roundMultiplyDivideHalfUp(netLineCents, quantity, Math.max(1, soldQuantity));
    return { remaining, refund: fromCents(refundCents) };
  };

  const returnQuote = useMemo(() => {
    if (!returnSale) return 0;
    return (returnSale.items || []).reduce((sum, item) => sum + getReturnLineInfo(item).refund, 0);
  }, [returnSale, saleReturns, returnQuantities]);

  const exchangeSubtotal = exchangeItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const exchangeDiscountValue = Math.max(0, Number((Number(exchangeDiscount) || 0).toFixed(2)));
  const exchangeReplacementValue = Math.max(0, exchangeSubtotal - exchangeDiscountValue);
  const originalCollectedAmount = (returnSale?.payments || [])
    .reduce((sum, payment) => sum + Math.max(0, Number(payment.amount) || 0), 0);
  const previouslyRefundedAmount = saleReturns.reduce((sum, record) => sum
    + (record.refundPayments || []).reduce((paymentSum, payment) =>
      paymentSum + Math.max(0, Number(payment.amount) || 0), 0), 0);
  const previouslyAppliedExchangeCredit = saleExchanges.reduce((sum, exchange) =>
    sum + Math.max(0, Number(exchange.creditApplied) || 0), 0);
  const remainingCollectedAmount = Math.max(
    0, originalCollectedAmount - previouslyRefundedAmount - previouslyAppliedExchangeCredit
  );
  const returnRefundDue = Math.min(returnQuote, remainingCollectedAmount);
  const exchangeCollectionDue = Math.max(0, exchangeReplacementValue - returnRefundDue);
  const exchangeRefundDue = Math.max(0, returnRefundDue - exchangeReplacementValue);
  const exchangeCatalogVariants = useMemo(() => catalog.flatMap((product) =>
    (product.variants || []).map((variant) => ({
      productId: product.productId,
      productName: product.name,
      variantId: variant.variantId,
      variantName: variant.variantName,
      sku: variant.sku,
      sellingPrice: Number(variant.sellingPrice || 0),
      availableQuantity: Number(variant.availableQuantity || 0),
    }))
  ).filter((variant) => variant.productId && variant.variantId && variant.sellingPrice > 0),
  [catalog]);

  useEffect(() => {
    if (!pendingPayload || !catalog.length || cart.length) return;
    const restoredItems = pendingPayload.items.map((saved) => {
      for (const product of catalog) {
        const variant = (product.variants || []).find((item) => Number(item.variantId) === Number(saved.variantId));
        if (variant) return {
          productId: product.productId, variantId: variant.variantId,
          productName: product.name, variantName: variant.variantName, sku: variant.sku,
          imageUrl: product.imageUrl, unitPrice: Number(variant.sellingPrice),
          quantity: Number(saved.quantity), availableQuantity: Number(variant.availableQuantity),
          category: product.category || "", saleType: saved.saleType || null, lensDetails: saved.lensDetails || null, prescriptionType: saved.prescriptionType || null,
          lensType: saved.lensType || null, photochromic: saved.photochromic ?? null,
          lensKind: saved.lensKind || null, prescriptionFileName: saved.prescriptionFileName || null,
          prescription: saved.prescription || null,
        };
      }
      return null;
    });
    if (restoredItems.some((item) => !item)) {
      setError("An interrupted checkout was recovered, but one or more items are no longer in this location's catalog. Do not create a replacement sale; contact a manager to reconcile the original transaction.");
      return;
    }
    setCart(restoredItems);
    setCustomerName(pendingPayload.customerName || "");
    setCustomerPhone(pendingPayload.customerPhone || "");
    const recoveredSubtotal = restoredItems.reduce((sum, item) => sum + Number(item.unitPrice || 0) * Number(item.quantity || 0), 0);
    setDiscountPercent(recoveredSubtotal > 0 ? Number((Number(pendingPayload.discountAmount || 0) / recoveredSubtotal * 100).toFixed(2)) : 0);
    setDiscountReason(pendingPayload.discountReason || "");
    setWalletCreditPercent(Number(pendingPayload.walletCreditPercent || 0));
    setUseWalletBalance(Number(pendingPayload.walletRedeemAmount || 0) > 0);
    setPayments(pendingPayload.payments.map((payment) => ({
      paymentMethod: payment.paymentMethod,
      amount: amount(payment.amount),
      tenderedAmount: payment.paymentMethod === "CASH" ? amount(payment.tenderedAmount) : "",
      transactionReference: payment.transactionReference || "",
    })));
    setRetryPending(true);
    setNotice("An unfinished checkout was recovered from this browser tab. Verify the details and retry the exact same request.");
  }, [catalog, pendingPayload, cart.length]);

  useEffect(() => {
    if (pendingPayload) return;
    if (payments.length === 1) {
      setPayments((current) => current.length === 1 ? [{
        ...current[0],
        amount: amount(grandTotal),
        tenderedAmount: current[0].paymentMethod === "CASH"
          ? amount(Math.max(Number(current[0].tenderedAmount) || 0, grandTotal))
          : current[0].tenderedAmount,
      }] : current);
    }
  }, [grandTotal, payments.length]);

  useEffect(() => {
    const digits = customerPhone.replace(/[^0-9]/g, "");
    setUseWalletBalance(false);
    if (digits.length < 10) {
      setWalletBalance(0);
      setWalletBalanceLoading(false);
      return;
    }
    let active = true;
    setWalletBalanceLoading(true);
    apiRequest("/admin/pos/customers/wallet?phone=" + encodeURIComponent(customerPhone))
      .then((result) => {
        if (!active) return;
        setWalletBalance(Math.max(0, Number(result?.walletBalance || 0)));
      })
      .catch(() => {
        if (active) setWalletBalance(0);
      })
      .finally(() => {
        if (active) setWalletBalanceLoading(false);
      });
    return () => { active = false; };
  }, [customerPhone]);

  const addToCart = (product, variant) => {
    if (!product || product.active === false || product.archivedAt != null ||
        !variant || variant.availableQuantity <= 0) return;
    setCart((current) => {
      const found = current.find((item) => item.variantId === variant.variantId);
      if (found) {
        if (found.quantity >= variant.availableQuantity) return current;
        return current.map((item) => item.variantId === variant.variantId
          ? { ...item, quantity: item.quantity + 1 } : item);
      }
      return [...current, {
        productId: product.productId,
        variantId: variant.variantId,
        productName: product.name,
        variantName: variant.variantName,
        sku: variant.sku,
        imageUrl: product.imageUrl,
        unitPrice: Number(variant.sellingPrice),
        framePrice: Number(variant.sellingPrice),
        coatings: [],
        quantity: 1,
        availableQuantity: variant.availableQuantity,
        category: product.category || "",
        saleType: String(product.category||"").toLowerCase().includes("contact lens") ? "CONTACT_LENS" : String(product.category||"").toLowerCase().includes("lens") ? "LENS_ONLY" : (String(product.category||"").toLowerCase().includes("eyeglass") || String(product.category||"").toLowerCase().includes("power sunglasses")) ? "FRAME_AND_LENS" : "STANDARD",
        lensDetails: null,
      }];
    });
    setCartToast({ message: `${product.name} added to cart` });
  };

  const changeQuantity = (variantId, delta) => {
    setCart((current) => current.map((item) => item.variantId === variantId
      ? { ...item, quantity: Math.min(item.availableQuantity, Math.max(1, item.quantity + delta)) }
      : item));
  };

  const removeFromCart = (variantId) => setCart((current) => current.filter((item) => item.variantId !== variantId));

  const updatePayment = (index, field, value) => setPayments((current) =>
    current.map((payment, i) => {
      if (i !== index) return payment;
      if (field === "paymentMethod") {
        return {
          ...payment,
          paymentMethod: value,
          tenderedAmount: value === "CASH" ? (payment.tenderedAmount || "0.00") : "",
        };
      }
      return { ...payment, [field]: value };
    }));

  const addSplitPayment = () => {
    if (payments.length >= 3) return;
    const used = new Set(payments.map((p) => p.paymentMethod));
    const nextMethod = ["CASH", "UPI", "CARD"].find((method) => !used.has(method)) || "UPI";
    setPayments((current) => [...current, {
      paymentMethod: nextMethod, amount: "0.00", tenderedAmount: "", transactionReference: ""
    }]);
  };

  const removePayment = (index) => setPayments((current) => current.filter((_, i) => i !== index));

  const resetSale = () => {
    setCart([]);
    setCustomerName("");
    setCustomerPhone("");
    setWhatsAppInvoiceOptIn(false);
    setPowerItem(null);
    setCustomerHistoryOpen(false);
    setCustomerHistoryData(null);
    setCustomerHistoryError("");
    setDiscountPercent(0);
    setDiscountReason("");
    setWalletCreditPercent(0);
    setWalletBalance(0);
    setUseWalletBalance(false);
    setPayments([{ paymentMethod: "CASH", amount: "0.00", tenderedAmount: "0.00", transactionReference: "" }]);
    pendingKey.current = null;
    sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
    setPendingPayload(null);
    setRetryPending(false);
  };

  const completeSale = async () => {
    setError("");
    setNotice("");
    if (!pendingPayload) {
      const missingPower = cart.find((item) => {
        const category = String(item.category || "").toLowerCase();
        if (category.includes("contact lens")) return item.prescription?.mode !== "contact";
        if (category.includes("eyeglass") || category.includes("power sunglasses") || (category.includes("lens") && !category.includes("contact lens"))) return !item.prescriptionType || (item.prescriptionType !== "Frame Only" && !item.prescription);
        return false;
      });
      if (missingPower) { setPowerItem(missingPower); setError("Add the required power details before completing checkout."); return; }
      if (locationStockCountLocked) { setError("A physical stock count is in progress at this location. Sales are temporarily frozen."); return; }
      if (!shift?.id || shift.status !== "OPEN") { setError("Open your cashier shift before completing a sale."); return; }
      if (!cart.length) { setError("Add at least one item before checkout."); return; }
      if (discountValue > subtotal) { setError("Discount cannot exceed the subtotal."); return; }
      if (discountValue > 0 && !discountReason.trim()) { setError("Enter a reason for the sale discount."); return; }
      if (!customerName.trim()) { setError("Enter the customer name before completing the sale."); return; }
      if (!/^[6-9][0-9]{9}$/.test(customerPhone.replace(/[^0-9]/g, ""))) { setError("Enter a valid 10-digit Indian mobile number before completing the sale."); return; }
      if (walletCreditAmount > 0 && customerPhone.replace(/[^0-9]/g, "").length < 10) { setError("Enter a valid customer mobile number before adding money to their wallet."); return; }
      if (walletCreditAmount > 0 && pendingBalance > 0.001) { setError("Wallet rewards can be credited only when the bill is fully paid."); return; }
      if (paymentTotal <= 0 && grandTotal > 0) {
        setError("Enter the amount the customer is paying now, or apply an available wallet balance."); return;
      }
      if (paymentTotal - grandTotal > 0.001) {
        setError("Collected payment cannot exceed the grand total."); return;
      }
      if (pendingBalance > 0.001 && customerPhone.replace(/[^0-9]/g, "").length < 10) {
        setError("A valid customer mobile number is required to save the pending balance to their account."); return;
      }
      if (payments.some((p) => p.paymentMethod === "CASH" && (Number(p.tenderedAmount) || 0) < (Number(p.amount) || 0))) {
        setError("Cash received must be at least the cash payment amount."); return;
      }
      if (payments.some((p) => p.paymentMethod !== "CASH" && p.tenderedAmount !== "" && p.tenderedAmount != null)) {
        setError("Tendered amount is only valid for cash payments."); return;
      }
      if (!pendingKey.current) pendingKey.current = newIdempotencyKey();
    }
    const body = pendingPayload || {
      locationId: Number(locationId),
      shiftId: Number(shift.id),
      customerName: customerName.trim() || null,
      customerPhone: customerPhone.replace(/[^0-9]/g, ""),
      discountAmount: Number(amount(discountValue)),
      discountReason: discountValue > 0 ? discountReason.trim() : null,
      walletCreditPercent: Number(walletCreditPercent.toFixed(2)),
      walletRedeemAmount: Number(amount(walletRedeemAmount)),
      idempotencyKey: pendingKey.current,
      items: cart.map((item) => ({
        productId: item.productId, variantId: item.variantId, quantity: item.quantity,
        saleType: item.saleType || (String(item.category||"").toLowerCase().includes("contact lens") ? "CONTACT_LENS" : String(item.category||"").toLowerCase().includes("lens") ? "LENS_ONLY" : item.prescriptionType === "Frame Only" ? "FRAME_ONLY" : (String(item.category||"").toLowerCase().includes("eyeglass") || String(item.category||"").toLowerCase().includes("power sunglasses")) ? "FRAME_AND_LENS" : "STANDARD"),
        lensDetails: item.lensDetails || null,
        prescriptionType: item.prescriptionType || null, lensType: item.lensType || null,
        photochromic: item.photochromic ?? null, lensKind: item.lensKind || null,
        prescriptionFileName: item.prescriptionFileName || null, prescription: item.prescription || null,
        coatings: item.coatings || [],
      })),
      payments: payments.map((payment) => ({
        paymentMethod: payment.paymentMethod,
        amount: Number(amount(payment.amount)),
        ...(payment.paymentMethod === "CASH" ? { tenderedAmount: Number(amount(payment.tenderedAmount)) } : {}),
        ...(payment.transactionReference.trim() ? { transactionReference: payment.transactionReference.trim() } : {}),
      })),
    };
    setPendingPayload(body);
    sessionStorage.setItem(PENDING_CHECKOUT_STORAGE_KEY, JSON.stringify({
      username: sessionStorage.getItem("adminUsername") || "",
      payload: body,
    }));

    setCheckoutLoading(true);
    try {
      const sale = await apiRequest("/admin/pos/checkout", { method: "POST", body: JSON.stringify(body) });
      pendingKey.current = null;
      sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
      setPendingPayload(null);
      setRetryPending(false);
      if (whatsAppInvoiceOptIn && sale?.id) {
        try {
          // The checkout request is the authoritative fallback for the phone:
          // some response versions omit customerPhone even though checkout
          // accepted the customer's number.
          const consentPhone = sale.customerPhone || body.customerPhone;
          if (!consentPhone) throw new Error("The completed sale has no customer mobile number.");
          await apiRequest("/admin/pos/customers/whatsapp-consent", {
            method: "PUT",
            body: JSON.stringify({ phone: consentPhone, optedIn: true, source: "IN_STORE", saleId: sale.id }),
          });
        } catch (consentError) {
          setError("Sale completed, but WhatsApp consent could not be saved. The invoice will not be sent until consent is recorded. " + (consentError?.message || ""));
        }
      }
      setLastCompletedSale(sale);
      setReceipt(sale);
      setBillExpanded(true);
      resetSale();

      // The checkout has already committed at this point. A refresh failure must
      // never be reported as a failed sale or trigger a new checkout attempt.
      setNotice("Sale completed. Stock and cash drawer have been updated.");
      try {
        await Promise.all([loadCatalog(), loadCurrentShift()]);
      } catch (refreshError) {
        setError(
          "The sale was saved successfully, but the product or shift data could not refresh. " +
          "Do not submit this sale again. Refresh the terminal before starting the next sale. " +
          (refreshError?.message || "")
        );
      }
    } catch (err) {
      if (!err.status || err.status >= 500 || err.status === 409) {
        setRetryPending(true);
      } else {
        pendingKey.current = null;
        sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
        setPendingPayload(null);
        setRetryPending(false);
      }
      if (err.status === 409) await loadCatalog();
      setError(`${err.message} Your cart is preserved.${!err.status || err.status >= 500 || err.status === 409 ? " Retry the exact same checkout; the same request key will be reused to prevent a duplicate sale." : " Correct the details and submit again."}`);
    } finally { setCheckoutLoading(false); }
  };

  const reconcilePendingCheckout = async () => {
    const key = pendingPayload?.idempotencyKey;
    if (!key || checkoutReconcileLoading) return;
    setCheckoutReconcileLoading(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest(
        "/admin/pos/checkout/reconcile?idempotencyKey=" + encodeURIComponent(key)
      );
      const sale = result?.sale;
      if (!sale?.id) throw new Error("The server response did not contain a completed sale.");
      pendingKey.current = null;
      sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
      setPendingPayload(null);
      setRetryPending(false);
      setLastCompletedSale(sale);
      setReceipt(sale);
      setBillExpanded(true);
      resetSale();
      setNotice("The server confirmed this checkout was already completed. No second sale was created.");
      try {
        await Promise.all([loadCatalog(), loadCurrentShift()]);
      } catch {
        setError("The sale is confirmed. Refresh the terminal before starting another sale.");
      }
    } catch (err) {
      if (err.status === 404) {
        setNotice("No sale is recorded for this checkout key yet. Retry the exact same checkout; do not create a new sale.");
      } else {
        setError(err.message || "Checkout status could not be confirmed. Keep the saved checkout and retry reconciliation.");
      }
    } finally {
      setCheckoutReconcileLoading(false);
    }
  };

  const checkExistingCustomerHistory = async (phoneValue = customerPhone) => {
    const digits = String(phoneValue || "").replace(/[^0-9]/g, "");
    const requestId = ++customerHistoryLookupRef.current;
    setCustomerHistoryAvailable(false);
    setCustomerHistoryLookupStatus("");
    if (digits.length < 10 || digits.length > 15) {
      setCustomerHistoryLookupLoading(false);
      setError("Enter a valid customer mobile number before checking history.");
      return;
    }
    setCustomerHistoryLookupLoading(true);
    const query = encodeURIComponent(digits);
    try {
      const results = await Promise.allSettled([
        apiRequest("/admin/pos/customers/history?phone=" + query + "&page=0&size=1"),
        apiRequest("/admin/pos/customers/online-history?phone=" + query + "&page=0&size=1"),
      ]);
      if (requestId !== customerHistoryLookupRef.current) return;
      const hasHistory = results.some((result) => result.status === "fulfilled" &&
        (Number(result.value?.totalElements || 0) > 0 || (result.value?.content || []).length > 0));
      const hasLookupFailure = results.some((result) => result.status === "rejected");
      if (hasHistory) {
        const latestName = results
          .filter((result) => result.status === "fulfilled")
          .flatMap((result) => result.value?.content || [])
          .find((record) => String(record.customerName || "").trim())?.customerName;
        if (latestName && !customerName.trim()) setCustomerName(latestName.trim());
        setCustomerHistoryAvailable(true);
        setCustomerHistoryLookupStatus("found");
      } else if (hasLookupFailure) {
        setCustomerHistoryLookupStatus("error");
      } else {
        setCustomerHistoryLookupStatus("not-found");
      }
    } finally {
      if (requestId === customerHistoryLookupRef.current) setCustomerHistoryLookupLoading(false);
    }
  };

  const openCustomerHistory = async (phoneValue = customerPhone) => {
    const digits = phoneValue.replace(/[^0-9]/g, "");
    if (digits.length < 10 || digits.length > 15) { setError("Enter the customer's mobile number to view their history."); return; }
    setError("");
    setCustomerHistoryPhone(phoneValue.trim());
    setCustomerHistoryOpen(true); setCustomerHistoryLoading(true); setCustomerHistoryError(""); setCustomerHistoryData(null);
    const query = encodeURIComponent(phoneValue.trim());
    const [posResult, onlineResult] = await Promise.allSettled([
      apiRequest("/admin/pos/customers/history?phone=" + query + "&page=0&size=50"),
      apiRequest("/admin/pos/customers/online-history?phone=" + query + "&page=0&size=50"),
    ]);
    const posSales = posResult.status === "fulfilled" ? posResult.value : { content: [] };
    const onlineOrders = onlineResult.status === "fulfilled" ? onlineResult.value : { content: [] };
    setCustomerHistoryData({ posSales, onlineOrders });
    const errors = [];
    if (posResult.status === "rejected") errors.push("POS history could not be loaded: " + (posResult.reason?.message || "request failed"));
    if (onlineResult.status === "rejected") errors.push("Online order history could not be loaded: " + (onlineResult.reason?.message || "request failed"));
    setCustomerHistoryError(errors.join(" · "));
    const latestName = [...(posSales.content || []), ...(onlineOrders.content || [])].find((r) => r.customerName)?.customerName;
    if (latestName && !customerName.trim()) setCustomerName(latestName);
    setCustomerHistoryLoading(false);
  };

  const beginReturn = async () => {
    if (!selectedHistorySale) return;
    setReturnLoading(true);
    setError("");
    try {
      const [rows, exchanges] = await Promise.all([
        apiRequest(`/admin/pos/sales/${selectedHistorySale.id}/returns`),
        apiRequest(`/admin/pos/sales/${selectedHistorySale.id}/exchange`),
      ]);
      setSaleReturns(Array.isArray(rows) ? rows : []);
      setSaleExchanges(Array.isArray(exchanges) ? exchanges : []);
      setReturnSale(selectedHistorySale);
      setExchangeMode(false);
      setReturnReason("");
      setReturnPassword("");
      setReturnQuantities({});
      setReturnDispositions({});
      setReturnDispositionReasons({});
      setReturnPaymentMethod("CASH");
      setReturnPaymentReference("");
      setReturnRetryPending(false);
      setReturnPendingPayload(null);
      returnPendingKey.current = null;
      setSelectedHistorySale(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setReturnLoading(false);
    }
  };

  const beginExchange = async () => {
    if (!selectedHistorySale) return;
    setReturnLoading(true);
    setError("");
    try {
      const rows = await apiRequest(`/admin/pos/sales/${selectedHistorySale.id}/returns`);
      setSaleReturns(Array.isArray(rows) ? rows : []);
      setReturnSale(selectedHistorySale);
      setReturnQuantities({});
      setReturnDispositions({});
      setReturnDispositionReasons({});
      setExchangeReason("");
      setExchangePassword("");
      setExchangeItems([]);
      setExchangeSelectedVariantId("");
      setExchangeDiscount("0.00");
      setExchangeCollectionMethod("CASH");
      setExchangeCollectionTendered("");
      setExchangeCollectionReference("");
      setExchangeRefundMethod("CASH");
      setExchangeRefundReference("");
      setExchangeRetryPending(false);
      setExchangePendingPayload(null);
      exchangePendingKey.current = null;
      setExchangeMode(true);
      setSelectedHistorySale(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setReturnLoading(false);
    }
  };

  const addExchangeItem = () => {
    const selected = exchangeCatalogVariants.find((item) => String(item.variantId) === String(exchangeSelectedVariantId));
    if (!selected) return;
    setExchangeItems((current) => {
      const existing = current.find((item) => item.variantId === selected.variantId);
      if (existing) return current.map((item) => item.variantId === selected.variantId
        ? { ...item, quantity: item.quantity + 1 } : item);
      return [...current, { ...selected, quantity: 1 }];
    });
  };

  const updateExchangeQuantity = (variantId, quantity) => {
    const next = Math.max(1, Math.min(9999, Number(quantity) || 1));
    setExchangeItems((current) => current.map((item) => item.variantId === variantId ? { ...item, quantity: next } : item));
  };

  const submitExchange = async () => {
    if (!returnSale) return;
    const selectedItems = (returnSale.items || []).filter((item) => Number(returnQuantities[item.id] || 0) > 0);
    // Once an exchange request may have reached the server, only its saved immutable
    // payload is authoritative. Do not revalidate against a now-closed shift or
    // changed catalog/form state; the backend checks idempotency before new work.
    if (!exchangePendingPayload) {
      if (!shift?.id || shift.status !== "OPEN") { setError("Open an authorized shift before processing an exchange."); return; }
      if (!exchangeReason.trim()) { setError("An exchange reason is required."); return; }
      if (!selectedItems.length) { setError("Select at least one original sale quantity to exchange."); return; }
      if (!exchangeItems.length) { setError("Add at least one replacement item."); return; }
      if (exchangeDiscountValue > exchangeSubtotal) { setError("Replacement discount cannot exceed replacement subtotal."); return; }
      for (const item of selectedItems) {
        const disposition = returnDispositions[item.id] || "RESTOCK";
        if (disposition !== "RESTOCK" && !(returnDispositionReasons[item.id] || "").trim()) {
          setError("Explain why each damaged or discarded returned item cannot be restocked."); return;
        }
      }
      if (exchangeCollectionDue > 0 && exchangeCollectionMethod === "CASH"
          && (Number(exchangeCollectionTendered) || 0) < exchangeCollectionDue) {
        setError("Cash received must cover the amount due for the replacement."); return;
      }
    }
    if (!exchangePendingPayload) {
      exchangePendingKey.current = exchangePendingKey.current || newIdempotencyKey();
      const payload = {
        shiftId: Number(shift.id),
        reason: exchangeReason.trim(),
        idempotencyKey: exchangePendingKey.current,
        returnItems: selectedItems.map((item) => ({
          saleItemId: Number(item.id),
          quantity: Number(returnQuantities[item.id]),
          restockDisposition: returnDispositions[item.id] || "RESTOCK",
          dispositionReason: (returnDispositionReasons[item.id] || "").trim() || null,
        })),
        replacementItems: exchangeItems.map((item) => ({
          productId: Number(item.productId), variantId: Number(item.variantId), quantity: Number(item.quantity),
        })),
        replacementDiscountAmount: Number(amount(exchangeDiscountValue)),
        collectionPayments: exchangeCollectionDue > 0 ? [{
          paymentMethod: exchangeCollectionMethod,
          amount: Number(amount(exchangeCollectionDue)),
          ...(exchangeCollectionMethod === "CASH" ? { tenderedAmount: Number(amount(exchangeCollectionTendered)) } : {}),
          ...(exchangeCollectionReference.trim() ? { transactionReference: exchangeCollectionReference.trim() } : {}),
        }] : [],
        refundPayments: exchangeRefundDue > 0 ? [{
          paymentMethod: exchangeRefundMethod,
          amount: Number(amount(exchangeRefundDue)),
          ...(exchangeRefundMethod !== "CASH" ? { transactionReference: exchangeRefundReference.trim() } : {}),
        }] : [],
      };
      setExchangePendingPayload(payload);
      savePendingFinancialAction("nmk.pos.pending-exchange.v1", returnSale.id, payload);
    }
    const payload = exchangePendingPayload || {
      shiftId: Number(shift.id), reason: exchangeReason.trim(), idempotencyKey: exchangePendingKey.current,
      returnItems: selectedItems.map((item) => ({
        saleItemId: Number(item.id), quantity: Number(returnQuantities[item.id]),
        restockDisposition: returnDispositions[item.id] || "RESTOCK",
        dispositionReason: (returnDispositionReasons[item.id] || "").trim() || null,
      })),
      replacementItems: exchangeItems.map((item) => ({ productId: Number(item.productId), variantId: Number(item.variantId), quantity: Number(item.quantity) })),
      replacementDiscountAmount: Number(amount(exchangeDiscountValue)),
      collectionPayments: exchangeCollectionDue > 0 ? [{
        paymentMethod: exchangeCollectionMethod, amount: Number(amount(exchangeCollectionDue)),
        ...(exchangeCollectionMethod === "CASH" ? { tenderedAmount: Number(amount(exchangeCollectionTendered)) } : {}),
        ...(exchangeCollectionReference.trim() ? { transactionReference: exchangeCollectionReference.trim() } : {}),
      }] : [],
      refundPayments: exchangeRefundDue > 0 ? [{
        paymentMethod: exchangeRefundMethod, amount: Number(amount(exchangeRefundDue)),
        ...(exchangeRefundMethod !== "CASH" ? { transactionReference: exchangeRefundReference.trim() } : {}),
      }] : [],
    };
    setExchangeSaving(true);
    setError("");
    try {
      const authorizationToken = await authorizePosAction("POS_EXCHANGE", exchangePassword);
      const result = await apiRequest(`/admin/pos/sales/${returnSale.id}/exchange`, {
        method: "POST", headers: { "X-Admin-Action-Authorization": authorizationToken }, body: JSON.stringify(payload),
      });
      setReturnSale(null);
      setExchangeMode(false);
      setExchangeItems([]);
      setExchangePendingPayload(null);
      exchangePendingKey.current = null;
      sessionStorage.removeItem("nmk.pos.pending-exchange.v1");
      pendingExchangeRecord.current = null;
      setExchangeRetryPending(false);
      setExchangePassword("");
      let invoiceLoaded = false;
      try {
        const replacementSale = await apiRequest(`/admin/pos/sales/${result.replacementSaleId}`);
        setReceipt({
          ...replacementSale,
          exchangeCreditApplied: result.creditApplied,
          exchangeActualRefund: result.actualRefund,
          exchangeReference: result.id,
        });
        invoiceLoaded = true;
      } catch {
        // The exchange is already committed; invoice retrieval must not trigger an exchange retry.
      }
      setNotice(`Exchange #${result.id} recorded. Credit applied: ${money(result.creditApplied)}. Collected: ${money(result.amountCollected)}. Refunded: ${money(result.actualRefund)}.${invoiceLoaded ? " Replacement invoice is ready to print." : " Replacement invoice is available in sales history."}`);
      await Promise.all([loadCatalog(), loadCurrentShift(), loadHistory(historyPage)]);
    } catch (err) {
      const uncertain = !err.status || err.status >= 500 || err.status === 409;
      setExchangeRetryPending(uncertain);
      if (!uncertain) {
        setExchangePendingPayload(null); exchangePendingKey.current = null;
        sessionStorage.removeItem("nmk.pos.pending-exchange.v1");
        pendingExchangeRecord.current = null;
      }
      setError(`${err.message}${uncertain ? " Retry the exact same exchange request; its idempotency key is retained." : ""}`);
    } finally { setExchangeSaving(false); }
  };

  const submitReturn = async () => {
    if (!returnSale) return;
    const selectedItems = (returnSale.items || []).filter((item) => Number(returnQuantities[item.id] || 0) > 0);
    // A retry must use the exact saved request even if the original shift has closed
    // or the editable form/catalog has since changed.
    if (!returnPendingPayload) {
      if (!shift?.id || shift.status !== "OPEN") {
        setError("Open your own cashier shift before processing a return.");
        return;
      }
      if (!returnReason.trim()) {
        setError("A return reason is required.");
        return;
      }
      if (!selectedItems.length) {
        setError("Select at least one quantity to return.");
        return;
      }
      for (const item of selectedItems) {
        const disposition = returnDispositions[item.id] || "RESTOCK";
        if (disposition !== "RESTOCK" && !(returnDispositionReasons[item.id] || "").trim()) {
          setError("Explain why each damaged or discarded item cannot be restocked.");
          return;
        }
      }
    }

    if (!returnPendingPayload) {
      returnPendingKey.current = returnPendingKey.current || newIdempotencyKey();
      const payload = {
        shiftId: Number(shift.id),
        reason: returnReason.trim(),
        idempotencyKey: returnPendingKey.current,
        items: selectedItems.map((item) => ({
          saleItemId: Number(item.id),
          quantity: Number(returnQuantities[item.id]),
          restockDisposition: returnDispositions[item.id] || "RESTOCK",
          dispositionReason: (returnDispositionReasons[item.id] || "").trim() || null,
        })),
        refundPayments: returnRefundDue > 0 ? [{
          paymentMethod: returnPaymentMethod,
          amount: Number(amount(returnRefundDue)),
          ...(returnPaymentMethod !== "CASH" ? { transactionReference: returnPaymentReference.trim() } : {}),
        }] : [],
      };
      setReturnPendingPayload(payload);
      savePendingFinancialAction("nmk.pos.pending-return.v1", returnSale.id, payload);
    }

    const payload = returnPendingPayload || {
      shiftId: Number(shift.id),
      reason: returnReason.trim(),
      idempotencyKey: returnPendingKey.current,
      items: selectedItems.map((item) => ({
        saleItemId: Number(item.id),
        quantity: Number(returnQuantities[item.id]),
        restockDisposition: returnDispositions[item.id] || "RESTOCK",
        dispositionReason: (returnDispositionReasons[item.id] || "").trim() || null,
      })),
      refundPayments: returnRefundDue > 0 ? [{
        paymentMethod: returnPaymentMethod,
        amount: Number(amount(returnRefundDue)),
        ...(returnPaymentMethod !== "CASH" ? { transactionReference: returnPaymentReference.trim() } : {}),
      }] : [],
    };

    setReturnSaving(true);
    setError("");
    try {
      const authorizationToken = await authorizePosAction("POS_RETURN", returnPassword);
      const record = await apiRequest(`/admin/pos/sales/${returnSale.id}/returns`, {
        method: "POST",
        headers: { "X-Admin-Action-Authorization": authorizationToken },
        body: JSON.stringify(payload),
      });
      setReturnSale(null);
      setReturnPendingPayload(null);
      returnPendingKey.current = null;
      sessionStorage.removeItem("nmk.pos.pending-return.v1");
      pendingReturnRecord.current = null;
      setReturnRetryPending(false);
      setReturnPassword("");
      const refundedNow = (record.refundPayments || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
      setNotice(`Return ${record.returnNumber} recorded. Returned value: ${money(record.refundTotal)}. Actual refund: ${money(refundedNow)}.${Number(returnSale.balanceDue || 0) > 0 ? ` Original unpaid balance remains ${money(returnSale.balanceDue)}.` : ""}`);
      await Promise.all([loadCatalog(), loadCurrentShift(), loadHistory(historyPage)]);
    } catch (err) {
      const uncertain = !err.status || err.status >= 500 || err.status === 409;
      setReturnRetryPending(uncertain);
      if (!uncertain) {
        setReturnPendingPayload(null);
        returnPendingKey.current = null;
        sessionStorage.removeItem("nmk.pos.pending-return.v1");
        pendingReturnRecord.current = null;
      }
      setError(`${err.message}${uncertain ? " Retry the exact same return request; its original idempotency key is retained." : ""}`);
    } finally {
      setReturnSaving(false);
    }
  };

  const openHistorySale = async (sale) => {
    setSelectedHistorySale(sale);
    setSelectedSaleReturns(null);
    setSelectedSaleExchanges([]);
    setSaleReturnsLoading(true);
    try {
      const full = await apiRequest(`/admin/pos/sales/${sale.id}`);
      setSelectedHistorySale(full);
      const [rows, exchanges] = await Promise.all([
        apiRequest(`/admin/pos/sales/${sale.id}/returns`),
        apiRequest(`/admin/pos/sales/${sale.id}/exchange`),
      ]);
      setSelectedSaleReturns(Array.isArray(rows) ? rows : []);
      setSelectedSaleExchanges(Array.isArray(exchanges) ? exchanges : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaleReturnsLoading(false);
    }
  };

  const resendHistoryInvoiceToWhatsApp = async () => {
    if (!selectedHistorySale?.id || whatsAppResendLoading) return;
    setWhatsAppResendLoading(true);
    try {
      const saleId = selectedHistorySale.id;
      const current = await apiRequest("/admin/pos/sales/" + saleId + "/whatsapp-status");
      const status = String(current?.status || "NOT_QUEUED").toUpperCase();
      if (["PENDING", "SENDING", "AWAITING_IMAGE"].includes(status)) {
        if (status === "AWAITING_IMAGE" && current?.imageAttached !== true) {
          setReceipt(selectedHistorySale);
          setSelectedHistorySale(null);
          return;
        }
        setNotice(status === "PENDING" || status === "SENDING"
          ? "This invoice is already queued or being sent on WhatsApp."
          : "The invoice image is still being prepared.");
        return;
      }
      if (status === "NOT_QUEUED") {
        throw new Error("No WhatsApp invoice record exists for this sale. An existing customer WhatsApp opt-in and invoice record are required.");
      }
      const result = await apiRequest("/admin/pos/sales/" + saleId + "/whatsapp-retry", { method: "POST" });
      if (String(result?.status || "").toUpperCase() === "AWAITING_IMAGE") {
        setReceipt(selectedHistorySale);
        setSelectedHistorySale(null);
        return;
      }
      setNotice("Invoice resend queued to the saved WhatsApp number.");
    } catch (err) {
      setError(err?.message || "Could not resend the invoice on WhatsApp.");
    } finally {
      setWhatsAppResendLoading(false);
    }
  };

  const openReceiptFromHistory = () => {
    if (selectedHistorySale) {
      setReceipt(selectedHistorySale);
      setSelectedHistorySale(null);
    }
  };

  function formatDate(value) {
    return value
      ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
      : "—";
  }

  return (
    <main className="pos-app">
      <header className="pos-shell-header">
      <div className="pos-topbar">
        <div className="pos-brand">
          {staffRole === "ADMIN" && (
            <button type="button" className="pos-back-button" onClick={() => navigate("/admin/select-store")} aria-label="Back to workspace selection"><ArrowLeft size={18} /></button>
          )}
          <div><strong>NMK <span>OPTICALS</span></strong><small>POINT OF SALE</small></div>
        </div>
        <div className="pos-topbar-right">
          <label className="pos-location-picker"><Store size={17} /><span>Store</span>
            <select value={locationId} onChange={(e) => { const nextLocationId = e.target.value; if (nextLocationId === locationId) return; if (cart.length > 0) { setError("Clear the current sale cart before switching stores. A cart must stay with the location where it was created."); return; } invalidateProcurementCostReport(); setCatalog([]); setSelectedVariants({}); setLocationId(nextLocationId); setRegisterId(""); setShift(null); }} disabled={locationsLoading || !locations.length || retryPending || checkoutLoading}>
              {locations.length ? locations.map((location) => <option key={location.id} value={location.id}>{location.name} · {location.code}</option>) : <option value="">No location</option>}
            </select>
          </label>
          <span className="pos-cashier"><UserRound size={16} /> {sessionStorage.getItem("adminUsername") || "Cashier"} · {staffRole}</span>
          <button type="button" className="pos-logout-button" onClick={() => setLogoutConfirmOpen(true)}><LogOut size={15} /><span>Logout</span></button>
        </div>
      </div>
        <nav className="pos-primary-nav" aria-label="POS main navigation">
          <button type="button" className={`pos-primary-link ${activeTab === "checkout" ? "active" : ""}`} aria-current={activeTab === "checkout" ? "page" : undefined} onClick={() => setActiveTab("checkout")}><ShoppingCart size={15} /><span>New sale</span></button>
          <button type="button" className={`pos-primary-link ${activeTab === "customers" ? "active" : ""}`} aria-current={activeTab === "customers" ? "page" : undefined} onClick={() => setActiveTab("customers")}><UserRound size={15} /><span>Customer details</span></button>
          {canManageInventory && <button type="button" className={`pos-primary-link ${activeTab === "inventory" ? "active" : ""}`} aria-current={activeTab === "inventory" ? "page" : undefined} onClick={() => setActiveTab("inventory")}><Package size={15} /><span>Inventory</span></button>}
          {canManageInventory && <button type="button" className={`pos-primary-link ${activeTab === "supplier-management" ? "active" : ""}`} aria-current={activeTab === "supplier-management" ? "page" : undefined} onClick={() => setActiveTab("supplier-management")}><Truck size={15} /><span>Supplier Operations</span></button>}
          {canViewHistory && <button type="button" className={`pos-primary-link ${activeTab === "history" ? "active" : ""}`} aria-current={activeTab === "history" ? "page" : undefined} onClick={() => setActiveTab("history")}><History size={15} /><span>Sales history</span></button>}
          {canViewHistory && <button type="button" className={`pos-primary-link ${activeTab === "reports" || activeTab === "inventory-report" ? "active" : ""}`} aria-current={activeTab === "reports" || activeTab === "inventory-report" ? "page" : undefined} onClick={() => setActiveTab("reports")}><BarChart3 size={15} /><span>Reports</span></button>}
          {canViewHistory && <button type="button" className={`pos-primary-link ${activeTab === "shift-history" ? "active" : ""}`} aria-current={activeTab === "shift-history" ? "page" : undefined} onClick={() => setActiveTab("shift-history")}><Clock3 size={15} /><span>Shift history</span></button>}
          {canViewHistory && <button type="button" className={`pos-primary-link ${activeTab === "payment-review" ? "active" : ""}`} aria-current={activeTab === "payment-review" ? "page" : undefined} onClick={() => setActiveTab("payment-review")}><AlertCircle size={15} /><span>Payment exceptions</span></button>}
          {canViewHistory && <button type="button" className={`pos-primary-link ${activeTab === "stale-payment-review" ? "active" : ""}`} aria-current={activeTab === "stale-payment-review" ? "page" : undefined} onClick={() => setActiveTab("stale-payment-review")}><Clock3 size={15} /><span>Payment review</span></button>}
        </nav>
      </header>

      {activeTab === "inventory" && <aside className="pos-main-sidebar pos-inventory-sidebar" aria-label="Inventory subsections">
        <div className="pos-inventory-subnav-host" ref={setInventoryNavHost} />
        
      </aside>}
      {activeTab === "supplier-management" && <aside className="pos-main-sidebar pos-inventory-sidebar" aria-label="Supplier management subsections">
        <div className="pos-inventory-subnav-host" ref={setSupplierNavHost} />
        
      </aside>}

      <div className="pos-page">


        {logoutConfirmOpen && createPortal(
        <div className="pos-logout-confirm-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setLogoutConfirmOpen(false); }}>
          <section className="pos-logout-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="pos-logout-confirm-title" aria-describedby="pos-logout-confirm-description">
            <span className="pos-logout-confirm-icon"><LogOut size={21} /></span>
            <h2 id="pos-logout-confirm-title">Confirm logout</h2>
            <p id="pos-logout-confirm-description">Are you sure you want to log out of the POS?</p>
            {shift && <p className="pos-logout-shift-warning">Your cash shift is still open. Logging out will not close the shift; close it separately when reconciliation is complete.</p>}
            <div className="pos-logout-confirm-actions">
              <button type="button" className="pos-button secondary" onClick={() => setLogoutConfirmOpen(false)}>Cancel</button>
              <button type="button" className="pos-button danger" onClick={logout}><LogOut size={15} /> Yes, Logout</button>
            </div>
          </section>
        </div>, document.body
      )}

      {locationStockCountLocked && <div className="pos-alert error" role="alert"><AlertCircle size={18} /><span>Physical stock count in progress. Sales and stock movements are temporarily frozen at this location.</span></div>}

        {openShiftConfirmOpen && (
          <div className="pos-modal-backdrop" role="presentation">
            <section className="pos-procurement-modal" role="dialog" aria-modal="true" aria-labelledby="pos-open-shift-confirm-title">
              <div className="pos-modal-toolbar"><div><span className="pos-eyebrow">CASH REGISTER CONTROL</span><h2 id="pos-open-shift-confirm-title">Confirm opening cash</h2></div></div>
              <p>Count the physical notes and coins in the drawer. This amount becomes the opening float used in cash reconciliation.</p>
              <div className="pos-exchange-settlement">
                <div><span>Register</span><strong>{registers.find((item) => String(item.id) === String(openShiftPayload.current?.registerId || registerId))?.registerCode || "Selected register"}</strong></div>
                <div className="difference"><span>Opening cash float</span><strong>{money(openShiftPayload.current?.openingFloat ?? Number(openingFloat))}</strong></div>
              </div>
              {Number(openShiftPayload.current?.openingFloat ?? openingFloat) === 0 && <p className="pos-return-warning">You are confirming ₹0.00. Continue only if the drawer genuinely starts with no cash.</p>}
              {openShiftPayload.current && <p className="pos-retry-note">Recovered request: retry sends the exact original amount and idempotency key.</p>}
              <div className="pos-modal-actions">
                <button type="button" className="pos-button secondary" onClick={() => setOpenShiftConfirmOpen(false)} disabled={shiftSaving}>Cancel</button>
                <button type="button" className="pos-button primary" onClick={openShift} disabled={shiftSaving}>{shiftSaving ? "Opening…" : "Confirm and open shift"}</button>
              </div>
            </section>
          </div>
        )}

        {activeTab === "customers" && <PosCustomerTerminal initialCustomerPhone={customerDetailsLookupPhone} onInitialCustomerPhoneHandled={() => setCustomerDetailsLookupPhone("")} />}

        {activeTab === "checkout" && (
          <section className="pos-shift-panel">
          <div className="pos-shift-heading">
            <div>
              <span className="pos-eyebrow">CASH REGISTER</span>
              <h2>{shift?.status === "OPEN" ? "Shift is open" : shift?.status === "CLOSED" ? "Shift closed" : "Open a cashier shift"}</h2>
              <p>{shift?.status === "OPEN" ? `Opened by ${shift.openedByUsername} · ${new Date(shift.openedAt).toLocaleString("en-IN")}` : "A shift is required before the terminal can complete sales."}</p>
            </div>
            <span className={shift?.status === "OPEN" ? "pos-shift-status open" : "pos-shift-status closed"}>
              {shiftLoading ? "Checking…" : shift?.status || "NO OPEN SHIFT"}
            </span>
          </div>
          <div className="pos-shift-controls">
            <label>Register
              <select value={registerId} onChange={(event) => { setRegisterId(event.target.value); setShift(null); }} disabled={shiftLoading || shiftSaving || retryPending}>
                {registers.length ? registers.map((register) => <option key={register.id} value={register.id}>{register.registerCode} · {register.name}</option>) : <option value="">No register configured</option>}
              </select>
            </label>
            {pendingClosePayload ? (
              <div className="pos-pending-operation">
                <strong>Shift closure needs confirmation</strong>
                <p>Saved cash count: {money(pendingClosePayload.closingCashCount)}. Retry sends the exact same close request.</p>
                <button type="button" className="pos-button primary" onClick={closeShift} disabled={shiftSaving || shiftLoading}>
                  {shiftSaving ? "Confirming…" : "Retry shift close"}
                </button>
              </div>
            ) : (!shift?.id || shift.status === "CLOSED") ? (
              <>
                <label>Opening cash float (₹)
                  <input type="number" min="0" step="0.01" value={openingFloat} onChange={(event) => setOpeningFloat(event.target.value)} disabled={shiftSaving || shiftLoading || !registerId || !!openShiftPayload.current} required aria-describedby="pos-opening-float-help" placeholder="Enter cash physically in the drawer" />
                </label>
                <small id="pos-opening-float-help" className="pos-retry-note">Count the notes and coins in the drawer before opening. Enter 0 only when there is no opening cash.</small>
                <button type="button" className="pos-button primary" onClick={requestOpenShift} disabled={shiftSaving || shiftLoading || !registerId}>
                  {shiftSaving ? "Opening…" : openShiftPayload.current ? "Confirm / retry shift opening" : "Review opening cash"}
                </button>
              </>
            ) : (
              <>
                <div className="pos-shift-expected"><span>Expected drawer cash</span><strong>{money(shift.expectedCash)}</strong></div>
                <label>Cash counted (₹)
                  <input type="number" min="0" step="0.01" value={closingCashCount} onChange={(event) => setClosingCashCount(event.target.value)} disabled={shiftSaving || shift.status !== "OPEN" || retryPending} />
                </label>
                <label>Variance reason (required if different)
                  <input value={closingReason} onChange={(event) => setClosingReason(event.target.value)} maxLength={500} placeholder="Explain any cash difference" disabled={shiftSaving || shift.status !== "OPEN" || retryPending} />
                </label>
                <button type="button" className="pos-button secondary" onClick={closeShift} disabled={shiftSaving || shift.status !== "OPEN" || retryPending}>
                  {shiftSaving ? "Saving…" : "Close shift"}
                </button>
              </>
            )}
          </div>
          {shift?.status === "OPEN" && (
            <div className="pos-cash-movement-controls">
              <label>Cash drawer action
                <select value={cashMovementType} onChange={(event) => setCashMovementType(event.target.value)} disabled={shiftSaving}>
                  <option value="CASH_IN">Cash in</option>
                  <option value="CASH_OUT">Cash out</option>
                </select>
              </label>
              <label>Amount (₹)
                <input type="number" min="0.01" step="0.01" value={cashMovementAmount} onChange={(event) => setCashMovementAmount(event.target.value)} disabled={shiftSaving} />
              </label>
              <label>Reason
                <input value={cashMovementReason} onChange={(event) => setCashMovementReason(event.target.value)} maxLength={500} placeholder="Petty cash / bank drop / change float" disabled={shiftSaving} />
              </label>
              <button type="button" className="pos-button secondary" onClick={addCashMovement} disabled={shiftSaving}>
                {cashMovementType === "CASH_IN" ? "Record cash in" : "Record cash out"}
              </button>
            </div>
          )}
          {!registers.length && staffRole === "ADMIN" && (
            <div className="pos-register-create">
              <strong>Create the first register</strong>
              <label>
                Register code
                <input
                  value={newRegisterCode}
                  onChange={(event) => setNewRegisterCode(event.target.value)}
                  maxLength={40}
                  minLength={2}
                  pattern="[A-Za-z0-9_-]+"
                  placeholder="e.g. MAIN"
                  autoComplete="off"
                  required
                />
              </label>
              <label>
                Register name
                <input
                  value={newRegisterName}
                  onChange={(event) => setNewRegisterName(event.target.value)}
                  maxLength={120}
                  placeholder="e.g. Main Counter"
                  autoComplete="off"
                  required
                />
              </label>
              <button type="button" className="pos-button secondary" onClick={createRegister} disabled={shiftSaving || !locationId}>
                {shiftSaving ? "Creating…" : "Create register"}
              </button>
              <small>Use a short code such as MAIN and a clear name such as Main Counter. Only administrators can create registers.</small>
            </div>
          )}
          {shift?.status === "CLOSED" && (
            <p className="pos-shift-closed-note">This shift is closed. Open a new shift to continue selling. Final variance: {money(shift.cashVariance)}{shift.closingReason ? ` · ${shift.closingReason}` : ""}</p>
          )}
          </section>
        )}

        {activeTab === "checkout" ? (
          <div className="pos-workspace">
            <section className="pos-catalog-panel">
              <div className="pos-panel-heading">
                <div><h2>Product catalogue</h2><p>{filteredProducts.length} products available at this store</p></div>
                <div className="pos-catalog-heading-actions">
                  <button type="button" className="pos-icon-button" onClick={loadCatalog} disabled={catalogLoading} aria-label="Refresh catalogue"><RefreshCw size={17} className={catalogLoading ? "pos-spin" : ""} /></button>
                </div>
              </div>
              <div className="pos-search-wrap"><Search size={18} /><input ref={searchRef} value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(event) => {
                  if (event.key !== "Enter" || !search.trim()) return;
                  const term = search.trim().toLowerCase();
                  const match = catalog.flatMap((product) => (product.variants || []).map((variant) => ({ product, variant })))
                    .find(({ variant }) => [variant.barcode, variant.sku].some((value) => value && String(value).toLowerCase() === term));
                  if (match && match.variant.availableQuantity > 0) {
                    addToCart(match.product, match.variant);
                    setSearch("");
                  }
                }} placeholder="Search product, SKU or barcode…" aria-label="Search products or scan barcode" /><ScanLine size={17} className="pos-search-hint" /></div>
              <div className="pos-category-list">
                {categories.map((item) => <button key={item} type="button" className={category === item ? "selected" : ""} onClick={() => setCategory(item)}>{item}</button>)}
              </div>
              <div className="pos-stock-policy">
                <span><Package size={14} /> Stock is reserved on checkout and deducted only when the invoice is generated, not when an item is added to the bill.</span>
                <small>No GST charged</small>
              </div>
              {(catalogLoading && catalog.length === 0) || locationsLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Loading store catalogue…</span></div>
                : !locationId ? <div className="pos-empty-state"><Store /><strong>Store location required</strong><span>Configure an active inventory location to start selling.</span></div>
                : filteredProducts.length === 0 ? <div className="pos-empty-state"><Search /><strong>No matching products</strong><span>Try another search or category.</span></div>
                : <div className="pos-product-grid">
                  {filteredProducts.map((product) => {
                    const variants = product.variants || [];
                    const selectedId = selectedVariants[product.productId] ?? variants[0]?.variantId;
                    const variant = variants.find((v) => v.variantId === selectedId) || variants[0];
                    const cartQty = cart.find((item) => item.variantId === variant?.variantId)?.quantity || 0;
                    return <article className="pos-product-card" key={product.productId}>
                      <div className="pos-product-info">
                        <div className="pos-product-meta">
                          <span className="pos-product-category">{product.category || "Product"} · {product.gender || "Unisex"}</span>
                          <span className={`pos-product-stock ${variant?.availableQuantity > 0 ? "in-stock" : "out-stock"}`}>{variant?.availableQuantity > 0 ? `${variant.availableQuantity} available` : "Out of stock"}</span>
                        </div>
                        <div className="pos-product-title-row">
                          <h3>{product.name}</h3>
                          <button type="button" className="pos-button secondary compact" onClick={() => setProductDetailsTarget(product)} aria-label={`View details for ${product.name}`}>View details</button>
                        </div>
                        <label className="pos-variant-label">Variant
                          <select value={variant?.variantId || ""} onChange={(e) => setSelectedVariants((current) => ({ ...current, [product.productId]: Number(e.target.value) }))}>
                            {variants.map((v) => <option key={v.variantId} value={v.variantId}>{v.variantName || v.sku} · {v.sku}</option>)}
                          </select>
                        </label>
                        {variant && <div className="pos-product-bottom"><strong>{money(variant.sellingPrice)}</strong><button type="button" className="pos-add-button" disabled={retryPending || variant.availableQuantity <= cartQty} onClick={() => addToCart(product, variant)}><Plus size={15} /> {cartQty ? `In Bill (${cartQty})` : "Add to bill"}</button></div>}
                      </div>
                    </article>;
                  })}
                </div>}
            </section>

            <aside className={`pos-cart-panel${billExpanded ? " is-expanded" : ""}`} aria-label="Current bill">
              <div className="pos-panel-heading">
                <div><h2>Current bill <span className="pos-count">{cart.reduce((sum, item) => sum + item.quantity, 0)}</span></h2></div>
                <div className="pos-bill-heading-actions">
                  <button type="button" className="pos-icon-button pos-bill-zoom" onClick={() => setBillExpanded((value) => !value)} aria-label={billExpanded ? "Exit full screen bill" : "Expand bill to full screen"} title={billExpanded ? "Exit full screen" : "View bill full screen"}>
                    {billExpanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
                  </button>
                {cart.length > 0 && <button type="button" className="pos-text-button pos-clear-all-button" onClick={() => { setCart([]); setDiscountPercent(0); setWalletCreditPercent(0); setUseWalletBalance(false); pendingKey.current = null; setPendingPayload(null); setRetryPending(false); }} disabled={retryPending}>Clear all</button>}
                </div>
              </div>
              <div className="pos-bill-status">
                <span><ShoppingCart size={14} /> Current sale <strong>{cart.length ? "Items added" : "Draft bill"}</strong></span>
                <small>{cart.length ? "Review items and collect payment" : "Add products to start this bill"}</small>
              </div>
              <div className="pos-bill-left-section">
              {cart.length === 0 ? <div className="pos-cart-empty"><ShoppingCart size={34} /><strong>Your bill is empty</strong><span>Select a product and variant to add it here.</span></div> :
                <div className="pos-cart-items">{cart.map((item) => <div className="pos-cart-item" key={item.variantId}>
                  <div className="pos-cart-item-main"><div><strong>{item.productName}</strong><span>{item.variantName || item.sku}</span><small>{item.sku}</small></div><button type="button" className="pos-remove-button" onClick={() => removeFromCart(item.variantId)} disabled={retryPending} aria-label={`Remove ${item.productName}`}><Trash2 size={16} /></button></div>
                  <div className="pos-cart-item-bottom"><div className="pos-quantity-control"><button type="button" onClick={() => changeQuantity(item.variantId, -1)} disabled={retryPending || item.quantity <= 1 || item.lensKind === "contact"} aria-label="Decrease quantity"><Minus size={14} /></button><span>{item.quantity}</span><button type="button" onClick={() => changeQuantity(item.variantId, 1)} disabled={retryPending || item.quantity >= item.availableQuantity || item.lensKind === "contact"} aria-label="Increase quantity"><Plus size={14} /></button></div><strong>{money(item.unitPrice * item.quantity)}</strong></div>
                  {isPosPowerProduct(item) && <div className="pos-cart-power-row"><span>{item.saleType==="LENS_ONLY"?"Lens Only":item.saleType==="CONTACT_LENS"?"Contact Lens":item.saleType==="FRAME_ONLY"?"Frame Only":item.saleType==="STANDARD"?"Standard":item.prescriptionType || "Power details required"}</span><button type="button" className="pos-text-button pos-power-action-button" onClick={() => setPowerItem(item)} disabled={retryPending}>{item.prescription || item.prescriptionType === "Frame Only" ? "Edit power" : "Add power details"}</button></div>}
                  {Array.isArray(item.coatings) && (item.coatings.length > 0 || item.saleType === "LENS_ONLY") && <div className="pos-cart-coatings">
                    <div className="pos-cart-coatings-title">{item.saleType==="LENS_ONLY"?"Lens-only breakdown":"Lens / coating breakdown"}</div>
                    {item.lensDetails && <div><span>{item.lensDetails.brand} · {item.lensDetails.material}{item.lensDetails.index ? " · "+item.lensDetails.index : ""}</span><strong>Lens details</strong></div>}
                    <div><span>{item.saleType==="LENS_ONLY"?"Lens product":"Frame"}</span><strong>{money(item.framePrice ?? item.unitPrice)}</strong></div>
                    {item.coatings.map((coating,index)=><div key={index}><span>{[coating.type,coating.brand,coating.material,coating.index ? "Index "+coating.index : ""].filter(Boolean).join(" · ")}</span><strong>{money(coating.price)}</strong></div>)}
                    <div className="pos-cart-coatings-total"><span>{item.saleType==="LENS_ONLY"?"Lens total":"Frame + coatings"}</span><strong>{money(item.unitPrice)}</strong></div>
                  </div>}
                </div>)}</div>}

              <div className="pos-cart-form">
                <div className="pos-form-section-title"><UserRound size={16} /> Customer details <span>Required</span>
                  <button type="button" className="pos-button secondary compact pos-customer-history-check" onClick={() => customerHistoryAvailable ? openCustomerHistory(customerPhone) : checkExistingCustomerHistory(customerPhone)} disabled={retryPending || customerHistoryLookupLoading || customerPhone.replace(/[^0-9]/g, "").length !== 10}>
                    {customerHistoryLookupLoading ? "Checking…" : customerHistoryAvailable ? "Found – View Details" : "Check"}
                  </button>
                  <button type="button" className="pos-button secondary compact pos-customer-profile-open" onClick={() => setCustomerDetailsOpen(true)} disabled={retryPending || customerPhone.replace(/[^0-9]/g, "").length !== 10}>Add Customer Details</button>
                  {customerHistoryLookupStatus === "not-found" && <span className="pos-customer-history-result">No history found</span>}
                  {customerHistoryLookupStatus === "error" && <span className="pos-customer-history-result error">Unable to check · Retry</span>}
                </div>
                <div className="pos-customer-fields"><input value={customerName} disabled={retryPending} onChange={(e) => setCustomerName(e.target.value)} placeholder="Customer name" maxLength={150} required /><input value={customerPhone} disabled={retryPending} onChange={(e) => { const next = e.target.value.replace(/[^0-9]/g, "").slice(0, 10); setCustomerPhone(next); setCustomerHistoryAvailable(false); setCustomerHistoryLookupStatus(""); customerHistoryLookupRef.current += 1; }} placeholder="10-digit mobile number" maxLength={10} inputMode="numeric" pattern="[6-9][0-9]{9}" required /></div>
                <label className="pos-whatsapp-consent">
                  <input type="checkbox" checked={whatsAppInvoiceOptIn} disabled={retryPending || customerPhone.replace(/[^0-9]/g, "").length !== 10} onChange={(event) => setWhatsAppInvoiceOptIn(event.target.checked)} />
                  <span>Customer agrees to receive the invoice on WhatsApp at this number.</span>
                </label>
                <div className="pos-reward-controls">
                  <section className="pos-reward-group">
                    <div className="pos-reward-heading"><strong>Discount</strong><span>{discountPercent}% · − {money(discountValue)}</span></div>
                    <div className="pos-quick-values">
                      <button type="button" disabled={retryPending || !canApplyDiscount || !subtotal || discountPercent >= 100} onClick={() => setDiscountPercent((value) => Math.min(100, value + 5))}>+5%</button>
                      <button type="button" disabled={retryPending || !canApplyDiscount || !subtotal || discountPercent >= 100} onClick={() => setDiscountPercent((value) => Math.min(100, value + 10))}>+10%</button>
                      <button type="button" className="pos-reward-reset" disabled={retryPending || discountPercent === 0} onClick={() => { setDiscountPercent(0); setDiscountReason(""); }}>Reset</button>
                    </div>
                    {discountValue > 0 && <label className="pos-discount-reason">Discount reason <input type="text" value={discountReason} maxLength={500} disabled={retryPending} onChange={(event) => setDiscountReason(event.target.value)} placeholder="e.g. Manager-approved promotion" required /></label>}
                    {!canApplyDiscount && <p className="pos-retry-note">Sale discounts require ADMIN or MANAGER approval.</p>}
                  </section>
                  <section className="pos-reward-group pos-wallet-earn-group">
                    <div className="pos-reward-heading"><strong>Add to wallet</strong><span>{walletCreditPercent}% · + {money(walletCreditAmount)}</span></div>
                    <div className="pos-quick-values">
                      <button type="button" disabled={retryPending || !subtotal || walletCreditPercent >= 100} onClick={() => setWalletCreditPercent((value) => Math.min(100, value + 5))}>+5%</button>
                      <button type="button" disabled={retryPending || !subtotal || walletCreditPercent >= 100} onClick={() => setWalletCreditPercent((value) => Math.min(100, value + 10))}>+10%</button>
                      <button type="button" className="pos-reward-reset" disabled={retryPending || walletCreditPercent === 0} onClick={() => setWalletCreditPercent(0)}>Reset</button>
                    </div>
                  </section>
                  <section className="pos-reward-group pos-wallet-use-group">
                    <div className="pos-reward-heading"><strong>Use wallet</strong><span>Available: {money(walletBalance)}</span></div>
                    <label className="pos-wallet-toggle">
                      <input type="checkbox" checked={useWalletBalance} disabled={retryPending || walletBalanceLoading || walletBalance <= 0 || customerPhone.replace(/[^0-9]/g, "").length < 10} onChange={(event) => setUseWalletBalance(event.target.checked)} />
                      Apply wallet balance to this bill
                    </label>
                    {useWalletBalance && <small>Applying {money(walletRedeemAmount)} to this order.</small>}
                    {walletBalanceLoading && <small>Checking customer wallet…</small>}
                  </section>
                </div>
                {!canApplyDiscount && <p className="pos-retry-note">Sale discounts require ADMIN or MANAGER approval.</p>}
              </div>
              </div>

              <div className="pos-bill-right-section">
              <div className="pos-totals">
                <div><span>Subtotal</span><strong>{money(subtotal)}</strong></div>
                <div><span>Discount ({discountPercent}%)</span><strong className="discount-value">− {money(discountValue)}</strong></div>
                {walletCreditAmount > 0 && <div><span>Wallet credit to earn ({walletCreditPercent}%)</span><strong>+ {money(walletCreditAmount)}</strong></div>}
                {walletRedeemAmount > 0 && <div><span>Wallet applied</span><strong>− {money(walletRedeemAmount)}</strong></div>}
                <div className="pos-grand-total"><span>Amount due</span><strong>{money(grandTotal)}</strong></div>
              </div>

              <div className="pos-payment-section">
                <div className="pos-form-section-title"><CreditCard size={16} /> Payment method</div>
                {payments.map((payment, index) => <div className="pos-payment-row" key={index}>
                  <div className="pos-payment-row-heading">
                    <div className="pos-payment-method-tabs" role="group" aria-label={`Payment method for payment ${index + 1}`}>
                      {["CASH", "UPI", "CARD"].map((method) => <button key={method} type="button" className={payment.paymentMethod === method ? "active" : ""} disabled={retryPending} onClick={() => updatePayment(index, "paymentMethod", method)}>{method === "CASH" ? "Cash" : method}</button>)}
                    </div>
                    {payments.length > 1 && <button type="button" className="pos-remove-button" onClick={() => removePayment(index)} disabled={retryPending} aria-label="Remove payment method"><X size={15} /></button>}
                  </div>
                  {payment.paymentMethod === "CASH" && <div className="pos-tender-presets">
                    <span>Cash received</span>
                    <button type="button" disabled={retryPending} onClick={() => updatePayment(index, "tenderedAmount", "500")}>₹500</button>
                    <button type="button" disabled={retryPending} onClick={() => updatePayment(index, "tenderedAmount", "2000")}>₹2,000</button>
                    <button type="button" disabled={retryPending} onClick={() => updatePayment(index, "tenderedAmount", payment.amount)}>Exact</button>
                  </div>}
                  <div className="pos-payment-inputs">
                    <label>Amount<input type="number" min="0" step="0.01" value={payment.amount} disabled={retryPending} onFocus={(e) => { if (Number(e.target.value) === 0) updatePayment(index, "amount", ""); }} onBlur={() => { if (payment.amount === "") updatePayment(index, "amount", "0.00"); }} onChange={(e) => updatePayment(index, "amount", e.target.value)} /></label>
                    {payment.paymentMethod === "CASH" ? <label>Cash received<input type="number" min="0" step="0.01" value={payment.tenderedAmount} disabled={retryPending} onFocus={(e) => { if (Number(e.target.value) === 0) updatePayment(index, "tenderedAmount", ""); }} onBlur={() => { if (payment.tenderedAmount === "") updatePayment(index, "tenderedAmount", "0.00"); }} onChange={(e) => updatePayment(index, "tenderedAmount", e.target.value)} /></label>
                      : <label>UPI / card transaction reference (optional)<input value={payment.transactionReference} disabled={retryPending} onChange={(e) => updatePayment(index, "transactionReference", e.target.value)} placeholder="Enter UTR or card terminal reference if available" maxLength={150} /></label>}
                  </div>
                </div>)}
                {(payments.some((payment) => payment.paymentMethod === "UPI" || payment.paymentMethod === "CARD")) && (
                  <p className="pos-retry-note">For UPI or card, collect payment using the shop's QR code or card terminal and verify it succeeded. The transaction reference is optional; this POS records the tender but does not initiate or independently verify provider settlement.</p>
                )}
                {payments.length < 3 && <button type="button" className="pos-add-split" onClick={addSplitPayment} disabled={retryPending}><Plus size={15} /> Add split payment</button>}
                <div className="pos-payment-match"><span>Collected now</span><strong>{money(paymentTotal)}</strong></div>
                {pendingBalance > 0.001 && <div className="pos-payment-mismatch"><span>Pending from customer</span><strong>{money(pendingBalance)}</strong></div>}
                {cashChange > 0 && <div className="pos-change-row"><span>Change to return</span><strong>{money(cashChange)}</strong></div>}
              </div>
              </div>

              {retryPending && pendingPayload && (
                <p className="pos-retry-note" role="status">
                  A previous checkout response is uncertain. The saved request contains {pendingPayload.items.length} item line(s) and {money(pendingPayload.payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0))} in recorded payments. Retry this exact request; do not create a new sale.
                </p>
              )}
              {retryPending && pendingPayload && (
                <button type="button" className="pos-button secondary compact" onClick={reconcilePendingCheckout}
                  disabled={checkoutLoading || checkoutReconcileLoading}>
                  {checkoutReconcileLoading ? "Checking saved checkout…" : "Check whether sale was completed"}
                </button>
              )}
              <button type="button" className="pos-complete-button" onClick={completeSale} disabled={
                checkoutLoading ||
                (!cart.length && !pendingPayload) ||
                !locationId ||
                (!pendingPayload && (locationStockCountLocked || !shift?.id || shift.status !== "OPEN" ||
                  (paymentTotal <= 0 && grandTotal > 0) || paymentTotal - grandTotal > 0.001))
              }>
                {checkoutLoading ? <><RefreshCw className="pos-spin" size={18} /> Processing sale…</> : retryPending ? <><RefreshCw size={18} /> Retry same checkout · {money(pendingPayload ? pendingPayload.payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0) : grandTotal)}</> : <><Receipt size={18} /> Complete sale · {money(grandTotal)}</>}
              </button>
              {(!shift?.id || shift.status !== "OPEN") && <p className="pos-shift-gate-note"><AlertCircle size={14} /> Complete sale is locked until the cashier shift is opened above.</p>}
              <p className="pos-secure-note">Prices and stock are verified by the server. Any unpaid balance is recorded against the customer's mobile number.</p>
            </aside>
          </div>
        ) : activeTab === "inventory" ? (
          <InventoryPanel locationId={locationId} catalog={catalog} staffRole={staffRole} onRefreshCatalog={loadCatalog} onNotice={setNotice} onError={setError} navHost={inventoryNavHost} inventoryReport={inventoryReport} inventoryReportLoading={inventoryReportLoading} inventoryReportMoreLoading={inventoryReportMoreLoading} loadInventoryReport={loadInventoryReport} loadMoreInventoryReportEntries={loadMoreInventoryReportEntries}  shift={shift} loadCurrentShift={loadCurrentShift} setLocationId={setLocationId} onOpenProductEditor={() => { setError(""); setCatalogReceiptPassword(""); setProductForm({ category: "", gender: "", description: "", price: "", active: true, specifications: {} }); setInitialVariant({ size: "", color: "", stockQuantity: "", unitCost: "" }); setProductModalOpen(true); }}  />
        ) : activeTab === "supplier-management" ? (
          <InventoryPanel locationId={locationId} catalog={catalog} staffRole={staffRole} onRefreshCatalog={loadCatalog} onNotice={setNotice} onError={setError} view="suppliers" navHost={supplierNavHost} inventoryReport={inventoryReport} inventoryReportLoading={inventoryReportLoading} inventoryReportMoreLoading={inventoryReportMoreLoading} loadInventoryReport={loadInventoryReport} loadMoreInventoryReportEntries={loadMoreInventoryReportEntries} onOpenProcurementReports={() => setActiveTab("reports")}  shift={shift} loadCurrentShift={loadCurrentShift} setLocationId={setLocationId} />
        ) : activeTab === "shift-history" ? (
          <section className="pos-history-panel pos-report-panel">
            <div className="pos-panel-heading">
              <div><h2>Register shift reconciliation</h2><p>Daily cash totals are recalculated from the append-only drawer movement ledger. Managers and administrators only.</p></div>
              <div className="pos-cash-reconciliation-filter">
                <label>Business date
                  <input type="date" value={cashReconciliationDate} onChange={(event) => setCashReconciliationDate(event.target.value)} />
                </label>
                <button type="button" className="pos-button secondary compact" onClick={() => { loadShiftHistory(); loadDailyCashReconciliation(); }} disabled={shiftHistoryLoading || cashReconciliationLoading}>
                  <RefreshCw size={15} className={shiftHistoryLoading || cashReconciliationLoading ? "pos-spin" : ""} /> Refresh
                </button>
              </div>
            </div>
            {cashReconciliationLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Recalculating daily cash reconciliation…</span></div>
              : cashReconciliation ? <>
                <div className="pos-report-summary">
                  <article><span>Shifts</span><strong>{cashReconciliation.shiftCount}</strong></article>
                  <article><span>Expected drawer cash</span><strong>{money(cashReconciliation.expectedCashTotal)}</strong></article>
                  <article><span>Counted cash · closed shifts</span><strong>{money(cashReconciliation.countedCashTotal)}</strong></article>
                  <article><span>Net cash variance</span><strong>{money(cashReconciliation.varianceTotal)}</strong></article>
                  <article><span>Open / closed</span><strong>{cashReconciliation.openShiftCount} / {cashReconciliation.closedShiftCount}</strong></article>
                  <article><span>Shifts needing review</span><strong>{cashReconciliation.discrepancyCount}</strong></article>
                </div>
                <p className="pos-report-note">Expected cash is recomputed from opening float, cash tenders, cash-in, cash-out and cash refunds. Open shifts have no counted cash yet. A ledger consistency mismatch or non-zero closing variance requires review.</p>
                {!cashReconciliation.shifts?.length && <div className="pos-empty-state"><Clock3 /><span>No shifts opened on this business date.</span></div>}
                {!!cashReconciliation.shifts?.length && <div className="pos-history-table-wrap"><table className="pos-history-table">
                  <thead><tr><th>Register / shift</th><th>Cashier</th><th>Opened / closed</th><th>Expected from ledger</th><th>Recorded expected</th><th>Counted</th><th>Recalculated variance</th><th>Ledger check</th></tr></thead>
                  <tbody>{cashReconciliation.shifts.map((row) => <tr key={row.shiftId}>
                    <td><strong>{row.registerCode}</strong><small>Shift #{row.shiftId}</small></td>
                    <td>{row.cashierUsername}</td>
                    <td>{row.openedAt ? new Date(row.openedAt).toLocaleString("en-IN") : "—"}<small>{row.closedAt ? new Date(row.closedAt).toLocaleString("en-IN") : "Still open"}</small></td>
                    <td>{money(row.ledgerExpectedCash)}</td>
                    <td>{row.recordedExpectedCash == null ? "—" : money(row.recordedExpectedCash)}</td>
                    <td>{row.countedCash == null ? "—" : money(row.countedCash)}</td>
                    <td><strong>{row.calculatedVariance == null ? "—" : money(row.calculatedVariance)}</strong></td>
                    <td><span className={row.ledgerConsistent && (row.calculatedVariance == null || Number(row.calculatedVariance) === 0) ? "pos-stock-status healthy" : "pos-stock-status low"}>{!row.ledgerConsistent ? "Ledger mismatch" : row.calculatedVariance != null && Number(row.calculatedVariance) !== 0 ? "Variance" : row.status}</span><small>{row.closingReason || "—"}</small></td>
                  </tr>)}</tbody>
                </table></div>}
              </> : <div className="pos-empty-state"><Clock3 /><span>Choose a business date and refresh to calculate drawer totals.</span></div>}
            {shiftHistoryLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Loading register shifts…</span></div>
              : !shiftHistory.length ? <div className="pos-empty-state"><Clock3 /><strong>No shifts recorded</strong><span>Register opening and closing reconciliations will appear here.</span></div>
                : <div className="pos-history-table-wrap"><table className="pos-history-table">
                  <thead><tr><th>Register</th><th>Cashier</th><th>Opened</th><th>Closed</th><th>Opening float</th><th>Expected cash</th><th>Counted cash</th><th>Variance</th><th>Status / reason</th></tr></thead>
                  <tbody>{shiftHistory.map((row) => <tr key={row.id}>
                    <td><strong>{row.registerCode}</strong><small>Shift #{row.id}</small></td>
                    <td>{row.openedByUsername}<small>{row.closedByUsername ? `Closed by ${row.closedByUsername}` : "Not yet closed"}</small></td>
                    <td>{row.openedAt ? new Date(row.openedAt).toLocaleString("en-IN") : "—"}</td>
                    <td>{row.closedAt ? new Date(row.closedAt).toLocaleString("en-IN") : "—"}</td>
                    <td>{money(row.openingFloat)}</td><td>{money(row.expectedCash)}</td><td>{row.closingCashCount == null ? "—" : money(row.closingCashCount)}</td>
                    <td><strong>{row.cashVariance == null ? "—" : money(row.cashVariance)}</strong></td>
                    <td><span className={row.status === "OPEN" ? "pos-stock-status low" : "pos-stock-status healthy"}>{row.status}</span><small>{row.closingReason || "—"}</small></td>
                  </tr>)}</tbody>
                </table></div>}
            {shiftHistoryHasMore && !shiftHistoryLoading && <div className="pos-procurement-history-actions">
              <button type="button" className="pos-button secondary compact" onClick={loadMoreShiftHistory} disabled={shiftHistoryMoreLoading}>
                {shiftHistoryMoreLoading ? "Loading…" : "Load more shifts"}
              </button>
            </div>}
          </section>
        ) : activeTab === "inventory-report" ? (
          <section className="pos-history-panel pos-report-panel">
            <div className="pos-panel-heading">
              <div><h2>Inventory on-hand report</h2><p>Quantity-only snapshot for the selected location. Cost valuation and profit are intentionally excluded until unit-cost data is verified.</p></div>
              <button type="button" className="pos-button secondary compact" onClick={loadInventoryReport} disabled={inventoryReportLoading}>
                <RefreshCw size={15} className={inventoryReportLoading ? "pos-spin" : ""} /> Refresh
              </button>
            </div>
            {inventoryReportLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Loading inventory balances…</span></div>
              : !inventoryReport ? <div className="pos-empty-state"><Package /><strong>No inventory report loaded</strong><span>Refresh to load the selected location's stock balances.</span></div>
              : <>
                <div className="pos-report-summary pos-inventory-report-summary">
                  <article><span>Variants tracked</span><strong>{inventoryReport.variantCount}</strong></article>
                  <article><span>On hand</span><strong>{inventoryReport.onHandQuantity}</strong></article>
                  <article><span>Reserved</span><strong>{inventoryReport.reservedQuantity}</strong></article>
                  <article><span>Available</span><strong>{inventoryReport.availableQuantity}</strong></article>
                  <article><span>Low stock variants</span><strong>{inventoryReport.lowStockCount}</strong></article>
                </div>
                <p className="pos-retry-note">Showing variants with a stock balance at {inventoryReport.locationName} ({inventoryReport.locationCode}). Available quantity is on-hand minus reserved.</p>
                <section className="pos-report-table-section"><h3>Stock by product variant</h3>
                  <div className="pos-history-table-wrap"><table className="pos-history-table">
                    <thead><tr><th>Product</th><th>Variant / SKU</th><th>On hand</th><th>Reserved</th><th>Available</th><th>Reorder level</th><th>Status</th></tr></thead>
                    <tbody>{(inventoryReport.items || []).map((row) => <tr key={row.variantId}>
                      <td><strong>{row.productName}</strong></td>
                      <td>{row.variantName || "—"}<small>{row.sku}</small></td>
                      <td>{row.onHandQuantity}</td><td>{row.reservedQuantity}</td><td><strong>{row.availableQuantity}</strong></td><td>{row.reorderLevel}</td>
                      <td><span className={row.lowStock ? "pos-stock-status low" : "pos-stock-status healthy"}>{row.lowStock ? "Low stock" : "In range"}</span></td>
                    </tr>)}</tbody>
                  </table></div>
                  <p className="pos-retry-note">Showing {(inventoryReport.items || []).length} of {inventoryReport.totalItems ?? inventoryReport.variantCount} variants.</p>
                  {inventoryReport.itemsHasNext && <div className="pos-procurement-history-actions">
                    <button type="button" className="pos-button secondary compact" onClick={loadMoreInventoryReportEntries} disabled={inventoryReportMoreLoading}>
                      {inventoryReportMoreLoading ? "Loading…" : "Load more variants"}
                    </button>
                  </div>}
                </section>
              </>}
          </section>
        ) : activeTab === "payment-review" ? (
          <WebhookReviewPanel apiRequest={apiRequest} money={money} />
        ) : activeTab === "stale-payment-review" ? (
          <StalePaymentCreationReviewPanel apiRequest={apiRequest} money={money} />
        ) : activeTab === "reports" ? (
          <section className="pos-history-panel pos-report-panel">
            <div className="pos-panel-heading">
              <div><h2>Sales, cost and profitability reports</h2><p>Non-GST business sales, refunds, weighted-average cost of goods sold, inventory valuation and gross profit for the selected location.</p></div>
              <button type="button" className="pos-button secondary compact" onClick={loadSalesReport} disabled={reportLoading}><RefreshCw size={15} className={reportLoading ? "pos-spin" : ""} /> Refresh</button>
            </div>
            <div className="pos-report-filters">
              <label>From<input type="date" value={reportFrom} onChange={(event) => { invalidateSalesReport(); invalidateProcurementCostReport(); setReportFrom(event.target.value); }} /></label>
              <label>To<input type="date" value={reportTo} onChange={(event) => { invalidateSalesReport(); invalidateProcurementCostReport(); setReportTo(event.target.value); }} /></label>
              <button type="button" className="pos-button primary" onClick={loadSalesReport} disabled={reportLoading || !reportFrom || !reportTo || reportTo < reportFrom}>Run report</button>
            </div>
            {reportLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Calculating report…</span></div>
              : !salesReport ? <div className="pos-empty-state"><BarChart3 /><strong>No report loaded</strong><span>Choose a date range and run the report.</span></div>
                : <>
                  <div className="pos-report-summary">
                    <article><span>Transactions</span><strong>{salesReport.transactionCount}</strong></article>
                    <article><span>Subtotal</span><strong>{money(salesReport.subtotal)}</strong></article>
                    <article><span>Discounts</span><strong>{money(salesReport.discounts)}</strong></article>
                    <article><span>Sales after discount</span><strong>{money(salesReport.netSalesBeforeRefunds)}</strong></article>
                    <article><span>Full void reversals</span><strong>{money(salesReport.salesReversals ?? 0)}</strong></article>
                    <article><span>Recorded refund allocations</span><strong>{money(salesReport.recordedRefundPayments ?? salesReport.refunds)}</strong></article>
                    <article><span>Exchange credit applied</span><strong>{money(salesReport.exchangeCreditApplied ?? 0)}</strong></article>
                    <article><span>Net after returns and voids</span><strong>{money(salesReport.netSalesAfterRefunds)}</strong></article>
                    <article><span>Online store sales</span><strong>{costingReport ? money(costingReport.onlineSales) : "—"}</strong></article>
                    <article><span>Net cost of goods sold</span><strong>{costingReport ? money(costingReport.netCostOfGoodsSold) : "—"}</strong></article>
                    <article><span>Gross profit</span><strong>{costingReport?.profitabilityComplete ? money(costingReport.grossProfit) : "Incomplete"}</strong></article>
                    <article><span>Current inventory value</span><strong>{costingReport?.inventoryValuationComplete ? money(costingReport.inventoryValue) : "Incomplete"}</strong></article>
                  </div>
                  <p className="pos-report-note">UPI/card refund amounts are recorded references, not provider-confirmed settlements. Refunds are grouped by the date processed; full-sale reversals include completed voids only; ordinary customer returns are included in refunds but not full-sale reversals. Exchange credit is reported separately and is not a cash or payment-provider refund.</p>
                  <p className="pos-report-note">Current inventory value is based on the live on-hand balance and weighted-average cost when this report is run. It is not a historical stock valuation as of the selected end date.</p>
                  <p className="pos-report-note">Gross profit is sales after returns minus net cost of goods sold. It does not deduct operating expenses such as rent, salaries, utilities or payment fees.</p>
                  {costingReport && (!costingReport.profitabilityComplete || !costingReport.inventoryValuationComplete) && <p className="pos-retry-note" role="status">
                    Costing is incomplete. Uncosted stock variants: {costingReport.uncostedVariants}; sale lines without a cost snapshot: {costingReport.uncostedSaleLines}; restocked return lines without a cost snapshot: {costingReport.uncostedRestockLines}. Opening costs must be reconciled before these totals can be treated as complete.
                  </p>}
                  {costingReport && <div className="pos-report-summary">
                    <article><span>Cost of goods sold</span><strong>{money(costingReport.costOfGoodsSold)}</strong></article>
                    <article><span>Cost returned to inventory</span><strong>{money(costingReport.returnedStockCost)}</strong></article>
                    <article><span>Known inventory value</span><strong>{money(costingReport.knownInventoryValue)}</strong></article>
                    <article><span>Costed variants</span><strong>{costingReport.costedVariants}</strong></article>
                  </div>}
                  <div className="pos-report-grid">
                    <section><h3>Sales by payment method</h3>
                      {Object.keys(salesReport.salesByPaymentMethod || {}).length ? Object.entries(salesReport.salesByPaymentMethod).map(([method, total]) => <div className="pos-report-row" key={method}><span>{method}</span><strong>{money(total)}</strong></div>) : <p>No sales tenders.</p>}
                    </section>
                    <section><h3>Refunds by payment method</h3>
                      {Object.keys(salesReport.refundsByPaymentMethod || {}).length ? Object.entries(salesReport.refundsByPaymentMethod).map(([method, total]) => <div className="pos-report-row" key={method}><span>{method}</span><strong>{money(total)}</strong></div>) : <p>No refunds in this period.</p>}
                    </section>
                  </div>
                  <section className="pos-report-table-section"><h3>Cashier totals</h3>
                    <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>Cashier</th><th>Transactions</th><th>Subtotal</th><th>Discounts</th><th>Net sales</th></tr></thead><tbody>
                      {(salesReport.cashiers || []).map((row) => <tr key={row.cashierUsername}><td>{row.cashierUsername}</td><td>{row.transactionCount}</td><td>{money(row.subtotal)}</td><td>{money(row.discounts)}</td><td><strong>{money(row.netSales)}</strong></td></tr>)}
                    </tbody></table></div>
                  </section>
                  <section className="pos-report-table-section"><h3>Daily totals</h3>
                    <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>Date</th><th>Transactions</th><th>Sales</th><th>Returns</th><th>Refunds</th><th>Net after refunds</th></tr></thead><tbody>
                      {(salesReport.daily || []).map((row) => <tr key={row.date}><td>{row.date}</td><td>{row.transactionCount}</td><td>{money(row.netSales)}</td><td>{row.returnCount}</td><td>{money(row.refunds)}</td><td><strong>{money(row.netAfterRefunds)}</strong></td></tr>)}
                    </tbody></table></div>
                  </section>
                  <section className="pos-report-table-section"><h3>Top products</h3>
                    <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>Product</th><th>Gross qty sold</th><th>Gross line total</th></tr></thead><tbody>
                      {(salesReport.topProducts || []).map((row) => <tr key={row.productId}><td>{row.productName}</td><td>{row.quantitySold}</td><td><strong>{money(row.grossLineTotal)}</strong></td></tr>)}
                    </tbody></table></div>
                  </section>
                </>}
            
          </section>
        ) : activeTab === "history" ? (
          <section className="pos-history-panel">
            <div className="pos-panel-heading pos-sales-history-heading"><div><h2>Sales history</h2><p>In-store transactions across your accessible locations, including voided sales.</p></div><div className="pos-history-filters"><label className="pos-filter-label">Search all columns<input aria-label="Search all sales history columns" type="search" value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} placeholder="Search all columns…" /></label><label className="pos-filter-label">Location<select aria-label="Filter sales history by location" value={historyLocationFilter} onChange={(event) => { setHistoryPage(0); setHistoryLocationFilter(event.target.value); }}><option value="ALL">All accessible locations</option>{locations.map((location) => <option key={location.id} value={String(location.id)}>{location.name}</option>)}</select></label><label className="pos-filter-label">From date<input aria-label="Sales history from date" type="date" value={historyFromDate} max={historyToDate || undefined} onChange={(event) => { setHistoryPage(0); setHistoryFromDate(event.target.value); }} /></label><label className="pos-filter-label">To date<input aria-label="Sales history to date" type="date" value={historyToDate} min={historyFromDate || undefined} onChange={(event) => { setHistoryPage(0); setHistoryToDate(event.target.value); }} /></label>{(historyFromDate || historyToDate) && <button type="button" className="pos-button secondary compact" onClick={() => { setHistoryPage(0); setHistoryFromDate(""); setHistoryToDate(""); }}>Clear dates</button>}<button type="button" className="pos-button secondary compact" onClick={() => loadHistory(historyPage)} disabled={historyLoading}><RefreshCw size={16} className={historyLoading ? "pos-spin" : ""} /> Refresh</button></div></div>
            <div className="pos-history-totals" aria-live="polite"><div><span>Whole Amount</span><strong>{historyTotalsLoading ? "Calculating…" : money(historyTotals.amount)}</strong></div><div><span>Whole Paid</span><strong>{historyTotalsLoading ? "Calculating…" : money(historyTotals.paid)}</strong></div><div><span>Whole Pending</span><strong>{historyTotalsLoading ? "Calculating…" : money(historyTotals.pending)}</strong></div></div>
            {historyLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Loading sales…</span></div> : history.length === 0 ? <div className="pos-empty-state"><History /><strong>No POS sales found</strong><span>{historyLocationFilter === "ALL" ? "No POS sales were found in your accessible locations. Online Store orders are listed separately in Online Store Orders." : "No POS sales were found for this location. Try All accessible locations to check other stores."}</span></div> : filteredHistory.length === 0 ? <div className="pos-empty-state"><Search /><strong>No matching sales on this page</strong><span>Try another invoice number, customer name, phone number, payment method, or status. Use the page controls to search other pages.</span></div> :
              <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr>{["invoiceNumber","createdAt","customerName","category","payment","amount","paid","pending","status"].map((key) => <th key={key}><button type="button" className="pos-history-sort" onClick={() => setHistorySort((current) => ({ key, direction: current.key === key && current.direction === "asc" ? "desc" : "asc" }))}>{({invoiceNumber:"Invoice",createdAt:"Date",customerName:"Customer",category:"Category",payment:"Payment",amount:"Amount",paid:"Paid",pending:"Pending",status:"Status"})[key]} <span>{historySort.key === key ? (historySort.direction === "asc" ? "↑" : "↓") : "↕"}</span></button></th>)}<th></th></tr></thead><tbody>{filteredHistory.map((sale) => <tr key={sale.id}>
                <td><strong>{sale.invoiceNumber}</strong><small>#{sale.id}</small></td><td>{formatDate(sale.createdAt)}</td><td>{sale.customerName || "Walk-in"}<small>{sale.customerId || "No customer ID"} · {sale.customerPhone || "No phone"}</small></td><td>{[...new Set((sale.items || []).map((item) => item.category).filter(Boolean))].join(", ") || "—"}</td><td>{(sale.payments || []).map((p) => p.paymentMethod).join(" + ") || "—"}</td><td><strong>{money(sale.grandTotal)}</strong></td><td>{money(Math.max(0, Number(sale.grandTotal || 0) - Number(sale.balanceDue || 0)))}</td><td>{money(Math.max(0, Number(sale.balanceDue || 0)))}</td><td><span className={sale.status === "COMPLETED" ? "pos-sale-status completed" : "pos-sale-status"}>{sale.status || "UNKNOWN"}</span></td><td><button type="button" className="pos-view-button" onClick={() => openHistorySale(sale)}>View details</button></td>
              </tr>)}</tbody></table></div>}
            <div className="pos-pagination"><span>Page {historyPages ? historyPage + 1 : 0} of {historyPages}</span><div><button type="button" disabled={historyPage <= 0 || historyLoading} onClick={() => loadHistory(historyPage - 1)} aria-label="Previous page"><ChevronLeft size={18} /></button><button type="button" disabled={historyPage + 1 >= historyPages || historyLoading} onClick={() => loadHistory(historyPage + 1)} aria-label="Next page"><ChevronRight size={18} /></button></div></div>
          </section>
        ) : null}
      </div>

      {selectedHistorySale && <div className="pos-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedHistorySale(null); }}>
        <section className="pos-history-modal" role="dialog" aria-modal="true" aria-labelledby="pos-history-title">
          <div className="pos-modal-toolbar"><div><span className="pos-eyebrow">TRANSACTION DETAILS</span><h2 id="pos-history-title">{selectedHistorySale.invoiceNumber}</h2></div><button type="button" className="pos-icon-button" onClick={() => setSelectedHistorySale(null)} aria-label="Close details"><X /></button></div>
          <div className="pos-history-detail-grid"><div><span>Customer</span><strong>{selectedHistorySale.customerName || "Walk-in"}</strong></div><div><span>Phone</span><strong>{selectedHistorySale.customerPhone || "—"}</strong></div><div><span>Cashier</span><strong>{selectedHistorySale.cashierUsername}</strong></div><div><span>Date</span><strong>{formatDate(selectedHistorySale.createdAt)}</strong></div><div><span>Total</span><strong>{money(selectedHistorySale.grandTotal)}</strong></div></div>
          {selectedSaleExchanges.length > 0 && <section className="pos-exchange-history">
            <h3>Exchange history</h3>
            {selectedSaleExchanges.map((exchange) => <div className="pos-exchange-history-row" key={exchange.id}>
              <div><strong>Exchange #{exchange.id}</strong><small>{formatDate(exchange.createdAt)} · {exchange.processedByUsername}</small><small>{exchange.reason}</small><small>Return {exchange.returnNumber} · Shift #{exchange.shiftId}</small></div>
              <div><span>Replacement</span><strong>{exchange.replacementInvoiceNumber}</strong></div>
              <div><span>Returned</span><strong>{money(exchange.returnedValue)}</strong></div>
              <div><span>Replacement value</span><strong>{money(exchange.replacementValue)}</strong></div>
              <div><span>Credit</span><strong>{money(exchange.creditApplied)}</strong></div>
              <div><span>Collected / refunded</span><strong>{money(exchange.amountCollected)} / {money(exchange.actualRefund)}</strong></div>
            </div>)}
          </section>}
          <div className="pos-modal-actions">
            <button type="button" className="pos-button secondary" onClick={() => setSelectedHistorySale(null)}>Close</button>
            {canViewHistory && <button type="button" className="pos-button secondary" onClick={beginReturn} disabled={returnLoading}>{returnLoading ? "Loading…" : "Process return"}</button>}
            {canViewHistory && shift?.status === "OPEN" && <button type="button" className="pos-button secondary" onClick={beginExchange} disabled={returnLoading || locationStockCountLocked}>{returnLoading ? "Loading…" : "Process exchange"}</button>}
            {canViewHistory && shift?.status === "OPEN" && selectedSaleReturns?.length === 0 &&
              <button type="button" className="pos-button secondary" onClick={() => openVoidDialog(selectedHistorySale)} disabled={saleReturnsLoading}>Void full sale</button>}
            {canViewHistory && selectedSaleReturns?.length > 0 &&
              <p className="pos-return-note">Full void unavailable: this sale already has a return or void record.</p>}
            {canViewHistory && saleReturnsLoading && <span className="pos-retry-note">Checking return history…</span>}
            <button type="button" className="pos-button secondary" onClick={resendHistoryInvoiceToWhatsApp} disabled={whatsAppResendLoading || saleReturnsLoading}><RefreshCw size={17} className={whatsAppResendLoading ? "pos-spin" : ""} /> {whatsAppResendLoading ? "Queuing…" : "Resend invoice"}</button> <button type="button" className="pos-button primary" onClick={openReceiptFromHistory}><Printer size={17} /> Print invoice</button>
          </div>
        </section>
      </div>}
      {returnSale && !exchangeMode && (
        <div className="pos-modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !returnSaving && !returnRetryPending) setReturnSale(null);
        }}>
          <section className="pos-return-modal" role="dialog" aria-modal="true" aria-labelledby="pos-return-title">
            <div className="pos-modal-toolbar">
              <div><span className="pos-eyebrow">CUSTOMER RETURN</span><h2 id="pos-return-title">{returnSale.invoiceNumber}</h2></div>
              <button type="button" className="pos-icon-button" onClick={() => setReturnSale(null)} disabled={returnSaving || returnRetryPending} aria-label="Close return"><X /></button>
            </div>
            <p className="pos-return-note">Return quantities are checked against the original sale and previous returns. Refunds are limited to the original amount collected, less prior refunds and exchange credit. Any unpaid balance remains unchanged. Only resaleable items marked RESTOCK increase stock.</p>
            {error && <p className="pos-return-error" role="alert">{error}</p>}
            <label className="pos-return-field">Confirm staff password
              <input type="password" autoComplete="current-password" value={returnPassword}
                onChange={(event) => setReturnPassword(event.target.value)} disabled={returnSaving}
                placeholder="Password required for this return" />
            </label>
            <p className="pos-retry-note">A fresh one-time authorization is required for each return, including retries.</p>
            <div className="pos-return-lines">
              <table>
                <thead><tr><th>Item</th><th>Sold</th><th>Remaining</th><th>Return qty</th><th>Disposition</th></tr></thead>
                <tbody>
                  {(returnSale.items || []).map((item) => {
                    const info = getReturnLineInfo(item);
                    return <tr key={item.id}>
                      <td><strong>{item.productName}</strong><small>{item.variantName || item.sku}</small></td>
                      <td>{item.quantity}</td>
                      <td>{info.remaining}</td>
                      <td><input type="number" min="0" max={info.remaining} step="1"
                        value={returnQuantities[item.id] || ""}
                        disabled={returnSaving || returnRetryPending || info.remaining <= 0}
                        onChange={(event) => setReturnQuantities((current) => ({
                          ...current, [item.id]: Math.min(info.remaining, Math.max(0, Number(event.target.value) || 0))
                        }))} /></td>
                      
                      <td>
                        <select value={returnDispositions[item.id] || "RESTOCK"}
                          disabled={returnSaving || returnRetryPending || Number(returnQuantities[item.id] || 0) <= 0}
                          onChange={(event) => setReturnDispositions((current) => ({ ...current, [item.id]: event.target.value }))}>
                          <option value="RESTOCK">Restock</option><option value="DAMAGED">Damaged</option><option value="DISCARD">Discard</option>
                        </select>
                        {(returnDispositions[item.id] || "RESTOCK") !== "RESTOCK" && Number(returnQuantities[item.id] || 0) > 0 &&
                          <input className="pos-return-disposition-reason" value={returnDispositionReasons[item.id] || ""}
                            onChange={(event) => setReturnDispositionReasons((current) => ({ ...current, [item.id]: event.target.value }))}
                            placeholder="Disposition reason" maxLength={500} disabled={returnSaving || returnRetryPending} />}
                      </td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
            <label className="pos-return-field">Return reason
              <input value={returnReason} onChange={(event) => setReturnReason(event.target.value)} maxLength={500}
                placeholder="Reason for return" disabled={returnSaving || returnRetryPending} />
            </label>
            <div className="pos-return-payment">
              <div><span>Gross returned value</span><strong>{money(returnQuote)}</strong></div>
              <div><span>Refund from collected payments</span><strong>{money(returnRefundDue)}</strong></div>
              {returnRefundDue > 0 && <>
                <label>Refund method
                  <select value={returnPaymentMethod} onChange={(event) => setReturnPaymentMethod(event.target.value)} disabled={returnSaving || returnRetryPending}>
                    <option value="CASH">Cash</option><option value="UPI">UPI</option><option value="CARD">Card</option>
                  </select>
                </label>
                {returnPaymentMethod !== "CASH" && <label>Refund transaction reference
                  <input value={returnPaymentReference} onChange={(event) => setReturnPaymentReference(event.target.value)}
                    maxLength={150} placeholder="Provider-confirmed refund reference" disabled={returnSaving || returnRetryPending} />
                </label>}
              </>}
            </div>
            {returnRefundDue > 0 && returnPaymentMethod !== "CASH" && <p className="pos-return-warning">Complete and verify the refund in the UPI/card provider first. This POS records the reference; it does not send the provider refund.</p>}
            <div className="pos-modal-actions">
              <button type="button" className="pos-button secondary" onClick={() => setReturnSale(null)} disabled={returnSaving || returnRetryPending}>Cancel</button>
              <button type="button" className="pos-button primary" onClick={submitReturn} disabled={returnSaving || (!returnPendingPayload && (!shift?.id || shift.status !== "OPEN")) || !returnPassword.trim()}>
                {returnSaving ? "Recording…" : returnRetryPending ? "Retry same return" : "Confirm return"}
              </button>
            </div>
          </section>
        </div>
      )}
      {returnSale && exchangeMode && (
        <div className="pos-modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !exchangeSaving && !exchangeRetryPending) { setReturnSale(null); setExchangeMode(false); }
        }}>
          <section className="pos-return-modal pos-exchange-modal" role="dialog" aria-modal="true" aria-labelledby="pos-exchange-title">
            <div className="pos-modal-toolbar">
              <div><span className="pos-eyebrow">LINKED RETURN + REPLACEMENT SALE</span><h2 id="pos-exchange-title">Exchange {returnSale.invoiceNumber}</h2></div>
              <button type="button" className="pos-icon-button" onClick={() => { setReturnSale(null); setExchangeMode(false); }}
                disabled={exchangeSaving || exchangeRetryPending} aria-label="Close exchange"><X /></button>
            </div>
            <p className="pos-return-note">This creates one linked exchange. Exchange credit and refunds are limited to collected payments remaining after prior refunds and exchange credits. The original unpaid balance is not changed. Returned stock, replacement stock and actual cash movements commit together.</p>
            {error && <p className="pos-return-error" role="alert">{error}</p>}

            <h3 className="pos-exchange-section-title">1. Original items being returned</h3>
            <div className="pos-return-lines">
              <table>
                <thead><tr><th>Item</th><th>Sold</th><th>Remaining</th><th>Exchange qty</th><th>Return value</th><th>Disposition</th></tr></thead>
                <tbody>
                  {(returnSale.items || []).map((item) => {
                    const info = getReturnLineInfo(item);
                    return <tr key={item.id}>
                      <td><strong>{item.productName}</strong><small>{item.variantName || item.sku}</small></td>
                      <td>{item.quantity}</td><td>{info.remaining}</td>
                      <td><input type="number" min="0" max={info.remaining} step="1"
                        value={returnQuantities[item.id] || ""}
                        disabled={exchangeSaving || exchangeRetryPending || info.remaining <= 0}
                        onChange={(event) => setReturnQuantities((current) => ({
                          ...current, [item.id]: Math.min(info.remaining, Math.max(0, Number(event.target.value) || 0))
                        }))} /></td>
                      <td><strong>{money(info.refund)}</strong></td>
                      <td>
                        <select value={returnDispositions[item.id] || "RESTOCK"}
                          disabled={exchangeSaving || exchangeRetryPending || Number(returnQuantities[item.id] || 0) <= 0}
                          onChange={(event) => setReturnDispositions((current) => ({ ...current, [item.id]: event.target.value }))}>
                          <option value="RESTOCK">Restock</option><option value="DAMAGED">Damaged</option><option value="DISCARD">Discard</option>
                        </select>
                        {(returnDispositions[item.id] || "RESTOCK") !== "RESTOCK" && Number(returnQuantities[item.id] || 0) > 0 &&
                          <input className="pos-return-disposition-reason" value={returnDispositionReasons[item.id] || ""}
                            onChange={(event) => setReturnDispositionReasons((current) => ({ ...current, [item.id]: event.target.value }))}
                            placeholder="Disposition reason" maxLength={500} disabled={exchangeSaving || exchangeRetryPending} />}
                      </td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
            <label className="pos-return-field">Exchange reason
              <input value={exchangeReason} onChange={(event) => setExchangeReason(event.target.value)} maxLength={500}
                placeholder="Reason for exchange" disabled={exchangeSaving || exchangeRetryPending} />
            </label>
            <label className="pos-return-field">Confirm staff password
              <input type="password" autoComplete="current-password" value={exchangePassword}
                onChange={(event) => setExchangePassword(event.target.value)} disabled={exchangeSaving}
                placeholder="Password required for this exchange" />
            </label>
            <p className="pos-retry-note">A fresh one-time authorization is required for each exchange, including retries.</p>

            <h3 className="pos-exchange-section-title">2. Replacement items</h3>
            <div className="pos-exchange-add-row">
              <select value={exchangeSelectedVariantId} onChange={(event) => setExchangeSelectedVariantId(event.target.value)}
                disabled={exchangeSaving || exchangeRetryPending}>
                <option value="">Choose a replacement product / variant</option>
                {exchangeCatalogVariants.map((item) => <option key={item.variantId} value={item.variantId}>
                  {item.productName} — {item.variantName || item.sku} · {money(item.sellingPrice)} · available {item.availableQuantity}
                </option>)}
              </select>
              <button type="button" className="pos-button secondary" onClick={addExchangeItem}
                disabled={!exchangeSelectedVariantId || exchangeSaving || exchangeRetryPending}><Plus size={16} /> Add item</button>
            </div>
            {exchangeItems.length > 0 ? <div className="pos-exchange-items">
              {exchangeItems.map((item) => <div className="pos-exchange-item" key={item.variantId}>
                <div><strong>{item.productName}</strong><small>{item.variantName || item.sku} · {money(item.unitPrice)} each</small></div>
                <label>Qty<input type="number" min="1" max="9999" value={item.quantity}
                  onChange={(event) => updateExchangeQuantity(item.variantId, event.target.value)}
                  disabled={exchangeSaving || exchangeRetryPending} /></label>
                <strong>{money(item.unitPrice * item.quantity)}</strong>
                <button type="button" className="pos-icon-button" onClick={() => setExchangeItems((current) => current.filter((row) => row.variantId !== item.variantId))}
                  disabled={exchangeSaving || exchangeRetryPending} aria-label={`Remove ${item.productName}`}><Trash2 size={16} /></button>
              </div>)}
            </div> : <p className="pos-retry-note">No replacement items added yet.</p>}
            <label className="pos-return-field">Replacement discount
              <input type="number" min="0" step="0.01" value={exchangeDiscount}
                onChange={(event) => setExchangeDiscount(event.target.value)}
                disabled={!canApplyDiscount || exchangeSaving || exchangeRetryPending} />
            </label>

            <h3 className="pos-exchange-section-title">3. Settlement</h3>
            <div className="pos-exchange-settlement">
              <div><span>Gross returned value</span><strong>{money(returnQuote)}</strong></div>
              <div><span>Remaining collected value</span><strong>{money(returnRefundDue)}</strong></div>
              <div><span>Replacement subtotal</span><strong>{money(exchangeSubtotal)}</strong></div>
              <div><span>Replacement discount</span><strong>− {money(exchangeDiscountValue)}</strong></div>
              <div><span>Replacement value</span><strong>{money(exchangeReplacementValue)}</strong></div>
              <div><span>Exchange credit applied</span><strong>{money(Math.min(returnRefundDue, exchangeReplacementValue))}</strong></div>
              <div className="difference"><span>Customer pays</span><strong>{money(exchangeCollectionDue)}</strong></div>
              <div className="difference"><span>Customer receives refund</span><strong>{money(exchangeRefundDue)}</strong></div>
            </div>
            {exchangeCollectionDue > 0 && <div className="pos-exchange-payment">
              <strong>Collect the difference</strong>
              <label>Payment method<select value={exchangeCollectionMethod} onChange={(event) => setExchangeCollectionMethod(event.target.value)} disabled={exchangeSaving || exchangeRetryPending}>
                <option value="CASH">Cash</option><option value="UPI">UPI</option><option value="CARD">Card</option>
              </select></label>
              {exchangeCollectionMethod === "CASH" ? <label>Cash received
                <input type="number" min={amount(exchangeCollectionDue)} step="0.01" value={exchangeCollectionTendered}
                  onChange={(event) => setExchangeCollectionTendered(event.target.value)} disabled={exchangeSaving || exchangeRetryPending} />
              </label> : <label>Payment reference (optional)
                <input value={exchangeCollectionReference} onChange={(event) => setExchangeCollectionReference(event.target.value)}
                  maxLength={150} placeholder="UPI/card transaction reference if available" disabled={exchangeSaving || exchangeRetryPending} />
              </label>}
              {exchangeCollectionMethod !== "CASH" && <p className="pos-return-warning">Complete and verify the UPI/card collection externally first. This POS records the reference; it does not verify provider settlement.</p>}
            </div>}
            {exchangeRefundDue > 0 && <div className="pos-exchange-payment">
              <strong>Refund the excess returned value</strong>
              <label>Refund method<select value={exchangeRefundMethod} onChange={(event) => setExchangeRefundMethod(event.target.value)} disabled={exchangeSaving || exchangeRetryPending}>
                <option value="CASH">Cash</option><option value="UPI">UPI</option><option value="CARD">Card</option>
              </select></label>
              {exchangeRefundMethod !== "CASH" && <label>Refund transaction reference
                <input value={exchangeRefundReference} onChange={(event) => setExchangeRefundReference(event.target.value)}
                  maxLength={150} placeholder="Completed provider refund reference" disabled={exchangeSaving || exchangeRetryPending} />
              </label>}
              {exchangeRefundMethod !== "CASH" && <p className="pos-return-warning">Complete and verify the UPI/card refund externally first. This POS records the reference; it does not send the provider refund.</p>}
            </div>}
            <div className="pos-modal-actions">
              <button type="button" className="pos-button secondary" onClick={() => { setReturnSale(null); setExchangeMode(false); }}
                disabled={exchangeSaving || exchangeRetryPending}>Cancel</button>
              <button type="button" className="pos-button primary" onClick={submitExchange}
                disabled={exchangeSaving || (!exchangePendingPayload && (!shift?.id || shift.status !== "OPEN" || !exchangeItems.length)) || !exchangePassword.trim()}>
                {exchangeSaving ? "Processing…" : exchangeRetryPending ? "Retry same exchange" : "Confirm exchange"}
              </button>
            </div>
          </section>
        </div>
      )}
      {voidDialogOpen && selectedHistorySale && <div className="pos-modal-backdrop" role="presentation" onMouseDown={(event) => {
        if (event.target === event.currentTarget && !voidSaving && !voidRetry) setVoidDialogOpen(false);
      }}>
        <section className="pos-procurement-modal pos-void-modal" role="dialog" aria-modal="true" aria-labelledby="pos-void-title">
          <div className="pos-modal-toolbar"><div><span className="pos-eyebrow">MANAGER ACTION</span><h2 id="pos-void-title">Void {selectedHistorySale.invoiceNumber}</h2></div>
            <button type="button" className="pos-icon-button" onClick={() => setVoidDialogOpen(false)} disabled={voidSaving || voidRetry} aria-label="Close void dialog"><X /></button></div>
          <p>A full void returns every line to stock and records a full refund. Use this only when the sale is being cancelled before goods leave the shop. A sale with an earlier return cannot be voided.</p>
          {voidError && <p className="pos-return-error" role="alert">{voidError}</p>}
          <label className="pos-return-field">Void reason<input value={voidReason} onChange={(event) => setVoidReason(event.target.value)} maxLength={500} disabled={voidSaving || voidRetry} /></label>
          <label className="pos-return-field">Confirm staff password
            <input type="password" autoComplete="current-password" value={voidPassword}
              onChange={(event) => setVoidPassword(event.target.value)} disabled={voidSaving}
              placeholder="Password required for this void" />
          </label>
          <p className="pos-retry-note">A fresh one-time authorization is required for each void, including retries.</p>
          <h3>Refund allocation</h3>
          {voidRefunds.map((payment, index) => <div className="pos-void-refund-row" key={index}>
            <span><strong>{payment.paymentMethod}</strong><small>{money(payment.amount)}</small></span>
            {payment.paymentMethod === "CASH" ? <span className="pos-void-cash-note">Cash refund recorded in your open shift</span>
              : <label>Refund transaction reference (optional)<input value={payment.transactionReference} onChange={(event) => setVoidRefunds((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, transactionReference: event.target.value } : row))} maxLength={150} disabled={voidSaving || voidRetry} placeholder="Enter refund reference if available" /></label>}
          </div>)}
          {voidRefunds.length === 0 && <p className="pos-retry-note">This sale has no collected payment amount. The full sale will be voided without a cash refund.</p>}
          <p className="pos-retry-note">Refunds to UPI/card must be completed through the payment provider or bank first. The refund reference is optional; this POS records the refund but does not send it to the provider.</p>
          <div className="pos-modal-actions">
            <button type="button" className="pos-button secondary" onClick={() => setVoidDialogOpen(false)} disabled={voidSaving || voidRetry}>Cancel</button>
            <button type="button" className="pos-button primary" onClick={submitVoid} disabled={voidSaving || (!voidPayload && !shift?.id) || !voidReason.trim() || !voidPassword.trim()}>{voidSaving ? "Voiding…" : voidRetry ? "Retry same void" : "Confirm full void"}</button>
          </div>
        </section>
      </div>}

      {powerItem && <PosPowerDetailsModal item={powerItem} onClose={() => setPowerItem(null)} onSave={(details) => {
        setCart((current) => current.map((line) => line.variantId === powerItem.variantId ? { ...line, ...details } : line));
        setPowerItem(null); setError(""); setNotice("Power details saved to this sale item.");
      }} />}
      {customerDetailsOpen && <PosCustomerDetailsModal phone={customerPhone} onClose={() => setCustomerDetailsOpen(false)} onSaved={() => { setCustomerDetailsOpen(false); setNotice("Customer details saved against this mobile number."); }} />}
      {customerHistoryOpen && <PosCustomerHistoryModal phone={customerHistoryPhone} data={customerHistoryData}
        loading={customerHistoryLoading} error={customerHistoryError} onClose={() => setCustomerHistoryOpen(false)}
        onUseCustomer={(name) => { setCustomerName(name); setCustomerPhone(customerHistoryPhone); setActiveTab("checkout"); setCustomerHistoryOpen(false); }} />}
      {productModalOpen && (
        <div className="pos-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !productSaving) setProductModalOpen(false); }}>
          <section className="pos-procurement-modal pos-product-editor-modal" role="dialog" aria-modal="true" aria-labelledby="pos-add-product-title">
            <div className="pos-modal-toolbar"><div><span className="pos-eyebrow">PRODUCT CATALOGUE</span><h2 id="pos-add-product-title">Add Product</h2></div>
              <button type="button" className="pos-icon-button" onClick={() => setProductModalOpen(false)} disabled={productSaving} aria-label="Close add product"><X /></button></div>
            <p>Lens products are stocked without gender, size or colour variants. Other categories retain their normal variant requirements.</p>
            <form onSubmit={createCatalogProduct} className="pos-inventory-form">
              <p className="pos-report-note">{locationsLoading
                ? "Loading your POS location…"
                : (locations.find((location) => String(location.id) === String(locationId))
                  ? <>Opening stock will be recorded at <strong>{locations.find((location) => String(location.id) === String(locationId)).name}</strong>. This is your currently selected POS location.</>
                  : "No active POS location is available. You can create the product with zero opening stock, but stock cannot be received until a location is active.")}</p>
              <div className="pos-inventory-fields">
                {!String(productForm.category || "").toLowerCase().includes("lens") && <label>Gender / audience<select value={productForm.gender} onChange={(event) => setProductForm((current) => ({ ...current, gender: event.target.value }))} required disabled={productSaving || locationStockCountLocked}><option value="">Select gender</option>{POS_PRODUCT_GENDERS.map((gender) => <option key={gender} value={gender}>{gender}</option>)}</select></label>}
                <label>Category<select value={productForm.category} onChange={(event) => setProductForm((current) => ({ ...current, category: event.target.value, specifications: {} }))} required disabled={productSaving || locationStockCountLocked}><option value="">Select category</option>{POS_PRODUCT_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
              </div>
              <div className="pos-inventory-fields">
                {(POS_PRODUCT_SPECIFICATIONS[productForm.category] || []).map((field) => <label key={field.key}>{field.label}<input list={`pos-spec-${field.key}`} value={productForm.specifications[field.key] || ""} onChange={(event) => updateCatalogProductSpec(field.key, event.target.value)} disabled={productSaving || locationStockCountLocked} required={productForm.category === "Contact Lenses" && field.key === "power"} placeholder={field.key === "power" ? "e.g. -2.50 or R -2.50 / L -3.00" : `Enter ${field.label.toLowerCase()}`} /><datalist id={`pos-spec-${field.key}`}>{(field.options || []).map((option) => <option key={option} value={option} />)}</datalist></label>)}
              </div>
              <div className="pos-inventory-fields">
                {!String(productForm.category || "").toLowerCase().includes("lens") && <>
                  <label>First variant size<select value={initialVariant.size} onChange={(event) => setInitialVariant((current) => ({ ...current, size: event.target.value }))} required={productForm.category !== "Accessories"} disabled={productSaving || locationStockCountLocked}><option value="">Select size</option>{POS_VARIANT_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}</select></label>
                  <label>First variant colour<input value={initialVariant.color} onChange={(event) => setInitialVariant((current) => ({ ...current, color: event.target.value }))} maxLength={80} placeholder="Enter colour" required={productForm.category !== "Accessories"} disabled={productSaving || locationStockCountLocked} /></label>
                </>}
                <label>Opening stock<input type="number" min="0" step="1" value={initialVariant.stockQuantity} placeholder="0" onChange={(event) => setInitialVariant((current) => ({ ...current, stockQuantity: event.target.value }))} disabled={productSaving || locationStockCountLocked} /></label>
                {Number(initialVariant.stockQuantity) > 0 && <label>Purchase unit cost (₹)<input type="number" min="0.0001" step="0.0001" value={initialVariant.unitCost} placeholder="0.0000" onChange={(event) => setInitialVariant((current) => ({ ...current, unitCost: event.target.value }))} required disabled={productSaving || locationStockCountLocked} /></label>}
              </div>
              <div className="pos-inventory-fields">
                <label>Base selling price (₹)<input type="number" min="0" step="0.01" value={productForm.price} onChange={(event) => setProductForm((current) => ({ ...current, price: event.target.value }))} required disabled={productSaving || locationStockCountLocked} /></label>
              </div>
              <label>Description<textarea value={productForm.description} onChange={(event) => setProductForm((current) => ({ ...current, description: event.target.value }))} maxLength={1000} rows={3} disabled={productSaving || locationStockCountLocked} /></label>
              <label className="pos-checkbox-label"><input type="checkbox" checked={productForm.active !== false} onChange={(event) => setProductForm((current) => ({ ...current, active: event.target.checked }))} disabled={productSaving || locationStockCountLocked} /> Make this product available in POS</label>
              {Number(initialVariant.stockQuantity) > 0 && <label>Staff password to authorize opening stock<input type="password" autoComplete="current-password" value={catalogReceiptPassword} onChange={(event) => setCatalogReceiptPassword(event.target.value)} disabled={productSaving || locationStockCountLocked} required /></label>}
              <div className="pos-modal-actions">
                <button type="button" className="pos-button secondary" onClick={() => setProductModalOpen(false)} disabled={productSaving}>Cancel</button>
                <button type="submit" className="pos-button primary" disabled={productSaving || locationStockCountLocked || locationsLoading || !productForm.category || (!String(productForm.category).toLowerCase().includes("lens") && !productForm.gender) || (String(productForm.category).toLowerCase().includes("contact lens") && !String(productForm.specifications.power || "").trim()) || (!String(productForm.category).toLowerCase().includes("lens") && productForm.category !== "Accessories" && (!initialVariant.size || !initialVariant.color.trim())) || productForm.price === ""}>{productSaving ? "Creating product…" : <><Plus size={16} /> Create product</>}</button>
              </div>
            </form>
          </section>
        </div>
      )}
      {productDetailsTarget && (
        <div className="pos-modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setProductDetailsTarget(null);
        }}>
          <section className="pos-procurement-modal pos-product-details-modal" role="dialog" aria-modal="true" aria-labelledby="pos-product-details-title">
            <div className="pos-modal-toolbar">
              <div><span className="pos-eyebrow">PRODUCT CATALOGUE</span><h2 id="pos-product-details-title">{productDetailsTarget.name || "Product details"}</h2></div>
              <button type="button" className="pos-icon-button" onClick={() => setProductDetailsTarget(null)} aria-label="Close product details"><X /></button>
            </div>
            <div className="pos-product-details-grid">
              <div><span>Product ID</span><strong>{productDetailsTarget.productId}</strong></div>
              <div><span>Category</span><strong>{productDetailsTarget.category || "—"}</strong></div>
              <div><span>Gender / audience</span><strong>{productDetailsTarget.gender || "—"}</strong></div>
              <div><span>Base selling price</span><strong>{money(productDetailsTarget.basePrice)}</strong></div>
              <div><span>Product image URL</span><strong>{productDetailsTarget.imageUrl || "—"}</strong></div>
              <div><span>POS availability</span><strong>{productDetailsTarget.active === false ? "Inactive" : "Active"}</strong></div>
            </div>
            {productDetailsTarget.description && <div className="pos-product-details-description"><span>Description</span><p>{productDetailsTarget.description}</p></div>}
            {Object.entries(productDetailsTarget.specifications || {}).filter(([, value]) => value != null && String(value).trim() !== "").length > 0 && (
              <section className="pos-product-details-section">
                <h3>Product specifications</h3>
                <div className="pos-product-details-grid">
                  {Object.entries(productDetailsTarget.specifications || {}).filter(([, value]) => value != null && String(value).trim() !== "").map(([key, value]) => (
                    <div key={key}><span>{key.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase())}</span><strong>{Array.isArray(value) ? value.join(", ") : String(value)}</strong></div>
                  ))}
                </div>
              </section>
            )}
            <section className="pos-product-details-section">
              <h3>Variants and stock</h3>
              <div className="pos-history-table-wrap">
                <table className="pos-history-table">
                  <thead><tr><th>Variant</th><th>SKU</th><th>Barcode</th><th>Price</th><th>On hand</th><th>Reserved</th><th>Available</th></tr></thead>
                  <tbody>{(productDetailsTarget.variants || []).map((variant) => (
                    <tr key={variant.variantId}>
                      <td><strong>{variant.variantName || "—"}</strong><small>{Object.entries(variant.attributes || {}).map(([key, value]) => `${key}: ${value}`).join(" · ")}</small></td>
                      <td>{variant.sku || "—"}</td><td>{variant.barcode || "—"}</td><td>{money(variant.sellingPrice)}</td>
                      <td>{variant.onHandQuantity}</td><td>{variant.reservedQuantity}</td><td>{variant.availableQuantity}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </section>
            <div className="pos-modal-actions"><button type="button" className="pos-button primary" onClick={() => setProductDetailsTarget(null)}>Close</button></div>
          </section>
        </div>
      )}
      {(error || notice) && createPortal(
        <div className="pos-global-notifications" aria-label="POS notifications">
          {error && (
            <div className="pos-global-notification error" role="alert" aria-live="assertive">
              <AlertCircle size={19} />
              <span>{error}</span>
              <button type="button" onClick={() => setError("")} aria-label="Dismiss error"><X size={17} /></button>
            </div>
          )}
          {notice && (
            <div className="pos-global-notification success" role="status" aria-live="polite">
              <CheckCircle2 size={19} />
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice("")} aria-label="Dismiss notice"><X size={17} /></button>
            </div>
          )}
        </div>,
        document.body
      )}
      {cartToast && createPortal(
        <div className="pos-cart-toast" role="status" aria-live="polite">
          <CheckCircle2 size={18} />
          <span>{cartToast.message}</span>
        </div>,
        document.body
      )}

      <ReceiptView sale={receipt} onClose={() => setReceipt(null)} />
    </main>
  );
}
