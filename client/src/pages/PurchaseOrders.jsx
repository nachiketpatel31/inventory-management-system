import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import ConfirmDialog from "../components/ConfirmDialog";
import PurchaseStatusBadge from "../components/PurchaseStatusBadge";
import {
  PO_STATUSES,
  calculateLineAmounts,
  calculateOrderTotals,
  formatCurrency,
  formatDate,
  formatQuantity,
} from "../utils/purchaseHelpers";
import "../styles/purchase.css";

function createEmptyLine() {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    product_id: "",
    quantity: "1",
    unit_price: "",
    gst_rate: "0",
  };
}

function getTodayDateString() {
  return new Date().toISOString().slice(0, 10);
}

function PurchaseOrders({ permissions }) {
  const navigate = useNavigate();
  const location = useLocation();

  const canManagePO = permissions?.canManagePurchaseOrders === true;
  const canApprovePO = permissions?.canApprovePurchaseOrders === true;
  const canReceiveGoods = permissions?.canReceiveGoods === true;

  const [orders, setOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const initialPrefill = location.state?.prefillItems;
  const hasPrefill =
    Array.isArray(initialPrefill) && initialPrefill.length > 0 && canManagePO;

  const [showForm, setShowForm] = useState(hasPrefill);
  const [editingOrder, setEditingOrder] = useState(null);

  const [supplierId, setSupplierId] = useState("");
  const [orderDate, setOrderDate] = useState(getTodayDateString());
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState("");
  const [notes, setNotes] = useState(
    hasPrefill
      ? location.state?.prefillNotes || "Created from Restocking Alerts"
      : ""
  );
  const [items, setItems] = useState(() =>
    hasPrefill
      ? initialPrefill.map((entry, idx) => ({
          key: `prefill-${idx}-${entry.product_id}`,
          product_id: String(entry.product_id),
          quantity: String(entry.quantity || 1),
          unit_price: String(entry.unit_price ?? 0),
          gst_rate: String(entry.gst_rate ?? 0),
        }))
      : [createEmptyLine()]
  );

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [supplierFilter, setSupplierFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [confirmAction, setConfirmAction] = useState(null);
  const [actionReason, setActionReason] = useState("");
  const [processingAction, setProcessingAction] = useState(false);

  useEffect(() => {
    fetchData();
    if (hasPrefill) {
      navigate(location.pathname, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fetchData() {
    setLoading(true);
    setError("");

    try {
      const [ordersRes, suppliersRes, productsRes] = await Promise.all([
        supabase
          .from("purchase_orders")
          .select("*, po_items(id, product_id, quantity, received_qty)")
          .order("created_at", { ascending: false }),
        supabase
          .from("suppliers")
          .select("id, company_name, contact_person, active")
          .order("company_name"),
        supabase
          .from("products")
          .select("id, name, sku, unit, cost_price, gst_rate, active")
          .eq("active", true)
          .order("name"),
      ]);

      if (ordersRes.error) throw ordersRes.error;
      if (suppliersRes.error) throw suppliersRes.error;
      if (productsRes.error) throw productsRes.error;

      setOrders(ordersRes.data || []);
      setSuppliers(suppliersRes.data || []);
      setProducts(productsRes.data || []);
    } catch (err) {
      setError(err.message || "Unable to load purchase orders.");
    } finally {
      setLoading(false);
    }
  }

  const supplierMap = useMemo(() => {
    const map = new Map();
    suppliers.forEach((s) => map.set(String(s.id), s));
    return map;
  }, [suppliers]);

  const productMap = useMemo(() => {
    const map = new Map();
    products.forEach((p) => map.set(String(p.id), p));
    return map;
  }, [products]);

  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => s.active),
    [suppliers]
  );

  const previewTotals = useMemo(() => calculateOrderTotals(items), [items]);

  const filteredOrders = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    const list = orders.filter((po) => {
      const supplierName =
        supplierMap.get(String(po.supplier_id))?.company_name || "";

      const matchesSearch =
        !query ||
        `${po.po_number} ${supplierName} ${po.notes || ""}`
          .toLowerCase()
          .includes(query);

      const matchesStatus =
        statusFilter === "all" || po.status === statusFilter;

      const matchesSupplier =
        supplierFilter === "all" ||
        String(po.supplier_id) === String(supplierFilter);

      return matchesSearch && matchesStatus && matchesSupplier;
    });

    list.sort((a, b) => {
      if (sortBy === "oldest") {
        return new Date(a.created_at) - new Date(b.created_at);
      }
      if (sortBy === "amount-high") {
        return Number(b.grand_total || 0) - Number(a.grand_total || 0);
      }
      if (sortBy === "amount-low") {
        return Number(a.grand_total || 0) - Number(b.grand_total || 0);
      }
      if (sortBy === "delivery-asc") {
        return (a.expected_delivery_date || "9999-12-31").localeCompare(
          b.expected_delivery_date || "9999-12-31"
        );
      }
      return new Date(b.created_at) - new Date(a.created_at);
    });

    return list;
  }, [orders, searchTerm, statusFilter, supplierFilter, sortBy, supplierMap]);

  const summary = useMemo(() => {
    const pendingCount = orders.filter((po) =>
      ["Draft", "Pending", "Approved", "Partially Received"].includes(po.status)
    ).length;
    const receivedCount = orders.filter((po) => po.status === "Received").length;
    const totalValue = orders
      .filter((po) => po.status !== "Cancelled")
      .reduce((sum, po) => sum + Number(po.grand_total || 0), 0);

    return {
      total: orders.length,
      open: pendingCount,
      received: receivedCount,
      totalValue,
    };
  }, [orders]);

  function openNewOrderForm() {
    if (!canManagePO) {
      setError("You do not have permission to create purchase orders.");
      return;
    }
    setEditingOrder(null);
    setSupplierId("");
    setOrderDate(getTodayDateString());
    setExpectedDeliveryDate("");
    setNotes("");
    setItems([createEmptyLine()]);
    setShowForm(true);
    setError("");
    setSuccess("");
  }

  async function openEditDraftForm(po) {
    if (!canManagePO || po.status !== "Draft") {
      setError("Only Draft purchase orders can be edited.");
      return;
    }

    setError("");
    setSuccess("");

    const { data: poItems, error: itemsError } = await supabase
      .from("po_items")
      .select("*")
      .eq("po_id", po.id)
      .order("id");

    if (itemsError) {
      setError(itemsError.message);
      return;
    }

    setEditingOrder(po);
    setSupplierId(String(po.supplier_id));
    setOrderDate(po.order_date || getTodayDateString());
    setExpectedDeliveryDate(po.expected_delivery_date || "");
    setNotes(po.notes || "");
    setItems(
      (poItems && poItems.length > 0 ? poItems : [createEmptyLine()]).map(
        (item, idx) => ({
          key: `edit-${item.id || idx}`,
          product_id: String(item.product_id || ""),
          quantity: String(item.quantity ?? "1"),
          unit_price: String(item.unit_price ?? "0"),
          gst_rate: String(item.gst_rate ?? "0"),
        })
      )
    );
    setShowForm(true);
  }

  function resetForm() {
    setEditingOrder(null);
    setSupplierId("");
    setOrderDate(getTodayDateString());
    setExpectedDeliveryDate("");
    setNotes("");
    setItems([createEmptyLine()]);
    setShowForm(false);
  }

  function handleLineProductChange(index, nextProductId) {
    const product = productMap.get(String(nextProductId));
    setItems((prev) =>
      prev.map((row, i) => {
        if (i !== index) return row;
        return {
          ...row,
          product_id: nextProductId,
          unit_price: product ? String(product.cost_price ?? 0) : row.unit_price,
          gst_rate: product ? String(product.gst_rate ?? 0) : row.gst_rate,
        };
      })
    );
  }

  function handleLineFieldChange(index, field, value) {
    setItems((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row))
    );
  }

  function addLineItem() {
    setItems((prev) => [...prev, createEmptyLine()]);
  }

  function removeLineItem(index) {
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));
  }

  function validateOrderForm() {
    if (!supplierId) return "Please select a supplier.";
    if (!orderDate) return "Order date is required.";
    if (expectedDeliveryDate && expectedDeliveryDate < orderDate) {
      return "Expected delivery date cannot be earlier than order date.";
    }
    if (items.length === 0) return "Add at least one product to the order.";

    const seenProducts = new Set();
    for (let i = 0; i < items.length; i += 1) {
      const row = items[i];
      if (!row.product_id) {
        return `Select a product for row ${i + 1}.`;
      }
      if (seenProducts.has(String(row.product_id))) {
        return "Each product can only appear once per purchase order. Combine quantities on one line.";
      }
      seenProducts.add(String(row.product_id));

      const qty = Number(row.quantity);
      const price = Number(row.unit_price);
      const gst = Number(row.gst_rate || 0);

      if (!Number.isFinite(qty) || qty <= 0) {
        return `Enter a quantity greater than 0 for row ${i + 1}.`;
      }
      if (!Number.isFinite(price) || price < 0) {
        return `Enter a valid unit price (0 or greater) for row ${i + 1}.`;
      }
      if (!Number.isFinite(gst) || gst < 0 || gst > 100) {
        return `GST rate must be between 0% and 100% for row ${i + 1}.`;
      }
    }

    return null;
  }

  async function saveOrder(targetStatus = "Draft") {
    if (!canManagePO) {
      setError("You do not have permission to manage purchase orders.");
      return;
    }

    setError("");
    setSuccess("");

    const validationError = validateOrderForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);

    try {
      let poId = editingOrder?.id;

      const headerPayload = {
        supplier_id: Number(supplierId),
        order_date: orderDate,
        expected_delivery_date: expectedDeliveryDate || null,
        notes: notes.trim() || null,
      };

      if (editingOrder) {
        const { error: updateError } = await supabase
          .from("purchase_orders")
          .update(headerPayload)
          .eq("id", editingOrder.id);

        if (updateError) throw updateError;

        const { error: clearError } = await supabase
          .from("po_items")
          .delete()
          .eq("po_id", editingOrder.id);

        if (clearError) throw clearError;
      } else {
        const { data: createdPo, error: insertError } = await supabase
          .from("purchase_orders")
          .insert([{ ...headerPayload, status: "Draft" }])
          .select("id, po_number")
          .single();

        if (insertError) throw insertError;
        poId = createdPo.id;
      }

      const itemRows = items.map((row) => ({
        po_id: poId,
        product_id: Number(row.product_id),
        quantity: Number(row.quantity),
        unit_price: Number(row.unit_price),
        gst_rate: Number(row.gst_rate || 0),
      }));

      const { error: itemsInsertError } = await supabase
        .from("po_items")
        .insert(itemRows);

      if (itemsInsertError) throw itemsInsertError;

      if (targetStatus !== "Draft") {
        const { error: statusError } = await supabase
          .from("purchase_orders")
          .update({ status: targetStatus })
          .eq("id", poId);

        if (statusError) throw statusError;
      }

      setSuccess(
        editingOrder
          ? `Purchase order ${editingOrder.po_number} updated (${targetStatus})!`
          : `Purchase order created (${targetStatus})!`
      );
      resetForm();
      await fetchData();
    } catch (err) {
      setError(err.message || "Unable to save purchase order.");
    } finally {
      setSaving(false);
    }
  }

  function isCancellable(po) {
    if (!["Draft", "Pending", "Approved"].includes(po.status)) return false;
    const anyReceived = (po.po_items || []).some(
      (item) => Number(item.received_qty || 0) > 0
    );
    return !anyReceived;
  }

  async function executeConfirmedAction() {
    if (!confirmAction) return;

    const { po, nextStatus } = confirmAction;
    setProcessingAction(true);
    setError("");
    setSuccess("");

    try {
      const updatePayload = { status: nextStatus };
      if (nextStatus === "Cancelled") {
        updatePayload.cancellation_reason = actionReason.trim() || null;
      }

      const { error: updateError } = await supabase
        .from("purchase_orders")
        .update(updatePayload)
        .eq("id", po.id);

      if (updateError) throw updateError;

      setSuccess(`Purchase order ${po.po_number} is now ${nextStatus}.`);
      setConfirmAction(null);
      setActionReason("");
      await fetchData();
    } catch (err) {
      setError(err.message || "Unable to update purchase order status.");
    } finally {
      setProcessingAction(false);
    }
  }

  return (
    <div className="page-container">
      <div className="product-page-header">
        <div>
          <h1>Purchase Orders</h1>
          <p>Create, review, approve, and track supplier purchase orders.</p>
        </div>

        <div className="purchase-header-actions">
          <button
            type="button"
            className="purchase-secondary-button"
            onClick={fetchData}
            disabled={loading}
          >
            ↻ Refresh
          </button>

          {canManagePO && (
            <button
              type="button"
              className="add-product-button"
              onClick={showForm ? resetForm : openNewOrderForm}
            >
              {showForm ? "Cancel" : "+ New Purchase Order"}
            </button>
          )}
        </div>
      </div>

      {success && <div className="product-message success">{success}</div>}
      {error && <div className="product-message error">{error}</div>}

      <div className="purchase-summary-grid">
        <div className="stock-summary-card">
          <h3>Total Purchase Orders</h3>
          <h2>{summary.total}</h2>
        </div>
        <div className="stock-summary-card">
          <h3>Open / Active Orders</h3>
          <h2>{summary.open}</h2>
        </div>
        <div className="stock-summary-card">
          <h3>Fully Received</h3>
          <h2>{summary.received}</h2>
        </div>
        <div className="stock-summary-card">
          <h3>Total PO Value</h3>
          <h2>{formatCurrency(summary.totalValue)}</h2>
        </div>
      </div>

      {showForm && canManagePO && (
        <div className="product-form-card">
          <h3>
            {editingOrder
              ? `Edit Draft Purchase Order (${editingOrder.po_number})`
              : "Create Purchase Order"}
          </h3>

          <div className="product-form-grid">
            <div className="product-form-group">
              <label>Supplier *</label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                required
              >
                <option value="">Select active supplier</option>
                {activeSuppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.company_name} ({supplier.contact_person})
                  </option>
                ))}
              </select>
            </div>

            <div className="product-form-group">
              <label>Order Date *</label>
              <input
                type="date"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                required
              />
            </div>

            <div className="product-form-group">
              <label>Expected Delivery Date</label>
              <input
                type="date"
                value={expectedDeliveryDate}
                min={orderDate}
                onChange={(e) => setExpectedDeliveryDate(e.target.value)}
              />
            </div>

            <div className="product-form-group">
              <label>Order Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Payment terms, delivery slot, or instructions..."
              />
            </div>
          </div>

          <div style={{ marginTop: "24px" }}>
            <div className="purchase-card-header">
              <h3 style={{ margin: 0, fontSize: "15px" }}>Order Items</h3>
              <button
                type="button"
                className="purchase-secondary-button"
                onClick={addLineItem}
              >
                + Add Product Row
              </button>
            </div>

            <div style={{ overflowX: "auto" }}>
              <table className="purchase-line-items-table">
                <thead>
                  <tr>
                    <th style={{ minWidth: "230px" }}>Product *</th>
                    <th style={{ width: "110px" }}>Quantity *</th>
                    <th style={{ width: "130px" }}>Unit Price (₹) *</th>
                    <th style={{ width: "95px" }}>GST (%)</th>
                    <th>Line Subtotal</th>
                    <th>Line GST</th>
                    <th>Line Total</th>
                    <th style={{ width: "75px" }}>Remove</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((row, index) => {
                    const { lineSubtotal, lineGst, lineTotal } =
                      calculateLineAmounts(
                        row.quantity,
                        row.unit_price,
                        row.gst_rate
                      );

                    return (
                      <tr key={row.key}>
                        <td>
                          <select
                            value={row.product_id}
                            onChange={(e) =>
                              handleLineProductChange(index, e.target.value)
                            }
                          >
                            <option value="">Select product</option>
                            {products.map((product) => (
                              <option key={product.id} value={product.id}>
                                {product.name} ({product.sku}) - {product.unit}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={row.quantity}
                            onChange={(e) =>
                              handleLineFieldChange(index, "quantity", e.target.value)
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.unit_price}
                            onChange={(e) =>
                              handleLineFieldChange(index, "unit_price", e.target.value)
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={row.gst_rate}
                            onChange={(e) =>
                              handleLineFieldChange(index, "gst_rate", e.target.value)
                            }
                          />
                        </td>
                        <td>{formatCurrency(lineSubtotal)}</td>
                        <td>{formatCurrency(lineGst)}</td>
                        <td>
                          <strong>{formatCurrency(lineTotal)}</strong>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="purchase-danger-button"
                            style={{ padding: "6px 10px", fontSize: "12px" }}
                            disabled={items.length <= 1}
                            onClick={() => removeLineItem(index)}
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="purchase-totals-box">
              <div className="purchase-totals-row">
                <span>Subtotal (Server-verified on save)</span>
                <strong>{formatCurrency(previewTotals.subtotal)}</strong>
              </div>
              <div className="purchase-totals-row">
                <span>GST Total</span>
                <strong>{formatCurrency(previewTotals.gstTotal)}</strong>
              </div>
              <div className="purchase-totals-row grand">
                <span>Grand Total</span>
                <span>{formatCurrency(previewTotals.grandTotal)}</span>
              </div>
            </div>
          </div>

          <div className="product-form-actions">
            <button
              type="button"
              className="cancel-form-button"
              onClick={resetForm}
              disabled={saving}
            >
              Cancel
            </button>

            <button
              type="button"
              className="purchase-secondary-button"
              onClick={() => saveOrder("Draft")}
              disabled={saving}
            >
              {saving ? "Saving..." : "Save as Draft"}
            </button>

            <button
              type="button"
              className="save-product-button"
              onClick={() => saveOrder("Pending")}
              disabled={saving}
            >
              {saving ? "Submitting..." : "Submit Order (Pending)"}
            </button>
          </div>
        </div>
      )}

      <div className="product-filters">
        <div className="product-search">
          <input
            type="text"
            placeholder="Search PO number, supplier, or notes..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All Statuses</option>
          {PO_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>

        <select
          value={supplierFilter}
          onChange={(e) => setSupplierFilter(e.target.value)}
        >
          <option value="all">All Suppliers</option>
          {suppliers.map((supplier) => (
            <option key={supplier.id} value={supplier.id}>
              {supplier.company_name}
            </option>
          ))}
        </select>

        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="amount-high">Grand Total: High to Low</option>
          <option value="amount-low">Grand Total: Low to High</option>
          <option value="delivery-asc">Expected Delivery: Earliest</option>
        </select>

        <button
          type="button"
          className="clear-filters-button"
          onClick={() => {
            setSearchTerm("");
            setStatusFilter("all");
            setSupplierFilter("all");
            setSortBy("newest");
          }}
        >
          Clear Filters
        </button>
      </div>

      <div className="products-placeholder">
        <h3>Purchase Order History ({filteredOrders.length})</h3>

        {loading ? (
          <p>Loading purchase orders...</p>
        ) : filteredOrders.length === 0 ? (
          <div className="purchase-empty-state">
            {orders.length === 0
              ? "No purchase orders created yet."
              : "No purchase orders match your filters."}
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>PO Number</th>
                  <th>Supplier</th>
                  <th>Order Date</th>
                  <th>Expected Delivery</th>
                  <th>Items / Received</th>
                  <th>Subtotal</th>
                  <th>GST</th>
                  <th>Grand Total</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredOrders.map((po) => {
                  const supplier = supplierMap.get(String(po.supplier_id));
                  const lineItems = po.po_items || [];
                  const totalOrdered = lineItems.reduce(
                    (s, it) => s + Number(it.quantity || 0),
                    0
                  );
                  const totalReceived = lineItems.reduce(
                    (s, it) => s + Number(it.received_qty || 0),
                    0
                  );

                  return (
                    <tr key={po.id}>
                      <td>
                        <button
                          type="button"
                          className="purchase-link-button"
                          onClick={() => navigate(`/purchase-orders/${po.id}`)}
                        >
                          {po.po_number}
                        </button>
                      </td>
                      <td>{supplier?.company_name || `Supplier #${po.supplier_id}`}</td>
                      <td>{formatDate(po.order_date)}</td>
                      <td>{formatDate(po.expected_delivery_date)}</td>
                      <td>
                        {lineItems.length} lines ({formatQuantity(totalReceived)} /{" "}
                        {formatQuantity(totalOrdered)})
                      </td>
                      <td>{formatCurrency(po.subtotal)}</td>
                      <td>{formatCurrency(po.gst_total)}</td>
                      <td>
                        <strong>{formatCurrency(po.grand_total)}</strong>
                      </td>
                      <td>
                        <PurchaseStatusBadge status={po.status} />
                      </td>
                      <td>
                        <div className="product-action-buttons">
                          <button
                            type="button"
                            className="purchase-secondary-button"
                            style={{ padding: "6px 10px", fontSize: "12px" }}
                            onClick={() => navigate(`/purchase-orders/${po.id}`)}
                          >
                            Details
                          </button>

                          {canManagePO && po.status === "Draft" && (
                            <button
                              type="button"
                              className="edit-product-button"
                              onClick={() => openEditDraftForm(po)}
                            >
                              Edit
                            </button>
                          )}

                          {canManagePO && po.status === "Draft" && (
                            <button
                              type="button"
                              className="purchase-secondary-button"
                              style={{ padding: "6px 10px", fontSize: "12px" }}
                              onClick={() =>
                                setConfirmAction({
                                  po,
                                  nextStatus: "Pending",
                                  title: "Submit Purchase Order",
                                  message: `Submit ${po.po_number} for approval? Draft editing will be locked once submitted.`,
                                  confirmLabel: "Submit Order",
                                  variant: "primary",
                                })
                              }
                            >
                              Submit
                            </button>
                          )}

                          {canApprovePO && po.status === "Pending" && (
                            <button
                              type="button"
                              className="purchase-success-button"
                              style={{ padding: "6px 10px", fontSize: "12px" }}
                              onClick={() =>
                                setConfirmAction({
                                  po,
                                  nextStatus: "Approved",
                                  title: "Approve Purchase Order",
                                  message: `Approve ${po.po_number} (${formatCurrency(po.grand_total)}) so goods can be received against it?`,
                                  confirmLabel: "Approve Order",
                                  variant: "success",
                                })
                              }
                            >
                              Approve
                            </button>
                          )}

                          {canReceiveGoods &&
                            ["Approved", "Partially Received"].includes(po.status) && (
                              <button
                                type="button"
                                className="purchase-success-button"
                                style={{ padding: "6px 10px", fontSize: "12px" }}
                                onClick={() =>
                                  navigate(`/goods-receiving?poId=${po.id}`)
                                }
                              >
                                Receive
                              </button>
                            )}

                          {canManagePO && isCancellable(po) && (
                            <button
                              type="button"
                              className="deactivate-product-button"
                              onClick={() => {
                                setActionReason("");
                                setConfirmAction({
                                  po,
                                  nextStatus: "Cancelled",
                                  title: "Cancel Purchase Order",
                                  message: `Cancel ${po.po_number}? Cancelled orders cannot be reopened or received.`,
                                  confirmLabel: "Cancel Order",
                                  variant: "danger",
                                  askReason: true,
                                });
                              }}
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction?.title || "Confirm Action"}
        message={confirmAction?.message || ""}
        confirmLabel={confirmAction?.confirmLabel || "Confirm"}
        confirmVariant={confirmAction?.variant || "primary"}
        loading={processingAction}
        reasonLabel={confirmAction?.askReason ? "Cancellation Reason (Optional)" : ""}
        reasonValue={actionReason}
        onReasonChange={setActionReason}
        onCancel={() => {
          setConfirmAction(null);
          setActionReason("");
        }}
        onConfirm={executeConfirmedAction}
      />
    </div>
  );
}

export default PurchaseOrders;
