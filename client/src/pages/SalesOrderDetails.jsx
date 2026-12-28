import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import ConfirmDialog from "../components/ConfirmDialog";
import SalesStatusBadge from "../components/SalesStatusBadge";
import {
  checkStockAvailability,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatQuantity,
  formatSalesError,
  generateIdempotencyKey,
} from "../utils/salesHelpers";
import "../styles/purchase.css";
import "../styles/sales.css";

function SalesOrderDetails({ permissions }) {
  const { id } = useParams();
  const navigate = useNavigate();

  const canManageSalesOrders = permissions?.canManageSalesOrders === true;
  const canConfirmSalesOrders = permissions?.canConfirmSalesOrders === true;
  const canReverseSalesOrders = permissions?.canReverseSalesOrders === true;
  const canGenerateInvoices = permissions?.canGenerateInvoices === true;

  const [order, setOrder] = useState(null);
  const [customer, setCustomer] = useState(null);
  const [warehouse, setWarehouse] = useState(null);
  const [items, setItems] = useState([]);
  const [products, setProducts] = useState([]);
  const [stockRows, setStockRows] = useState([]);
  const [movements, setMovements] = useState([]);
  const [invoice, setInvoice] = useState(null);

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [confirmAction, setConfirmAction] = useState(null); // "confirm" | "cancel"
  const [cancelReason, setCancelReason] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    generateIdempotencyKey()
  );

  const fetchDetails = useCallback(async () => {
    if (!supabase) {
      setError("Supabase is not configured.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const { data: orderData, error: orderError } = await supabase
        .from("sales_orders")
        .select("*")
        .eq("id", id)
        .single();

      if (orderError) throw orderError;

      const [
        custRes,
        whRes,
        itemsRes,
        prodRes,
        stockRes,
        movementsRes,
        invRes,
      ] = await Promise.all([
        supabase
          .from("customers")
          .select("*")
          .eq("id", orderData.customer_id)
          .single(),
        supabase
          .from("warehouses")
          .select("id, name, location")
          .eq("id", orderData.warehouse_id)
          .single(),
        supabase
          .from("sales_order_items")
          .select("*")
          .eq("sales_order_id", orderData.id)
          .order("id", { ascending: true }),
        supabase.from("products").select("id, name, sku, unit"),
        supabase
          .from("v_current_stock")
          .select("product_id, warehouse_id, current_stock")
          .eq("warehouse_id", orderData.warehouse_id),
        supabase
          .from("stock_movements")
          .select("*")
          .in("reference_type", ["sales_order", "sales_return"])
          .eq("reference_id", String(orderData.id))
          .order("created_at", { ascending: false }),
        supabase
          .from("invoices")
          .select("*")
          .eq("sales_order_id", orderData.id)
          .maybeSingle(),
      ]);

      if (custRes.error) throw custRes.error;
      if (whRes.error) throw whRes.error;
      if (itemsRes.error) throw itemsRes.error;
      if (prodRes.error) throw prodRes.error;
      if (stockRes.error) throw stockRes.error;
      if (movementsRes.error) throw movementsRes.error;
      if (invRes.error) throw invRes.error;

      setOrder(orderData);
      setCustomer(custRes.data);
      setWarehouse(whRes.data);
      setItems(itemsRes.data || []);
      setProducts(prodRes.data || []);
      setStockRows(stockRes.data || []);
      setMovements(movementsRes.data || []);
      setInvoice(invRes.data || null);
    } catch (err) {
      setError(formatSalesError(err, "Unable to load sales order details."));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let active = true;

    async function load() {
      if (active) {
        await fetchDetails();
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [fetchDetails]);

  const productMap = useMemo(() => {
    const map = new Map();
    products.forEach((p) => map.set(String(p.id), p));
    return map;
  }, [products]);

  const stockShortages = useMemo(() => {
    if (!order || order.status !== "Draft") return [];
    return checkStockAvailability(
      items,
      stockRows,
      order.warehouse_id,
      products
    );
  }, [order, items, stockRows, products]);

  function openConfirmDialog(actionType) {
    setIdempotencyKey(generateIdempotencyKey());
    setCancelReason("");
    setError("");
    setSuccess("");
    setConfirmAction(actionType);
  }

  async function handleConfirmOrder() {
    if (!order || !canConfirmSalesOrders) return;

    setActionLoading(true);
    setError("");
    setSuccess("");

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "confirm_sales_order",
        {
          p_order_id: Number(order.id),
          p_idempotency_key: idempotencyKey,
        }
      );

      if (rpcError) throw rpcError;

      setConfirmAction(null);
      setSuccess(
        `Order ${data?.order_number || order.order_number} confirmed! Deducted ${formatQuantity(data?.total_qty_deducted || 0)} total units across ${data?.items_deducted || 0} line(s) from ${warehouse?.name || "warehouse"}.`
      );
      await fetchDetails();
    } catch (err) {
      setConfirmAction(null);
      setError(formatSalesError(err, "Unable to confirm sales order."));
    } finally {
      setActionLoading(false);
    }
  }

  async function handleCancelOrder() {
    if (!order) return;

    setActionLoading(true);
    setError("");
    setSuccess("");

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "cancel_sales_order",
        {
          p_order_id: Number(order.id),
          p_reason: cancelReason.trim(),
          p_idempotency_key: idempotencyKey,
        }
      );

      if (rpcError) throw rpcError;

      setConfirmAction(null);
      const reversedQty = Number(data?.stock_reversed_qty || 0);
      setSuccess(
        reversedQty > 0
          ? `Order ${order.order_number} cancelled and ${formatQuantity(reversedQty)} units restored via return stock movements.`
          : `Order ${order.order_number} cancelled successfully.`
      );
      await fetchDetails();
    } catch (err) {
      setConfirmAction(null);
      setError(formatSalesError(err, "Unable to cancel sales order."));
    } finally {
      setActionLoading(false);
    }
  }

  async function handleStatusAdvance(nextStatus) {
    if (!order || !canManageSalesOrders) return;

    setActionLoading(true);
    setError("");
    setSuccess("");

    try {
      const { error: updateError } = await supabase
        .from("sales_orders")
        .update({ status: nextStatus })
        .eq("id", order.id);

      if (updateError) throw updateError;

      setSuccess(`Order ${order.order_number} updated to ${nextStatus}.`);
      await fetchDetails();
    } catch (err) {
      setError(formatSalesError(err, "Unable to update order status."));
    } finally {
      setActionLoading(false);
    }
  }

  if (loading) {
    return <div className="page-container">Loading order details...</div>;
  }

  if (!order) {
    return (
      <div className="page-container">
        <div className="notification error">
          {error || "Sales order not found."}
        </div>
        <button
          type="button"
          className="sales-secondary-button"
          onClick={() => navigate("/sales-orders")}
        >
          ← Back to Sales Orders
        </button>
      </div>
    );
  }

  const canCancelThisOrder =
    order.status === "Draft"
      ? canManageSalesOrders
      : ["Confirmed", "Processing", "Completed"].includes(order.status) &&
        canReverseSalesOrders &&
        Number(invoice?.amount_paid || 0) === 0;

  return (
    <div className="page-container">
      <div className="product-page-header">
        <div>
          <button
            type="button"
            className="sales-link-button"
            style={{ marginBottom: "8px" }}
            onClick={() => navigate("/sales-orders")}
          >
            ← Back to Sales Orders
          </button>
          <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <h1 style={{ margin: 0 }}>{order.order_number}</h1>
            <SalesStatusBadge status={order.status} />
          </div>
          <p>
            Customer: <strong>{customer?.customer_name || "-"}</strong> •
            Warehouse: <strong>{warehouse?.name || "-"}</strong>
          </p>
        </div>

        <div className="sales-header-actions">
          <button
            type="button"
            className="sales-secondary-button"
            onClick={fetchDetails}
            disabled={actionLoading}
          >
            ↻ Refresh
          </button>

          {order.status === "Draft" && canConfirmSalesOrders && (
            <button
              type="button"
              className="sales-success-button"
              disabled={actionLoading || items.length === 0}
              onClick={() => openConfirmDialog("confirm")}
            >
              ✓ Confirm &amp; Deduct Stock
            </button>
          )}

          {order.status === "Confirmed" && canManageSalesOrders && (
            <button
              type="button"
              className="sales-secondary-button"
              disabled={actionLoading}
              onClick={() => handleStatusAdvance("Processing")}
            >
              Mark Processing
            </button>
          )}

          {["Confirmed", "Processing"].includes(order.status) &&
            canManageSalesOrders && (
              <button
                type="button"
                className="add-product-button"
                disabled={actionLoading}
                onClick={() => handleStatusAdvance("Completed")}
              >
                Mark Completed
              </button>
            )}

          {["Confirmed", "Processing", "Completed"].includes(order.status) &&
            canGenerateInvoices &&
            !invoice && (
              <button
                type="button"
                className="sales-secondary-button"
                onClick={() => navigate(`/invoices?orderId=${order.id}`)}
              >
                Generate Invoice
              </button>
            )}

          {canCancelThisOrder && (
            <button
              type="button"
              className="sales-danger-button"
              disabled={actionLoading}
              onClick={() => openConfirmDialog("cancel")}
            >
              {order.status === "Draft"
                ? "Cancel Order"
                : "Cancel & Reverse Stock"}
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

      {order.status === "Draft" && stockShortages.length > 0 && (
        <div className="sales-warning-banner" role="alert">
          <strong>Insufficient stock detected:</strong>{" "}
          {stockShortages
            .map(
              (s) =>
                `${s.product_name} (required ${formatQuantity(s.required)}, available ${formatQuantity(s.available)})`
            )
            .join(", ")}
          . Order confirmation is blocked by the database until stock is added.
        </div>
      )}

      {order.status === "Cancelled" && (
        <div className="sales-warning-banner">
          <strong>Order Cancelled:</strong>{" "}
          {order.cancellation_reason || "No reason recorded."}
          {order.cancelled_at && (
            <span> ({formatDateTime(order.cancelled_at)})</span>
          )}
        </div>
      )}

      {Number(invoice?.amount_paid || 0) > 0 &&
        order.status !== "Cancelled" && (
          <div className="sales-warning-banner">
            Invoice <strong>{invoice.invoice_number}</strong> has recorded
            payments ({formatCurrency(invoice.amount_paid)}), so this order
            cannot be cancelled directly.
          </div>
        )}

      <div className="sales-inline-meta">
        <div className="sales-meta-box">
          <span>Order Date</span>
          <strong>{formatDate(order.order_date)}</strong>
        </div>
        <div className="sales-meta-box">
          <span>Expected Delivery</span>
          <strong>{formatDate(order.expected_delivery_date)}</strong>
        </div>
        <div className="sales-meta-box">
          <span>Stock Ledger Status</span>
          <strong>
            {order.stock_reversed_at
              ? `Reversed (${formatDate(order.stock_reversed_at)})`
              : order.stock_deducted_at
                ? `Deducted (${formatDate(order.stock_deducted_at)})`
                : "Not Deducted Yet"}
          </strong>
        </div>
        <div className="sales-meta-box">
          <span>Invoice</span>
          <strong>
            {invoice ? (
              <button
                type="button"
                className="sales-link-button"
                onClick={() => navigate(`/invoices?invoiceId=${invoice.id}`)}
              >
                {invoice.invoice_number} ({invoice.payment_status})
              </button>
            ) : (
              "Not Generated"
            )}
          </strong>
        </div>
      </div>

      <div className="sales-card">
        <h2>Delivery &amp; Customer Information</h2>
        <div className="invoice-party-grid">
          <div className="invoice-party-box">
            <h4>Customer</h4>
            <p>
              <strong>{customer?.customer_name || "-"}</strong>
            </p>
            {customer?.contact_person && <p>{customer.contact_person}</p>}
            <p>{customer?.phone || "-"}</p>
            {customer?.email && <p>{customer.email}</p>}
            {customer?.gstin && <p>GSTIN: {customer.gstin}</p>}
          </div>
          <div className="invoice-party-box">
            <h4>Dispatch &amp; Delivery</h4>
            <p>
              <strong>Warehouse:</strong> {warehouse?.name || "-"}
            </p>
            <p>
              <strong>Delivery Address:</strong>{" "}
              {order.delivery_address ||
                customer?.shipping_address ||
                customer?.billing_address ||
                "-"}
            </p>
            <p>
              <strong>Notes:</strong> {order.notes || "-"}
            </p>
          </div>
        </div>
      </div>

      <div className="sales-card">
        <h2>Order Line Items ({items.length})</h2>
        <div className="stock-table-wrapper">
          <table className="products-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Qty</th>
                {order.status === "Draft" && <th>Warehouse Stock</th>}
                <th>Unit Price</th>
                <th>Disc %</th>
                <th>Taxable</th>
                <th>GST</th>
                <th>Line Total</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const prod = productMap.get(String(item.product_id));
                const avail =
                  stockRows.find(
                    (s) => String(s.product_id) === String(item.product_id)
                  )?.current_stock || 0;
                const low = Number(item.quantity) > Number(avail);

                return (
                  <tr key={item.id}>
                    <td>
                      <strong>{prod?.name || `Product #${item.product_id}`}</strong>
                      {prod?.sku && (
                        <div>
                          <small style={{ color: "#64748b" }}>{prod.sku}</small>
                        </div>
                      )}
                    </td>
                    <td>
                      {formatQuantity(item.quantity)} {prod?.unit || ""}
                    </td>
                    {order.status === "Draft" && (
                      <td>
                        <span className={`sales-stock-pill ${low ? "low" : "ok"}`}>
                          {formatQuantity(avail)}
                        </span>
                      </td>
                    )}
                    <td>{formatCurrency(item.unit_price)}</td>
                    <td>{Number(item.discount_percent || 0)}%</td>
                    <td>{formatCurrency(item.line_taxable)}</td>
                    <td>
                      {formatCurrency(item.line_gst)}{" "}
                      <small style={{ color: "#64748b" }}>
                        ({Number(item.gst_rate || 0)}%)
                      </small>
                    </td>
                    <td style={{ fontWeight: 700 }}>
                      {formatCurrency(item.line_total)}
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
            <strong>{formatCurrency(order.subtotal)}</strong>
          </div>
          <div className="sales-totals-row">
            <span>Discount</span>
            <strong>− {formatCurrency(order.discount_total)}</strong>
          </div>
          <div className="sales-totals-row">
            <span>Taxable Value</span>
            <strong>{formatCurrency(order.taxable_total)}</strong>
          </div>
          <div className="sales-totals-row">
            <span>GST Total</span>
            <strong>{formatCurrency(order.gst_total)}</strong>
          </div>
          <div className="sales-totals-row grand">
            <span>Grand Total</span>
            <span>{formatCurrency(order.grand_total)}</span>
          </div>
        </div>
      </div>

      <div className="sales-card">
        <h2>Inventory Stock Movements (Ledger Audit)</h2>
        {movements.length === 0 ? (
          <p className="dashboard-empty">
            No stock movements recorded for this order yet.
          </p>
        ) : (
          <div className="stock-table-wrapper">
            <table className="products-table">
              <thead>
                <tr>
                  <th>Date &amp; Time</th>
                  <th>Product</th>
                  <th>Movement Type</th>
                  <th>Qty Change</th>
                  <th>Reference</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td>{formatDateTime(m.created_at)}</td>
                    <td>
                      {productMap.get(String(m.product_id))?.name ||
                        `Product #${m.product_id}`}
                    </td>
                    <td>
                      <SalesStatusBadge status={m.type} />
                    </td>
                    <td
                      className={
                        Number(m.qty_change) > 0
                          ? "sales-amount-positive"
                          : "sales-amount-due"
                      }
                    >
                      {Number(m.qty_change) > 0 ? "+" : ""}
                      {formatQuantity(m.qty_change)}
                    </td>
                    <td>{m.reference_type}</td>
                    <td>{m.notes || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmAction === "confirm"}
        title="Confirm Sales Order & Deduct Stock"
        message={`Confirming ${order.order_number} will atomically validate stock availability and record negative 'sale' movements in ${warehouse?.name || "the selected warehouse"}. Duplicate clicks are blocked by an idempotency key.`}
        confirmLabel="Confirm & Deduct Stock"
        confirmVariant="success"
        loading={actionLoading}
        onCancel={() => setConfirmAction(null)}
        onConfirm={handleConfirmOrder}
      />

      <ConfirmDialog
        open={confirmAction === "cancel"}
        title={
          order.status === "Draft"
            ? "Cancel Draft Sales Order"
            : "Cancel Order & Reverse Stock"
        }
        message={
          order.status === "Draft"
            ? `Cancel draft order ${order.order_number}? No stock has been deducted yet.`
            : `Cancelling ${order.order_number} will append positive 'return' stock movements to restore warehouse inventory and cancel any unpaid invoice. Historical records are preserved.`
        }
        confirmLabel="Confirm Cancellation"
        confirmVariant="danger"
        loading={actionLoading}
        reasonLabel="Cancellation Reason"
        reasonValue={cancelReason}
        onReasonChange={setCancelReason}
        reasonRequired={true}
        onCancel={() => setConfirmAction(null)}
        onConfirm={handleCancelOrder}
      />
    </div>
  );
}

export default SalesOrderDetails;
