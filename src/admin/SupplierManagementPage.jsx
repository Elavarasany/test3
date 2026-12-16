import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Building2, Package, Search, Plus, RefreshCw, ClipboardList, CheckCircle2, FileText,
  Clock3, History, X, ChevronLeft, ChevronRight, MapPin, AlertCircle
} from "lucide-react";
import { API_BASE_URL } from "../config/api";
import { POS_PRODUCT_CATEGORIES, POS_PRODUCT_GENDERS, POS_PRODUCT_SPECIFICATIONS, POS_VARIANT_SIZES } from "../pos/productCatalogConfig";
import "./SupplierManagementPage.css";

const PENDING_DRAFT_KEY = "nmk.admin.pending-direct-grn.v1";
const readPendingDraft = () => {
  try {
    const value = JSON.parse(sessionStorage.getItem(PENDING_DRAFT_KEY) || "null");
    return value?.request?.idempotencyKey && Array.isArray(value.request.items) ? value : null;
  } catch {
    return null;
  }
};
const makeKey = () => (typeof crypto !== "undefined" && crypto.randomUUID
  ? crypto.randomUUID()
  : "nmk-grn-" + Date.now() + "-" + Math.random().toString(36).slice(2));

const titleOf = (product) => String(
  product?.specifications?.brand || product?.specifications?.productType || product?.name || product?.category || "Product"
).trim();

const emptyLine = (variant, product) => ({
  variantId: Number(variant.id),
  productName: titleOf(product),
  variantName: variant.variantName || "Variant",
  sku: variant.sku || "",
  sellingPrice: Number(variant.sellingPriceOverride ?? variant.selling_price_override ?? variant.sellingPrice ?? product.price ?? product.sellingPrice ?? 0),
  expectedQuantity: "",
  receivedQuantity: "",
  acceptedQuantity: "",
  damagedQuantity: "",
  unitCost: "",
  batchNumber: "",
  serialNumber: ""
});

