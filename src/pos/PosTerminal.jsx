import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import html2canvas from "html2canvas";
import {
  ArrowLeft, Search, RefreshCw, Plus, Minus, Trash2, Receipt,
  History, ShoppingCart, Store, Printer, X, CheckCircle2, Clock3, FileText,
  AlertCircle, UserRound, CreditCard, LogOut,
  ChevronLeft, ChevronRight, Package, PackageCheck, Boxes, AlertTriangle, ScanLine, ClipboardCheck, Truck, BarChart3, Minimize2, ArrowUpDown, TrendingUp, Wallet, LockKeyhole, Settings
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import "./PosTerminal.css";
import "./PosTerminal.visual.css";
import "./PosTerminal.checkout.css";
import "./PosCustomerDetails.css";
import { API_BASE_URL } from "../config/api";
import { apiRequest } from "./api";
import { WebhookReviewPanel, StalePaymentCreationReviewPanel } from "./components/PaymentOperationsPanels";
import ProductImage from "./components/ProductImage";
import ProcurementHistory from "./components/ProcurementHistory";
import { POS_PRODUCT_CATEGORIES, POS_PRODUCT_GENDERS, POS_PRODUCT_SPECIFICATIONS, POS_VARIANT_SIZES } from "./productCatalogConfig";
import SupplierManagementPage from "../admin/SupplierManagementPage";
import { expirePendingCheckoutIfNeeded } from "../admin/session";
import PosEyeTestAppointmentModal from "./PosEyeTestAppointmentModal";
import PosPrescriptionOrdersPanel from "./components/PosPrescriptionOrdersPanel";
import StoreAnalyticsOverview from "./StoreAnalyticsOverview";
import StoreSalesAnalytics from "./StoreSalesAnalytics";
import StoreCustomerAnalytics from "./StoreCustomerAnalytics";
import StoreInventoryAnalytics from "./StoreInventoryAnalytics";
import StoreWastageControl from "./StoreWastageControl";
import StoreFinancialReports from "./StoreFinancialReports";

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
const POS_ADD_OPTIONS=["0.00",...Array.from({length:14},(_,i)=>"+"+((i+1)/4).toFixed(2))];
const POS_EMPTY_EYE={sph:"",cyl:"",axis:"",add:""};
const POS_EMPTY_CONTACT={sph:"",cyl:"",axis:"",add:"",boxes:"1"};
const createPowerPair=(value)=>({right:{...POS_EMPTY_EYE,...(value?.right||{})},left:{...POS_EMPTY_EYE,...(value?.left||{})}});
const isPosPowerCategory=(value)=>{const c=String(value||"").trim().toLowerCase();return c==="eyeglasses"||c==="computer glasses"||c==="power sunglasses"||c==="optical lenses"||c==="optical lens"||c==="contact lenses"||c==="contact lens";};
const isPosPowerProduct=(item)=>isPosPowerCategory(item?.category);

function PosPowerDetailsModal({item,onClose,onSave,customerPhone}) {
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
 const [additionalReadingsOpen,setAdditionalReadingsOpen]=useState(Boolean(old.oldPower||old.arPower));
 const [oldPower,setOldPower]=useState(()=>createPowerPair(old.oldPower));
 const [oldPowerSame,setOldPowerSame]=useState(Boolean(old.oldPower?.sameForBothEyes));
 const [oldPowerCylinder,setOldPowerCylinder]=useState(old.oldPower?.hasCylinder!==false);
 const [arPower,setArPower]=useState(()=>createPowerPair(old.arPower));
 const [arPowerSame,setArPowerSame]=useState(Boolean(old.arPower?.sameForBothEyes));
 const [arPowerCylinder,setArPowerCylinder]=useState(old.arPower?.hasCylinder!==false);
 const [eyes,setEyes]=useState({right:old.mode==="contact"?Boolean(old.right):true,left:old.mode==="contact"?Boolean(old.left):true});
 const [sameContact,setSameContact]=useState(Boolean(old.sameForBothEyes));
 const [contactCylinder,setContactCylinder]=useState(old.hasCylinder!==false);
 const [contactRx,setContactRx]=useState({right:{...POS_EMPTY_CONTACT,...(old.right||{}),boxes:String(old.right?.boxes||1)},left:{...POS_EMPTY_CONTACT,...(old.left||{}),boxes:String(old.left?.boxes||1)}});
 const [asset,setAsset]=useState(old.mode==="image"?old:null),[fileName,setFileName]=useState(old.imageName||"");
 const [consent,setConsent]=useState(Boolean(item.prescription)),[uploading,setUploading]=useState(false),[error,setError]=useState("");
 const [fetchingFinalPower,setFetchingFinalPower]=useState(false),[fetchingPreviousReadings,setFetchingPreviousReadings]=useState(false),[fetchMessage,setFetchMessage]=useState("");
 const addition=powerType==="Progressive"||powerType==="Bifocal";
 const units=["right","left"].filter(e=>eyes[e]).reduce((n,e)=>n+(Number(contactRx[e].boxes)||0),0);
 const updateManual=(eye,field,value)=>setManual(cur=>{const row={...cur[eye],[field]:value},next={...cur,[eye]:row};if(same&&eye==="right")next.left={...row};return next;});
 const updateReadingPair=(setter,sameForBothEyes,eye,field,value)=>setter(cur=>{const row={...cur[eye],[field]:value},next={...cur,[eye]:row};if(sameForBothEyes&&eye==="right")next.left={...row};return next;});
 const cleanOptionalReading=(reading,includeCylinder,sameForBothEyes)=>{
  const cleanEye=eye=>({sph:String(eye?.sph||""),cyl:includeCylinder?String(eye?.cyl||""):"",axis:includeCylinder?String(eye?.axis??""):"",add:String(eye?.add||"")});
  const right=cleanEye(reading.right),left=sameForBothEyes?{...right}:cleanEye(reading.left);
  const hasValues=row=>["sph","cyl","axis","add"].some(field=>String(row[field]??"").trim()!=="");
  return hasValues(right)||hasValues(left)?{sameForBothEyes,hasCylinder:includeCylinder,right,left}:null;
 };
 const optionalPowerFields=()=>{
  const oldReading=cleanOptionalReading(oldPower,oldPowerCylinder,oldPowerSame);
  const arReading=cleanOptionalReading(arPower,arPowerCylinder,arPowerSame);
  return {...(oldReading?{oldPower:oldReading}:{}),...(arReading?{arPower:arReading}:{})};
 };
 const updateContact=(eye,field,value)=>setContactRx(cur=>{const row={...cur[eye],[field]:value},next={...cur,[eye]:row};if(sameContact&&eye==="right"&&field!=="boxes")next.left={...next.left,[field]:value};return next;});
 const parseSavedPowerReadings = value => {
  if (typeof value === "string") {
   try { return JSON.parse(value); } catch { return null; }
  }
  return value && typeof value === "object" ? value : null;
 };
 const fetchFinalPower=async()=>{
  setError("");setFetchMessage("");
  const phone=String(customerPhone||"").replace(/\D/g,"");
  if(!/^[6-9]\d{9}$/.test(phone)){setError("Enter or select a valid customer mobile number before fetching Final Power.");return;}
  setFetchingFinalPower(true);
  try{
   let saved=null, powerSource="customer record";
   try{
    const data=await apiRequest("/admin/pos/customers/profile?phone="+encodeURIComponent(phone));
    if(data?.eyePowerProfile){
     const parsed=parseSavedPowerReadings(data.eyePowerProfile);
     if(parsed?.finalPower)saved=parsed.finalPower;
    }
   }catch{ /* Appointment-only visitors may not have a customer profile. */ }
   const hasReadingValues=reading=>{
    const right={...POS_EMPTY_EYE,...(reading?.right||{})},left={...POS_EMPTY_EYE,...(reading?.left||{})};
    return [right,left].some(row=>String(row.sph??"").trim()!=="");
   };
   if(!saved||!hasReadingValues(saved)){
    try{
     const appointments=await apiRequest("/admin/pos/eye-test-appointments?phone="+encodeURIComponent(phone));
     const latestWithFinalPower=(Array.isArray(appointments)?appointments:[]).find(record=>{
      const readings=parseSavedPowerReadings(record?.powerReadings);
      return hasReadingValues(readings?.finalPower);
     });
     if(latestWithFinalPower){
      saved=parseSavedPowerReadings(latestWithFinalPower.powerReadings)?.finalPower;
      powerSource="latest eye-test history";
     }
    }catch{ /* No usable customer profile or eye-test history was available. */ }
   }
   const right={...POS_EMPTY_EYE,...(saved?.right||{})},left={...POS_EMPTY_EYE,...(saved?.left||{})};
   const hasValues=hasReadingValues(saved);
   if(!saved||!hasValues)throw new Error("No saved Final Power found in this customer's record or eye-test history.");
   const samePower=Boolean(saved.sameForBothEyes);
   if(contact){
    const hasCurrentValues=[contactRx.right,contactRx.left].some(row=>["sph","cyl","axis","add"].some(field=>String(row[field]??"").trim()!==""));
    if(hasCurrentValues&&!window.confirm("Replace the contact lens power currently entered with the customer's saved Final Power?"))return;
    const mappedContactRight={sph:String(right.sph||""),cyl:String(right.cyl||""),axis:String(right.axis??""),add:String(right.add||""),boxes:String(contactRx.right.boxes||"1")};
    const mappedContactLeft=samePower?{...mappedContactRight,boxes:String(contactRx.left.boxes||"1")}:{sph:String(left.sph||""),cyl:String(left.cyl||""),axis:String(left.axis??""),add:String(left.add||""),boxes:String(contactRx.left.boxes||"1")};
    setContactRx({right:mappedContactRight,left:mappedContactLeft});
    setEyes({right:Boolean(String(right.sph||"").trim()),left:samePower?Boolean(String(right.sph||"").trim()):Boolean(String(left.sph||"").trim())});
    setSameContact(samePower);
    setContactCylinder(saved.hasCylinder!==false);
    setFetchMessage("Final Power fetched into the contact lens prescription. Existing box quantities were kept. Source: "+powerSource+". Review the values before confirming.");
   }else{
    const hasCurrentValues=[manual.right,manual.left].some(row=>["sph","cyl","axis","add"].some(field=>String(row[field]??"").trim()!==""));
    if(hasCurrentValues&&!window.confirm("Replace the power details currently entered for this sale with the customer's saved Final Power?"))return;
    const mappedRight={sph:String(right.sph||""),cyl:String(right.cyl||""),axis:String(right.axis??""),add:String(right.add||"")};
    const mappedLeft=samePower?{...mappedRight}:{sph:String(left.sph||""),cyl:String(left.cyl||""),axis:String(left.axis??""),add:String(left.add||"")};
    setManual({right:mappedRight,left:mappedLeft});
    setSame(samePower);
    setCylinder(saved.hasCylinder!==false);
    setMode("manual");
    const hasAdd=[mappedRight,mappedLeft].some(row=>row.add.trim()!=="");
    await fetchPreviousReadings();
    setFetchMessage("Final Power and any available Old Power / AR Power fetched from the customer record or eye-test history. Review the values before confirming.");
   }
  }catch(e){setError(e.message||"Unable to fetch the customer's Final Power.");}
  finally{setFetchingFinalPower(false);}
 };
 const fetchPreviousReadings=async()=>{
  setError("");setFetchMessage("");
  const phone=String(customerPhone||"").replace(/\D/g,"");
  if(!/^[6-9]\d{9}$/.test(phone)){setError("Enter or select a valid customer mobile number before fetching previous readings.");return;}
  setFetchingPreviousReadings(true);
  try{
   const hasValues=reading=>[reading?.right,reading?.left].some(eye=>eye&&["sph","cyl","axis","add"].some(field=>String(eye[field]??"").trim()!==""));
   let saved={};
   try{
    const profile=await apiRequest("/admin/pos/customers/profile?phone="+encodeURIComponent(phone));
    if(profile?.eyePowerProfile)saved=parseSavedPowerReadings(profile.eyePowerProfile)||{};
   }catch{ /* Eye-test-only visitors may not have a customer profile. */ }
   let missingOld=!hasValues(saved.oldPower),missingAr=!hasValues(saved.arPower);
   if(missingOld||missingAr){
    try{
     const appointments=await apiRequest("/admin/pos/eye-test-appointments?phone="+encodeURIComponent(phone));
     for(const record of Array.isArray(appointments)?appointments:[]){
      const readings=parseSavedPowerReadings(record?.powerReadings)||{};
      if(missingOld&&hasValues(readings.oldPower)){saved.oldPower=readings.oldPower;missingOld=false;}
      if(missingAr&&hasValues(readings.arPower)){saved.arPower=readings.arPower;missingAr=false;}
      if(!missingOld&&!missingAr)break;
     }
    }catch{ /* Keep any readings already available in the customer profile. */ }
   }
   const hasSavedOld=hasValues(saved.oldPower),hasSavedAr=hasValues(saved.arPower);
   if(!hasSavedOld&&!hasSavedAr){setFetchMessage("No previous Old Power or AR Power was found. Final Power was fetched where available.");return;}
   const hasCurrent=hasValues(oldPower)||hasValues(arPower);
   if(hasCurrent&&!window.confirm("Replace the Old Power and AR Power currently entered for this sale with the saved eye-test readings?"))return;
   setOldPower(createPowerPair(saved.oldPower));setArPower(createPowerPair(saved.arPower));
   setOldPowerSame(Boolean(saved.oldPower?.sameForBothEyes));setArPowerSame(Boolean(saved.arPower?.sameForBothEyes));
   setOldPowerCylinder(saved.oldPower?.hasCylinder!==false);setArPowerCylinder(saved.arPower?.hasCylinder!==false);
   setAdditionalReadingsOpen(true);
   setFetchMessage("Previous readings fetched from the customer's saved eye-test history. Review them before confirming.");
  }catch(error){setError(error.message||"Unable to fetch previous eye-test readings.");}
  finally{setFetchingPreviousReadings(false);}
 };
 const renderAdditionalReading=(title,reading,setReading,sameValue,setSameValue,cylinderValue,setCylinderValue)=>(
  <section className="pos-power-reading-group">
   <div className="pos-power-reading-heading"><h3>{title}</h3>
    <div className="pos-power-options">
     <label><input type="checkbox" checked={sameValue} onChange={event=>{setSameValue(event.target.checked);if(event.target.checked)setReading(current=>({...current,left:{...current.right}}));}}/> Same power for both eyes</label>
     <label><input type="checkbox" checked={cylinderValue} onChange={event=>setCylinderValue(event.target.checked)}/> Include CYL and Axis</label>
    </div>
   </div>
   <div className="pos-power-eye-grid">{["right","left"].map(eye=><div className="pos-power-eye-card" key={eye}>
    <h3>{eye==="right"?"Right eye":"Left eye"}</h3>
    <label>SPH<select value={reading[eye].sph} disabled={eye==="left"&&sameValue} onChange={event=>updateReadingPair(setReading,sameValue,eye,"sph",event.target.value)}><option value="">Select SPH</option>{POS_POWER_OPTIONS.map(value=><option key={value}>{value}</option>)}</select></label>
    {cylinderValue&&<><label>CYL<select value={reading[eye].cyl} disabled={eye==="left"&&sameValue} onChange={event=>updateReadingPair(setReading,sameValue,eye,"cyl",event.target.value)}><option value="">Select CYL</option>{POS_CYL_OPTIONS.map(value=><option key={value}>{value}</option>)}</select></label>
    <label>Axis (0–180)<input type="number" min="0" max="180" value={reading[eye].axis} disabled={eye==="left"&&sameValue} onChange={event=>updateReadingPair(setReading,sameValue,eye,"axis",event.target.value)}/></label></>}
    <label>ADD (optional)<select value={reading[eye].add} disabled={eye==="left"&&sameValue} onChange={event=>updateReadingPair(setReading,sameValue,eye,"add",event.target.value)}><option value="">Select ADD</option>{POS_ADD_OPTIONS.map(value=><option key={value}>{value}</option>)}</select></label>
   </div>)}</div>
  </section>
 );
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
  const clean=e=>eyes[e]?{sph:contactRx[e].sph,cyl:contactCylinder?contactRx[e].cyl:"",axis:contactCylinder?contactRx[e].axis:"",add:String(contactRx[e].add||""),boxes:Number(contactRx[e].boxes)}:null;
  commit({prescriptionType:"Contact Lens",lensKind:"contact",prescription:{mode:"contact",sameForBothEyes:sameContact,hasCylinder:contactCylinder,right:clean("right"),left:clean("left")},prescriptionFileName:null,quantity:units});return;}
  if(powerType==="Frame Only"){commit({prescriptionType:"Frame Only",lensKind:"eyeglasses",prescription:null,prescriptionFileName:null,quantity:item.quantity});return;}
  if(mode==="image"){if(!asset?.publicId){setError("Upload the prescription image or PDF first.");return;}if(!consent){setError("Confirm the prescription belongs to this customer.");return;}
   commit({prescriptionType:powerType,lensKind:"eyeglasses",prescription:{mode:"image",confirmedByCashier:true,...asset,...optionalPowerFields()},prescriptionFileName:fileName||"Prescription upload",quantity:item.quantity});return;}
  for(const eye of (same?["right"]:["right","left"])){const row=manual[eye];if(!row.sph){setError("Select SPH for the "+eye+" eye.");return;}
   if(cylinder&&(!row.cyl||!/^\d+$/.test(String(row.axis))||Number(row.axis)>180)){setError("Select CYL and a valid Axis for the "+eye+" eye.");return;}
}
  if(!consent){setError("Confirm the prescription details are correct.");return;}
  const clean=row=>({sph:row.sph,cyl:cylinder?row.cyl:"",axis:cylinder?String(row.axis):"",add:String(row.add||"")});
  commit({prescriptionType:powerType,lensKind:"eyeglasses",prescription:{mode:"manual",sameForBothEyes:same,hasCylinder:cylinder,needsAddition:addition,confirmedByCashier:true,right:clean(manual.right),left:clean(same?manual.right:manual.left),...optionalPowerFields()},prescriptionFileName:null,quantity:item.quantity});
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
    <div className="pos-power-fetch-row"><button type="button" className="pos-button secondary compact" onClick={fetchFinalPower} disabled={fetchingFinalPower||uploading}>{fetchingFinalPower?<><RefreshCw size={15} className="pos-spin"/> Fetching power details…</>:<><RefreshCw size={15}/> Fetch power details</>}</button><span>Fetches Final Power and any available Old Power / AR Power from the customer record or eye-test history. Box quantities are not changed.</span></div>
    {fetchMessage&&<p className="pos-power-help" role="status">{fetchMessage}</p>}
    <div className="pos-power-options">
      <label><input type="checkbox" checked={sameContact} onChange={ev=>{setSameContact(ev.target.checked);if(ev.target.checked)setContactRx(cur=>({...cur,left:{...cur.left,sph:cur.right.sph,cyl:cur.right.cyl,axis:cur.right.axis,add:cur.right.add}}));}}/> Same power for both eyes</label>
      <label><input type="checkbox" checked={contactCylinder} onChange={ev=>setContactCylinder(ev.target.checked)}/> Include CYL and Axis</label>
     </div>
    <div className="pos-contact-eye-toggles">{["right","left"].map(e=><label key={e}><input type="checkbox" checked={eyes[e]} onChange={ev=>setEyes(cur=>({...cur,[e]:ev.target.checked}))}/>{e==="right"?"RIGHT EYE":"LEFT EYE"}</label>)}</div>
    <div className="pos-power-eye-grid">{["right","left"].filter(e=>eyes[e]).map(e=><div className="pos-power-eye-card" key={e}><h3>{e==="right"?"Right eye":"Left eye"}</h3>
     <label>SPH (required)<select value={contactRx[e].sph} disabled={e==="left"&&sameContact} onChange={ev=>updateContact(e,"sph",ev.target.value)}><option value="">Select SPH</option>{POS_POWER_OPTIONS.map(v=><option key={v}>{v}</option>)}</select></label>
     {contactCylinder&&<><label>CYL<select value={contactRx[e].cyl} disabled={e==="left"&&sameContact} onChange={ev=>updateContact(e,"cyl",ev.target.value)}><option value="">No CYL</option>{POS_CYL_OPTIONS.map(v=><option key={v}>{v}</option>)}</select></label>
     <label>Axis (0–180)<input type="number" min="0" max="180" value={contactRx[e].axis} disabled={e==="left"&&sameContact} onChange={ev=>updateContact(e,"axis",ev.target.value)}/></label></>}
     <label>ADD (optional)<select value={contactRx[e].add} disabled={e==="left"&&sameContact} onChange={ev=>updateContact(e,"add",ev.target.value)}><option value="">Select ADD</option>{POS_ADD_OPTIONS.map(v=><option key={v}>{v}</option>)}</select></label>
     <label>Number of boxes<select value={contactRx[e].boxes} onChange={ev=>updateContact(e,"boxes",ev.target.value)}>{[1,2,3,4,5,6].map(v=><option key={v}>{v}</option>)}</select></label>
    </div>)}</div><div className="pos-power-total">Total boxes <strong>{units}</strong><span>Available: {item.availableQuantity}</span></div>
   </>:<>
    {powerType!=="Frame Only"&&<>
     <div className="pos-power-mode"><button type="button" className={mode==="manual"?"active":""} onClick={()=>setMode("manual")}>Enter manually</button><button type="button" className={mode==="image"?"active":""} onClick={()=>setMode("image")}>Upload prescription</button></div>
     {mode==="manual"?<>
      <div className="pos-power-fetch-row pos-power-fetch-toolbar">
       <button type="button" className="pos-button secondary compact" onClick={fetchFinalPower} disabled={fetchingFinalPower||uploading}>{fetchingFinalPower?<><RefreshCw size={15} className="pos-spin"/> Fetching power details…</>:<><RefreshCw size={15}/> Fetch power details</>}</button>
       <span>Copies the latest saved Final Power from the customer record or eye-test history.</span>
       <button type="button" className="pos-power-additional-toggle" aria-expanded={additionalReadingsOpen} onClick={()=>setAdditionalReadingsOpen(open=>!open)}>
        {additionalReadingsOpen?"Hide Old Power & AR Power":"＋ Add Old Power & AR Power"}
       </button>
      </div>
      {additionalReadingsOpen&&<div className="pos-power-additional-panel">
       <p>Optional previous readings. Enter Old Power first, then AR Power. Final Power is entered below.</p>
       {renderAdditionalReading("Old Power",oldPower,setOldPower,oldPowerSame,setOldPowerSame,oldPowerCylinder,setOldPowerCylinder)}
       {renderAdditionalReading("AR Power (Auto Refractometer)",arPower,setArPower,arPowerSame,setArPowerSame,arPowerCylinder,setArPowerCylinder)}
      </div>}
      {fetchMessage&&<p className="pos-power-help" role="status">{fetchMessage}</p>}
      <div className="pos-power-options"><label><input type="checkbox" checked={same} onChange={e=>{setSame(e.target.checked);if(e.target.checked)setManual(cur=>({...cur,left:{...cur.right}}));}}/> Same power for both eyes</label><label><input type="checkbox" checked={cylinder} onChange={e=>setCylinder(e.target.checked)}/> Include CYL and Axis</label></div>
      <div className="pos-power-eye-grid">{["right","left"].map(e=><div className="pos-power-eye-card" key={e}><h3>{e==="right"?"Right eye":"Left eye"}</h3>
       <label>SPH<select value={manual[e].sph} disabled={e==="left"&&same} onChange={ev=>updateManual(e,"sph",ev.target.value)}><option value="">Select SPH</option>{POS_POWER_OPTIONS.map(v=><option key={v}>{v}</option>)}</select></label>
       {cylinder&&<><label>CYL<select value={manual[e].cyl} disabled={e==="left"&&same} onChange={ev=>updateManual(e,"cyl",ev.target.value)}><option value="">Select CYL</option>{POS_CYL_OPTIONS.map(v=><option key={v}>{v}</option>)}</select></label>
       <label>Axis (0–180)<input type="number" min="0" max="180" value={manual[e].axis} disabled={e==="left"&&same} onChange={ev=>updateManual(e,"axis",ev.target.value)}/></label></>}
       <label>ADD (optional)<select value={manual[e].add} disabled={e==="left"&&same} onChange={ev=>updateManual(e,"add",ev.target.value)}><option value="">Select ADD</option>{POS_ADD_OPTIONS.map(v=><option key={v}>{v}</option>)}</select></label>
      </div>)}</div>
     </>:<label className="pos-power-upload"><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={upload} disabled={uploading}/><strong>{uploading?"Uploading…":fileName||"Choose prescription image or PDF"}</strong><small>JPG, PNG, WEBP or PDF · up to 5 MB</small></label>}
     <label className="pos-power-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I confirm these prescription details are correct.</label>
    </>}
   </>)}
   {error&&<p className="pos-return-error" role="alert">{error}</p>}
   <div className="pos-modal-actions"><button type="button" className="pos-button secondary" onClick={step===1?onClose:()=>setStep(value=>value-1)} disabled={uploading}>{step===1?"Cancel":"Back"}</button>
    {contact && <button type="button" className="pos-button primary" onClick={save} disabled={uploading}>{uploading?"Uploading…":"Save power details"}</button>}
    {!contact && step===1 && <button type="button" className="pos-button primary" onClick={()=>setStep(2)}>Next: Coatings</button>}
    {!contact && step===2 && (powerType==="Frame Only" ? <button type="button" className="pos-button primary" onClick={saveFrameOnly}>Save frame details</button> : <button type="button" className="pos-button primary" onClick={()=>{setError("");if(coatings.some(row=>!row.type.trim()||!row.brand.trim()||row.price===""||!Number.isFinite(Number(row.price))||Number(row.price)<0)){setError("Complete each coating type, lens brand and valid price, or remove the empty row.");return;}setStep(3);}}>Next: Prescription</button>)}
    {!contact && step===3 && <button type="button" className="pos-button primary" onClick={save} disabled={uploading}>{uploading?"Uploading…":"Confirm power details"}</button>}
   </div>
  </section>
 </div>, document.body);
}

