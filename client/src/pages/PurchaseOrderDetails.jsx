import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import ConfirmDialog from "../components/ConfirmDialog";
import PurchaseStatusBadge from "../components/PurchaseStatusBadge";
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatQuantity,
} from "../utils/purchaseHelpers";
import "../styles/purchase.css";

function PurchaseOrderDetails({ permissions }) {
  const { id } = useParams();
  const navigate = useNavigate();

  const canManagePO = permissions?.canManagePurchaseOrders === true;
  const canApprovePO = permissions?.canApprovePurchaseOrders === true;
  const canReceiveGoods = permissions?.canReceiveGoods === true;

  const [po, setPo] = useState(null);
  const [supplier, setSupplier] = useState(null);
  const [items, setItems] = useState([]);
  const [products, setProducts] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [confirmAction, setConfirmAction] = useState(null);
  const [actionReason, setActionReason] = useState("");
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    fetchDetails();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function fetchDetails() {
    setLoading(true);
    setError("");

    try {
      const { data: poData, error: poError } = await supabase
        .from("purchase_orders")
        .select("*")
        .eq("id", id)
        .single();

      if (poError) throw poError;

      const [
        supplierRes,
        itemsRes,
        productsRes,
        receiptsRes,
        warehousesRes,
      ] = await Promise.all([
        supabase
          .from("suppliers")
          .select("*")
          .eq("id", poData.supplier_id)
          .single(),
        supabase
          .from("po_items")
          .select("*")
          .eq("po_id", poData.id)
          .order("id"),
        supabase
          .from("products")
          .select("id, name, sku, unit"),
        supabase
          .from("goods_receipts")
          .select("*, goods_receipt_items(*)")
          .eq("po_id", poData.id)
          .order("received_at", { ascending: false }),
        supabase
          .from("warehouses")
          .select("id, name, location"),
      ]);

      if (supplierRes.error) throw supplierRes.error;
      if (itemsRes.error) throw itemsRes.error;
      if (productsRes.error) throw productsRes.error;
      if (receiptsRes.error) throw receiptsRes.error;
      if (warehousesRes.error) throw warehousesRes.error;

      setPo(poData);
      setSupplier(supplierRes.data);
      setItems(itemsRes.data || []);
      setProducts(productsRes.data || []);
      setReceipts(receiptsRes.data || []);
      setWarehouses(warehousesRes.data || []);
    } catch (err) {
      setError(err.message || "Unable to load purchase order details.");
    } finally {
      setLoading(false);
    }
  }

  const productMap = useMemo(() => {
    const map = new Map();
    products.forEach((p) => map.set(String(p.id), p));
    return map;
  }, [products]);

  const warehouseMap = useMemo(() => {
    const map = new Map();
    warehouses.forEach((w) => map.set(String(w.id), w));
    return map;
  }, [warehouses]);

  const isCancellable = useMemo(() => {
    if (!po || !["Draft", "Pending", "Approved"].includes(po.status)) {
      return false;
    }
    return !items.some((item) => Number(item.received_qty || 0) > 0);
  }, [po, items]);

  async function executeConfirmedAction() {
    if (!confirmAction || !po) return;

    setProcessing(true);
    setError("");
    setSuccess("");

    try {
      const payload = { status: confirmAction.nextStatus };
      if (confirmAction.nextStatus === "Cancelled") {
        payload.cancellation_reason = actionReason.trim() || null;
      }

      const { error: updateError } = await supabase
        .from("purchase_orders")
        .update(payload)
        .eq("id", po.id);

      if (updateError) throw updateError;

      setSuccess(`Purchase order updated to ${confirmAction.nextStatus}.`);
      setConfirmAction(null);
      setActionReason("");
      await fetchDetails();
    } catch (err) {
      setError(err.message || "Unable to update purchase order status.");
    } finally {
      setProcessing(false);
    }
  }

  if (loading) {
    return (
      <div className="page-container">
        <p>Loading purchase order details...</p>
      </div>
    );
  }

  if (!po) {
    return (
      <div className="page-container">
        <div className="product-message error">
          {error || "Purchase order not found."}
        </div>
        <button
          type="button"
          className="purchase-secondary-button"
          onClick={() => navigate("/purchase-orders")}
        >
          ← Back to Purchase Orders
        </button>
      </div>
    );
  }

  return (
    <div className="page-container">
      <div className="product-page-header">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <h1>{po.po_number}</h1>
            <PurchaseStatusBadge status={po.status} />
          </div>
          <p>
            Supplier: <strong>{supplier?.company_name || "-"}</strong> • Created{" "}
            {formatDateTime(po.created_at)}
          </p>
        </div>

        <div className="purchase-header-actions">
          <button
            type="button"
            className="purchase-secondary-button"
            onClick={() => navigate("/purchase-orders")}
          >
            ← All Purchase Orders
          </button>

          {canManagePO && po.status === "Draft" && (
            <button
              type="button"
              className="save-product-button"
              onClick={() =>
                setConfirmAction({
                  nextStatus: "Pending",
                  title: "Submit Purchase Order",
                  message: `Submit ${po.po_number} for approval?`,
                  confirmLabel: "Submit Order",
                  variant: "primary",
                })
              }
            >
              Submit for Approval
            </button>
          )}

          {canApprovePO && po.status === "Pending" && (
            <button
              type="button"
              className="purchase-success-button"
              onClick={() =>
                setConfirmAction({
                  nextStatus: "Approved",
                  title: "Approve Purchase Order",
                  message: `Approve ${po.po_number} (${formatCurrency(po.grand_total)})?`,
                  confirmLabel: "Approve Order",
                  variant: "success",
                })
              }
            >
              Approve Order
            </button>
          )}

          {canReceiveGoods &&
            ["Approved", "Partially Received"].includes(po.status) && (
              <button
                type="button"
                className="add-product-button"
                onClick={() => navigate(`/goods-receiving?poId=${po.id}`)}
              >
                Receive Goods
              </button>
            )}

          {canManagePO && isCancellable && (
            <button
              type="button"
              className="purchase-danger-button"
              onClick={() => {
                setActionReason("");
                setConfirmAction({
                  nextStatus: "Cancelled",
                  title: "Cancel Purchase Order",
                  message: `Cancel ${po.po_number}? This action cannot be undone.`,
                  confirmLabel: "Cancel Order",
                  variant: "danger",
                  askReason: true,
                });
              }}
            >
              Cancel Order
            </button>
          )}
        </div>
      </div>

      {success && <div className="product-message success">{success}</div>}
      {error && <div className="product-message error">{error}</div>}

      <div className="purchase-card">
        <div className="purchase-meta-grid">
          <div className="purchase-meta-item">
            <span>Supplier</span>
            <strong>{supplier?.company_name || "-"}</strong>
            <div style={{ fontSize: "12px", color: "#64748b", marginTop: "4px" }}>
              {supplier?.contact_person} • {supplier?.phone}
              {supplier?.gstin ? ` • ${supplier.gstin}` : ""}
            </div>
          </div>

          <div className="purchase-meta-item">
            <span>Order Date</span>
            <strong>{formatDate(po.order_date)}</strong>
          </div>

          <div className="purchase-meta-item">
            <span>Expected Delivery</span>
            <strong>{formatDate(po.expected_delivery_date)}</strong>
          </div>

          <div className="purchase-meta-item">
            <span>Grand Total</span>
            <strong>{formatCurrency(po.grand_total)}</strong>
          </div>
        </div>

        {(po.notes || po.cancellation_reason) && (
          <div style={{ marginTop: "16px", display: "grid", gap: "8px", fontSize: "13px", color: "#475569" }}>
            {po.notes && (
              <div>
                <strong>Order Notes:</strong> {po.notes}
              </div>
            )}
            {po.cancellation_reason && (
              <div style={{ color: "#b91c1c" }}>
                <strong>Cancellation Reason:</strong> {po.cancellation_reason}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="purchase-card">
        <h3>Ordered Line Items ({items.length})</h3>
        <div style={{ overflowX: "auto" }}>
          <table className="purchase-line-items-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>SKU</th>
                <th>Ordered</th>
                <th>Received</th>
                <th>Damaged</th>
                <th>Missing</th>
                <th>Outstanding</th>
                <th>Unit Price</th>
                <th>GST %</th>
                <th>Line Total</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const product = productMap.get(String(item.product_id));
                const outstanding = Math.max(
                  0,
                  Number(item.quantity || 0) - Number(item.received_qty || 0)
                );

                return (
                  <tr key={item.id}>
                    <td>
                      <strong>{product?.name || `Product #${item.product_id}`}</strong>
                    </td>
                    <td>{product?.sku || "-"}</td>
                    <td>
                      {formatQuantity(item.quantity)} {product?.unit || ""}
                    </td>
                    <td>{formatQuantity(item.received_qty)}</td>
                    <td>{formatQuantity(item.damaged_qty)}</td>
                    <td>{formatQuantity(item.missing_qty)}</td>
                    <td>
                      <strong>{formatQuantity(outstanding)}</strong>
                    </td>
                    <td>{formatCurrency(item.unit_price)}</td>
                    <td>{Number(item.gst_rate || 0)}%</td>
                    <td>
                      <strong>{formatCurrency(item.line_total)}</strong>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="purchase-totals-box">
          <div className="purchase-totals-row">
            <span>Subtotal</span>
            <strong>{formatCurrency(po.subtotal)}</strong>
          </div>
          <div className="purchase-totals-row">
            <span>GST Total</span>
            <strong>{formatCurrency(po.gst_total)}</strong>
          </div>
          <div className="purchase-totals-row grand">
            <span>Grand Total</span>
            <span>{formatCurrency(po.grand_total)}</span>
          </div>
        </div>
      </div>

      <div className="purchase-card">
        <h3>Goods Receiving History ({receipts.length})</h3>
        {receipts.length === 0 ? (
          <div className="purchase-empty-state">
            No goods receipts recorded for this purchase order yet.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="purchase-line-items-table">
              <thead>
                <tr>
                  <th>Receipt #</th>
                  <th>Received At</th>
                  <th>Warehouse</th>
                  <th>Accepted</th>
                  <th>Damaged</th>
                  <th>Missing</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {receipts.map((grn) => {
                  const warehouse = warehouseMap.get(String(grn.warehouse_id));
                  const grnItems = grn.goods_receipt_items || [];
                  const accepted = grnItems.reduce(
                    (s, r) => s + Number(r.accepted_qty || 0),
                    0
                  );
                  const damaged = grnItems.reduce(
                    (s, r) => s + Number(r.damaged_qty || 0),
                    0
                  );
                  const missing = grnItems.reduce(
                    (s, r) => s + Number(r.missing_qty || 0),
                    0
                  );

                  return (
                    <tr key={grn.id}>
                      <td>
                        <strong>{grn.receipt_number}</strong>
                      </td>
                      <td>{formatDateTime(grn.received_at)}</td>
                      <td>{warehouse?.name || `Warehouse #${grn.warehouse_id}`}</td>
                      <td>{formatQuantity(accepted)}</td>
                      <td>{formatQuantity(damaged)}</td>
                      <td>{formatQuantity(missing)}</td>
                      <td>{grn.notes || "-"}</td>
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
        title={confirmAction?.title || "Confirm"}
        message={confirmAction?.message || ""}
        confirmLabel={confirmAction?.confirmLabel || "Confirm"}
        confirmVariant={confirmAction?.variant || "primary"}
        loading={processing}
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

export default PurchaseOrderDetails;
