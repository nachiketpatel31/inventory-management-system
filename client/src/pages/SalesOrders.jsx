import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import SalesStatusBadge from "../components/SalesStatusBadge";
import {
  SO_STATUSES,
  calculateSalesLineAmounts,
  calculateSalesOrderTotals,
  checkStockAvailability,
  formatCurrency,
  formatDate,
  formatQuantity,
  formatSalesError,
  roundMoney,
  validateSalesOrderForm,
} from "../utils/salesHelpers";
import "../styles/sales.css";

const PAGE_SIZE = 10;

const todayISO = () => new Date().toISOString().slice(0, 10);

function createEmptyLine() {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    product_id: "",
    quantity: "1",
    unit_price: "",
    discount_percent: "0",
    gst_rate: "0",
  };
}

function SalesOrders({ permissions }) {
  const navigate = useNavigate();
  const canManageSalesOrders = permissions?.canManageSalesOrders === true;
  const canApplySalesDiscount = permissions?.canApplySalesDiscount === true;

  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [products, setProducts] = useState([]);
  const [stockRows, setStockRows] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editingOrder, setEditingOrder] = useState(null);

  const [customerId, setCustomerId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [orderDate, setOrderDate] = useState(todayISO());
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState([createEmptyLine()]);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [warehouseFilter, setWarehouseFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [page, setPage] = useState(1);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    fetchOrdersData();
  }, []);

  async function fetchOrdersData() {
    if (!supabase) {
      setError("Supabase is not configured.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const [ordersRes, customersRes, warehousesRes, productsRes, stockRes] =
        await Promise.all([
          supabase
            .from("sales_orders")
            .select("*")
            .order("created_at", { ascending: false }),
          supabase
            .from("customers")
            .select(
              "id, customer_name, phone, gstin, billing_address, shipping_address, status"
            )
            .order("customer_name", { ascending: true }),
          supabase
            .from("warehouses")
            .select("id, name, location")
            .order("name", { ascending: true }),
          supabase
            .from("products")
            .select("id, name, sku, unit, sell_price, gst_rate, active")
            .eq("active", true)
            .order("name", { ascending: true }),
          supabase
            .from("v_current_stock")
            .select("product_id, warehouse_id, current_stock"),
        ]);

      if (ordersRes.error) throw ordersRes.error;
      if (customersRes.error) throw customersRes.error;
      if (warehousesRes.error) throw warehousesRes.error;
      if (productsRes.error) throw productsRes.error;
      if (stockRes.error) throw stockRes.error;

      setOrders(ordersRes.data || []);
      setCustomers(customersRes.data || []);
      setWarehouses(warehousesRes.data || []);
      setProducts(productsRes.data || []);
      setStockRows(stockRes.data || []);
    } catch (err) {
      setError(formatSalesError(err, "Unable to load sales orders."));
    } finally {
      setLoading(false);
    }
  }

  const customerMap = useMemo(() => {
    const map = new Map();
    customers.forEach((c) => map.set(String(c.id), c));
    return map;
  }, [customers]);

  const warehouseMap = useMemo(() => {
    const map = new Map();
    warehouses.forEach((w) => map.set(String(w.id), w));
    return map;
  }, [warehouses]);

  const productMap = useMemo(() => {
    const map = new Map();
    products.forEach((p) => map.set(String(p.id), p));
    return map;
  }, [products]);

  const activeCustomers = useMemo(
    () => customers.filter((c) => c.status === "active"),
    [customers]
  );

  function getAvailableStock(productId, targetWarehouseId = warehouseId) {
    if (!productId || !targetWarehouseId) return 0;
    const match = stockRows.find(
      (row) =>
        String(row.product_id) === String(productId) &&
        String(row.warehouse_id) === String(targetWarehouseId)
    );
    return Number(match?.current_stock || 0);
  }

  const liveTotals = useMemo(
    () => calculateSalesOrderTotals(lines),
    [lines]
  );

  const liveShortages = useMemo(
    () => checkStockAvailability(lines, stockRows, warehouseId, products),
    [lines, stockRows, warehouseId, products]
  );

  const summary = useMemo(() => {
    let draftCount = 0;
    let activeCount = 0;
    let activeValue = 0;

    orders.forEach((order) => {
      if (order.status === "Draft") {
        draftCount += 1;
      } else if (
        ["Confirmed", "Processing", "Completed"].includes(order.status)
      ) {
        activeCount += 1;
        activeValue = roundMoney(activeValue + Number(order.grand_total || 0));
      }
    });

    return {
      totalOrders: orders.length,
      draftCount,
      activeCount,
      activeValue,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    const list = orders.filter((order) => {
      const custName = (
        customerMap.get(String(order.customer_id))?.customer_name || ""
      ).toLowerCase();
      const whName = (
        warehouseMap.get(String(order.warehouse_id))?.name || ""
      ).toLowerCase();

      const matchesSearch =
        !query ||
        (order.order_number || "").toLowerCase().includes(query) ||
        custName.includes(query) ||
        whName.includes(query);

      const matchesStatus =
        statusFilter === "all" || order.status === statusFilter;

      const matchesWarehouse =
        warehouseFilter === "all" ||
        String(order.warehouse_id) === String(warehouseFilter);

      const matchesFrom =
        !dateFrom || (order.order_date && order.order_date >= dateFrom);
      const matchesTo =
        !dateTo || (order.order_date && order.order_date <= dateTo);

      return (
        matchesSearch &&
        matchesStatus &&
        matchesWarehouse &&
        matchesFrom &&
        matchesTo
      );
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case "oldest":
          return new Date(a.order_date || 0) - new Date(b.order_date || 0);
        case "total-desc":
          return Number(b.grand_total || 0) - Number(a.grand_total || 0);
        case "number-asc":
          return (a.order_number || "").localeCompare(b.order_number || "");
        case "newest":
        default:
          return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      }
    });
  }, [
    orders,
    customerMap,
    warehouseMap,
    searchTerm,
    statusFilter,
    warehouseFilter,
    dateFrom,
    dateTo,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedOrders = filteredOrders.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  function resetForm() {
    setEditingOrder(null);
    setCustomerId("");
    setWarehouseId("");
    setOrderDate(todayISO());
    setExpectedDeliveryDate("");
    setDeliveryAddress("");
    setNotes("");
    setLines([createEmptyLine()]);
    setShowForm(false);
    setError("");
  }

  function handleCustomerChange(nextCustomerId) {
    setCustomerId(nextCustomerId);
    const cust = customerMap.get(String(nextCustomerId));
    if (cust && !deliveryAddress.trim()) {
      setDeliveryAddress(cust.shipping_address || cust.billing_address || "");
    }
  }

  function updateLine(key, field, value) {
    setLines((prev) =>
      prev.map((line) => {
        if (line.key !== key) return line;
        const next = { ...line, [field]: value };

        if (field === "product_id") {
          const prod = productMap.get(String(value));
          next.unit_price = prod ? String(prod.sell_price ?? 0) : "";
          next.gst_rate = prod ? String(prod.gst_rate ?? 0) : "0";
        }
        return next;
      })
    );
  }

  function removeLine(key) {
    setLines((prev) =>
      prev.length <= 1 ? prev : prev.filter((line) => line.key !== key)
    );
  }

  async function openEditOrder(order) {
    if (!canManageSalesOrders) {
      setError("You do not have permission to edit sales orders.");
      return;
    }
    if (order.status !== "Draft") {
      setError("Only Draft sales orders can be edited.");
      return;
    }

    setError("");
    setSuccess("");

    try {
      const { data: items, error: itemsError } = await supabase
        .from("sales_order_items")
        .select("*")
        .eq("sales_order_id", order.id)
        .order("id", { ascending: true });

      if (itemsError) throw itemsError;

      setEditingOrder(order);
      setCustomerId(String(order.customer_id));
      setWarehouseId(String(order.warehouse_id));
      setOrderDate(order.order_date || todayISO());
      setExpectedDeliveryDate(order.expected_delivery_date || "");
      setDeliveryAddress(order.delivery_address || "");
      setNotes(order.notes || "");
      setLines(
        (items || []).length > 0
          ? items.map((item) => ({
              key: `existing-${item.id}`,
              product_id: String(item.product_id),
              quantity: String(item.quantity),
              unit_price: String(item.unit_price),
              discount_percent: String(item.discount_percent ?? 0),
              gst_rate: String(item.gst_rate ?? 0),
            }))
          : [createEmptyLine()]
      );
      setShowForm(true);
    } catch (err) {
      setError(formatSalesError(err, "Unable to load order lines."));
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!canManageSalesOrders) {
      setError("You do not have permission to create or edit sales orders.");
      return;
    }

    const validationError = validateSalesOrderForm({
      customerId,
      warehouseId,
      orderDate,
      expectedDeliveryDate,
      items: lines,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);

    const headerPayload = {
      customer_id: Number(customerId),
      warehouse_id: Number(warehouseId),
      order_date: orderDate,
      expected_delivery_date: expectedDeliveryDate || null,
      delivery_address: deliveryAddress.trim() || null,
      notes: notes.trim() || null,
    };

    try {
      let targetOrderId;
      let orderNumber;

      if (editingOrder) {
        const { error: updateError } = await supabase
          .from("sales_orders")
          .update(headerPayload)
          .eq("id", editingOrder.id);

        if (updateError) throw updateError;
        targetOrderId = editingOrder.id;
        orderNumber = editingOrder.order_number;

        const { error: deleteItemsError } = await supabase
          .from("sales_order_items")
          .delete()
          .eq("sales_order_id", targetOrderId);

        if (deleteItemsError) throw deleteItemsError;
      } else {
        const { data: createdOrder, error: insertError } = await supabase
          .from("sales_orders")
          .insert([{ ...headerPayload, status: "Draft" }])
          .select("id, order_number")
          .single();

        if (insertError) throw insertError;
        targetOrderId = createdOrder.id;
        orderNumber = createdOrder.order_number;
      }

      const itemRows = lines.map((line) => ({
        sales_order_id: Number(targetOrderId),
        product_id: Number(line.product_id),
        quantity: Number(line.quantity),
        unit_price: Number(line.unit_price),
        discount_percent: canApplySalesDiscount
          ? Number(line.discount_percent || 0)
          : 0,
        gst_rate: Number(line.gst_rate || 0),
      }));

      const { error: insertItemsError } = await supabase
        .from("sales_order_items")
        .insert(itemRows);

      if (insertItemsError) {
        // Avoid leaving an empty orphan Draft header on creation failure
        if (!editingOrder) {
          await supabase
            .from("sales_orders")
            .delete()
            .eq("id", targetOrderId);
        }
        throw insertItemsError;
      }

      setSuccess(
        editingOrder
          ? `Draft order ${orderNumber} updated successfully.`
          : `Draft sales order ${orderNumber} created. Review and confirm it to deduct stock.`
      );
      resetForm();
      await fetchOrdersData();
    } catch (err) {
      setError(formatSalesError(err, "Unable to save sales order."));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="page-container">Loading sales orders...</div>;
  }

  return (
    <div className="page-container">
      <div className="product-page-header">
        <div>
          <h1>Sales Orders</h1>
          <p>
            Create draft sales orders, check live warehouse stock, and confirm
            orders to deduct inventory.
          </p>
        </div>

        <div className="sales-header-actions">
          <button
            type="button"
            className="sales-secondary-button"
            onClick={fetchOrdersData}
          >
            ↻ Refresh
          </button>

          {canManageSalesOrders && (
            <button
              type="button"
              className="add-product-button"
              onClick={() => (showForm ? resetForm() : setShowForm(true))}
            >
              {showForm ? "Close Form" : "+ New Sales Order"}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="notification error" role="alert">
          {error}
        </div>
      )}

      {success && (
        <div className="notification success" role="status">
          {success}
        </div>
      )}

      <div className="sales-summary-grid">
        <div className="stock-summary-card">
          <h3>Total Orders</h3>
          <h2>{summary.totalOrders}</h2>
        </div>

        <div className="stock-summary-card">
          <h3>Draft Orders</h3>
          <h2>{summary.draftCount}</h2>
        </div>

        <div className="stock-summary-card">
          <h3>Confirmed / Active</h3>
          <h2>{summary.activeCount}</h2>
        </div>

        <div className="stock-summary-card">
          <h3>Confirmed Order Value</h3>
          <h2 className="sales-amount-positive">
            {formatCurrency(summary.activeValue)}
          </h2>
        </div>
      </div>

      {canManageSalesOrders && showForm && (
        <div className="sales-card">
          <h2>
            {editingOrder
              ? `Edit Draft Order (${editingOrder.order_number})`
              : "Create Draft Sales Order"}
          </h2>

          <form onSubmit={handleSubmit}>
            <div className="product-form-grid">
              <div className="product-form-group">
                <label htmlFor="so_customer">Customer *</label>
                <select
                  id="so_customer"
                  value={customerId}
                  onChange={(e) => handleCustomerChange(e.target.value)}
                  required
                >
                  <option value="">Select Active Customer</option>
                  {activeCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.customer_name} ({c.phone})
                    </option>
                  ))}
                </select>
              </div>

              <div className="product-form-group">
                <label htmlFor="so_warehouse">Dispatch Warehouse *</label>
                <select
                  id="so_warehouse"
                  value={warehouseId}
                  onChange={(e) => setWarehouseId(e.target.value)}
                  required
                >
                  <option value="">Select Warehouse</option>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                      {w.location ? ` — ${w.location}` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="product-form-group">
                <label htmlFor="so_date">Order Date *</label>
                <input
                  id="so_date"
                  type="date"
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  required
                />
              </div>

              <div className="product-form-group">
                <label htmlFor="so_delivery_date">Expected Delivery Date</label>
                <input
                  id="so_delivery_date"
                  type="date"
                  value={expectedDeliveryDate}
                  min={orderDate}
                  onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                />
              </div>

              <div className="product-form-group">
                <label htmlFor="so_delivery_address">Delivery Address</label>
                <textarea
                  id="so_delivery_address"
                  rows={2}
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="Shipping / site delivery address"
                />
              </div>

              <div className="product-form-group">
                <label htmlFor="so_notes">Notes</label>
                <textarea
                  id="so_notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Special instructions or reference"
                />
              </div>
            </div>

            {warehouseId && liveShortages.length > 0 && (
              <div className="sales-warning-banner" role="alert">
                <strong>Stock warning:</strong> Insufficient stock in the
                selected warehouse for{" "}
                {liveShortages
                  .map(
                    (s) =>
                      `${s.product_name} (need ${formatQuantity(s.required)}, available ${formatQuantity(s.available)})`
                  )
                  .join(", ")}
                . You may save as Draft, but order confirmation will be blocked
                until stock is replenished.
              </div>
            )}

            <div className="sales-card-header" style={{ marginTop: "18px" }}>
              <h3>Order Line Items</h3>
              <button
                type="button"
                className="sales-secondary-button"
                onClick={() => setLines((prev) => [...prev, createEmptyLine()])}
              >
                + Add Line
              </button>
            </div>

            <div className="stock-table-wrapper">
              <table className="sales-lines-table">
                <thead>
                  <tr>
                    <th style={{ width: "26%" }}>Product</th>
                    <th>Available</th>
                    <th>Qty</th>
                    <th>Unit Price (₹)</th>
                    <th>Disc %</th>
                    <th>GST %</th>
                    <th>Line Total</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => {
                    const available = getAvailableStock(line.product_id);
                    const qty = Number(line.quantity || 0);
                    const lowStock =
                      Boolean(warehouseId) &&
                      Boolean(line.product_id) &&
                      qty > available;
                    const calc = calculateSalesLineAmounts(
                      line.quantity,
                      line.unit_price,
                      line.discount_percent,
                      line.gst_rate
                    );

                    return (
                      <tr key={line.key}>
                        <td>
                          <select
                            value={line.product_id}
                            onChange={(e) =>
                              updateLine(line.key, "product_id", e.target.value)
                            }
                            required
                          >
                            <option value="">Select Product</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.sku || p.unit || "item"})
                              </option>
                            ))}
                          </select>
                        </td>

                        <td>
                          {warehouseId && line.product_id ? (
                            <span
                              className={`sales-stock-pill ${lowStock ? "low" : "ok"}`}
                            >
                              {formatQuantity(available)}{" "}
                              {productMap.get(String(line.product_id))?.unit || ""}
                            </span>
                          ) : (
                            <span style={{ color: "#94a3b8", fontSize: "12px" }}>
                              -
                            </span>
                          )}
                        </td>

                        <td>
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={line.quantity}
                            onChange={(e) =>
                              updateLine(line.key, "quantity", e.target.value)
                            }
                            required
                          />
                        </td>

                        <td>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.unit_price}
                            onChange={(e) =>
                              updateLine(line.key, "unit_price", e.target.value)
                            }
                            required
                          />
                        </td>

                        <td>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            disabled={!canApplySalesDiscount}
                            value={line.discount_percent}
                            onChange={(e) =>
                              updateLine(
                                line.key,
                                "discount_percent",
                                e.target.value
                              )
                            }
                          />
                        </td>

                        <td>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={line.gst_rate}
                            onChange={(e) =>
                              updateLine(line.key, "gst_rate", e.target.value)
                            }
                          />
                        </td>

                        <td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                          {formatCurrency(calc.lineTotal)}
                        </td>

                        <td>
                          <button
                            type="button"
                            className="sales-danger-button"
                            style={{ padding: "6px 10px" }}
                            disabled={lines.length <= 1}
                            onClick={() => removeLine(line.key)}
                            aria-label="Remove line"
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

            <div className="sales-totals-panel">
              <div className="sales-totals-row">
                <span>Subtotal (Gross)</span>
                <strong>{formatCurrency(liveTotals.subtotal)}</strong>
              </div>
              <div className="sales-totals-row">
                <span>Discount (Pre-GST)</span>
                <strong>− {formatCurrency(liveTotals.discountTotal)}</strong>
              </div>
              <div className="sales-totals-row">
                <span>Taxable Value</span>
                <strong>{formatCurrency(liveTotals.taxableTotal)}</strong>
              </div>
              <div className="sales-totals-row">
                <span>GST</span>
                <strong>{formatCurrency(liveTotals.gstTotal)}</strong>
              </div>
              <div className="sales-totals-row grand">
                <span>Estimated Total</span>
                <span>{formatCurrency(liveTotals.grandTotal)}</span>
              </div>
              <small style={{ display: "block", marginTop: "8px", color: "#64748b", fontSize: "11px" }}>
                Final amounts are recalculated and enforced by database triggers
                when saved.
              </small>
            </div>

            <div className="product-form-actions" style={{ marginTop: "20px" }}>
              <button
                type="button"
                className="cancel-form-button"
                onClick={resetForm}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="save-product-button"
                disabled={saving}
              >
                {saving
                  ? "Saving..."
                  : editingOrder
                    ? "Update Draft Order"
                    : "Save Draft Order"}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="sales-card">
        <div className="sales-card-header">
          <h2>All Sales Orders ({filteredOrders.length})</h2>
        </div>

        <div className="product-filters">
          <input
            type="text"
            placeholder="Search order #, customer, or warehouse..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
          />

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Statuses</option>
            {SO_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            value={warehouseFilter}
            onChange={(e) => {
              setWarehouseFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Warehouses</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            aria-label="Order date from"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="Order date to"
          />

          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="newest">Sort: Newest</option>
            <option value="oldest">Sort: Oldest</option>
            <option value="total-desc">Sort: Highest Total</option>
            <option value="number-asc">Sort: Order #</option>
          </select>

          <button
            type="button"
            className="clear-filters-button"
            onClick={() => {
              setSearchTerm("");
              setStatusFilter("all");
              setWarehouseFilter("all");
              setDateFrom("");
              setDateTo("");
              setSortBy("newest");
              setPage(1);
            }}
          >
            Clear
          </button>
        </div>

        {paginatedOrders.length === 0 ? (
          <p className="dashboard-empty">
            No sales orders match the current filters.
          </p>
        ) : (
          <div className="stock-table-wrapper">
            <table className="products-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Customer</th>
                  <th>Warehouse</th>
                  <th>Order Date</th>
                  <th>Grand Total</th>
                  <th>Stock</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedOrders.map((order) => {
                  const cust = customerMap.get(String(order.customer_id));
                  const wh = warehouseMap.get(String(order.warehouse_id));
                  return (
                    <tr key={order.id}>
                      <td>
                        <button
                          type="button"
                          className="sales-link-button"
                          onClick={() => navigate(`/sales-orders/${order.id}`)}
                        >
                          {order.order_number}
                        </button>
                      </td>
                      <td>{cust?.customer_name || `Customer #${order.customer_id}`}</td>
                      <td>{wh?.name || `Warehouse #${order.warehouse_id}`}</td>
                      <td>{formatDate(order.order_date)}</td>
                      <td style={{ fontWeight: 700 }}>
                        {formatCurrency(order.grand_total)}
                      </td>
                      <td>
                        {order.stock_reversed_at ? (
                          <span className="sales-badge cancelled">Reversed</span>
                        ) : order.stock_deducted_at ? (
                          <span className="sales-badge completed">Deducted</span>
                        ) : (
                          <span className="sales-badge draft">Pending</span>
                        )}
                      </td>
                      <td>
                        <SalesStatusBadge status={order.status} />
                      </td>
                      <td>
                        <div className="sales-header-actions">
                          <button
                            type="button"
                            className="sales-secondary-button"
                            style={{ padding: "6px 10px", fontSize: "12px" }}
                            onClick={() => navigate(`/sales-orders/${order.id}`)}
                          >
                            View
                          </button>

                          {canManageSalesOrders && order.status === "Draft" && (
                            <button
                              type="button"
                              className="sales-secondary-button"
                              style={{ padding: "6px 10px", fontSize: "12px" }}
                              onClick={() => openEditOrder(order)}
                            >
                              Edit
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

        {filteredOrders.length > PAGE_SIZE && (
          <div className="sales-pagination">
            <span>
              Page {safePage} of {totalPages} ({filteredOrders.length} total)
            </span>
            <div className="sales-header-actions">
              <button
                type="button"
                className="sales-secondary-button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <button
                type="button"
                className="sales-secondary-button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default SalesOrders;