function SupplierManagementPage({ api, onNotice, onProductCreated }) {
  const [activeTab, setActiveTab] = useState("receiving");
  const [suppliers, setSuppliers] = useState([]);
  const [locations, setLocations] = useState([]);
  const [locationId, setLocationId] = useState(() => readPendingDraft()?.locationId || "");
  const [loadingMaster, setLoadingMaster] = useState(true);
  const [supplierPage, setSupplierPage] = useState(0);
  const [supplierHasMore, setSupplierHasMore] = useState(false);
  const [supplierTotal, setSupplierTotal] = useState(0);
  const [loadingMoreSuppliers, setLoadingMoreSuppliers] = useState(false);
  const requestIds = useRef({ master: 0, receipts: 0, products: 0, variants: 0, review: 0 });
  const [pageError, setPageError] = useState("");

  const [pendingDraftPayload, setPendingDraftPayload] = useState(readPendingDraft);
  const [supplierId, setSupplierId] = useState(() => readPendingDraft()?.supplierId || "");
  const [reason, setReason] = useState(() => readPendingDraft()?.reason || "Supplier delivery");
  const [lines, setLines] = useState(() => (readPendingDraft()?.lines || []).map((line) => ({ ...line, damagedQuantity: Number(line.damagedQuantity) === 0 ? "" : String(line.damagedQuantity), unitCost: Number(line.unitCost) === 0 ? "" : String(line.unitCost) })));
  const [adjustments, setAdjustments] = useState(() => readPendingDraft()?.adjustments ? Object.fromEntries(Object.entries(readPendingDraft().adjustments).map(([key, value]) => [key, Number(value) === 0 ? "" : String(value)])) : { cgst: "", sgst: "", igst: "", discount: "", charges: "" });
  const [savingDraft, setSavingDraft] = useState(false);

  const [receipts, setReceipts] = useState([]);
  const [receiptsLoading, setReceiptsLoading] = useState(false);
  const [reviewReceipt, setReviewReceipt] = useState(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [confirming, setConfirming] = useState(false);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [productPage, setProductPage] = useState(0);
  const [productPageInfo, setProductPageInfo] = useState({ totalPages: 0, last: true });
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [expandedProductId, setExpandedProductId] = useState(null);
  const [variantCache, setVariantCache] = useState({});
  const [pickerStockBalances, setPickerStockBalances] = useState([]);
  const [pickerStockLoading, setPickerStockLoading] = useState(false);
  const [pickerStockError, setPickerStockError] = useState("");
  const [variantLoadingId, setVariantLoadingId] = useState(null);

  const [newProductOpen, setNewProductOpen] = useState(false);
  const [newProductSaving, setNewProductSaving] = useState(false);
  const [newProductError, setNewProductError] = useState("");
  const [newProduct, setNewProduct] = useState({
    category: "", gender: "", description: "", price: "",
    specifications: {}, size: "", color: ""
  });

  const activeSuppliers = useMemo(
    () => suppliers.filter((supplier) => supplier.active !== false),
    [suppliers]
  );
  const selectedSupplier = activeSuppliers.find((supplier) => String(supplier.id) === String(supplierId));
  const goodsSubtotal = useMemo(() => lines.reduce((sum, line) => sum + Math.max(0, Number(line.acceptedQuantity || 0)) * Math.max(0, Number(line.unitCost || 0)), 0), [lines]);
  const adjustmentAmounts = useMemo(() => Object.fromEntries(Object.entries(adjustments).map(([key, value]) => [key, Number(value || 0)])), [adjustments]);
  const netPayablePreview = goodsSubtotal - adjustmentAmounts.discount + adjustmentAmounts.cgst + adjustmentAmounts.sgst + adjustmentAmounts.igst + adjustmentAmounts.charges;
  const updateAdjustment = (field, value) => setAdjustments((current) => ({ ...current, [field]: value }));

  const loadMasterData = useCallback(async () => {
    const requestId = ++requestIds.current.master;
    setLoadingMaster(true);
    setPageError("");
    try {
      const [supplierData, locationRows] = await Promise.all([
        api.getJson(API_BASE_URL + "/admin/procurement/suppliers?page=0&size=50", "Unable to load registered suppliers"),
        api.getJson(API_BASE_URL + "/admin/pos/locations", "Unable to load inventory locations")
      ]);
      const supplierRows = Array.isArray(supplierData?.content) ? supplierData.content : Array.isArray(supplierData) ? supplierData : [];
      if (requestId !== requestIds.current.master) return;
      setSuppliers(supplierRows);
      setSupplierPage(Number(supplierData?.number || 0));
      setSupplierHasMore(Boolean(supplierData?.hasNext));
      setSupplierTotal(Number(supplierData?.totalElements ?? supplierRows.length));
      const activeLocations = (Array.isArray(locationRows) ? locationRows : []).filter((row) => row.active !== false);
      setLocations(activeLocations);
      setLocationId((current) => current && activeLocations.some((row) => String(row.id) === String(current)) ? current : String(activeLocations[0]?.id || ""));
    } catch (error) {
      if (requestId === requestIds.current.master) setPageError(error.message || "Unable to load supplier information.");
    } finally {
      if (requestId === requestIds.current.master) setLoadingMaster(false);
    }
  }, [api]);

  const loadMoreSuppliers = async () => {
    if (!supplierHasMore || loadingMoreSuppliers) return;
    const requestId = ++requestIds.current.master;
    setLoadingMoreSuppliers(true);
    try {
      const nextPage = supplierPage + 1;
      const data = await api.getJson(API_BASE_URL + "/admin/procurement/suppliers?page=" + nextPage + "&size=50", "Unable to load registered suppliers");
      if (requestId !== requestIds.current.master) return;
      const rows = Array.isArray(data?.content) ? data.content : [];
      setSuppliers((current) => [...current, ...rows.filter((row) => !current.some((existing) => existing.id === row.id))]);
      setSupplierPage(Number(data?.number ?? nextPage));
      setSupplierHasMore(Boolean(data?.hasNext));
      setSupplierTotal(Number(data?.totalElements ?? supplierTotal));
    } catch (error) {
      if (requestId === requestIds.current.master) setPageError(error.message || "Unable to load more suppliers.");
    } finally {
      if (requestId === requestIds.current.master) setLoadingMoreSuppliers(false);
    }
  };
  const loadReceipts = useCallback(async () => {
    const requestId = ++requestIds.current.receipts;
    const requestedLocationId = locationId;
    if (!requestedLocationId) {
      setReceipts([]);
      setReceiptsLoading(false);
      return;
    }
    setReceiptsLoading(true);
    try {
      const rows = await api.getJson(
        API_BASE_URL + "/admin/procurement/direct-receipts?locationId=" + encodeURIComponent(requestedLocationId),
        "Unable to load stock receiving records"
      );
      if (requestId === requestIds.current.receipts) setReceipts(Array.isArray(rows) ? rows : []);
    } catch (error) {
      if (requestId === requestIds.current.receipts) setPageError(error.message || "Unable to load stock receiving records.");
    } finally {
      if (requestId === requestIds.current.receipts) setReceiptsLoading(false);
    }
  }, [api, locationId]);

  const loadProducts = useCallback(async (page, searchTerm) => {
    const requestId = ++requestIds.current.products;
    setProductsLoading(true);
    try {
      const fetchPage = async (pageNumber) => api.getJson(
        API_BASE_URL + "/admin/products?page=" + pageNumber + "&size=100&activeOnly=true",
        "Unable to load the product catalogue"
      );
      const data = await fetchPage(page);
      let content = Array.isArray(data?.content) ? data.content : [];
      if (searchTerm) {
        const allProducts = [...content];
        const totalPages = Number(data?.totalPages || 0);
        for (let pageNumber = 1; pageNumber < totalPages; pageNumber += 1) {
          const nextPage = await fetchPage(pageNumber);
          if (Array.isArray(nextPage?.content)) allProducts.push(...nextPage.content);
        }
        const term = searchTerm.trim().toLowerCase();
        content = allProducts.filter((product) =>
          [titleOf(product), product.name, product.category, product.gender, product.id]
            .filter(Boolean).join(" ").toLowerCase().includes(term)
        );
        setProductPageInfo({ totalPages: 1, last: true });
        setProductPage(0);
      } else {
        setProductPageInfo({ totalPages: Number(data?.totalPages || 0), last: Boolean(data?.last ?? true) });
        setProductPage(page);
      }
      if (requestId === requestIds.current.products) setProducts(content.filter((product) => product.active !== false && product.archivedAt == null));
    } catch (error) {
      if (requestId === requestIds.current.products) setPageError(error.message || "Unable to load the product catalogue.");
    } finally {
      if (requestId === requestIds.current.products) setProductsLoading(false);
    }
  }, [api]);

  useEffect(() => { loadMasterData(); }, [loadMasterData]);
  useEffect(() => { loadReceipts(); }, [loadReceipts]);
  useEffect(() => {
    if (!pickerOpen) return undefined;
    const timer = setTimeout(() => {
      setExpandedProductId(null);
      loadProducts(0, productSearch.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [pickerOpen, productSearch, loadProducts]);

  useEffect(() => {
    if (!pickerOpen || !locationId) {
      setPickerStockBalances([]);
      setPickerStockLoading(false);
      setPickerStockError("");
      return;
    }
    let cancelled = false;
    setPickerStockLoading(true);
    setPickerStockError("");
    api.getJson(
      API_BASE_URL + "/admin/inventory/balances?locationId=" + encodeURIComponent(locationId),
      "Unable to load current stock for product selection"
    ).then((rows) => {
      if (!cancelled) {
        setPickerStockBalances(Array.isArray(rows) ? rows : []);
        setPickerStockError("");
      }
    }).catch((error) => {
      if (!cancelled) {
        setPickerStockBalances([]);
        setPickerStockError(error.message || "Unable to load current stock.");
        setPageError(error.message || "Unable to load current stock for product selection.");
      }
    }).finally(() => {
      if (!cancelled) setPickerStockLoading(false);
    });
    return () => { cancelled = true; };
  }, [pickerOpen, locationId, api]);


  const openProductPicker = () => {
    setProductSearch("");
    setExpandedProductId(null);
    setPickerOpen(true);
  };

  const searchProducts = (event) => {
    event.preventDefault();
    setExpandedProductId(null);
    loadProducts(0, productSearch.trim());
  };

  const showVariants = async (product) => {
    if (expandedProductId === product.id) {
      setExpandedProductId(null);
      return;
    }
    setExpandedProductId(product.id);
    if (variantCache[product.id]) return;
    const requestId = ++requestIds.current.variants;
    setVariantLoadingId(product.id);
    try {
      const rows = await api.getJson(
        API_BASE_URL + "/admin/products/" + product.id + "/variants",
        "Unable to load product variants"
      );
      if (requestId === requestIds.current.variants) {
        setVariantCache((current) => ({
          ...current,
          [product.id]: Array.isArray(rows) ? rows.filter((variant) => variant.active !== false) : []
        }));
      }
    } catch (error) {
      if (requestId === requestIds.current.variants) setPageError(error.message || "Unable to load product variants.");
    } finally {
      if (requestId === requestIds.current.variants) setVariantLoadingId(null);
    }
  };

  const addVariantToReceipt = (product, variant) => {
    if (lines.some((line) => Number(line.variantId) === Number(variant.id))) {
      setPageError("That variant is already in this receipt.");
      return;
    }
    setLines((current) => [...current, emptyLine(variant, product)]);
    setPageError("");
    setExpandedProductId(null);
  };

  const updateLine = (variantId, field, value) => {
    setLines((current) => current.map((line) => {
      if (Number(line.variantId) !== Number(variantId)) return line;
      const next = { ...line, [field]: value };
      if (field === "expectedQuantity" || field === "receivedQuantity" || field === "acceptedQuantity" || field === "damagedQuantity") {
        const expected = Math.max(0, Number(next.expectedQuantity || 0));
        const received = Math.max(0, Number(next.receivedQuantity || 0));
        next.missingQuantity = String(Math.max(0, expected - received));
      }
      return next;
    }));
  };

  const saveDraft = async (event) => {
    event.preventDefault();
    setPageError("");
    let pending = pendingDraftPayload;
    if (!pending) {
      if (!supplierId) { setPageError("Choose a registered supplier."); return; }
      if (!locationId) { setPageError("Choose an active inventory location."); return; }
      if (!lines.length) { setPageError("Add at least one product variant."); return; }
      if (!reason.trim()) { setPageError("Enter a receipt reason."); return; }
      const items = [];
      const { cgst, sgst, igst, discount, charges } = adjustmentAmounts;
      if ([cgst, sgst, igst, discount, charges].some((value) => !Number.isFinite(value) || value < 0)) {
        setPageError("Enter valid non-negative bill adjustments.");
        return;
      }
      if (igst > 0 && (cgst > 0 || sgst > 0)) {
        setPageError("Use either IGST or CGST + SGST, not both.");
        return;
      }
      if ((cgst > 0) !== (sgst > 0)) {
        setPageError("Enter both CGST and SGST, or use IGST.");
        return;
      }
      if (goodsSubtotal <= 0 && [cgst, sgst, igst, discount, charges].some((value) => value > 0)) {
        setPageError("Invoice adjustments require at least one accepted goods line.");
        return;
      }
      if (discount > goodsSubtotal) {
        setPageError("Bill discount cannot exceed the accepted goods subtotal.");
        return;
      }
      if (netPayablePreview <= 0 && goodsSubtotal > 0) {
        setPageError("Net supplier payable must be greater than zero.");
        return;
      }
      for (const line of lines) {
        const expected = Number(line.expectedQuantity);
        const received = Number(line.receivedQuantity);
        const accepted = Number(line.acceptedQuantity);
        const damaged = Number(line.damagedQuantity);
        const rawCost = String(line.unitCost ?? "").trim() || "0";
        const cost = Number(rawCost);
        const costFormatValid = /^\d{1,10}(?:\.\d{1,2})?$/.test(rawCost);
        if (!Number.isInteger(expected) || expected < 1 || !Number.isInteger(received) || received < 0 ||
            received > expected || !Number.isInteger(accepted) || accepted < 0 ||
            !Number.isInteger(damaged) || damaged < 0 || received !== accepted + damaged ||
            !costFormatValid || !Number.isFinite(cost) || cost < 0 || (accepted > 0 && cost <= 0)) {
          setPageError("Check quantities and purchase unit cost for " + line.productName + " — " + line.variantName + ". Cost must be non-negative, have at most two decimal places, and be positive when stock is accepted. Received must equal accepted plus damaged and cannot exceed expected.");
          return;
        }
        items.push({
          variantId: Number(line.variantId), expectedQuantity: expected, receivedQuantity: received,
          acceptedQuantity: accepted, damagedQuantity: damaged, unitCost: cost,
          batchNumber: line.batchNumber.trim() || null, serialNumber: line.serialNumber.trim() || null
        });
      }
      pending = {
        supplierId: String(supplierId), locationId: String(locationId), reason: reason.trim(), lines, adjustments,
        request: {
          supplierId: Number(supplierId), locationId: Number(locationId), reason: reason.trim(),
          idempotencyKey: makeKey(), items, cgst, sgst, igst, discount, charges
        }
      };
      try { sessionStorage.setItem(PENDING_DRAFT_KEY, JSON.stringify(pending)); } catch { /* the request still runs for this page session */ }
      setPendingDraftPayload(pending);
    }
    setSavingDraft(true);
    try {
      const created = await api.postJson(
        API_BASE_URL + "/admin/procurement/direct-receipts",
        pending.request, null, "Unable to save the goods receipt draft"
      );
      if (!created) return;
      sessionStorage.removeItem(PENDING_DRAFT_KEY);
      setPendingDraftPayload(null);
      setLines([]);
      setAdjustments({ cgst: "", sgst: "", igst: "", discount: "", charges: "" });
      setReason("Supplier delivery");
      setSupplierId("");
      setActiveTab("drafts");
      await loadReceipts();
      onNotice("Draft " + (created.receiptNumber || "") + " saved. No inventory has changed.");
    } catch (error) {
      if (error.status && error.status < 500 && error.status !== 409) {
        sessionStorage.removeItem(PENDING_DRAFT_KEY);
        setPendingDraftPayload(null);
        setPageError(error.message || "Unable to save the goods receipt draft.");
      } else {
        setPageError((error.message || "Unable to save the goods receipt draft.") + " Retry the exact same draft; its idempotency key is retained.");
      }
    } finally {
      setSavingDraft(false);
    }
  };

  const openReview = async (receiptId) => {
    const requestId = ++requestIds.current.review;
    setReviewLoading(true);
    setReviewReceipt(null);
    setConfirmPassword("");
    try {
      const detail = await api.getJson(
        API_BASE_URL + "/admin/procurement/direct-receipts/" + receiptId,
        "Unable to load receipt details"
      );
      if (requestId === requestIds.current.review) setReviewReceipt(detail);
    } catch (error) {
      if (requestId === requestIds.current.review) setPageError(error.message || "Unable to load receipt details.");
    } finally {
      if (requestId === requestIds.current.review) setReviewLoading(false);
    }
  };
  const closeReview = () => {
    requestIds.current.review += 1;
    setReviewLoading(false);
    setReviewReceipt(null);
    setConfirmPassword("");
  };

  const confirmReceipt = async () => {
    if (!reviewReceipt || !confirmPassword.trim()) return;
    setConfirming(true);
    setPageError("");
    try {
      const token = await api.authorizeAction(confirmPassword, "GOODS_RECEIPT");
      const result = await api.postJson(
        API_BASE_URL + "/admin/procurement/direct-receipts/" + reviewReceipt.id + "/confirm",
        {}, token, "Unable to confirm stock receipt"
      );
      if (!result) return;
      closeReview();
      setConfirmPassword("");
      await loadReceipts();
      onNotice("Receipt " + result.receiptNumber + " confirmed. Accepted quantities are now in inventory." + (result.supplierBill ? " Supplier payable created: ₹" + Number(result.supplierBill.outstandingAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 }) + "." : " No payable was created because the receipt has no accepted stock."));
    } catch (error) {
      setPageError(error.message || "Unable to confirm stock receipt.");
    } finally {
      setConfirming(false);
    }
  };

  const cancelReceipt = async () => {
    if (!reviewReceipt || !confirmPassword.trim()) return;
    setConfirming(true);
    setPageError("");
    try {
      const token = await api.authorizeAction(confirmPassword, "GOODS_RECEIPT");
      const result = await api.postJson(
        API_BASE_URL + "/admin/procurement/direct-receipts/" + reviewReceipt.id + "/cancel",
        {}, token, "Unable to cancel receipt draft"
      );
      if (!result) return;
      closeReview();
      setConfirmPassword("");
      await loadReceipts();
      onNotice("Draft cancelled. Inventory was not changed.");
    } catch (error) {
      setPageError(error.message || "Unable to cancel receipt draft.");
    } finally {
      setConfirming(false);
    }
  };

  const openNewProduct = () => {
    setNewProductError("");
    setNewProduct({
      category: "", gender: "", description: "", price: "", imageUrl: "",
      specifications: {}, size: "", color: ""
    });
    setNewProductOpen(true);
  };

  const createProductForReceipt = async (event) => {
    event.preventDefault();
    setNewProductError("");
    const category = String(newProduct.category || "").trim();
    const normalizedCategory = category.toLowerCase();
    const isLensProduct = normalizedCategory.includes("lens");
    const isContactLens = normalizedCategory.includes("contact lens");
    const isAccessory = category === "Accessories";
    const needsSizeAndColor = !isLensProduct && !isAccessory;
    const power = String(newProduct.specifications?.power || "").trim();
    if (!category || (!isLensProduct && !newProduct.gender)) {
      setNewProductError("Choose a category" + (isLensProduct ? "." : " and gender."));
      return;
    }
    if (isContactLens && !power) {
      setNewProductError("Enter the contact lens power.");
      return;
    }
    if (needsSizeAndColor && (!newProduct.size || !newProduct.color.trim())) {
      setNewProductError("Choose the first variant size and enter its colour.");
      return;
    }
    if (!Number.isFinite(Number(newProduct.price)) || Number(newProduct.price) < 0) {
      setNewProductError("Enter a valid selling price.");
      return;
    }
    const specifications = Object.fromEntries(Object.entries(newProduct.specifications || {})
      .filter(([, value]) => value != null && String(value).trim() !== ""));
    const productName = String(specifications.brand || specifications.productType || category).trim();
    const body = {
      name: productName, category, gender: isLensProduct ? null : newProduct.gender,
      description: newProduct.description.trim() || null, price: Number(newProduct.price),
      stockQuantity: 0, specifications, active: true, websiteVisible: true
    };
    setNewProductSaving(true);
    try {
      const product = await api.postJson(API_BASE_URL + "/admin/products", body, null, "Unable to create product");
      if (!product?.id) throw new Error("Product was created but its ID was not returned. Check the catalogue before retrying.");
      onProductCreated?.();
      const slug = (value) => String(value || "").trim().toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 18) || "STANDARD";
      const attributes = isContactLens ? { power }
        : isLensProduct ? {}
        : { ...(newProduct.size ? { size: newProduct.size } : {}), ...(newProduct.color.trim() ? { color: newProduct.color.trim() } : {}) };
      const variantName = isContactLens ? "Power " + power
        : isLensProduct ? "Standard"
        : [newProduct.size, newProduct.color.trim()].filter(Boolean).join(" / ") || "Standard";
      const sku = ("NMK-" + product.id + "-" + (isContactLens ? "POWER-" + slug(power) : isLensProduct ? "UNIT" : slug(newProduct.size) + "-" + slug(newProduct.color)) + "-" + Date.now()).slice(0, 100);
      let variant;
      try {
        variant = await api.postJson(
          API_BASE_URL + "/admin/products/" + product.id + "/variants",
          { sku, variantName, attributes },
          null, "Unable to create the first product variant"
        );
      } catch (error) {
        throw new Error("The product was created, but its first variant was not. Check product ID " + product.id + " before retrying. " + error.message);
      }
      if (!variant?.id) throw new Error("Product was created, but its first variant was not returned. Check product ID " + product.id + " before retrying.");
      const createdProduct = { ...product, name: product.name || productName, specifications };
      setProducts((current) => [createdProduct, ...current.filter((row) => Number(row.id) !== Number(createdProduct.id))]);
      setVariantCache((current) => ({ ...current, [createdProduct.id]: [variant] }));
      setLines((current) => [...current, emptyLine(variant, createdProduct)]);
      setNewProductOpen(false);
      setPickerOpen(false);
      onNotice("Product and first variant created with zero stock, then added to the receipt draft. Stock will be added only when the receipt is confirmed.");
    } catch (error) {
      setNewProductError(error.message || "Unable to create product.");
    } finally {
      setNewProductSaving(false);
    }
  };

  const drafts = receipts.filter((row) => row.status === "DRAFT");
  const completed = receipts.filter((row) => row.status !== "DRAFT");
  const selectedLocation = locations.find((location) => String(location.id) === String(locationId));

  return (
    <section className="admin-content supplier-management-page">
      <div className="supplier-page-heading">
        <div>
          <h1>Receive Stock</h1>
          <p>Create stock receipt drafts, review accepted quantities and post confirmed stock into inventory.</p>
        </div>
        <button type="button" className="admin-secondary-button" onClick={() => { loadMasterData(); loadReceipts(); }} disabled={loadingMaster || receiptsLoading}>
          <RefreshCw size={16} /> Refresh
        </button>
      </div>

      <div className="supplier-summary-grid">
        <div className="supplier-summary-card"><span>Active suppliers loaded</span><strong>{activeSuppliers.length}</strong></div>
        <div className="supplier-summary-card"><span>Draft receipts</span><strong>{drafts.length}</strong></div>
        <div className="supplier-summary-card"><span>Completed receipts</span><strong>{receipts.filter((row) => row.status === "CONFIRMED").length}</strong></div>
      </div>

      {pageError && <div className="supplier-inline-error" role="alert"><AlertCircle size={17} />{pageError}</div>}

      <div className="supplier-tabs" role="tablist" aria-label="Supplier management sections">
        <button type="button" role="tab" aria-selected={activeTab === "receiving"} className={activeTab === "receiving" ? "active" : ""} onClick={() => setActiveTab("receiving")}><Package size={16} /> Stock Receiving</button>
        <button type="button" role="tab" aria-selected={activeTab === "drafts"} className={activeTab === "drafts" ? "active" : ""} onClick={() => setActiveTab("drafts")}><ClipboardList size={16} /> Review Drafts <span>{drafts.length}</span></button>
        <button type="button" role="tab" aria-selected={activeTab === "history"} className={activeTab === "history" ? "active" : ""} onClick={() => setActiveTab("history")}><History size={16} /> Receipt History</button>
      </div>

      {activeTab === "receiving" && (
        <form className="supplier-receiving-card" onSubmit={saveDraft}>
          <div className="supplier-section-heading">
            <div><h2>Create Stock Receipt</h2><p>Choose a registered supplier, select products and save the delivery for review.</p></div>
            <span className="supplier-draft-note"><Clock3 size={15} /> Drafts do not update stock</span>
          </div>
          {pendingDraftPayload && <div className="supplier-pending-retry"><AlertCircle size={16} /> A previous save response was interrupted. The next save will retry the exact same receipt and idempotency key; its contents are locked to prevent duplicate drafts.</div>}
          <fieldset className="supplier-form-fieldset" disabled={Boolean(pendingDraftPayload)}>
          <div className="supplier-receiving-meta">
            <label>Registered supplier
              <select value={supplierId} onChange={(event) => setSupplierId(event.target.value)} required disabled={loadingMaster}>
                <option value="">Choose supplier</option>
                {activeSuppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}{supplier.phone ? " · " + supplier.phone : ""}</option>)}
              </select>
              <small className="supplier-muted">{activeSuppliers.length} loaded of {supplierTotal} suppliers</small>
              {supplierHasMore && <button type="button" className="admin-secondary-button" onClick={loadMoreSuppliers} disabled={loadingMoreSuppliers || loadingMaster}>{loadingMoreSuppliers ? "Loading…" : "Load more suppliers"}</button>}
            </label>
            <label>Inventory location
              <select value={locationId} onChange={(event) => setLocationId(event.target.value)} required disabled={loadingMaster || !locations.length}>
                <option value="">Choose location</option>
                {locations.map((location) => <option key={location.id} value={location.id}>{location.name || location.locationName || ("Location #" + location.id)}</option>)}
              </select>
            </label>
            <label>Receipt reason
              <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} required placeholder="Supplier delivery" />
            </label>
          </div>

          {selectedSupplier && <div className="supplier-selected-summary"><Building2 size={17} /><div><strong>{selectedSupplier.name}</strong><span>{[selectedSupplier.contactName, selectedSupplier.phone, selectedSupplier.email].filter(Boolean).join(" · ") || "Registered supplier"}</span></div></div>}

          <div className="supplier-products-heading">
            <div><h3>Products in this delivery</h3><p>{lines.length} product variant{lines.length === 1 ? "" : "s"} added</p></div>
            <button type="button" className="admin-primary-button" onClick={openProductPicker}><Plus size={16} /> Add Products</button>
          </div>

          {lines.length === 0 ? (
            <div className="supplier-empty-products"><Package size={30} /><strong>No products added yet</strong><span>Search the catalogue or create a new product to start this receipt.</span><button type="button" className="admin-secondary-button" onClick={openProductPicker}>Select Products</button></div>
          ) : (
            <div className="supplier-receipt-lines">
              {lines.map((line) => (
                <article className="supplier-receipt-line" key={line.variantId}>
                  <div className="supplier-line-title"><div><strong>{line.productName}</strong><span>{line.variantName} · SKU {line.sku}</span></div><button type="button" aria-label={"Remove " + line.productName} onClick={() => setLines((current) => current.filter((row) => row.variantId !== line.variantId))}><X size={17} /></button></div>
                  <div className="supplier-line-fields">
                    <label>Expected<input type="number" min="1" step="1" value={line.expectedQuantity} placeholder="1" onChange={(event) => updateLine(line.variantId, "expectedQuantity", event.target.value)} /></label>
                    <label>Received<input type="number" min="0" step="1" value={line.receivedQuantity} placeholder="1" onChange={(event) => updateLine(line.variantId, "receivedQuantity", event.target.value)} /></label>
                    <label>Accepted<input type="number" min="0" step="1" value={line.acceptedQuantity} placeholder="1" onChange={(event) => updateLine(line.variantId, "acceptedQuantity", event.target.value)} /></label>
                    <label>Damaged<input type="number" min="0" step="1" value={line.damagedQuantity} placeholder="0" onChange={(event) => updateLine(line.variantId, "damagedQuantity", event.target.value)} /></label>
                    <label>Missing (calculated)<input value={Math.max(0, Number(line.expectedQuantity || 0) - Number(line.receivedQuantity || 0))} readOnly /></label>
                    <label>Selling price (₹)<input value={Number(line.sellingPrice || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })} readOnly /></label>
                    <label>Purchase unit cost before GST (₹)<input type="number" min="0" max="9999999999.99" step="0.01" value={line.unitCost} placeholder="0.00" onChange={(event) => updateLine(line.variantId, "unitCost", event.target.value)} /></label>
                    <label>Accepted goods value (₹)<input value={(Math.max(0, Number(line.acceptedQuantity || 0)) * Math.max(0, Number(line.unitCost || 0))).toLocaleString("en-IN", { minimumFractionDigits: 2 })} readOnly /></label>
                    <label>Batch number<input value={line.batchNumber} maxLength={100} onChange={(event) => updateLine(line.variantId, "batchNumber", event.target.value)} /></label>
                    <label>Serial number<input value={line.serialNumber} maxLength={150} onChange={(event) => updateLine(line.variantId, "serialNumber", event.target.value)} /></label>
                  </div>
                  <div className="supplier-line-stock-note">Purchase unit cost is recorded for this delivery only. Invoice discounts, taxes and additional charges are allocated into the landed stock cost; the selling price and SKU are not changed. Only accepted quantity is added to inventory after confirmation.</div>
                </article>
              ))}
            </div>
          )}

          <section className="supplier-bill-adjustments">
            <div><h3>Supplier invoice adjustments</h3><p>Enter pre-GST purchase unit costs. Enter invoice discount, GST and additional charges separately; these affect the payable, not the product selling price.</p></div>
            <div className="supplier-adjustment-grid">
              <label>CGST (₹)<input type="number" min="0" step="0.01" value={adjustments.cgst} placeholder="0.00" onChange={(event) => updateAdjustment("cgst", event.target.value)} /></label>
              <label>SGST (₹)<input type="number" min="0" step="0.01" value={adjustments.sgst} placeholder="0.00" onChange={(event) => updateAdjustment("sgst", event.target.value)} /></label>
              <label>IGST (₹)<input type="number" min="0" step="0.01" value={adjustments.igst} placeholder="0.00" onChange={(event) => updateAdjustment("igst", event.target.value)} /></label>
              <label>Discount (₹)<input type="number" min="0" step="0.01" value={adjustments.discount} placeholder="0.00" onChange={(event) => updateAdjustment("discount", event.target.value)} /></label>
              <label>Additional charges (₹)<input type="number" min="0" step="0.01" value={adjustments.charges} placeholder="0.00" onChange={(event) => updateAdjustment("charges", event.target.value)} /></label>
            </div>
            <div className="supplier-payable-preview">
              <span>Accepted goods subtotal <strong>₹{goodsSubtotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong></span>
              <span>Discount <strong>− ₹{adjustmentAmounts.discount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong></span>
              <span>GST + charges <strong>+ ₹{(adjustmentAmounts.cgst + adjustmentAmounts.sgst + adjustmentAmounts.igst + adjustmentAmounts.charges).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong></span>
              <span className="supplier-payable-total">Net supplier payable <strong>₹{netPayablePreview.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong></span>
            </div>
          </section>
          </fieldset>
          <div className="supplier-form-footer">
            <span><MapPin size={15} /> {selectedLocation?.name || selectedLocation?.locationName || "Select an inventory location"}</span>
            <button type="submit" className="admin-primary-button" disabled={savingDraft || loadingMaster || !activeSuppliers.length || !locations.length || (!pendingDraftPayload && !lines.length)}>
              {savingDraft ? "Saving draft..." : pendingDraftPayload ? "Retry Same Draft" : "Save as Draft"}
            </button>
          </div>
        </form>
      )}

      {activeTab === "drafts" && (
        <section className="supplier-list-card">
          <div className="supplier-section-heading"><div><h2>Drafts awaiting review</h2><p>Open a draft, verify quantities and confirm it to post accepted stock.</p></div><button type="button" className="admin-secondary-button" onClick={loadReceipts} disabled={receiptsLoading}><RefreshCw size={15} /> Refresh</button></div>
          {receiptsLoading ? <p className="supplier-muted">Loading drafts...</p> : drafts.length === 0 ? <div className="supplier-empty-products"><ClipboardList size={28} /><strong>No drafts awaiting review</strong><span>Saved stock receipts will appear here.</span></div> :
            <div className="supplier-receipt-list">{drafts.map((row) => <article key={row.id} className="supplier-receipt-row"><div><strong>{row.receiptNumber}</strong><span>{row.supplierName} · {row.createdAt ? new Date(row.createdAt).toLocaleString("en-IN") : "Date unavailable"}</span></div><span className="supplier-status draft">Draft</span><button type="button" className="admin-primary-button" onClick={() => openReview(row.id)}>Review Draft</button></article>)}</div>}
        </section>
      )}

      {activeTab === "history" && (
        <section className="supplier-list-card">
          <div className="supplier-section-heading"><div><h2>Receipt History</h2><p>View confirmed and cancelled receipts for the selected inventory location.</p></div><button type="button" className="admin-secondary-button" onClick={loadReceipts} disabled={receiptsLoading}><RefreshCw size={15} /> Refresh</button></div>
          {receiptsLoading ? <p className="supplier-muted">Loading receipt history...</p> : completed.length === 0 ? <p className="supplier-muted">No completed receipts at this location yet.</p> :
            <div className="supplier-receipt-list">{completed.map((row) => <article key={row.id} className="supplier-receipt-row"><div><strong>{row.receiptNumber}</strong><span>{row.supplierName} · {row.createdAt ? new Date(row.createdAt).toLocaleString("en-IN") : "Date unavailable"}</span></div><span className={"supplier-status " + (row.status === "CONFIRMED" ? "confirmed" : "cancelled")}>{row.status}</span><button type="button" className="admin-secondary-button" onClick={() => openReview(row.id)}>Details</button></article>)}</div>}
        </section>
      )}

      {pickerOpen && createPortal((
        <div className="supplier-picker-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPickerOpen(false); }}>
          <section className="supplier-picker-panel" role="dialog" aria-modal="true" aria-labelledby="supplier-picker-title">
            <header><div><h2 id="supplier-picker-title">Select Products</h2><p>Search the existing catalogue and add one or more variants to this receipt.</p></div><button type="button" onClick={() => setPickerOpen(false)} aria-label="Close product picker"><X /></button></header>
            <form className="supplier-picker-search" onSubmit={searchProducts}><Search size={18} /><input type="search" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Type to search by product, brand, category or product ID..." aria-label="Search products as you type" /><button type="button" className="admin-secondary-button" onClick={openNewProduct}><Plus size={15} /> Create New Product</button></form>
            <div className="supplier-picker-results">
              {productsLoading ? <p className="supplier-muted">Loading catalogue...</p> : products.length === 0 ? <div className="supplier-empty-products"><Package size={28} /><strong>No active products found</strong><span>Try another search or create a new product.</span></div> :
                products.map((product) => {
                  const productBalances = pickerStockBalances.filter((balance) => String(balance.productId) === String(product.id));
                  const stockTotals = productBalances.reduce((totals, balance) => ({
                    onHand: totals.onHand + Number(balance.onHandQuantity || 0),
                    reserved: totals.reserved + Number(balance.reservedQuantity || 0),
                    available: totals.available + Number(balance.availableQuantity ?? (Number(balance.onHandQuantity || 0) - Number(balance.reservedQuantity || 0))),
                  }), { onHand: 0, reserved: 0, available: 0 });
                  return <article className="supplier-picker-product" key={product.id}>
                    <button type="button" className="supplier-picker-product-head" onClick={() => showVariants(product)}>
                      <div className="supplier-picker-product-image">{product.imageUrl ? <img src={product.imageUrl} alt="" /> : <Package size={22} />}</div>
                      <div><strong>{titleOf(product)}</strong><span>{product.category || "Uncategorised"} · {product.gender || "Gender not set"} · ID {product.id}</span><span className="supplier-picker-stock-summary">{pickerStockLoading ? "Loading stock..." : pickerStockError ? "Stock unavailable" : `On hand ${stockTotals.onHand} · Reserved ${stockTotals.reserved} · Available ${stockTotals.available}`}</span></div>
                      <span>Choose variant <ChevronRight size={15} /></span>
                    </button>

                  </article>;
                })}
            </div>
            <footer><span>{lines.length} variant{lines.length === 1 ? "" : "s"} already selected</span><div><button type="button" className="admin-secondary-button" disabled={productPage === 0 || productsLoading} onClick={() => loadProducts(productPage - 1, productSearch.trim())}><ChevronLeft size={15} /> Previous</button><button type="button" className="admin-secondary-button" disabled={productPageInfo.last || productsLoading} onClick={() => loadProducts(productPage + 1, productSearch.trim())}>Next <ChevronRight size={15} /></button><button type="button" className="admin-primary-button" onClick={() => setPickerOpen(false)}>Done</button></div></footer>
          </section>
        </div>
      ), document.body)}

      {pickerOpen && expandedProductId != null && createPortal((() => {
        const product = products.find((row) => String(row.id) === String(expandedProductId));
        const variants = variantCache[expandedProductId] || [];
        const productBalances = pickerStockBalances.filter((balance) => String(balance.productId) === String(expandedProductId));
        return product ? (
          <div className="supplier-variant-dialog-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setExpandedProductId(null); }}>
            <section className="supplier-variant-dialog" role="dialog" aria-modal="true" aria-labelledby="supplier-variant-dialog-title">
              <header>
                <div><span className="supplier-variant-dialog-eyebrow">SELECT A VARIANT</span><h2 id="supplier-variant-dialog-title">{titleOf(product)}</h2><p>{product.category || "Uncategorised"} · Product ID {product.id}</p></div>
                <button type="button" onClick={() => setExpandedProductId(null)} aria-label="Close variant selection"><X /></button>
              </header>
              <div className="supplier-variant-dialog-body">
                {variantLoadingId === product.id ? <div className="supplier-variant-dialog-empty">Loading variants...</div> : variants.length === 0 ? <div className="supplier-variant-dialog-empty">No active variants for this product. Add a variant in POS product management.</div> :
                  variants.map((variant) => {
                    const balance = productBalances.find((row) => String(row.variantId) === String(variant.id));
                    const onHand = Number(balance?.onHandQuantity || 0);
                    const reserved = Number(balance?.reservedQuantity || 0);
                    const available = Number(balance?.availableQuantity ?? (onHand - reserved));
                    const alreadyAdded = lines.some((line) => Number(line.variantId) === Number(variant.id));
                    return <article key={variant.id} className="supplier-variant-dialog-row">
                      <div className="supplier-variant-dialog-details"><strong>{variant.variantName || "Variant"}</strong><span>SKU {variant.sku || "—"}{variant.barcode ? " · " + variant.barcode : ""}</span><span className="supplier-variant-dialog-price">Selling ₹{Number(variant.sellingPriceOverride ?? variant.selling_price_override ?? product.price ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                        <div className="supplier-variant-dialog-stock">{pickerStockLoading ? "Loading stock..." : pickerStockError ? "Stock unavailable" : <><span>On hand <b>{onHand}</b></span><span>Reserved <b>{reserved}</b></span><span>Available <b>{available}</b></span></>}</div>
                      </div>
                      <button type="button" className="supplier-picker-add-receipt-button" disabled={alreadyAdded} onClick={() => addVariantToReceipt(product, variant)}>{alreadyAdded ? "Already added" : <><Plus size={15} /> Add to receipt</>}</button>
                    </article>;
                  })}
              </div>
              <footer><span>{lines.length} variant{lines.length === 1 ? "" : "s"} in this receipt</span><button type="button" className="admin-secondary-button" onClick={() => setExpandedProductId(null)}>Close</button></footer>
            </section>
          </div>
        ) : null;
      })(), document.body)}
      {newProductOpen && createPortal((
        <div className="supplier-picker-overlay supplier-new-product-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !newProductSaving) setNewProductOpen(false); }}>
          <section className="supplier-new-product-panel" role="dialog" aria-modal="true" aria-labelledby="supplier-new-product-title">
            <header><div><h2 id="supplier-new-product-title">Create New Product</h2><p>Uses the POS catalogue model. The product and first variant start with zero stock.</p></div><button type="button" onClick={() => !newProductSaving && setNewProductOpen(false)} aria-label="Close new product form"><X /></button></header>
            <form onSubmit={createProductForReceipt}>
              {newProductError && <div className="supplier-inline-error"><AlertCircle size={16} />{newProductError}</div>}
              <div className="supplier-new-product-grid">
                <label>Category<select value={newProduct.category} onChange={(event) => setNewProduct((current) => ({ ...current, category: event.target.value, gender: "", specifications: {}, size: "", color: "" }))} required><option value="">Choose category</option>{POS_PRODUCT_CATEGORIES.map((value) => <option key={value}>{value}</option>)}</select></label>
                {!String(newProduct.category || "").toLowerCase().includes("lens") && <label>Gender<select value={newProduct.gender} onChange={(event) => setNewProduct((current) => ({ ...current, gender: event.target.value }))} required><option value="">Choose gender</option>{POS_PRODUCT_GENDERS.map((value) => <option key={value}>{value}</option>)}</select></label>}
                {(POS_PRODUCT_SPECIFICATIONS[newProduct.category] || []).map((field) => <label key={field.key}>{field.label}{newProduct.category.toLowerCase().includes("contact lens") && field.key === "power" ? " *" : ""}<input list={"supplier-spec-" + field.key} value={newProduct.specifications[field.key] || ""} onChange={(event) => setNewProduct((current) => ({ ...current, specifications: { ...current.specifications, [field.key]: event.target.value } }))} placeholder={"Enter " + field.label.toLowerCase()} required={newProduct.category.toLowerCase().includes("contact lens") && field.key === "power"} /><datalist id={"supplier-spec-" + field.key}>{(field.options || []).map((option) => <option key={option} value={option} />)}</datalist></label>)}
                <label>Selling price (₹)<input type="number" min="0" step="0.01" value={newProduct.price} onChange={(event) => setNewProduct((current) => ({ ...current, price: event.target.value }))} required /></label>
                {!String(newProduct.category || "").toLowerCase().includes("lens") && newProduct.category !== "Accessories" && <><label>First variant size<select value={newProduct.size} onChange={(event) => setNewProduct((current) => ({ ...current, size: event.target.value }))} required><option value="">Select size</option>{POS_VARIANT_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}</select></label>
                <label>First variant colour<input value={newProduct.color} onChange={(event) => setNewProduct((current) => ({ ...current, color: event.target.value }))} maxLength={80} placeholder="Enter colour" required /></label></>}
                <label className="supplier-new-product-full">Description<textarea rows="3" value={newProduct.description} onChange={(event) => setNewProduct((current) => ({ ...current, description: event.target.value }))} maxLength={1000} /></label>
              </div>
              <div className="supplier-new-product-stock-note"><AlertCircle size={16} /> Opening stock is forced to zero. The receipt confirmation is the only action that adds accepted stock.</div>
              <footer><button type="button" className="admin-secondary-button" onClick={() => setNewProductOpen(false)} disabled={newProductSaving}>Cancel</button><button type="submit" className="admin-primary-button" disabled={newProductSaving}>{newProductSaving ? "Creating..." : "Create Product & Add Variant"}</button></footer>
            </form>
          </section>
        </div>
      ), document.body)}

      {reviewLoading && <div className="supplier-review-overlay"><div className="supplier-review-panel">Loading receipt details...</div></div>}
      {reviewReceipt && (
        <div className="supplier-review-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeReview(); }}>
          <section className="supplier-review-panel" role="dialog" aria-modal="true" aria-labelledby="supplier-review-title">
            <header><div><h2 id="supplier-review-title">{reviewReceipt.receiptNumber} · {reviewReceipt.status}</h2><p>{reviewReceipt.supplierName} · {reviewReceipt.createdAt ? new Date(reviewReceipt.createdAt).toLocaleString("en-IN") : "Date unavailable"}</p></div><button type="button" onClick={() => setReviewReceipt(null)} aria-label="Close receipt review"><X /></button></header>
            <div className="supplier-review-meta"><span>Location: {reviewReceipt.locationId}</span><span>Reason: {reviewReceipt.reason}</span><span>Created by: {reviewReceipt.createdBy || "—"}</span></div>
            {reviewReceipt.supplierBill && <div className="supplier-selected-summary"><FileText size={17} /><div><strong>Supplier payable · {reviewReceipt.supplierBill.supplierBillReference}</strong><span>Bill amount ₹{Number(reviewReceipt.supplierBill.supplierBillAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })} · Outstanding ₹{Number(reviewReceipt.supplierBill.outstandingAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span></div></div>}
            <div className="supplier-review-table-wrap"><table className="admin-table"><thead><tr><th>Product / Variant</th><th>Expected</th><th>Received</th><th>Accepted</th><th>Damaged</th><th>Missing</th><th>Selling price</th><th>Purchase cost (pre-GST)</th><th>Accepted value</th></tr></thead><tbody>{(reviewReceipt.items || []).map((item) => <tr key={item.id}><td><strong>{item.productName}</strong><small>{item.variantName} · {item.sku}</small></td><td>{item.expectedQuantity}</td><td>{item.receivedQuantity}</td><td>{item.acceptedQuantity}</td><td>{item.damagedQuantity}</td><td>{item.missingQuantity}</td><td>₹{Number(item.sellingPrice || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td><td>₹{Number(item.unitCost || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td><td>₹{(Number(item.acceptedQuantity || 0) * Number(item.unitCost || 0)).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td></tr>)}</tbody></table></div>
            <div className="supplier-payable-preview supplier-review-payable">
              <span>Accepted goods subtotal <strong>₹{Number(reviewReceipt.goodsSubtotal || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong></span>
              <span>Discount <strong>− ₹{Number(reviewReceipt.discount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong></span>
              <span>CGST / SGST / IGST <strong>₹{(Number(reviewReceipt.cgst || 0) + Number(reviewReceipt.sgst || 0) + Number(reviewReceipt.igst || 0)).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong></span>
              <span>Additional charges <strong>₹{Number(reviewReceipt.charges || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong></span>
              <span className="supplier-payable-total">Net supplier payable <strong>₹{Number(reviewReceipt.supplierBill?.supplierBillAmount ?? reviewReceipt.netPayable ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong></span>
            </div>
            {reviewReceipt.status === "DRAFT" ? <div className="supplier-review-actions"><label>Admin password to authorize confirmation<input type="password" autoComplete="current-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label><div><button type="button" className="admin-secondary-button" onClick={() => setReviewReceipt(null)} disabled={confirming}>Close</button><button type="button" className="admin-secondary-button" onClick={cancelReceipt} disabled={confirming || !confirmPassword.trim()}>Cancel Draft</button><button type="button" className="admin-primary-button" onClick={confirmReceipt} disabled={confirming || !confirmPassword.trim()}><CheckCircle2 size={16} /> {confirming ? "Processing..." : "Confirm Receipt & Post Payable"}</button></div></div> :
              <div className="supplier-review-actions"><span className={"supplier-status " + (reviewReceipt.status === "CONFIRMED" ? "confirmed" : "cancelled")}>{reviewReceipt.status}</span><button type="button" className="admin-secondary-button" onClick={() => setReviewReceipt(null)}>Close</button></div>}
          </section>
        </div>
      )}
    </section>
  );
}

export default SupplierManagementPage;