function PosCustomerHistoryModal({phone,data,loading,error,onClose,onUseCustomer}) {
 const [links,setLinks]=useState({}),[fileLoading,setFileLoading]=useState(""),[fileError,setFileError]=useState("");
 const posSales=data?.posSales?.content||[],onlineOrders=data?.onlineOrders?.content||[],appointments=data?.appointments||[];
 const records=[...posSales.map(s=>({source:"POS",id:s.id,title:s.invoiceNumber||"POS sale #"+s.id,date:s.createdAt,amount:s.grandTotal,status:s.status,customerName:s.customerName,items:s.items||[]})),
  ...onlineOrders.map(o=>({source:"Online",id:o.id,title:"Online order #"+o.id,date:o.orderDate,amount:o.totalAmount,status:o.orderStatus,customerName:o.customerName,items:o.items||[]}))].sort((a,b)=>new Date(b.date||0)-new Date(a.date||0));
 const customerName=records.find(r=>r.customerName)?.customerName||"";
 const openFile=async(record,item)=>{const key=record.source+"-"+record.id+"-"+item.id;if(links[key])return;setFileLoading(key);setFileError("");
  try{const path=record.source==="POS"?"/admin/pos/sales/"+record.id+"/items/"+item.id+"/prescription":"/admin/orders/"+record.id+"/items/"+item.id+"/prescription";
   const result=await apiRequest(path);if(!result?.url)throw new Error("Prescription file unavailable.");setLinks(cur=>({...cur,[key]:result.url}));
  }catch(e){setFileError(e.message||"Unable to open prescription.");}finally{setFileLoading("");}};
 const eyeText=(rx,eye)=>{const row=rx?.[eye];if(!row)return null;const values=[];if(row.sph)values.push("SPH "+row.sph);if(row.cyl)values.push("CYL "+row.cyl);if(row.axis!==""&&row.axis!=null)values.push("Axis "+row.axis);if(row.add)values.push("ADD "+row.add);if(row.boxes!=null)values.push(row.boxes+" box(es)");return values.length?(eye==="right"?"Right: ":"Left: ")+values.join(" · "):null;};
 const renderReadingGroup=(title,reading)=><div className="pos-customer-history-reading-group"><strong>{title}</strong><span>{eyeText(reading,"right")||"Right: Not recorded"}</span><span>{eyeText(reading,"left")||"Left: Not recorded"}</span></div>;
 const renderPreviousReadings=rx=><div className="pos-customer-history-readings">
  {renderReadingGroup("Old Power",rx.oldPower)}
  {renderReadingGroup("AR Power",rx.arPower)}
 </div>;
 const renderSavedReadings=rx=>rx?.mode==="manual"?<div className="pos-customer-history-readings">
  {renderReadingGroup("Old Power",rx.oldPower)}
  {renderReadingGroup("AR Power",rx.arPower)}
  {renderReadingGroup("Final Power",{right:rx.right,left:rx.left})}
 </div>:<>{eyeText(rx,"right")&&<span>{eyeText(rx,"right")}</span>}{eyeText(rx,"left")&&<span>{eyeText(rx,"left")}</span>}</>;
 return createPortal(<div className="pos-modal-backdrop pos-customer-history-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section className="pos-customer-history-modal" role="dialog" aria-modal="true" aria-labelledby="pos-customer-history-title">
   <div className="pos-modal-toolbar"><div><span className="pos-eyebrow">CUSTOMER RECORD</span><h2 id="pos-customer-history-title">Purchase & power history</h2><p>{phone}</p></div>
    <div className="pos-history-modal-actions">{customerName&&<button type="button" className="pos-button secondary compact" onClick={()=>onUseCustomer(customerName)}>Use customer</button>}<button type="button" className="pos-icon-button" onClick={onClose} aria-label="Close customer history"><X/></button></div>
   </div>
   {loading?<div className="pos-empty-state"><RefreshCw className="pos-spin"/><span>Loading purchases and prescriptions…</span></div>:<>
    {error&&<div className="pos-alert error" role="alert"><AlertCircle size={16}/><span>{error}</span></div>}
    <div className="pos-customer-history-summary"><strong>{records.length} purchase(s) · {appointments.length} eye-test visit(s) found</strong><span>{posSales.length} POS · {onlineOrders.length} online · {appointments.length} eye-test visits</span></div>
    {!records.length && !appointments.length?<div className="pos-empty-state"><History/><strong>No purchase or eye-test history found</strong><span>Check the mobile number or continue as a new customer.</span></div>:<>
     {appointments.length>0&&<section className="pos-customer-history-list"><h3>Eye-test history</h3>{appointments.map(visit=>{const rx=visit.powerReadings?.finalPower||{};return <article className="pos-customer-history-record" key={"appointment-"+visit.id}>
      <div className="pos-customer-history-record-head"><div><span className="pos-history-source">EYE TEST</span><strong>{visit.customer_name||visit.customerName||visit.name||"Visitor"}</strong><small>{visit.appointment_date||visit.appointmentDate||"—"} {visit.appointment_time||visit.appointmentTime||""} · Eye test</small></div><strong>Final Power</strong></div>
      <div className="pos-customer-history-power">{eyeText(rx,"right")&&<span>{eyeText(rx,"right")}</span>}{eyeText(rx,"left")&&<span>{eyeText(rx,"left")}</span>}{!eyeText(rx,"right")&&!eyeText(rx,"left")&&<span>No Final Power recorded</span>}</div>
     </article>;})}</section>}
     {records.length>0&&<div className="pos-customer-history-list">{records.map(record=><article className="pos-customer-history-record" key={record.source+"-"+record.id}>
      <div className="pos-customer-history-record-head"><div><span className="pos-history-source">{record.source}</span><strong>{record.title}</strong><small>{record.date?new Date(record.date).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"}):"—"} · {record.status||"—"}</small></div><strong>{money(record.amount)}</strong></div>
      {record.items.map(item=>{const rx=item.prescription,key=record.source+"-"+record.id+"-"+item.id;return <div className="pos-customer-history-item" key={item.id}>
       <div><strong>{item.productName||"Product"}</strong><small>Qty {item.quantity||1} · {item.saleType==="LENS_ONLY"?"Lens Only":item.saleType==="CONTACT_LENS"?"Contact Lens":item.saleType==="FRAME_ONLY"?"Frame Only":item.saleType==="STANDARD"?"Standard item":"Frame + Lens"}</small>{item.lensDetails&&<small>{item.lensDetails.brand||"—"} · {item.lensDetails.material||"—"}{item.lensDetails.index?" · "+item.lensDetails.index:""}</small>}</div>
       <div className="pos-customer-history-power">{rx?.mode==="image"?<><span>Uploaded prescription · {rx.imageName||"Image/PDF"}</span>
        {links[key]?<a href={links[key]} target="_blank" rel="noreferrer">Open prescription file</a>:<button type="button" className="pos-text-button" onClick={()=>openFile(record,item)} disabled={fileLoading===key}>{fileLoading===key?"Preparing file…":"View prescription file"}</button>}
        {(rx.oldPower||rx.arPower)&&renderPreviousReadings(rx)}
       </>:rx?<>{renderSavedReadings(rx)}<small>{rx.mode==="contact"?"Contact lens prescription":item.prescriptionType||"Eyeglass prescription"}</small></>:<span>{item.prescriptionType||"No power details saved"}</span>}</div>
      </div>;})}
     </article>)}</div>}
    </>}
    {fileError&&<p className="pos-return-error" role="alert">{fileError}</p>}
   </>}
  </section>
 </div>, document.body);
}

function PosCustomerTerminal({ initialCustomerPhone, onInitialCustomerPhoneHandled, locationId }) {
  const [activeSection, setActiveSection] = useState("purchases");
  const [directorySearch, setDirectorySearch] = useState("");
  const [registeredCustomers, setRegisteredCustomers] = useState([]);
  const [registeredLoading, setRegisteredLoading] = useState(false);
  const [registeredError, setRegisteredError] = useState("");
  const [registeredPage, setRegisteredPage] = useState({ number: 0, last: true, totalElements: 0 });
  const [appointments, setAppointments] = useState([]);
  const [appointmentsLoading, setAppointmentsLoading] = useState(false);
  const [appointmentsError, setAppointmentsError] = useState("");
  const [appointmentsPage, setAppointmentsPage] = useState({ number: 0, last: true, totalElements: 0 });
  const [selectedAppointment, setSelectedAppointment] = useState(null);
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

  const loadRegisteredCustomers = async (page = 0, append = false) => {
    setRegisteredLoading(true);
    setRegisteredError("");
    try {
      const data = await apiRequest("/admin/pos/customers/directory?page=" + page + "&size=100");
      const rows = Array.isArray(data?.content) ? data.content : [];
      setRegisteredCustomers(previous => append
        ? [...previous, ...rows.filter(row => !previous.some(existing => existing.id === row.id))]
        : rows);
      setRegisteredPage({
        number: Number(data?.number || 0),
        last: Boolean(data?.last ?? true),
        totalElements: Number(data?.totalElements || rows.length),
      });
    } catch (requestError) {
      setRegisteredError(requestError.message || "Unable to load registered customers.");
    } finally {
      setRegisteredLoading(false);
    }
  };

  const loadAppointments = async (page = 0, append = false) => {
    setAppointmentsLoading(true);
    setAppointmentsError("");
    try {
      const data = await apiRequest("/admin/pos/eye-test-appointments?page=" + page + "&size=50");
      const rows = Array.isArray(data?.content) ? data.content : [];
      setAppointments(previous => append
        ? [...previous, ...rows.filter(row => !previous.some(existing => existing.id === row.id))]
        : rows);
      setAppointmentsPage({
        number: Number(data?.number || 0),
        last: Boolean(data?.last ?? true),
        totalElements: Number(data?.totalElements || rows.length),
      });
    } catch (requestError) {
      setAppointmentsError(requestError.message || "Unable to load eye-test history.");
    } finally {
      setAppointmentsLoading(false);
    }
  };

  useEffect(() => { loadCustomers(); loadRegisteredCustomers(); loadAppointments(); }, []);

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
  const visibleRegisteredCustomers = registeredCustomers.filter(customer =>
    !term || [customer.name, customer.phone, customer.email]
      .some(value => String(value || "").toLowerCase().includes(term))
  );
  const visibleAppointments = appointments.filter(record =>
    !term || [record.customer_name, record.customerName, record.phone, record.examiner]
      .some(value => String(value || "").toLowerCase().includes(term))
  );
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
    const renderReadingGroup = (label, reading) => <div className="pos-customer-power-reading">
      <strong>{label}</strong>
      <span>Right eye (OD): {formatPower(reading?.right)}</span>
      <span>Left eye (OS): {formatPower(reading?.left)}</span>
    </div>;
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
        {(prescription.oldPower||prescription.arPower)&&<div className="pos-customer-power-readings">
          {renderReadingGroup("Old Power",prescription.oldPower)}
          {renderReadingGroup("AR Power",prescription.arPower)}
          <div className="pos-customer-power-reading"><strong>Final Power</strong><span>Uploaded prescription file</span></div>
        </div>}
      </div>;
    }
    if (prescription.mode === "manual") {
      return <div className="pos-customer-power-readings">
        {renderReadingGroup("Old Power", prescription.oldPower)}
        {renderReadingGroup("AR Power", prescription.arPower)}
        {renderReadingGroup("Final Power", { right: prescription.right, left: prescription.left })}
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
      <div className="pos-panel-heading pos-customer-management-heading">
        <div>
          <span className="pos-eyebrow">CUSTOMER MANAGEMENT</span>
          <h2>Customer Details</h2>
          <p>Purchase activity, registered customer records and independent eye-test visits.</p>
        </div>
        <button type="button" className="pos-button secondary compact"
          onClick={() => activeSection === "purchases" ? loadCustomers(0, false) : activeSection === "customers" ? loadRegisteredCustomers(0, false) : loadAppointments(0, false)}
          disabled={loading || registeredLoading || appointmentsLoading}>
          <RefreshCw size={15} className={loading || registeredLoading || appointmentsLoading ? "pos-spin" : ""} /> Refresh
        </button>
      </div>

      <div className="pos-customer-management-nav" role="tablist" aria-label="Customer records">
        <button type="button" role="tab" aria-selected={activeSection === "purchases"} className={activeSection === "purchases" ? "active" : ""}
          onClick={() => setActiveSection("purchases")}><Receipt size={16}/> Purchases <span>{pageInfo.totalElements}</span></button>
        <button type="button" role="tab" aria-selected={activeSection === "customers"} className={activeSection === "customers" ? "active" : ""}
          onClick={() => setActiveSection("customers")}><UserRound size={16}/> Customers <span>{registeredPage.totalElements}</span></button>
        <button type="button" role="tab" aria-selected={activeSection === "appointments"} className={activeSection === "appointments" ? "active" : ""}
          onClick={() => { setActiveSection("appointments"); loadAppointments(0, false); }}><ClipboardCheck size={16}/> Eye Test History <span>{appointmentsPage.totalElements}</span></button>
      </div>

      {activeSection === "purchases" && <div className="pos-customer-directory">
        <div className="pos-panel-heading">
          <div><h3>Purchase customers</h3><p>{customers.length} loaded of {pageInfo.totalElements} · Customers with online orders or completed POS sales</p></div>
          <div className="pos-customer-directory-filters">
            <select aria-label="Filter purchase customers by period" value={customerPeriod}
              onChange={(event) => { const nextPeriod = event.target.value; setCustomerPeriod(nextPeriod); loadCustomers(0, false, nextPeriod); }}>
              <option value="ALL">All Time</option><option value="WEEK">Last Week (7 Days)</option><option value="MONTH">Last 1 Month</option><option value="6MONTHS">Last 6 Months</option><option value="YEAR">Last 1 Year</option>
            </select>
            <input aria-label="Search purchase customers" type="search" placeholder="Search name, phone or email"
              value={directorySearch} onChange={(event) => setDirectorySearch(event.target.value)} />
          </div>
        </div>
        {loading && customers.length === 0 ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Loading purchase customers…</span></div>
          : error ? <div className="pos-alert error" role="alert"><AlertCircle size={16}/><span>{error}</span><button type="button" className="pos-button secondary compact" onClick={() => loadCustomers(0,false)}>Retry</button></div>
          : visibleCustomers.length === 0 ? <div className="pos-empty-state"><UserRound/><strong>No purchase customers found</strong><span>Customers appear here after an online order or completed POS sale.</span></div>
          : <div className="pos-history-table-wrap"><table className="pos-history-table pos-customer-directory-table">
            <thead><tr>{customerSortHeader("Customer ID","customerId")}{customerSortHeader("Customer","customerName")}{customerSortHeader("Phone","phone")}{customerSortHeader("Purchase mode","channel")}{customerSortHeader("Online orders","onlineOrders")}{customerSortHeader("POS sales","inStoreSales")}{customerSortHeader("Total spent","totalSpent")}{customerSortHeader("Pending balance","pendingBalance")}{customerSortHeader("Wallet balance","walletBalance")}<th>Action</th></tr></thead>
            <tbody>{visibleCustomers.map(customer => {
              const mode=String(customer.channel||"").toUpperCase();
              const label=mode==="BOTH"?"Both":mode==="ONLINE"?"Online":"Offline";
              return <tr key={customer.id||customer.customerKey}>
                <td><strong className="pos-customer-id">{customer.customerId||"—"}</strong></td>
                <td><strong>{customer.customerName||"Customer"}</strong><small>{customer.email||"No email"}</small></td>
                <td>{customer.phone||"—"}</td>
                <td><span className={"pos-customer-mode "+label.toLowerCase()}>{label}</span></td>
                <td>{Number(customer.onlineOrders||0)}</td><td>{Number(customer.inStoreSales||0)}</td>
                <td><strong>{money(customer.totalSpent)}</strong></td>
                <td><strong className={Number(customer.pendingBalance||0)>0?"pos-customer-balance-due":""}>{money(customer.pendingBalance||0)}</strong></td>
                <td><strong className="pos-customer-wallet-balance">{money(customer.walletBalance||0)}</strong></td>
                <td><button type="button" className="pos-button secondary compact" onClick={() => openCustomerDetails(customer)}>View Details</button></td>
              </tr>;
            })}</tbody>
          </table></div>}
        {!pageInfo.last && <div className="pos-pagination"><span>{customers.length} of {pageInfo.totalElements} purchase customers</span>
          <button type="button" className="pos-button secondary compact" onClick={() => loadCustomers(pageInfo.number+1,true)} disabled={loading}>{loading?"Loading…":"Load more"}</button></div>}
      </div>}

      {activeSection === "customers" && <div className="pos-customer-directory pos-registered-customer-section">
        <div className="pos-panel-heading">
          <div><h3>Registered Customers</h3><p>{registeredCustomers.length} loaded of {registeredPage.totalElements} customer records · Primary mobile number</p></div>
          <input aria-label="Search registered customers" type="search" placeholder="Search customer name or mobile number"
            value={directorySearch} onChange={event => setDirectorySearch(event.target.value)} />
        </div>
        {registeredLoading && registeredCustomers.length===0 ? <div className="pos-empty-state"><RefreshCw className="pos-spin"/><span>Loading customer records…</span></div>
          : registeredError ? <div className="pos-alert error" role="alert"><AlertCircle size={16}/><span>{registeredError}</span><button type="button" className="pos-button secondary compact" onClick={()=>loadRegisteredCustomers(0,false)}>Retry</button></div>
          : visibleRegisteredCustomers.length===0 ? <div className="pos-empty-state"><UserRound/><strong>No registered customers found</strong><span>Customer profiles with a saved name and primary mobile number appear here. Eye-test-only visitors are listed separately under Eye Test History.</span></div>
          : <div className="pos-registered-customer-list">{visibleRegisteredCustomers.map(customer=><article className="pos-registered-customer-row" key={customer.id}>
            <div className="pos-registered-customer-avatar"><UserRound size={18}/></div>
            <div className="pos-registered-customer-identity"><strong>{customer.name||"Unnamed customer"}</strong><span>{customer.phone||"No primary mobile number"}</span></div>
            <button type="button" className="pos-button secondary compact" disabled={!customer.phone}
              onClick={()=>openCustomerProfile({phone:customer.phone,customerName:customer.name})}>View Details</button>
          </article>)}</div>}
        {!registeredPage.last && <div className="pos-pagination"><span>{registeredCustomers.length} of {registeredPage.totalElements} customers</span>
          <button type="button" className="pos-button secondary compact" onClick={()=>loadRegisteredCustomers(registeredPage.number+1,true)} disabled={registeredLoading}>{registeredLoading?"Loading…":"Load more customers"}</button></div>}
      </div>}

      {activeSection === "appointments" && <div className="pos-customer-directory pos-eye-test-directory">
        <div className="pos-panel-heading">
          <div><h3>Eye Test History</h3><p>{appointments.length} loaded of {appointmentsPage.totalElements} visits · Includes visitors with no customer ID and no purchases</p></div>
          <input aria-label="Search eye-test visitors" type="search" placeholder="Search visitor name, mobile or examiner"
            value={directorySearch} onChange={event=>setDirectorySearch(event.target.value)} />
        </div>
        {appointmentsLoading && appointments.length===0 ? <div className="pos-empty-state"><RefreshCw className="pos-spin"/><span>Loading eye-test history…</span></div>
          : appointmentsError ? <div className="pos-alert error" role="alert"><AlertCircle size={16}/><span>{appointmentsError}</span><button type="button" className="pos-button secondary compact" onClick={()=>loadAppointments(0,false)}>Retry</button></div>
          : visibleAppointments.length===0 ? <div className="pos-empty-state"><ClipboardCheck/><strong>No eye-test records found</strong><span>Eye-test visits appear here independently of purchases.</span></div>
          : <div className="pos-eye-test-directory-list">{visibleAppointments.map(record=>{
            let savedReadings=record.powerReadings;
            if(typeof savedReadings==="string"){try{savedReadings=JSON.parse(savedReadings);}catch{savedReadings=null;}}
            const reading=savedReadings?.finalPower||{};
            const right=reading.right||{}, left=reading.left||{};
            const power=[right.sph&&"R "+right.sph,left.sph&&"L "+left.sph].filter(Boolean).join(" · ");
            const date=record.appointment_date?new Date(String(record.appointment_date).slice(0,10)+"T00:00:00").toLocaleDateString("en-IN",{dateStyle:"medium"}):"Date not recorded";
            return <article className="pos-eye-test-directory-row" key={record.id}>
              <div className="pos-eye-test-directory-main"><div className="pos-eye-test-directory-avatar"><ClipboardCheck size={18}/></div>
                <div><strong>{record.customer_name||record.customerName||"Visitor"}</strong><span>{record.phone||"No mobile number"} · {date}{record.appointment_time?" · "+String(record.appointment_time).slice(0,5):""}</span>
                  <small>{record.appointment_type==="WALK_IN"?"Eye test":"Eye test"} · {record.examiner?"Examiner: "+record.examiner:"Examiner not recorded"}{power?" · Final power: "+power:""}</small></div></div>
              <div className="pos-eye-test-directory-actions">
                <button type="button" className="pos-button secondary compact" onClick={()=>setSelectedAppointment(record)}>View Details</button></div>
            </article>;
          })}</div>}
        {!appointmentsPage.last && <div className="pos-pagination"><span>{appointments.length} of {appointmentsPage.totalElements} eye-test visits</span>
          <button type="button" className="pos-button secondary compact" onClick={()=>loadAppointments(appointmentsPage.number+1,true)} disabled={appointmentsLoading}>{appointmentsLoading?"Loading…":"Load more appointments"}</button></div>}
      </div>}

      {selectedCustomer && createPortal((
        <div className="pos-modal-backdrop pos-customer-details-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeCustomerDetails();
        }}>
          <section className="pos-procurement-modal pos-customer-details-modal" role="dialog" aria-modal="true" aria-labelledby="pos-customer-history-title">
            <div className="pos-modal-toolbar">
              <div><span className="pos-eyebrow">CUSTOMER PURCHASE RECORD</span>
                <div className="pos-customer-details-title-row">
                  <h2 id="pos-customer-history-title">{selectedCustomer.customerName || "Customer"}</h2>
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
              <div><span>Wallet balance</span><strong className="pos-customer-wallet-balance">{money(selectedCustomer.walletBalance || 0)}</strong></div>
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
      {selectedAppointment && <PosEyeTestAppointmentModal key={selectedAppointment.id}
        appointment={selectedAppointment} onClose={() => setSelectedAppointment(null)} />}
      {customerProfileOpen && <PosCustomerDetailsModal phone={customerProfilePhone} onClose={() => setCustomerProfileOpen(false)} onSaved={() => { setCustomerProfileOpen(false); loadRegisteredCustomers(registeredPage.number, false); }} />}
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

function ReceiptView({ sale, onClose, captureOnly = false, onBackgroundComplete }) {
  const receiptElementRef = useRef(null);
  const uploadStartedForSaleRef = useRef(null);
  const [whatsAppImageState, setWhatsAppImageState] = useState("CHECKING");
  const [whatsAppImageError, setWhatsAppImageError] = useState("");
  const [whatsAppDiagnostic, setWhatsAppDiagnostic] = useState(null);
  const uploadExactReceiptImage = async () => {
    setWhatsAppImageState("CHECKING");
    setWhatsAppImageError("");
    try {
      // Fetch and retain the backend's actual sale-scoped outbox state for staff diagnostics.
      const eligibility = await apiRequest("/admin/pos/sales/" + sale.id + "/whatsapp-status");
      const whatsappStatus = String(eligibility?.status || "NOT_QUEUED").toUpperCase();
      setWhatsAppDiagnostic({
        status: whatsappStatus,
        imageAttached: Boolean(eligibility?.imageAttached),
        lastError: eligibility?.lastError || eligibility?.message || ""
      });
      if (whatsappStatus === "PENDING" && eligibility?.imageAttached === true) {
        setWhatsAppImageState("QUEUED");
        if (captureOnly) onBackgroundComplete?.({ success: true });
        return;
      }
      if (!["AWAITING_IMAGE", "PENDING"].includes(whatsappStatus)) {
        setWhatsAppImageState("NOT_QUEUED");
        const detail = eligibility?.lastError || eligibility?.message || "";
        if (captureOnly) onBackgroundComplete?.({ success: false, message: detail || ("WhatsApp invoice status: " + whatsappStatus) });
        return;
      }
      setWhatsAppImageState("CAPTURING");
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const imageBlob = await captureReceiptAsPng(receiptElementRef.current);
      const form = new FormData();
      form.append("file", imageBlob, String(sale.invoiceNumber || sale.id || "nmk-invoice") + ".png");
      const result = await apiRequest("/admin/pos/sales/" + sale.id + "/whatsapp-invoice-image", { method: "POST", body: form });
      setWhatsAppImageState(result?.queued ? "QUEUED" : "NOT_QUEUED");
      setWhatsAppDiagnostic((current) => ({
        ...(current || {}),
        status: result?.status || (result?.queued ? "PENDING" : "NOT_QUEUED"),
        imageAttached: true,
        lastError: result?.message || ""
      }));
      if (captureOnly) onBackgroundComplete?.({
        success: Boolean(result?.queued),
        message: result?.queued ? "" : (result?.message || "The invoice image was uploaded, but WhatsApp did not queue the message.")
      });
    } catch (error) {
      const message = error?.message || "Could not attach the POS invoice image.";
      setWhatsAppImageError(message);
      setWhatsAppImageState("FAILED");
      if (captureOnly) onBackgroundComplete?.({ success: false, message });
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
  const hasRecordedPrescription = (item) => {
    const prescription = item?.prescription;
    if (!prescription || typeof prescription !== "object") return false;
    if (String(prescription.mode || "").toLowerCase() === "image" && Boolean(prescription.imageName || prescription.imageUrl || prescription.fileName || prescription.uploadId)) return true;
    return ["right", "left"].some((side) => {
      const eye = prescription[side];
      return eye && typeof eye === "object" &&
        ["sph", "cyl", "axis", "add", "boxes"].some((key) =>
          eye[key] !== undefined && eye[key] !== null && String(eye[key]).trim() !== ""
        );
    });
  };
  const prescriptionItems = receiptItems.filter(hasRecordedPrescription);
  const hasPrescriptionEyewear = prescriptionItems.length > 0;
  const billDate = sale.createdAt ? new Date(sale.createdAt) : null;
  const nextTestDueDate = hasPrescriptionEyewear && billDate && !Number.isNaN(billDate.getTime())
    ? new Date(billDate.getTime())
    : null;
  if (nextTestDueDate) nextTestDueDate.setFullYear(nextTestDueDate.getFullYear() + 1);
  const nextTestDue = nextTestDueDate
    ? nextTestDueDate.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    : null;
  const clinicalRemarks = String(sale.clinicalRemarks || receiptCustomerProfile?.additionalDescription || "").trim();
  const paidNow = (sale.payments || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  return (
    <div
      className="pos-modal-backdrop"
      role="presentation"
      aria-hidden={captureOnly ? "true" : undefined}
      style={captureOnly ? {
        position: "fixed",
        left: "-10000px",
        top: 0,
        width: "800px",
        height: "100vh",
        zIndex: -1,
        opacity: 0,
        background: "transparent",
        pointerEvents: "none",
        overflow: "visible"
      } : undefined}
      onMouseDown={(event) => { if (!captureOnly && event.target === event.currentTarget) closeReceipt(); }}
    >
      <section className="pos-receipt-modal pos-receipt-dialog" role={captureOnly ? undefined : "dialog"} aria-modal={captureOnly ? undefined : "true"} aria-labelledby="pos-receipt-title">
        <div className="pos-modal-toolbar"><div><span className="pos-eyebrow">SALE COMPLETED</span><h2 id="pos-receipt-title">Invoice preview</h2></div><button className="pos-icon-button" type="button" onClick={closeReceipt} disabled={["CHECKING", "CAPTURING"].includes(whatsAppImageState)} aria-label="Close receipt"><X /></button></div>
        <div className="pos-receipt-print pos-receipt-document" ref={receiptElementRef}>
          <div className="pos-invoice-main">
            <header className="pos-invoice-masthead" aria-label="Invoice header">
              <p className="pos-invoice-title">SALES INVOICE</p>
              <div className="pos-invoice-header-row">
                <div className="pos-invoice-brand">
                  <div className="pos-invoice-logo-frame">
                    <img className="pos-receipt-logo-image" src="data:image/png;base64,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" alt="NMK Opticals — Karthikeyan Vision Center" />
                  </div>
                  <div className="pos-invoice-store">
                    <h1>NMK OPTICALS</h1>
                    <p className="pos-invoice-store-name">Karthikeyan Vision Center</p>
                    <p>Chetpet Rd, Opp to Govt Boys School, Avalurpet, Villupuram Dt 604201,<br />Tamil Nadu, India</p>
                    <p>Email: nmkoptical@gmail.com · Phone: 7305108539</p>
                  </div>
                </div>
                <div className="pos-invoice-reference">
                  <div><span>POS RECEIPT REFERENCE</span><strong>{sale.invoiceNumber || "—"}</strong></div>
                  <div><span>Date</span><strong>{sale.createdAt ? new Date(sale.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—"}</strong></div>
                </div>
              </div>
            </header>

            <section className="pos-invoice-customer" aria-label="Customer details">
              <div><span>Customer</span><strong>{sale.customerName || "Walk-in customer"}</strong></div>
              <div><span>Customer ID</span><strong>{sale.customerId || "—"}</strong></div>
              <div><span>Phone</span><strong>{sale.customerPhone || "—"}</strong></div>
              <div><span>Cashier</span><strong>{sale.cashierUsername || "—"}</strong></div>
            </section>

            {powerSections.length > 0 && <section className="pos-invoice-power-section" aria-label="Power details">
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
                      <td className="pos-receipt-item-description"><div className="pos-invoice-item-name"><strong>{item.productName}</strong><span>{item.sku || "—"}</span></div></td>
                      <td>{item.category || "—"}</td><td>{quantity}</td><td>{money(frameUnitPrice)}</td><td>{money(frameUnitPrice * quantity)}</td>
                    </tr>
                    {coatings.map((coating, coatingIndex) => <tr className="pos-receipt-coating-row" key={`coating-${coatingIndex}`}>
                      <td className="pos-receipt-item-description"><div className="pos-invoice-item-name"><strong>{coating.type || "Coating"}</strong><span>{[coating.brand && `Lens brand: ${coating.brand}`, coating.material && `Material: ${coating.material}`, coating.index && `Index: ${coating.index}`].filter(Boolean).join(" · ")}</span></div></td>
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

            {hasPrescriptionEyewear && nextTestDue && <section className="pos-invoice-bottom-details pos-invoice-eyecare-details" aria-label="Eyewear follow-up details">
              <article>
                <h2>EYECARE FOLLOW-UP</h2>
                <dl>
                  <div><dt>Next Eye-Test Date:</dt><dd>{nextTestDue}</dd></div>
                  <div className="pos-invoice-remarks"><dt>Care Instructions:</dt><dd>Please wear your glasses daily. Visit us on or before the due date for your next eye test.</dd></div>
                  {clinicalRemarks && <div className="pos-invoice-remarks"><dt>Additional Remarks:</dt><dd>{clinicalRemarks}</dd></div>}
                </dl>
              </article>
            </section>}

            <footer className="pos-invoice-footer">
              <div><strong>Thank you for shopping with NMK Opticals.</strong><span>POS-generated sales receipt · No GST charged</span></div>
              <ul>
                <li>Please retain this invoice for your records.</li>
                {hasPrescriptionEyewear && <li>Prescription details are recorded as provided at the time of sale. For clinical queries or adjustments, please visit our clinic.</li>}
              </ul>
            </footer>
          </div>
        </div>
        <div className="pos-receipt-whatsapp-status" role="status" aria-live="polite">
          {whatsAppImageState === "CHECKING" && "Checking WhatsApp invoice status…"}{whatsAppImageState === "CAPTURING" && "Preparing the exact POS invoice image for WhatsApp…"}{whatsAppImageState === "QUEUED" && "Exact POS invoice image attached. WhatsApp delivery is queued."}{whatsAppImageState === "NOT_QUEUED" && "WhatsApp invoice was not queued."}{whatsAppImageState === "FAILED" && <><span>{whatsAppImageError}</span><button type="button" className="pos-button secondary" onClick={uploadExactReceiptImage}>Retry image upload</button></>}
          {whatsAppDiagnostic && <div className="pos-receipt-whatsapp-diagnostic"><strong>WhatsApp status: {whatsAppDiagnostic.status}</strong><span>Invoice image attached: {whatsAppDiagnostic.imageAttached ? "Yes" : "No"}</span>{whatsAppDiagnostic.lastError && <span>Reason: {whatsAppDiagnostic.lastError}</span>}</div>}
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
  const [productVariantsById, setProductVariantsById] = useState({});
  const [inventoryBalancesLoading, setInventoryBalancesLoading] = useState(false);
  const [openingCostVariantId, setOpeningCostVariantId] = useState("");
  const [openingCostUnitCost, setOpeningCostUnitCost] = useState("");
  const [openingCostReason, setOpeningCostReason] = useState("Verified opening stock cost from supplier records");
  const [openingCostPassword, setOpeningCostPassword] = useState("");
  const [openingCostSaving, setOpeningCostSaving] = useState(false);
  const [reconstructingCostVariantId, setReconstructingCostVariantId] = useState(null);
  useEffect(() => {
    let cancelled = false;
    const activeProducts = products.filter((product) => product?.id != null);
    if (!activeProducts.length) {
      setProductVariantsById({});
      return () => { cancelled = true; };
    }
    Promise.all(activeProducts.map(async (product) => {
      try {
        const data = await apiRequest(`/admin/products/${product.id}/variants`);
        return [String(product.id), (Array.isArray(data) ? data : [])
          .filter((variant) => variant.active !== false)];
      } catch (error) {
        return [String(product.id), null];
      }
    })).then((entries) => {
      if (!cancelled) {
        setProductVariantsById(Object.fromEntries(entries.filter(([, variants]) => variants !== null)));
      }
    });
    return () => { cancelled = true; };
  }, [products]);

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
  const [restoreProductTarget, setRestoreProductTarget] = useState(null);
  const [productEditVariants, setProductEditVariants] = useState([]);
  const [productEditVariantsLoading, setProductEditVariantsLoading] = useState(false);
  const [productEditStockVariantId, setProductEditStockVariantId] = useState("");
  const [productEditVariantForm, setProductEditVariantForm] = useState({ size: "", color: "" });
  const [productEditStockDelta, setProductEditStockDelta] = useState("");
  const [productEditStockUnitCost, setProductEditStockUnitCost] = useState("");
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
  const [supplierBillsMoreLoading, setSupplierBillsMoreLoading] = useState(false);
  const [supplierBillsPage, setSupplierBillsPage] = useState(0);
  const [supplierBillsHasMore, setSupplierBillsHasMore] = useState(false);
  const [supplierBillsTotal, setSupplierBillsTotal] = useState(0);
  const [supplierPayablesAging, setSupplierPayablesAging] = useState(null);
  const [supplierPayablesAgingLoading, setSupplierPayablesAgingLoading] = useState(false);
  const [supplierPaymentHistoryBillId, setSupplierPaymentHistoryBillId] = useState(null);
  const [supplierPaymentHistory, setSupplierPaymentHistory] = useState([]);
  const [supplierPaymentHistoryLoading, setSupplierPaymentHistoryLoading] = useState(false);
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

  const loadSupplierBills = useCallback(async (page = 0, append = false) => {
    if (staffRole !== "ADMIN") { setSupplierBills([]); setSupplierBillsHasMore(false); return; }
    if (append) setSupplierBillsMoreLoading(true); else setSupplierBillsLoading(true);
    onError("");
    try {
      const data = await apiRequest(`/admin/procurement/supplier-bills?page=${page}&size=50`);
      let rows = Array.isArray(data?.content) ? data.content : [];
      let nextPage = Number(data?.number ?? page);
      let hasNext = Boolean(data?.hasNext);
      const pendingIds = append ? [] : [pendingSupplierPaymentRecord.current?.billId].filter(Boolean).map(Number);
      // Only walk beyond the first page when recovering a previously interrupted bill action.
      while (hasNext && pendingIds.some((id) => !rows.some((bill) => Number(bill.id) === id))) {
        nextPage += 1;
        const next = await apiRequest(`/admin/procurement/supplier-bills?page=${nextPage}&size=50`);
        const content = Array.isArray(next?.content) ? next.content : [];
        rows = [...rows, ...content];
        hasNext = Boolean(next?.hasNext);
      }
      setSupplierBills((current) => append ? [...current, ...rows.filter((bill) => !current.some((existing) => existing.id === bill.id))] : rows);
      setSupplierBillsPage(nextPage);
      setSupplierBillsHasMore(hasNext);
      setSupplierBillsTotal(Number(data?.totalElements ?? rows.length));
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
    finally { setSupplierBillsLoading(false); setSupplierBillsMoreLoading(false); }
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

  const restoreArchivedProduct = (product) => {
    if (!product?.id || archivedRestoreId != null) return;
    setRestoreProductTarget(product);
  };

  const confirmArchivedProductRestore = async () => {
    const product = restoreProductTarget;
    if (!product?.id || archivedRestoreId != null) return;
    setRestoreProductTarget(null);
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
    const balanceByVariantId = new Map(rows.map((balance) => [String(balance.variantId), balance]));
    const productVariants = productVariantsById[String(productId)];
    // Variants are catalogue records; balances are location-specific stock records.
    // Join them so zero-stock variants remain visible in the product inventory table.
    const variants = Array.isArray(productVariants)
      ? productVariants.map((variant) => {
        const balance = balanceByVariantId.get(String(variant.id));
        const onHand = Number(balance?.onHandQuantity || 0);
        const reserved = Number(balance?.reservedQuantity || 0);
        return {
          label: [variant.variantName, variant.sku].filter(Boolean).join(" · ") || "Variant " + variant.id,
          onHand,
          reserved,
          available: Number(balance?.availableQuantity ?? (onHand - reserved)),
        };
      })
      : rows.map((balance) => ({
        label: [balance.variantName, balance.sku].filter(Boolean).join(" · ") || "Variant " + balance.variantId,
        onHand: Number(balance.onHandQuantity || 0),
        reserved: Number(balance.reservedQuantity || 0),
        available: Number(balance.availableQuantity ?? (
          Number(balance.onHandQuantity || 0) - Number(balance.reservedQuantity || 0)
        )),
      }));
    return {
      onHand: rows.reduce((total, balance) => total + Number(balance.onHandQuantity || 0), 0),
      reserved: rows.reduce((total, balance) => total + Number(balance.reservedQuantity || 0), 0),
      available: rows.reduce((total, balance) => total + Number(balance.availableQuantity ?? (
        Number(balance.onHandQuantity || 0) - Number(balance.reservedQuantity || 0)
      )), 0),
      variants,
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
    setProductEditStockUnitCost("");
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
    const purchaseUnitCost = productEditStockUnitCost.trim() === "" ? null : Number(productEditStockUnitCost);
    if (quantityDelta > 0 && (!Number.isFinite(purchaseUnitCost) || purchaseUnitCost <= 0 || purchaseUnitCost > 999999999)) {
      onError("Enter the purchase cost per unit when adding stock.");
      return;
    }
    if (quantityDelta < 0 && productEditStockUnitCost.trim() !== "") {
      onError("Purchase cost is only entered when adding stock.");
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
          unitCost: purchaseUnitCost,
        }),
      });
      setProductEditStockDelta("");
      setProductEditStockUnitCost("");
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
                  <div className="pos-supplier-details-bill-totals"><span>Paid: {money(bill.paidAmount)}</span><span>Prior adjustments: {money(bill.creditedAmount)}</span><span>Outstanding: {money(bill.outstandingAmount)}</span><b>{Number(bill.outstandingAmount || 0) <= 0 ? "Finished" : Number(bill.paidAmount || 0) + Number(bill.creditedAmount || 0) > 0 ? "Non-finished" : "Pending"}</b></div>
                  {bill.supplyItems?.length > 0 && <div className="pos-supplier-details-supply"><strong>Received supply</strong>{bill.supplyItems.map((item) => <div key={item.id}><span>{item.productName || "Product"} · {item.variantName || item.sku || "—"}</span><b>Qty {item.acceptedQuantity ?? "—"}</b></div>)}</div>}
                  {bill.payments?.length ? <div className="pos-supplier-details-payments"><strong>Payments</strong>{bill.payments.map((payment) => <div key={payment.id}><span>{payment.paidAt ? new Date(payment.paidAt).toLocaleString("en-IN") : "Date unavailable"} · {payment.paymentMethod || "—"}</span><b>{money(payment.amount)}</b><small>{payment.reference || "No reference"}{payment.recordedByUsername ? ` · ${payment.recordedByUsername}` : ""}</small></div>)}</div>
                    : <small className="pos-supplier-details-no-payments">{bill.paymentHistoryUnavailable ? "Payment history could not be loaded." : "No confirmed payments recorded."}</small>}
                </article>)}
            </div>
          </section>
        </div>, document.body
      )}
      {createPortal(
              <nav className={`pos-inventory-subnav ${view === "suppliers" ? "pos-supplier-operations-subnav" : ""}`} aria-label={view === "suppliers" ? "Supplier management sections" : "Inventory sections"}>
                <div className="pos-inventory-subnav-inner">
                  {(view === "suppliers" ? [
                    { id: "supplier-management", label: "Supplier Registry", icon: Truck },
                    { id: "supplier-stock-receiving", label: "Receive Stock", icon: Package },
                    ...(staffRole === "ADMIN" ? [{ id: "supplier-accounts-payable", label: "Accounts Payable", icon: FileText }] : []),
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
    <section className={`pos-inventory-workspace ${view === "suppliers" ? "pos-supplier-operations-shell" : ""}`}>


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
          <div className="pos-inventory-card-heading"><Truck size={18} /><div><h3>Supplier Registry</h3><p>Register suppliers and search or inspect their saved contact, tax and bank details.</p></div>
            <button type="button" className="pos-button secondary compact" onClick={loadProcurement} disabled={procurementLoading}><RefreshCw size={14} /> Refresh</button>
          </div>
          <div className="pos-supplier-workspace-tabs" role="tablist" aria-label="Supplier directory sections">
            <button type="button" role="tab" aria-selected={supplierDirectoryTab === "register"} className={supplierDirectoryTab === "register" ? "active" : ""} onClick={() => { setSupplierDirectoryTab("register"); setSupplierDetailsTarget(null); }}>Add Supplier</button>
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
          <div className="pos-panel-heading"><div><h4>Supplier Accounts Payable</h4><p>Record supplier invoices and track payments and outstanding balances in one place.</p></div>
            <button type="button" className="pos-button secondary compact" onClick={() => { loadSupplierBills(); }} disabled={supplierBillsLoading || supplierPayablesAgingLoading}><RefreshCw size={14} /> Refresh bills</button>
          </div>
          <div className="pos-supplier-workspace-tabs" role="tablist" aria-label="Supplier accounts payable sections">
            <button type="button" role="tab" aria-selected={supplierPayablesTab === "add"} className={supplierPayablesTab === "add" ? "active" : ""} onClick={() => setSupplierPayablesTab("add")}>Add Bill</button>
            <button type="button" role="tab" aria-selected={supplierPayablesTab === "bills"} className={supplierPayablesTab === "bills" ? "active" : ""} onClick={() => setSupplierPayablesTab("bills")}>Supplier Bills <span>{supplierBills.length}</span></button>
          </div>
          <div className="pos-supplier-accounting-grid">
            <form className="pos-procurement-form" style={{ display: supplierPayablesTab === "add" ? undefined : "none" }} onSubmit={submitSupplierBill}>
              <h5>Add supplier bill</h5>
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
                <span>{filteredSupplierBills.length} shown · {supplierBills.length} loaded of {supplierBillsTotal} bills</span>
              </div>
              {supplierBillsLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Loading supplier bills…</span></div>
                : !supplierBills.length ? <div className="pos-empty-state"><FileText /><span>No supplier bills have been recorded.</span></div>
                  : !filteredSupplierBills.length ? <div className="pos-empty-state"><FileText /><span>No bills in this status.</span></div>
                  : filteredSupplierBills.map((bill) => <article className="pos-supplier-bill-card" key={bill.id}>
                    <div><strong>{bill.invoiceNumber}</strong><span>{bill.supplierName || "Supplier"} · {bill.billTypeLabel || String(bill.billType || "SUPPLIER BILL").replaceAll("_", " ")} · {bill.directGoodsReceiptId ? "Stock receipt " + bill.directGoodsReceiptId : "Manual supplier bill"} · {bill.invoiceDate} · {Number(bill.outstandingAmount) <= 0 ? "Finished" : Number(bill.paidAmount || 0) + Number(bill.creditedAmount || 0) > 0 ? "Partially settled" : "Pending"}</span></div>
                    <div className="pos-supplier-bill-totals"><span>Bill {money(bill.amount)}</span><span>Paid {money(bill.paidAmount)}</span><span>Prior adjustments {money(bill.creditedAmount)}</span><strong>Due {money(bill.outstandingAmount)}</strong></div>
                    <div className="pos-procurement-form-actions">
                      {bill.directGoodsReceiptId && <button type="button" className="pos-button secondary compact" onClick={() => loadSupplierBillItems(bill)}>Accepted products</button>}
                      <button type="button" className="pos-button secondary compact" onClick={() => loadSupplierPaymentHistory(bill.id)}>Payment history</button>
                      
                      {bill.billType === "LANDED_COST" && <button type="button" className="pos-button secondary compact" onClick={() => loadLandedCostAllocations(bill.id)}>View allocations</button>}
                      {Number(bill.outstandingAmount) > 0 && <>
                        
                        <button type="button" className="pos-button primary compact" onClick={() => beginSupplierPayment(bill)}>Record payment</button>
                      </>}
                    </div>
                  </article>)}
              {supplierBillsHasMore && (
                <div className="pos-pagination">
                  <span>Showing {supplierBills.length} of {supplierBillsTotal} supplier bills</span>
                  <button type="button" className="pos-button secondary compact" disabled={supplierBillsMoreLoading || supplierBillsLoading} onClick={() => loadSupplierBills(supplierBillsPage + 1, true)}>
                    {supplierBillsMoreLoading ? "Loading…" : "Load more bills"}
                  </button>
                </div>
              )}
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
              
            </div>
          </div>
          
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
          <p className="pos-report-note">Customer accounts receivable is disabled because POS sales must be fully paid. Landed-cost allocations are receipt-level records only; they do not yet update weighted-average inventory valuation or COGS. Historical supplier bill adjustments remain included in balances; new purchases should be corrected in the receipt draft before confirmation.</p>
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
              <article><span>Previous bill adjustments</span><strong>{money(directProcurementReport.creditedAmount)}</strong></article>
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

      {removeProductTarget && createPortal(<div className="pos-modal-backdrop pos-product-removal-backdrop" role="presentation" onMouseDown={(event) => {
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
      </div>, document.body)}
      {restoreProductTarget && createPortal(<div className="pos-modal-backdrop pos-product-removal-backdrop" role="presentation" onMouseDown={(event) => {
        if (event.target === event.currentTarget && archivedRestoreId == null) setRestoreProductTarget(null);
      }}>
        <section className="pos-procurement-modal pos-product-removal-modal" role="dialog" aria-modal="true" aria-labelledby="pos-restore-product-title">
          <div className="pos-modal-toolbar">
            <div><span className="pos-eyebrow">INVENTORY CONTROL</span><h2 id="pos-restore-product-title">Restore Product?</h2></div>
            <button type="button" className="pos-icon-button" onClick={() => setRestoreProductTarget(null)} aria-label="Close restore confirmation"><X /></button>
          </div>
          <div className="pos-product-removal-warning">
            <PackageCheck size={18} />
            <div><strong>{restoreProductTarget.name || restoreProductTarget.specifications?.brand || restoreProductTarget.category || "This product"}</strong>
              <p>Restore this product to the active POS and website catalogue? Archived available stock was written off. Any units reserved for existing orders remain reserved.</p>
            </div>
          </div>
          <p className="pos-retry-note">Restoring does not recreate written-off stock. Receive new stock before accepting new sales.</p>
          <div className="pos-procurement-form-actions">
            <button type="button" className="pos-button secondary" onClick={() => setRestoreProductTarget(null)}>Cancel</button>
            <button type="button" className="pos-button primary" onClick={confirmArchivedProductRestore}>Confirm Restore</button>
          </div>
        </section>
      </div>, document.body)}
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
                <label>Purchase cost per unit
                  <input type="number" step="0.01" min="0.01" max="999999999" value={productEditStockUnitCost} onChange={(event) => setProductEditStockUnitCost(event.target.value)} placeholder={Number(productEditStockDelta) > 0 ? "Required for stock additions" : "Only needed when adding stock"} disabled={productEditStockSaving || stockCountActive || Number(productEditStockDelta) <= 0} required={Number(productEditStockDelta) > 0} />
                  <small>Enter the actual buying cost for each unit. Inventory average cost and profit calculations will use this value.</small>
                </label>
              </div>
              <label>Reason
                <input value={productEditStockReason} onChange={(event) => setProductEditStockReason(event.target.value)} maxLength={500} required disabled={productEditStockSaving || stockCountActive} />
              </label>
              <label>Staff password
                <input type="password" autoComplete="current-password" value={productEditStockPassword} onChange={(event) => setProductEditStockPassword(event.target.value)} placeholder="Password required for stock changes" required disabled={productEditStockSaving || stockCountActive} />
              </label>
              <div className="pos-modal-actions">
                <button type="submit" className="pos-button primary" disabled={productEditStockSaving || stockCountActive || productEditVariantsLoading || !productEditStockVariantId || !productEditStockDelta || (Number(productEditStockDelta) > 0 && !(Number(productEditStockUnitCost) > 0)) || !productEditStockPassword.trim()}>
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

function PosCustomerDetailsModal({ phone, locationId, onClose, onSaved }) {
  const emptyEye = { sph: "", cyl: "", axis: "", add: "" };
  const createEyeReading = () => ({
    sameForBothEyes: false,
    hasCylinder: true,
    right: { ...emptyEye },
    left: { ...emptyEye },
  });
  const normalizeEyeReading = (saved = {}) => ({
    sameForBothEyes: Boolean(saved?.sameForBothEyes),
    hasCylinder: saved?.hasCylinder !== false,
    right: { ...emptyEye, ...(saved?.right || {}) },
    left: { ...emptyEye, ...(saved?.left || {}) },
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [initialProfile, setInitialProfile] = useState(null);
  const [error, setError] = useState("");
  const [profile, setProfile] = useState({
    name: "", age: "", gender: "", profession: "", address: "", additionalDescription: "",
    eyePower: { oldPower: createEyeReading(), arPower: createEyeReading(), finalPower: createEyeReading() },
  });

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const data = await apiRequest("/admin/pos/customers/profile?phone=" + encodeURIComponent(phone));
        let eyePower = { oldPower: createEyeReading(), arPower: createEyeReading(), finalPower: createEyeReading() };
        if (data.eyePowerProfile) {
          try {
            const saved = JSON.parse(data.eyePowerProfile);
            if (saved?.arPower || saved?.oldPower || saved?.finalPower) {
              eyePower = {
                oldPower: normalizeEyeReading(saved.oldPower),
                arPower: normalizeEyeReading(saved.arPower),
                finalPower: normalizeEyeReading(saved.finalPower),
              };
            } else {
              // Backward compatibility: the previous single saved profile represents
              // the customer's existing prescription, not an AR-machine reading.
              eyePower.oldPower = normalizeEyeReading(saved);
            }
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
          setEditing(true);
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
  const updateEye = (readingKey, eye, field, value) => setProfile(current => {
    const reading = current.eyePower[readingKey];
    const row = { ...reading[eye], [field]: value };
    const nextReading = { ...reading, [eye]: row };
    if (reading.sameForBothEyes && eye === "right") nextReading.left = { ...row };
    return { ...current, eyePower: { ...current.eyePower, [readingKey]: nextReading } };
  });
  const updateEyeOption = (readingKey, field, value) => setProfile(current => {
    const reading = current.eyePower[readingKey];
    const nextReading = { ...reading, [field]: value };
    if (field === "sameForBothEyes" && value) nextReading.left = { ...nextReading.right };
    if (field === "hasCylinder" && !value) {
      nextReading.right = { ...nextReading.right, cyl: "", axis: "" };
      nextReading.left = { ...nextReading.left, cyl: "", axis: "" };
    }
    return { ...current, eyePower: { ...current.eyePower, [readingKey]: nextReading } };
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
      await apiRequest("/admin/pos/customers/profile?phone=" + encodeURIComponent(phone), {
        method: "PUT",
        body: JSON.stringify({
          name: profile.name.trim(),
          age: profile.age.trim() === "" ? null : Number(profile.age.trim()),
          gender: profile.gender,
          profession: profile.profession,
          address: profile.address,
          eyePowerProfile: JSON.stringify(profile.eyePower),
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
              <p>Review and update the customer's saved information.</p>
            </div>
          </div>
          <div className="pos-customer-profile-header-actions">
            <span className="pos-customer-profile-mode is-editing">EDIT DETAILS</span>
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
            <div className="pos-customer-profile-section-heading"><span>02</span><div><h3>Saved eye-power profile</h3><p>Reusable customer reference. These readings do not change the prescription for the current sale.</p></div></div>
            <div className="pos-customer-power-readings">
              {[
                { key: "oldPower", title: "Old Power", description: "The customer's existing or previously prescribed eye power." },
                { key: "arPower", title: "AR Power", description: "Reading measured using the AR (Auto Refractometer) machine." },
                { key: "finalPower", title: "Final Power", description: "The final prescription confirmed after checking and refining the readings." },
              ].map(readingInfo => {
                const reading = profile.eyePower[readingInfo.key];
                return <section className="pos-customer-power-reading" key={readingInfo.key} aria-label={readingInfo.title}>
                  <div className="pos-customer-power-reading-heading">
                    <div><h4>{readingInfo.title}</h4><p>{readingInfo.description}</p></div>
                  </div>
                  <div className="pos-customer-profile-options">
                    <label><input type="checkbox" checked={reading.sameForBothEyes} disabled={!editing || saving} onChange={event => updateEyeOption(readingInfo.key, "sameForBothEyes", event.target.checked)} /> Same power for both eyes</label>
                    <label><input type="checkbox" checked={reading.hasCylinder} disabled={!editing || saving} onChange={event => updateEyeOption(readingInfo.key, "hasCylinder", event.target.checked)} /> Include CYL and Axis</label>
                  </div>
                  <div className="pos-customer-eye-grid">
                    {["right", "left"].map(eye => <fieldset key={eye}>
                      <legend>{eye === "right" ? "RIGHT EYE" : "LEFT EYE"}</legend>
                      <label>SPH<select value={reading[eye].sph} disabled={!editing || saving || (eye === "left" && reading.sameForBothEyes)} onChange={event => updateEye(readingInfo.key, eye, "sph", event.target.value)}><option value="">Select SPH</option>{POS_POWER_OPTIONS.map(value => <option key={value}>{value}</option>)}</select></label>
                      {reading.hasCylinder && <>
                        <label>CYL<select value={reading[eye].cyl} disabled={!editing || saving || (eye === "left" && reading.sameForBothEyes)} onChange={event => updateEye(readingInfo.key, eye, "cyl", event.target.value)}><option value="">No CYL</option>{POS_CYL_OPTIONS.map(value => <option key={value}>{value}</option>)}</select></label>
                        <label>Axis (0–180)<input type="number" min="0" max="180" step="1" value={reading[eye].axis} disabled={!editing || saving || (eye === "left" && reading.sameForBothEyes)} onChange={event => updateEye(readingInfo.key, eye, "axis", event.target.value)} /></label>
                      </>}
                      <label>ADD<select value={reading[eye].add} disabled={!editing || saving || (eye === "left" && reading.sameForBothEyes)} onChange={event => updateEye(readingInfo.key, eye, "add", event.target.value)}><option value="">Select ADD</option>{POS_ADD_OPTIONS.map(value => <option key={value}>{value}</option>)}</select></label>
                    </fieldset>)}
                  </div>
                </section>;
              })}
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
              <button type="button" className="pos-customer-profile-secondary" onClick={onClose}>Cancel</button>
            </>}
          </footer>
        </form>}
      </section>
    </div>,
    document.body
  );
}


function PosChangePasswordControl() {
  const [open, setOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const reset = () => { setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); setError(""); };
  const submit = async (event) => {
    event.preventDefault();
    setError(""); setSuccess("");
    if (newPassword.length < 8 || new TextEncoder().encode(newPassword).length > 72) {
      setError("New password must contain at least 8 characters and no more than 72 UTF-8 bytes."); return;
    }
    if (newPassword !== confirmPassword) { setError("New password and confirmation do not match."); return; }
    if (newPassword === currentPassword) { setError("Choose a password different from your current password."); return; }
    setSaving(true);
    try {
      const response = await fetch(`${API_BASE_URL}/admin/auth/change-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionStorage.getItem("adminToken") || ""}` },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Unable to change password.");
      reset(); setSuccess("Password updated successfully.");
    } catch (err) { setError(err.message || "Unable to change password. Please try again."); }
    finally { setSaving(false); }
  };
  return (
    <div className="pos-change-password-control">
      <button type="button" className="pos-profile-settings-button" aria-label="Account settings" title="Change password" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setOpen(value => !value); reset(); setSuccess(""); }}><Settings size={16} /></button>
      {open && createPortal(
        <div className="pos-password-dialog-backdrop" role="presentation" onMouseDown={event => {
          if (event.target === event.currentTarget && !saving) { reset(); setOpen(false); setSuccess(""); }
        }}>
          <form onSubmit={submit} className="pos-password-dialog" role="dialog" aria-modal="true" aria-labelledby="pos-password-dialog-title">
            <div className="pos-password-dialog-heading">
              <span className="pos-password-dialog-icon"><LockKeyhole size={19} /></span>
              <div><h2 id="pos-password-dialog-title">Change your password</h2><p>Keep your staff account secure with a strong, private password.</p></div>
              <button type="button" className="pos-password-close" aria-label="Close password dialog" onClick={() => { reset(); setOpen(false); setSuccess(""); }} disabled={saving}><X size={18} /></button>
            </div>
            <div className="pos-password-fields">
              <label>Current password<input type="password" autoComplete="current-password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} placeholder="Enter current password" required /></label>
              <label>New password<input type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={event => setNewPassword(event.target.value)} placeholder="Create a new password" required /><small>Minimum 8 characters.</small></label>
              <label>Confirm new password<input type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} placeholder="Re-enter new password" required /></label>
            </div>
            {error && <p className="pos-password-feedback error" role="alert">{error}</p>}
            {success && <p className="pos-password-feedback success" role="status">{success}</p>}
            <div className="pos-password-dialog-actions">
              <button type="button" className="pos-password-cancel" onClick={() => { reset(); setOpen(false); setSuccess(""); }} disabled={saving}>Cancel</button>
              <button type="submit" className="pos-password-submit" disabled={saving}>{saving ? "Updating…" : "Update password"}</button>
            </div>
          </form>
        </div>, document.body
      )}
    </div>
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
  const [cashRegisterExpanded, setCashRegisterExpanded] = useState(false);
  const [productBrowserOpen, setProductBrowserOpen] = useState(false);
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
  const [whatsAppInvoiceOptIn, setWhatsAppInvoiceOptIn] = useState(null);
  const [powerItem, setPowerItem] = useState(null);
  const [customerHistoryOpen, setCustomerHistoryOpen] = useState(false);
  const [customerDetailsOpen, setCustomerDetailsOpen] = useState(false);
  const [eyeTestAppointmentOpen, setEyeTestAppointmentOpen] = useState(false);
  const [customerHistoryData, setCustomerHistoryData] = useState(null);
  const [customerHistoryLoading, setCustomerHistoryLoading] = useState(false);
  const [customerHistoryError, setCustomerHistoryError] = useState("");
  const [customerHistoryPhone, setCustomerHistoryPhone] = useState("");
  const [customerHistoryAvailable, setCustomerHistoryAvailable] = useState(false);
  const [customerHistoryLookupStatus, setCustomerHistoryLookupStatus] = useState("");
  const [customerHistoryLookupLoading, setCustomerHistoryLookupLoading] = useState(false);
  const customerHistoryLookupRef = useRef(0);
  const [discountPercent, setDiscountPercent] = useState(0);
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
    const start = new Date(today);
    start.setDate(today.getDate() - 14);
    return `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`;
  });
  const [reportTo, setReportTo] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  });
  const [salesReport, setSalesReport] = useState(null);
  const [customerSummary, setCustomerSummary] = useState(null);
  const [reportsSubsection, setReportsSubsection] = useState("overview");
  const [activeReportTable, setActiveReportTable] = useState("salesPayments");
  const [topProductsSort, setTopProductsSort] = useState({ key: "quantitySold", direction: "desc" });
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
  const [receiptCaptureOnly, setReceiptCaptureOnly] = useState(false);
  const [selectedHistorySale, setSelectedHistorySale] = useState(null);
  const [paymentSale, setPaymentSale] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentTendered, setPaymentTendered] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentIdempotencyKey, setPaymentIdempotencyKey] = useState("");

  const [whatsAppResendLoading, setWhatsAppResendLoading] = useState(false);
  const [whatsAppResendConfirmOpen, setWhatsAppResendConfirmOpen] = useState(false);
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
    setCustomerSummary(null);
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
    setCustomerSummary(null);
    setReportLoading(true);
    setError("");
    try {
      const [data, costingData, customerData] = await Promise.all([
        apiRequest(`/admin/pos/reports/sales?locationId=${encodeURIComponent(requestedLocationId)}&from=${encodeURIComponent(requestedFrom)}&to=${encodeURIComponent(requestedTo)}`),
        apiRequest(`/admin/pos/reports/costing?locationId=${encodeURIComponent(requestedLocationId)}&from=${encodeURIComponent(requestedFrom)}&to=${encodeURIComponent(requestedTo)}`),
        apiRequest(`/admin/pos/reports/customers?locationId=${encodeURIComponent(requestedLocationId)}&from=${encodeURIComponent(requestedFrom)}&to=${encodeURIComponent(requestedTo)}`).catch(() => null),
      ]);
      if (requestId === salesReportRequestRef.current) {
        setSalesReport(data);
        setCostingReport(costingData);
        setCustomerSummary(customerData);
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
  useEffect(() => { if (activeTab === "reports" && reportsSubsection === "overview") loadInventoryReport(); }, [activeTab, reportsSubsection, loadInventoryReport]);
  useEffect(() => { if (activeTab === "inventory-report") loadInventoryReport(); }, [activeTab, loadInventoryReport]);
  useEffect(() => {
    if (activeTab === "shift-history") {
      loadShiftHistory();
      loadDailyCashReconciliation();
    }
  }, [activeTab, loadShiftHistory, loadDailyCashReconciliation]);

  const categories = useMemo(() => {
    const preferredOrder = [
      "Eyeglasses",
      "Sunglasses",
      "Power Sunglasses",
      "Computer Glasses",
      "Contact Lenses",
      "Optical Lenses",
      "Accessories",
    ];
    const availableCategories = new Set(
      catalog.map((product) => String(product.category || "").trim()).filter(Boolean)
    );
    return ["All", ...preferredOrder.filter((name) => availableCategories.has(name))];
  }, [catalog]);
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
    setWhatsAppInvoiceOptIn(null);
    setPowerItem(null);
    setCustomerHistoryOpen(false);
    setCustomerHistoryData(null);
    setCustomerHistoryError("");
    setDiscountPercent(0);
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
        const category = String(item.category || "").trim().toLowerCase();
        if (category === "contact lens" || category === "contact lenses") return item.prescription?.mode !== "contact";
        if (isPosPowerCategory(category)) return !item.prescriptionType || (item.prescriptionType !== "Frame Only" && !item.prescription);
        return false;
      });
      if (missingPower) { setPowerItem(missingPower); setError("Add the required power details before completing checkout."); return; }
      if (locationStockCountLocked) { setError("A physical stock count is in progress at this location. Sales are temporarily frozen."); return; }
      if (!shift?.id || shift.status !== "OPEN") { setError("Open your cashier shift before completing a sale."); return; }
      if (!cart.length) { setError("Add at least one item before checkout."); return; }
      if (discountValue > subtotal) { setError("Discount cannot exceed the subtotal."); return; }
      if (!customerName.trim()) { setError("Enter the customer name before completing the sale."); return; }
      if (!/^[6-9][0-9]{9}$/.test(customerPhone.replace(/[^0-9]/g, ""))) { setError("Enter a valid 10-digit Indian mobile number before completing the sale."); return; }
      if (whatsAppInvoiceOptIn !== true && whatsAppInvoiceOptIn !== false) { setError("Select Yes or No for WhatsApp invoice consent before completing the sale."); return; }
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
      if (typeof whatsAppInvoiceOptIn === "boolean" && sale?.id) {
        try {
          // Persist both explicit choices; only YES authorizes invoice delivery.
          const consentPhone = sale.customerPhone || body.customerPhone;
          if (!consentPhone) throw new Error("The completed sale has no customer mobile number.");
          await apiRequest("/admin/pos/customers/whatsapp-consent", {
            method: "PUT",
            body: JSON.stringify({ phone: consentPhone, optedIn: whatsAppInvoiceOptIn, source: "IN_STORE", saleId: sale.id }),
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
      // Customer identity/profile and transaction history are separate lookups.
      // A saved customer can exist even when they have never made a POS/online sale.
      const results = await Promise.allSettled([
        apiRequest("/admin/pos/customers/history?phone=" + query + "&page=0&size=1"),
        apiRequest("/admin/pos/customers/online-history?phone=" + query + "&page=0&size=1"),
        apiRequest("/admin/pos/eye-test-appointments?phone=" + query),
        apiRequest("/admin/pos/customers/profile?phone=" + query),
      ]);
      if (requestId !== customerHistoryLookupRef.current) return;

      const appointmentRows = results[2].status === "fulfilled" && Array.isArray(results[2].value)
        ? results[2].value : [];
      const hasPurchaseHistory = results.slice(0, 2).some((result) => result.status === "fulfilled" &&
        (Number(result.value?.totalElements || 0) > 0 || (result.value?.content || []).length > 0));
      const hasAppointmentHistory = appointmentRows.length > 0;
      const hasHistory = hasPurchaseHistory || hasAppointmentHistory;
      const hasLookupFailure = results.slice(0, 3).some((result) => result.status === "rejected");

      const profile = results[3].status === "fulfilled" ? results[3].value : null;
      const profileName = String(profile?.name || profile?.customerName || "").trim();
      const historyRecords = [
        ...results.slice(0, 2).filter((result) => result.status === "fulfilled")
          .flatMap((result) => result.value?.content || []),
        ...appointmentRows,
      ];
      const historyName = historyRecords
        .map((record) => String(record?.customerName || record?.customer_name || record?.name || "").trim())
        .find(Boolean);

      // Prefer the saved customer profile; use history only as a fallback.
      const matchedName = profileName || historyName;
      if (matchedName) setCustomerName(matchedName);

      if (hasHistory) {
        setCustomerHistoryAvailable(true);
        setCustomerHistoryLookupStatus("found");
      } else if (hasLookupFailure) {
        setCustomerHistoryLookupStatus("error");
      } else {
        // Keep this status independent of whether a customer profile was found.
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
    const [posResult, onlineResult, appointmentResult] = await Promise.allSettled([
      apiRequest("/admin/pos/customers/history?phone=" + query + "&page=0&size=50"),
      apiRequest("/admin/pos/customers/online-history?phone=" + query + "&page=0&size=50"),
      apiRequest("/admin/pos/eye-test-appointments?phone=" + query),
    ]);
    const posSales = posResult.status === "fulfilled" ? posResult.value : { content: [] };
    const onlineOrders = onlineResult.status === "fulfilled" ? onlineResult.value : { content: [] };
    const appointments = appointmentResult.status === "fulfilled" && Array.isArray(appointmentResult.value) ? appointmentResult.value : [];
    setCustomerHistoryData({ posSales, onlineOrders, appointments });
    const errors = [];
    if (posResult.status === "rejected") errors.push("POS history could not be loaded: " + (posResult.reason?.message || "request failed"));
    if (onlineResult.status === "rejected") errors.push("Online order history could not be loaded: " + (onlineResult.reason?.message || "request failed"));
    if (appointmentResult.status === "rejected") errors.push("Eye-test history could not be loaded: " + (appointmentResult.reason?.message || "request failed"));
    setCustomerHistoryError(errors.join(" · "));
    const latestName = [...(posSales.content || []), ...(onlineOrders.content || []), ...appointments].find((r) => r.customerName || r.customer_name || r.name)?.customerName || appointments.find((r) => r.customer_name || r.name)?.customer_name;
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

  const openRecordPayment = (sale) => {
    setPaymentSale(sale);
    setPaymentAmount(Number(sale.balanceDue || 0).toFixed(2));
    setPaymentTendered(Number(sale.balanceDue || 0).toFixed(2));
    setPaymentMethod("CASH");
    setPaymentReference("");
    setPaymentIdempotencyKey(newIdempotencyKey());
  };

  const submitRecordPayment = async () => {
    if (!paymentSale?.id || paymentSaving) return;
    const value = Number(paymentAmount);
    const due = Number(paymentSale.balanceDue || 0);
    if (!Number.isFinite(value) || value <= 0 || value > due) {
      setError("Enter an amount greater than zero and no more than the pending balance.");
      return;
    }
    const tendered = paymentMethod === "CASH" ? Number(paymentTendered || value) : value;
    if (paymentMethod === "CASH" && (!Number.isFinite(tendered) || tendered < value)) {
      setError("Cash received cannot be less than the payment amount.");
      return;
    }
    if (paymentMethod === "CASH" && (!shift?.id || shift.status !== "OPEN")) {
      setError("Open your POS shift before recording a cash payment.");
      return;
    }
    setPaymentSaving(true);
    try {
      const result = await apiRequest("/admin/pos/sales/" + paymentSale.id + "/payments", {
        method: "POST",
        body: JSON.stringify({
          amount: value.toFixed(2), paymentMethod,
          tenderedAmount: tendered.toFixed(2),
          transactionReference: paymentReference.trim() || null,
          shiftId: shift?.id || null, idempotencyKey: paymentIdempotencyKey || newIdempotencyKey(),
        }),
      });
      setPaymentSale(null);
      setPaymentIdempotencyKey("");
      setNotice("Payment recorded. Remaining balance: " + money(result.balanceDue) + ".");
      await loadHistory(historyPage);
      if (selectedHistorySale?.id === paymentSale.id) {
        const updated = await apiRequest("/admin/pos/sales/" + paymentSale.id);
        setSelectedHistorySale(updated);
      }
      await loadCurrentShift();
    } catch (err) { setError(err.message || "Unable to record payment."); }
    finally { setPaymentSaving(false); }
  };

  const resendHistoryInvoiceToWhatsApp = async () => {
    if (!selectedHistorySale?.id || whatsAppResendLoading) return;
    setWhatsAppResendConfirmOpen(true);
  };

  const confirmResendHistoryInvoiceToWhatsApp = async () => {
    if (!selectedHistorySale?.id || whatsAppResendLoading) return;
    setWhatsAppResendConfirmOpen(false);
    setWhatsAppResendLoading(true);
    try {
      const saleId = selectedHistorySale.id;
      const current = await apiRequest("/admin/pos/sales/" + saleId + "/whatsapp-status");
      const status = String(current?.status || "NOT_QUEUED").toUpperCase();
      if (status === "SENDING" || (status === "PENDING" && current?.imageAttached === true)) {
        setNotice("This invoice is already queued or being sent on WhatsApp.");
        return;
      }
      if (status === "AWAITING_IMAGE" || status === "PENDING") {
        setReceiptCaptureOnly(true);
        setReceipt(selectedHistorySale);
        setSelectedHistorySale(null);
        return;
      }
      if (status === "NOT_QUEUED") {
        // An explicit resend is authorized for this one invoice. The backend
        // validates the sale/location and creates its missing outbox row using
        // the phone number stored on that sale; no customer-wide opt-in is read.
        const prepared = await apiRequest("/admin/pos/sales/" + saleId + "/whatsapp-retry", {
          method: "POST",
          body: JSON.stringify({ customerRequestedThisInvoice: true })
        });
        if (String(prepared?.status || "").toUpperCase() !== "AWAITING_IMAGE") {
          throw new Error("The invoice could not be prepared for WhatsApp resend.");
        }
        setReceiptCaptureOnly(true);
        setReceipt(selectedHistorySale);
        setSelectedHistorySale(null);
        return;
      }
      const result = await apiRequest("/admin/pos/sales/" + saleId + "/whatsapp-retry", {
        method: "POST",
        body: JSON.stringify({ customerRequestedThisInvoice: true })
      });
      if (String(result?.status || "").toUpperCase() === "AWAITING_IMAGE") {
        setReceiptCaptureOnly(true);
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
      setReceiptCaptureOnly(false);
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
          <PosChangePasswordControl />
          <button type="button" className="pos-logout-button" onClick={() => setLogoutConfirmOpen(true)}><LogOut size={15} /><span>Logout</span></button>
        </div>
      </div>
        <nav className="pos-primary-nav" aria-label="POS main navigation">
          <button type="button" className={`pos-primary-link ${activeTab === "checkout" ? "active" : ""}`} aria-current={activeTab === "checkout" ? "page" : undefined} onClick={() => setActiveTab("checkout")}><ShoppingCart size={15} /><span>New sale</span></button>
          <button type="button" className={`pos-primary-link ${activeTab === "prescription-orders" ? "active" : ""}`} aria-current={activeTab === "prescription-orders" ? "page" : undefined} onClick={() => setActiveTab("prescription-orders")}><PackageCheck size={15} /><span>Prescription orders</span></button>
          <button type="button" className={`pos-primary-link ${activeTab === "customers" ? "active" : ""}`} aria-current={activeTab === "customers" ? "page" : undefined} onClick={() => setActiveTab("customers")}><UserRound size={15} /><span>Customer details</span></button>
          {canManageInventory && <button type="button" className={`pos-primary-link ${activeTab === "inventory" ? "active" : ""}`} aria-current={activeTab === "inventory" ? "page" : undefined} onClick={() => setActiveTab("inventory")}><Package size={15} /><span>Inventory</span></button>}
          {canManageInventory && <button type="button" className={`pos-primary-link ${activeTab === "supplier-management" ? "active" : ""}`} aria-current={activeTab === "supplier-management" ? "page" : undefined} onClick={() => setActiveTab("supplier-management")}><Truck size={15} /><span>Supplier Operations</span></button>}
          {canViewHistory && <button type="button" className={`pos-primary-link ${activeTab === "history" ? "active" : ""}`} aria-current={activeTab === "history" ? "page" : undefined} onClick={() => setActiveTab("history")}><History size={15} /><span>Sales history</span></button>}
          {canViewHistory && <button type="button" className={`pos-primary-link ${activeTab === "reports" || activeTab === "inventory-report" ? "active" : ""}`} aria-current={activeTab === "reports" || activeTab === "inventory-report" ? "page" : undefined} onClick={() => setActiveTab("reports")}><BarChart3 size={15} /><span>Reports</span></button>}
          {canViewHistory && <button type="button" className={`pos-primary-link ${activeTab === "shift-history" ? "active" : ""}`} aria-current={activeTab === "shift-history" ? "page" : undefined} onClick={() => setActiveTab("shift-history")}><Clock3 size={15} /><span>Shift history</span></button>}
          {canViewHistory && <button type="button" className={`pos-primary-link ${activeTab === "payment-review" ? "active" : ""}`} aria-current={activeTab === "payment-review" ? "page" : undefined} onClick={() => setActiveTab("payment-review")}><AlertCircle size={15} /><span>Payment exceptions</span></button>}
          {canViewHistory && <button type="button" className={`pos-primary-link ${activeTab === "stale-payment-review" ? "active" : ""}`} aria-current={activeTab === "stale-payment-review" ? "page" : undefined} onClick={() => setActiveTab("stale-payment-review")}><Clock3 size={15} /><span>Payment review</span></button>}
        </nav>
        {activeTab === "reports" && (
        <nav className="pos-reports-subnav" aria-label="Reports sections">
          {[
            ["reports", "Reports"],
            ["overview", "Overview"],
            ["sales-analytics", "Sales Analytics"],
            ["customer-analytics", "Customer Analytics"],
            ["inventory-analytics", "Inventory Analytics"],
            ["wastage-control", "Wastage Control"],
            ["financial-reports", "Financial Reports"],
          ].map(([key, label], index) => (
            <Fragment key={key}>
              {index === 1 && <span className="pos-reports-subnav-divider" aria-hidden="true" />}
              <button type="button" className={reportsSubsection === key ? "active" : ""}
                aria-current={reportsSubsection === key ? "page" : undefined}
                onClick={() => setReportsSubsection(key)}>
                {key === "reports" ? <FileText size={15}/> : key === "overview" ? <BarChart3 size={15}/> : key === "sales-analytics" ? <TrendingUp size={15}/> : key === "customer-analytics" ? <UserRound size={15}/> : key === "inventory-analytics" ? <Package size={15}/> : key === "wastage-control" ? <AlertTriangle size={15}/> : <Wallet size={15}/>}
                <span>{label}</span>
              </button>
            </Fragment>
          ))}
        </nav>
        )}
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

        {openShiftConfirmOpen && createPortal((
          <div className="pos-modal-backdrop pos-open-shift-confirm-backdrop" role="presentation">
            <section className="pos-procurement-modal pos-open-shift-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="pos-open-shift-confirm-title">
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
        ), document.body)}

        {activeTab === "customers" && <PosCustomerTerminal initialCustomerPhone={customerDetailsLookupPhone} locationId={locationId} onInitialCustomerPhoneHandled={() => setCustomerDetailsLookupPhone("")} />}



        {activeTab === "checkout" ? (
          <div className="pos-workspace">
            {productBrowserOpen && createPortal(<div className="pos-product-browser-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setProductBrowserOpen(false); }}>
            <section className="pos-catalog-panel pos-product-browser-modal" role="dialog" aria-modal="true" aria-label="Browse products">
              <div className="pos-panel-heading">
                <div className="pos-product-browser-title"><span className="pos-eyebrow">CURRENT STORE CATALOGUE</span><h2>Choose products</h2><span className="pos-catalog-count">{filteredProducts.length} {filteredProducts.length === 1 ? "product" : "products"} found</span><p>Search the catalogue, select a variant, and add it to the current bill.</p></div>
                <div className="pos-catalog-heading-actions">
                  <button type="button" className="pos-icon-button" onClick={loadCatalog} disabled={catalogLoading} aria-label="Refresh catalogue"><RefreshCw size={17} className={catalogLoading ? "pos-spin" : ""} /></button>
                  <button type="button" className="pos-icon-button" onClick={() => setProductBrowserOpen(false)} aria-label="Close product catalogue"><X size={17} /></button>
                </div>
              </div>
              <div className="pos-search-wrap pos-catalog-search"><Search size={18} /><input ref={searchRef} value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(event) => {
                  if (event.key !== "Enter" || !search.trim()) return;
                  const term = search.trim().toLowerCase();
                  const match = catalog.flatMap((product) => (product.variants || []).map((variant) => ({ product, variant })))
                    .find(({ variant }) => [variant.barcode, variant.sku].some((value) => value && String(value).toLowerCase() === term));
                  if (match && match.variant.availableQuantity > 0) {
                    addToCart(match.product, match.variant);
                    setSearch("");
                  }
                }} placeholder="Search by product name, brand, SKU or scan barcode…" aria-label="Search products or scan barcode" /><ScanLine size={17} className="pos-search-hint" /></div>
              <div className="pos-catalog-filter-row"><span className="pos-catalog-filter-label">Categories</span><div className="pos-category-list">
                {categories.map((item) => <button key={item} type="button" className={category === item ? "selected" : ""} onClick={() => setCategory(item)}>{item === "All" ? "All products" : item}</button>)}
              </div></div>
              <div className="pos-stock-policy">
                <span><Package size={14} /> Adding items to the bill does not change stock. Stock is reserved at checkout and deducted when the invoice is generated.</span>
                <small>GST not charged</small>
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
                          <span className="pos-product-category">{product.category || "Product"} <span aria-hidden="true">·</span> {product.gender || "Unisex"}</span>
                          <span className={`pos-product-stock ${variant?.availableQuantity > 0 ? "in-stock" : "out-stock"}`}>{variant?.availableQuantity > 0 ? `In stock · ${variant.availableQuantity}` : "Out of stock"}</span>
                        </div>
                        <div className="pos-product-title-row">
                          <h3>{product.name}</h3>
                          <button type="button" className="pos-button secondary compact" onClick={() => setProductDetailsTarget(product)} aria-label={`View details for ${product.name}`}>View details</button>
                        </div>
                        <label className="pos-variant-label">Select variant
                          <select value={variant?.variantId || ""} onChange={(e) => setSelectedVariants((current) => ({ ...current, [product.productId]: Number(e.target.value) }))}>
                            {variants.map((v) => <option key={v.variantId} value={v.variantId}>{v.variantName || v.sku}</option>)}
                          </select>
                          {variant?.sku && <small className="pos-product-sku">SKU: {variant.sku}</small>}
                        </label>
                        {variant && <div className="pos-product-bottom"><strong>{money(variant.sellingPrice)}</strong><button type="button" className="pos-add-button" disabled={retryPending || variant.availableQuantity <= cartQty} onClick={() => addToCart(product, variant)}><Plus size={15} /> {cartQty ? `Added · ${cartQty}` : "Add to bill"}</button></div>}
                      </div>
                    </article>;
                  })}
                </div>}
            </section>
            </div>, document.body)}

            <aside className={`pos-cart-panel${billExpanded ? " is-expanded" : ""}${cashRegisterExpanded ? " has-expanded-register" : ""}`} aria-label="Current bill">
              <div className="pos-panel-heading pos-current-bill-toolbar">
                <div className="pos-current-bill-title-group">
                  <h2>Current bill <span className="pos-count">{cart.reduce((sum, item) => sum + item.quantity, 0)}</span></h2>
                  <button type="button" className="pos-cash-register-trigger" aria-expanded={cashRegisterExpanded} onClick={() => setCashRegisterExpanded((value) => !value)} aria-controls="pos-cash-register-panel">
                    <Store size={15} />
                    <span>Cash Register · {registers.find((item) => String(item.id) === String(registerId))?.registerCode || "—"}</span>
                    <span className={`pos-cash-register-status ${shift?.status === "OPEN" ? "open" : "closed"}`}>{shiftLoading ? "CHECKING" : shift?.status === "OPEN" ? "OPEN" : "CLOSED"}</span>
                    <strong>{shift?.status === "OPEN" ? money(shift.expectedCash) : "—"}</strong>
                    <ChevronRight size={15} className={cashRegisterExpanded ? "is-open" : ""} />
                  </button>
                </div>
                <div className="pos-bill-heading-actions">
                  <button type="button" className="pos-button secondary compact" onClick={() => setCustomerDetailsOpen(true)} disabled={retryPending || customerPhone.replace(/[^0-9]/g, "").length !== 10}>Customer Details</button>
                  <button type="button" className="pos-button secondary compact pos-eye-test-heading-action" onClick={() => setEyeTestAppointmentOpen(true)} disabled={retryPending || !locationId}>Eye Test</button>
                <button type="button" className="pos-text-button pos-clear-all-button" onClick={() => { setCart([]); setDiscountPercent(0); setWalletCreditPercent(0); setUseWalletBalance(false); pendingKey.current = null; setPendingPayload(null); setRetryPending(false); }} disabled={cart.length === 0 || retryPending}>Clear all</button>
                </div>
              </div>
              {cashRegisterExpanded && (
                <section className="pos-shift-panel pos-cash-register-expanded" id="pos-cash-register-panel" aria-label="Cash Register Management">
                  <div className="pos-cash-register-panel-heading">
                    <div><span className="pos-eyebrow">CASH REGISTER</span><h3>{shift?.status === "OPEN" ? "Shift is open" : shift?.status === "CLOSED" ? "Shift closed" : "Open a cashier shift"}</h3>
                      <p>{shift?.status === "OPEN" ? `Opened by ${shift.openedByUsername} · ${new Date(shift.openedAt).toLocaleString("en-IN")}` : "A shift is required before the terminal can complete sales."}</p></div>
                    <button type="button" className="pos-button secondary compact" onClick={() => setCashRegisterExpanded(false)}><Minimize2 size={14} /> Hide</button>
                  </div>
                  <div className="pos-shift-controls">
                    <label>Register
                      <select value={registerId} onChange={(event) => { setRegisterId(event.target.value); setShift(null); }} disabled={shiftLoading || shiftSaving || retryPending}>
                        {registers.length ? registers.map((register) => <option key={register.id} value={register.id}>{register.registerCode}</option>) : <option value="">No register configured — create one in Location Management</option>}
                      </select>
                    </label>
                    {pendingClosePayload ? (
                      <div className="pos-pending-operation"><strong>Shift closure needs confirmation</strong><p>Saved cash count: {money(pendingClosePayload.closingCashCount)}. Retry sends the exact same close request.</p>
                        <button type="button" className="pos-button primary" onClick={closeShift} disabled={shiftSaving || shiftLoading}>{shiftSaving ? "Confirming…" : "Retry shift close"}</button></div>
                    ) : (!shift?.id || shift.status === "CLOSED") ? (
                      <>
                        <label>Opening cash float (₹)<input type="number" min="0" step="0.01" value={openingFloat} onChange={(event) => setOpeningFloat(event.target.value)} disabled={shiftSaving || shiftLoading || !registerId || !!openShiftPayload.current} required placeholder="Enter cash physically in the drawer" /></label>
                        <small className="pos-retry-note">Count the notes and coins in the drawer before opening. Enter 0 only when there is no opening cash.</small>
                        <button type="button" className="pos-button primary" onClick={requestOpenShift} disabled={shiftSaving || shiftLoading || !registerId}>{shiftSaving ? "Opening…" : openShiftPayload.current ? "Confirm / retry shift opening" : "Review opening cash"}</button>
                      </>
                    ) : (
                      <>
                        <div className="pos-shift-expected"><span>Expected drawer cash</span><strong>{money(shift.expectedCash)}</strong></div>
                        <label>Cash counted (₹)<input type="number" min="0" step="0.01" value={closingCashCount} onChange={(event) => setClosingCashCount(event.target.value)} disabled={shiftSaving || shift.status !== "OPEN" || retryPending} /></label>
                        <label>Variance reason (required if different)<input value={closingReason} onChange={(event) => setClosingReason(event.target.value)} maxLength={500} placeholder="Explain any cash difference" disabled={shiftSaving || shift.status !== "OPEN" || retryPending} /></label>
                        <button type="button" className="pos-button secondary" onClick={closeShift} disabled={shiftSaving || shift.status !== "OPEN" || retryPending}>{shiftSaving ? "Saving…" : "Close shift"}</button>
                      </>
                    )}
                  </div>
                  {shift?.status === "OPEN" && <div className="pos-cash-movement-controls">
                    <label>Cash drawer action<select value={cashMovementType} onChange={(event) => setCashMovementType(event.target.value)} disabled={shiftSaving}><option value="CASH_IN">Cash in</option><option value="CASH_OUT">Cash out</option></select></label>
                    <label>Amount (₹)<input type="number" min="0.01" step="0.01" value={cashMovementAmount} onChange={(event) => setCashMovementAmount(event.target.value)} disabled={shiftSaving} /></label>
                    <label>Reason<input value={cashMovementReason} onChange={(event) => setCashMovementReason(event.target.value)} maxLength={500} placeholder="Petty cash / bank drop / change float" disabled={shiftSaving} /></label>
                    <button type="button" className="pos-button secondary" onClick={addCashMovement} disabled={shiftSaving}>{cashMovementType === "CASH_IN" ? "Record cash in" : "Record cash out"}</button>
                  </div>}
                  {!registers.length && <p className="pos-shift-closed-note">No register is configured for this location. Ask an administrator to add one in Location Management.</p>}
                  {shift?.status === "CLOSED" && <p className="pos-shift-closed-note">This shift is closed. Open a new shift to continue selling. Final variance: {money(shift.cashVariance)}{shift.closingReason ? ` · ${shift.closingReason}` : ""}</p>}
                </section>
              )}

              <div className="pos-bill-left-section">
              <div className="pos-bill-status">
                <span><ShoppingCart size={14} /> Current sale <strong>{cart.length ? "Items added" : "Draft bill"}</strong></span>
                <small>{cart.length ? "Review items and collect payment" : "Add products to start this bill"}</small>
                <button type="button" className="pos-button secondary compact pos-add-product-to-bill" onClick={() => { setProductBrowserOpen(true); loadCatalog(); }} disabled={retryPending || !locationId}><Plus size={14} /> Add Product</button>
              </div>

              {cart.length === 0 ? <div className="pos-cart-empty"><ShoppingCart size={34} /><strong>Your bill is empty</strong><span>Select a product and variant to add it here.</span><button type="button" className="pos-button primary" onClick={() => { setProductBrowserOpen(true); loadCatalog(); }} disabled={!locationId || catalogLoading}><Plus size={16} /> Browse Products</button></div> :
                <div className="pos-cart-items">{cart.map((item) => <div className="pos-cart-item" key={item.variantId}>
                  <div className="pos-cart-item-main"><div><strong>{item.productName}</strong><span>{item.variantName || item.sku}</span><small>{item.sku}</small></div><div className="pos-cart-item-actions">{isPosPowerProduct(item) && <button type="button" className="pos-text-button pos-power-action-button" onClick={() => setPowerItem(item)} disabled={retryPending}>{item.prescription || item.prescriptionType === "Frame Only" ? "Edit power" : "Add power details"}</button>}<button type="button" className="pos-remove-button" onClick={() => removeFromCart(item.variantId)} disabled={retryPending} aria-label={`Remove ${item.productName}`}><Trash2 size={16} /></button></div></div>
                  <div className="pos-cart-item-bottom"><div className="pos-quantity-control"><button type="button" onClick={() => changeQuantity(item.variantId, -1)} disabled={retryPending || item.quantity <= 1 || item.lensKind === "contact"} aria-label="Decrease quantity"><Minus size={14} /></button><span>{item.quantity}</span><button type="button" onClick={() => changeQuantity(item.variantId, 1)} disabled={retryPending || item.quantity >= item.availableQuantity || item.lensKind === "contact"} aria-label="Increase quantity"><Plus size={14} /></button></div><strong>{money(item.unitPrice * item.quantity)}</strong></div>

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
                </div>
                {customerHistoryLookupStatus && <div className={`pos-customer-history-feedback${customerHistoryLookupStatus === "error" ? " error" : ""}`}>
                  {customerHistoryLookupStatus === "not-found" ? "No history found" : customerHistoryLookupStatus === "error" ? "Unable to check · Retry" : ""}
                </div>}
                <div className="pos-customer-fields"><input value={customerName} disabled={retryPending} onChange={(e) => setCustomerName(e.target.value)} placeholder="Customer name" maxLength={150} required /><input value={customerPhone} disabled={retryPending} onChange={(e) => { const next = e.target.value.replace(/[^0-9]/g, "").slice(0, 10); setCustomerPhone(next); setCustomerHistoryAvailable(false); setCustomerHistoryLookupStatus(""); customerHistoryLookupRef.current += 1; }} placeholder="10-digit mobile number" maxLength={10} inputMode="numeric" pattern="[6-9][0-9]{9}" required /></div>
                <div className="pos-whatsapp-consent" role="group" aria-label="WhatsApp invoice consent">
                  <span className="pos-whatsapp-consent-question">Customer agrees to receive the invoice on WhatsApp at this number</span>
                  <label className={whatsAppInvoiceOptIn === true ? "selected" : ""}>
                    <input type="radio" name="whatsappInvoiceConsent" value="yes" checked={whatsAppInvoiceOptIn === true} disabled={retryPending || customerPhone.replace(/[^0-9]/g, "").length !== 10} onChange={() => setWhatsAppInvoiceOptIn(true)} />
                    <span>Yes</span>
                  </label>
                  <label className={whatsAppInvoiceOptIn === false ? "selected" : ""}>
                    <input type="radio" name="whatsappInvoiceConsent" value="no" checked={whatsAppInvoiceOptIn === false} disabled={retryPending || customerPhone.replace(/[^0-9]/g, "").length !== 10} onChange={() => setWhatsAppInvoiceOptIn(false)} />
                    <span>No</span>
                  </label>
                </div>
                <div className="pos-reward-controls">
                  <section className="pos-reward-group">
                    <div className="pos-reward-heading"><strong>Discount</strong><span>{discountPercent}% · − {money(discountValue)}</span></div>
                    <div className="pos-quick-values">
                      <button type="button" disabled={retryPending || !canApplyDiscount || !subtotal || discountPercent >= 100} onClick={() => setDiscountPercent((value) => Math.min(100, value + 5))}>+5%</button>
                      <button type="button" disabled={retryPending || !canApplyDiscount || !subtotal || discountPercent >= 100} onClick={() => setDiscountPercent((value) => Math.min(100, value + 10))}>+10%</button>
                      <button type="button" className="pos-reward-reset" disabled={retryPending || discountPercent === 0} onClick={() => setDiscountPercent(0)}>Reset</button>
                    </div>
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

              <div className="pos-wallet-right-slot">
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
              {(!shift?.id || shift.status !== "OPEN") && <p className="pos-shift-gate-note"><AlertCircle size={14} /> Complete sale is locked until the cashier shift is opened in the Cash Register panel.</p>}
              <p className="pos-secure-note">Prices and stock are verified by the server. Any unpaid balance is recorded against the customer's mobile number.</p>
            </aside>
          </div>
        ) : activeTab === "prescription-orders" ? (
          <PosPrescriptionOrdersPanel
            locationId={locationId}
            shift={shift}
            cart={cart}
            customerName={customerName}
            customerPhone={customerPhone}
            discountAmount={discountValue}
            walletRedeemAmount={walletRedeemAmount}
            walletCreditPercent={walletCreditPercent}
            onOrderCreated={() => { setCart([]); setDiscountPercent(0); setWalletCreditPercent(0); setUseWalletBalance(false); }}
            onNotice={setNotice}
            onError={setError}
          />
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
          <>

            {reportsSubsection === "financial-reports" ? (
              <StoreFinancialReports
                locationId={locationId}
                from={reportFrom}
                to={reportTo}
                onFromChange={(value) => { invalidateSalesReport(); setReportFrom(value); }}
                onToChange={(value) => { invalidateSalesReport(); setReportTo(value); }}
              />
            ) : reportsSubsection === "wastage-control" ? (
              <StoreWastageControl
                locationId={locationId}
                from={reportFrom}
                to={reportTo}
                onFromChange={(value) => { invalidateSalesReport(); setReportFrom(value); }}
                onToChange={(value) => { invalidateSalesReport(); setReportTo(value); }}
              />
            ) : reportsSubsection === "inventory-analytics" ? (
              <StoreInventoryAnalytics
                locationId={locationId}
                from={reportFrom}
                to={reportTo}
                onFromChange={(value) => { invalidateSalesReport(); setReportFrom(value); }}
                onToChange={(value) => { invalidateSalesReport(); setReportTo(value); }}
              />
            ) : reportsSubsection === "customer-analytics" ? (
              <StoreCustomerAnalytics
                locationId={locationId}
                from={reportFrom}
                to={reportTo}
                onFromChange={(value) => { invalidateSalesReport(); setReportFrom(value); }}
                onToChange={(value) => { invalidateSalesReport(); setReportTo(value); }}
              />
            ) : reportsSubsection === "sales-analytics" ? (
              <StoreSalesAnalytics
                locationId={locationId}
                from={reportFrom}
                to={reportTo}
                onFromChange={(value) => { invalidateSalesReport(); setReportFrom(value); }}
                onToChange={(value) => { invalidateSalesReport(); setReportTo(value); }}
                salesReport={salesReport}
                costingReport={costingReport}
                reportLoading={reportLoading}
                onRefresh={loadSalesReport}
              />
            ) : reportsSubsection === "overview" ? (
              <StoreAnalyticsOverview
                locationId={locationId}
                from={reportFrom}
                to={reportTo}
                onFromChange={(value) => { invalidateSalesReport(); setReportFrom(value); }}
                onToChange={(value) => { invalidateSalesReport(); setReportTo(value); }}
                salesReport={salesReport}
                costingReport={costingReport}
                customerSummary={customerSummary}
                reportLoading={reportLoading}
                onRefresh={() => { loadSalesReport(); loadInventoryReport(); }}
                inventoryReport={inventoryReport}
                inventoryReportLoading={inventoryReportLoading}
                onLoadInventory={loadInventoryReport}
              />
            ) : reportsSubsection === "reports" ? (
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
                  <div className="pos-report-table-nav" role="tablist" aria-label="Report tables">
                    {[
                      ["salesPayments", "Sales by payment method"],
                      ["refundPayments", "Refunds by payment method"],
                      ["cashiers", "Cashier totals"],
                      ["daily", "Daily totals"],
                      ["products", "Top products"],
                    ].map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={activeReportTable === key} className={activeReportTable === key ? "active" : ""} onClick={() => setActiveReportTable(key)}>{label}</button>)}
                  </div>
                  <section className="pos-report-table-section pos-report-table-view" role="tabpanel">
                    {activeReportTable === "salesPayments" && <>
                      <h3>Sales by payment method</h3>
                      <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>Payment method</th><th>Total sales</th></tr></thead><tbody>
                        {Object.entries(salesReport.salesByPaymentMethod || {}).map(([method, total]) => <tr key={method}><td>{method}</td><td><strong>{money(total)}</strong></td></tr>)}
                        {!Object.keys(salesReport.salesByPaymentMethod || {}).length && <tr><td colSpan="2">No sales tenders.</td></tr>}
                      </tbody></table></div>
                    </>}
                    {activeReportTable === "refundPayments" && <>
                      <h3>Refunds by payment method</h3>
                      <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>Payment method</th><th>Total refunds</th></tr></thead><tbody>
                        {Object.entries(salesReport.refundsByPaymentMethod || {}).map(([method, total]) => <tr key={method}><td>{method}</td><td><strong>{money(total)}</strong></td></tr>)}
                        {!Object.keys(salesReport.refundsByPaymentMethod || {}).length && <tr><td colSpan="2">No refunds in this period.</td></tr>}
                      </tbody></table></div>
                    </>}
                    {activeReportTable === "cashiers" && <>
                      <h3>Cashier totals</h3>
                      <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>Cashier</th><th>Transactions</th><th>Subtotal</th><th>Discounts</th><th>Net sales</th></tr></thead><tbody>
                        {(salesReport.cashiers || []).map((row) => <tr key={row.cashierUsername}><td>{row.cashierUsername}</td><td>{row.transactionCount}</td><td>{money(row.subtotal)}</td><td>{money(row.discounts)}</td><td><strong>{money(row.netSales)}</strong></td></tr>)}
                        {!(salesReport.cashiers || []).length && <tr><td colSpan="5">No cashier totals for this period.</td></tr>}
                      </tbody></table></div>
                    </>}
                    {activeReportTable === "daily" && <>
                      <h3>Daily totals</h3>
                      <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>Date</th><th>Transactions</th><th>Sales</th><th>Returns</th><th>Refunds</th><th>Net after refunds</th></tr></thead><tbody>
                        {(salesReport.daily || []).map((row) => <tr key={row.date}><td>{row.date}</td><td>{row.transactionCount}</td><td>{money(row.netSales)}</td><td>{row.returnCount}</td><td>{money(row.refunds)}</td><td><strong>{money(row.netAfterRefunds)}</strong></td></tr>)}
                        {!(salesReport.daily || []).length && <tr><td colSpan="6">No daily totals for this period.</td></tr>}
                      </tbody></table></div>
                    </>}
                    {activeReportTable === "products" && <>
                      <h3>Top products</h3>
                      <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr>
                        {[
                          ["productName", "Product", "text"],
                          ["quantitySold", "Gross qty sold", "number"],
                          ["grossLineTotal", "Gross line total", "number"],
                        ].map(([key, label, type]) => <th key={key} aria-sort={topProductsSort.key === key ? (topProductsSort.direction === "asc" ? "ascending" : "descending") : "none"}>
                          <button type="button" className="pos-report-sort-button" onClick={() => setTopProductsSort((current) => ({ key, direction: current.key === key && current.direction === "desc" ? "asc" : "desc" }))}>
                            {label}<span aria-hidden="true">{topProductsSort.key === key ? (topProductsSort.direction === "asc" ? " ↑" : " ↓") : " ↕"}</span>
                          </button>
                        </th>)}
                      </tr></thead><tbody>
                        {[...(salesReport.topProducts || [])].sort((a, b) => {
                          const left = a[topProductsSort.key];
                          const right = b[topProductsSort.key];
                          const comparison = topProductsSort.key === "productName"
                            ? String(left || "").localeCompare(String(right || ""), undefined, { sensitivity: "base" })
                            : Number(left || 0) - Number(right || 0);
                          return topProductsSort.direction === "asc" ? comparison : -comparison;
                        }).map((row) => <tr key={row.productId}><td>{row.productName}</td><td>{row.quantitySold}</td><td><strong>{money(row.grossLineTotal)}</strong></td></tr>)}
                        {!(salesReport.topProducts || []).length && <tr><td colSpan="3">No products sold in this period.</td></tr>}
                      </tbody></table></div>
                    </>}
                  </section>
                </>}
            
          </section>
            ) : (
              <section className="pos-history-panel pos-report-panel pos-reports-coming-soon">
                <div className="pos-panel-heading"><div><h2>{({
                  "sales-analytics": "Sales Analytics",
                  "customer-analytics": "Customer Analytics",
                  "inventory-analytics": "Inventory Analytics",
                  "wastage-control": "Wastage Control",
                  "financial-reports": "Financial Reports",
                })[reportsSubsection]}</h2><p>This dashboard section will be implemented as the next phase. The existing Reports and the new Overview are available now.</p></div></div>
              </section>
            )}
          </>
        ) : activeTab === "history" ? (
          <section className="pos-history-panel">
            <div className="pos-panel-heading pos-sales-history-heading"><div><h2>Sales history</h2><p>In-store transactions across your accessible locations, including voided sales.</p></div><div className="pos-history-filters"><label className="pos-filter-label">Search all columns<input aria-label="Search all sales history columns" type="search" value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} placeholder="Search all columns…" /></label><label className="pos-filter-label">Location<select aria-label="Filter sales history by location" value={historyLocationFilter} onChange={(event) => { setHistoryPage(0); setHistoryLocationFilter(event.target.value); }}><option value="ALL">All accessible locations</option>{locations.map((location) => <option key={location.id} value={String(location.id)}>{location.name}</option>)}</select></label><label className="pos-filter-label">From date<input aria-label="Sales history from date" type="date" value={historyFromDate} max={historyToDate || undefined} onChange={(event) => { setHistoryPage(0); setHistoryFromDate(event.target.value); }} /></label><label className="pos-filter-label">To date<input aria-label="Sales history to date" type="date" value={historyToDate} min={historyFromDate || undefined} onChange={(event) => { setHistoryPage(0); setHistoryToDate(event.target.value); }} /></label>{(historyFromDate || historyToDate) && <button type="button" className="pos-button secondary compact" onClick={() => { setHistoryPage(0); setHistoryFromDate(""); setHistoryToDate(""); }}>Clear dates</button>}<button type="button" className="pos-button secondary compact" onClick={() => loadHistory(historyPage)} disabled={historyLoading}><RefreshCw size={16} className={historyLoading ? "pos-spin" : ""} /> Refresh</button></div></div>
            <div className="pos-history-totals" aria-live="polite"><div><span>Whole Amount</span><strong>{historyTotalsLoading ? "Calculating…" : money(historyTotals.amount)}</strong></div><div><span>Whole Paid</span><strong>{historyTotalsLoading ? "Calculating…" : money(historyTotals.paid)}</strong></div><div className="pos-history-pending"><span>Whole Pending</span><strong>{historyTotalsLoading ? "Calculating…" : money(historyTotals.pending)}</strong></div></div>
            {historyLoading ? <div className="pos-empty-state"><RefreshCw className="pos-spin" /><span>Loading sales…</span></div> : history.length === 0 ? <div className="pos-empty-state"><History /><strong>No POS sales found</strong><span>{historyLocationFilter === "ALL" ? "No POS sales were found in your accessible locations. Online Store orders are listed separately in Online Store Orders." : "No POS sales were found for this location. Try All accessible locations to check other stores."}</span></div> : filteredHistory.length === 0 ? <div className="pos-empty-state"><Search /><strong>No matching sales on this page</strong><span>Try another invoice number, customer name, phone number, payment method, or status. Use the page controls to search other pages.</span></div> :
              <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr>{["invoiceNumber","createdAt","customerName","category","payment","amount","paid","pending","status"].map((key) => <th key={key}><button type="button" className="pos-history-sort" onClick={() => setHistorySort((current) => ({ key, direction: current.key === key && current.direction === "asc" ? "desc" : "asc" }))}>{({invoiceNumber:"Invoice",createdAt:"Date",customerName:"Customer",category:"Category",payment:"Payment",amount:"Amount",paid:"Paid",pending:"Pending",status:"Status"})[key]} <span>{historySort.key === key ? (historySort.direction === "asc" ? "↑" : "↓") : "↕"}</span></button></th>)}<th></th></tr></thead><tbody>{filteredHistory.map((sale) => <tr key={sale.id}>
                <td><strong>{sale.invoiceNumber}</strong><small>#{sale.id}</small></td><td>{formatDate(sale.createdAt)}</td><td>{sale.customerName || "Walk-in"}<small>{sale.customerId || "No customer ID"} · {sale.customerPhone || "No phone"}</small></td><td>{[...new Set((sale.items || []).map((item) => item.category).filter(Boolean))].join(", ") || "—"}</td><td>{(sale.payments || []).map((p) => p.paymentMethod).join(" + ") || "—"}</td><td><strong>{money(sale.grandTotal)}</strong></td><td>{money(Math.max(0, Number(sale.grandTotal || 0) - Number(sale.balanceDue || 0)))}</td><td><strong className={Number(sale.balanceDue || 0) > 0 ? "pos-customer-balance-due" : ""}>{money(Math.max(0, Number(sale.balanceDue || 0)))}</strong></td><td><span className={sale.status === "COMPLETED" ? "pos-sale-status completed" : "pos-sale-status"}>{sale.status || "UNKNOWN"}</span></td><td><div className="pos-history-row-actions">{Number(sale.balanceDue || 0) > 0 && <button type="button" className="pos-button secondary compact" onClick={() => openRecordPayment(sale)}>Record payment</button>}<button type="button" className="pos-view-button" onClick={() => openHistorySale(sale)}>View details</button></div></td>
              </tr>)}</tbody></table></div>}
            <div className="pos-pagination"><span>Page {historyPages ? historyPage + 1 : 0} of {historyPages}</span><div><button type="button" disabled={historyPage <= 0 || historyLoading} onClick={() => loadHistory(historyPage - 1)} aria-label="Previous page"><ChevronLeft size={18} /></button><button type="button" disabled={historyPage + 1 >= historyPages || historyLoading} onClick={() => loadHistory(historyPage + 1)} aria-label="Next page"><ChevronRight size={18} /></button></div></div>
          </section>
        ) : null}
      </div>

      {paymentSale && <div className="pos-modal-backdrop" role="presentation" onMouseDown={(event) => {
        if (event.target === event.currentTarget && !paymentSaving) setPaymentSale(null);
      }}>
        <section className="pos-procurement-modal" role="dialog" aria-modal="true" aria-labelledby="pos-record-payment-title">
          <div className="pos-modal-toolbar"><div><span className="pos-eyebrow">SALES HISTORY</span><h2 id="pos-record-payment-title">Record payment</h2></div>
            <button type="button" className="pos-icon-button" onClick={() => setPaymentSale(null)} disabled={paymentSaving} aria-label="Close payment dialog"><X /></button></div>
          <div className="pos-history-detail-grid">
            <div><span>Invoice</span><strong>{paymentSale.invoiceNumber}</strong></div>
            <div><span>Customer</span><strong>{paymentSale.customerName || "Walk-in"}</strong></div>
            <div><span>Grand total</span><strong>{money(paymentSale.grandTotal)}</strong></div>
            <div><span>Pending balance</span><strong>{money(paymentSale.balanceDue)}</strong></div>
          </div>
          <label className="pos-return-field">Payment amount<input type="number" min="0.01" max={Number(paymentSale.balanceDue || 0)} step="0.01" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} disabled={paymentSaving}/></label>
          {paymentMethod === "CASH" && <label className="pos-return-field">Cash received<input type="number" min={Number(paymentAmount || 0)} step="0.01" value={paymentTendered} onChange={(event) => setPaymentTendered(event.target.value)} disabled={paymentSaving}/><small>Change: {money(Math.max(0, Number(paymentTendered || 0) - Number(paymentAmount || 0)))}</small></label>}
          <label className="pos-return-field">Payment method<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} disabled={paymentSaving}>
            <option value="CASH">Cash</option><option value="UPI">UPI</option><option value="CARD">Card</option>
          </select></label>
          <label className="pos-return-field">Reference (optional)<input value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} maxLength={150} disabled={paymentSaving}/></label>
          {paymentMethod === "CASH" && (!shift?.id || shift.status !== "OPEN") && <p className="pos-return-note">Open a cashier shift to record cash received in the drawer.</p>}
          <div className="pos-modal-actions"><button type="button" className="pos-button secondary" onClick={() => setPaymentSale(null)} disabled={paymentSaving}>Cancel</button>
            <button type="button" className="pos-button primary" onClick={submitRecordPayment} disabled={paymentSaving}>{paymentSaving ? "Saving…" : "Save payment"}</button></div>
        </section>
      </div>}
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
      {whatsAppResendConfirmOpen && selectedHistorySale && <div className="pos-modal-backdrop" role="presentation" onMouseDown={(event) => {
        if (event.target === event.currentTarget && !whatsAppResendLoading) setWhatsAppResendConfirmOpen(false);
      }}>
        <section className="pos-procurement-modal" role="dialog" aria-modal="true" aria-labelledby="pos-whatsapp-resend-title">
          <div className="pos-modal-toolbar">
            <div><span className="pos-eyebrow">CUSTOMER MESSAGE</span><h2 id="pos-whatsapp-resend-title">Confirm WhatsApp invoice</h2></div>
            <button type="button" className="pos-icon-button" onClick={() => setWhatsAppResendConfirmOpen(false)} disabled={whatsAppResendLoading} aria-label="Close confirmation"><X /></button>
          </div>
          <p>Confirm that the customer has specifically requested this invoice on WhatsApp. This one-time resend does not change their saved WhatsApp consent preference.</p>
          <div className="pos-history-detail-grid">
            <div><span>Invoice</span><strong>{selectedHistorySale.invoiceNumber || selectedHistorySale.id}</strong></div>
            <div><span>Customer</span><strong>{selectedHistorySale.customerName || "Walk-in"}</strong></div>
            <div><span>WhatsApp number</span><strong>{selectedHistorySale.customerPhone || "—"}</strong></div>
          </div>
          <p>Only this invoice will be sent to the number shown above. Their ongoing WhatsApp opt-in or opt-out setting will remain unchanged.</p>
          <div className="pos-modal-actions">
            <button type="button" className="pos-button secondary" onClick={() => setWhatsAppResendConfirmOpen(false)} disabled={whatsAppResendLoading}>Cancel</button>
            <button type="button" className="pos-button primary" onClick={confirmResendHistoryInvoiceToWhatsApp} disabled={whatsAppResendLoading}>
              <RefreshCw size={17} className={whatsAppResendLoading ? "pos-spin" : ""} /> {whatsAppResendLoading ? "Queuing…" : "Yes, send invoice"}
            </button>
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

      {powerItem && <PosPowerDetailsModal item={powerItem} customerPhone={customerPhone} onClose={() => setPowerItem(null)} onSave={(details) => {
        setCart((current) => current.map((line) => line.variantId === powerItem.variantId ? { ...line, ...details } : line));
        setPowerItem(null); setError(""); setNotice("Power details saved to this sale item.");
      }} />}
      {customerDetailsOpen && <PosCustomerDetailsModal phone={customerPhone} locationId={locationId} onClose={() => setCustomerDetailsOpen(false)} onSaved={() => { setCustomerDetailsOpen(false); setNotice("Customer details saved against this mobile number."); }} />}
      {eyeTestAppointmentOpen && <PosEyeTestAppointmentModal phone={customerPhone} customerName={customerName} locationId={locationId}
        onClose={() => setEyeTestAppointmentOpen(false)} onSaved={() => { setEyeTestAppointmentOpen(false); setNotice("Eye test saved. No sale or customer ID was created."); }} />}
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

      <ReceiptView
        sale={receipt}
        captureOnly={receiptCaptureOnly}
        onClose={() => { setReceipt(null); setReceiptCaptureOnly(false); }}
        onBackgroundComplete={({ success, message }) => {
          setReceipt(null);
          setReceiptCaptureOnly(false);
          if (success) setNotice("Invoice resend queued to the saved WhatsApp number.");
          else setError(message || "Could not resend the invoice on WhatsApp.");
        }}
      />
    </main>
  );
}
