import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import ConfirmDialog from "../components/ConfirmDialog";
import PurchaseStatusBadge from "../components/PurchaseStatusBadge";
import {
  formatDate,
  formatDateTime,
  formatQuantity,
  generateIdempotencyKey,
} from "../utils/purchaseHelpers";
import "../styles/purchase.css";

function GoodsReceiving({ permissions }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const canReceiveGoods = permissions?.canReceiveGoods === true;

  const [eligibleOrders, setEligibleOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [products, setProducts] = useState([]);
  const [receiptHistory, setReceiptHistory] = useState([]);

  const [selectedPoId, setSelectedPoId] = useState(
    searchParams.get("poId") || ""
  );
  const [warehouseId, setWarehouseId] = useState("");
  const [receiptNotes, setReceiptNotes] = useState("");
  const [lineInputs, setLineInputs] = useState({});
  const [idempotencyKey, setIdempotencyKey] = useState(generateIdempotencyKey);

  const [searchHistory, setSearchHistory] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  function buildDefaultInputs(po) {
    if (!po) return {};
    const nextInputs = {};
    (po.po_items || []).forEach((item) => {
      const outstanding = Math.max(
        0,
        Number(item.quantity || 0) - Number(item.received_qty || 0)
      );
      nextInputs[String(item.id)] = {
        accepted_qty: outstanding > 0 ? String(outstanding) : "0",
        damaged_qty: "0",
        missing_qty: "0",
      };
    });
    return nextInputs;
  }

  useEffect(() => {
    fetchReceivingData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fetchReceivingData() {
    setLoading(true);
    setError("");

    try {
      const [ordersRes, suppliersRes, warehousesRes, productsRes, receiptsRes] =
        await Promise.all([
          supabase
            .from("purchase_orders")
            .select("*, po_items(*)")
            .in("status", ["Approved", "Partially Received"])
            .order("expected_delivery_date", { ascending: true }),
          supabase.from("suppliers").select("id, company_name"),
          supabase.from("warehouses").select("id, name, location").order("name"),
          supabase.from("products").select("id, name, sku, unit"),
          supabase
            .from("goods_receipts")
            .select("*, goods_receipt_items(*), purchase_orders(po_number)")
            .order("received_at", { ascending: false })
            .limit(50),
        ]);

      if (ordersRes.error) throw ordersRes.error;
      if (suppliersRes.error) throw suppliersRes.error;
      if (warehousesRes.error) throw warehousesRes.error;
      if (productsRes.error) throw productsRes.error;
      if (receiptsRes.error) throw receiptsRes.error;

      const nextOrders = ordersRes.data || [];
      setEligibleOrders(nextOrders);
      setSuppliers(suppliersRes.data || []);
      setWarehouses(warehousesRes.data || []);
      setProducts(productsRes.data || []);
      setReceiptHistory(receiptsRes.data || []);

      const activePo = nextOrders.find(
        (po) => String(po.id) === String(selectedPoId)
      );
      setLineInputs(buildDefaultInputs(activePo));
    } catch (err) {
      setError(err.message || "Unable to load goods receiving data.");
    } finally {
      setLoading(false);
    }
  }

  const supplierMap = useMemo(() => {
    const map = new Map();
    suppliers.forEach((s) => map.set(String(s.id), s));
    return map;
  }, [suppliers]);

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

  const selectedPo = useMemo(
    () =>
      eligibleOrders.find((po) => String(po.id) === String(selectedPoId)) ||
      null,
    [eligibleOrders, selectedPoId]
  );

  function handleSelectPo(poId) {
    setSelectedPoId(poId);
    const nextPo = eligibleOrders.find((po) => String(po.id) === String(poId));
    setLineInputs(buildDefaultInputs(nextPo));
    setIdempotencyKey(generateIdempotencyKey());
    setError("");
    setSuccess("");
    if (poId) {
      setSearchParams({ poId: String(poId) });
    } else {
      setSearchParams({});
    }
  }

  function handleLineInputChange(poItemId, field, value) {
    setLineInputs((prev) => ({
      ...prev,
      [String(poItemId)]: {
        ...(prev[String(poItemId)] || {
          accepted_qty: "0",
          damaged_qty: "0",
          missing_qty: "0",
        }),
        [field]: value,
      },
    }));
  }

  function validateReceivingForm() {
    if (!canReceiveGoods) {
      return "You do not have permission to record goods receiving.";
    }
    if (!selectedPo) {
      return "Please select an Approved or Partially Received purchase order.";
    }
    if (!warehouseId) {
      return "Please select a receiving warehouse.";
    }

    const poItems = selectedPo.po_items || [];
    let nonZeroCount = 0;

    for (const item of poItems) {
      const input = lineInputs[String(item.id)] || {};
      const accepted = Number(input.accepted_qty || 0);
      const damaged = Number(input.damaged_qty || 0);
      const missing = Number(input.missing_qty || 0);

      if (
        !Number.isFinite(accepted) ||
        !Number.isFinite(damaged) ||
        !Number.isFinite(missing)
      ) {
        return "All receiving quantities must be valid numbers.";
      }

      if (accepted < 0 || damaged < 0 || missing < 0) {
        return "Accepted, damaged, and missing quantities cannot be negative.";
      }

      const outstanding = Math.max(
        0,
        Number(item.quantity || 0) - Number(item.received_qty || 0)
      );

      if (accepted + damaged + missing > outstanding) {
        const productName =
          productMap.get(String(item.product_id))?.name ||
          `Product #${item.product_id}`;
        return `Total received/damaged/missing (${accepted + damaged + missing}) exceeds outstanding quantity (${outstanding}) for "${productName}".`;
      }

      if (accepted + damaged + missing > 0) {
        nonZeroCount += 1;
      }
    }

    if (nonZeroCount === 0) {
      return "Enter at least one non-zero accepted, damaged, or missing quantity.";
    }

    return null;
  }

  function handlePreSubmit(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    const validationError = validateReceivingForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setConfirmOpen(true);
  }

  async function submitGoodsReceipt() {
    if (!selectedPo || submitting) return;

    setSubmitting(true);
    setError("");
    setSuccess("");

    try {
      const payloadItems = (selectedPo.po_items || [])
        .map((item) => {
          const input = lineInputs[String(item.id)] || {};
          return {
            po_item_id: item.id,
            accepted_qty: Number(input.accepted_qty || 0),
            damaged_qty: Number(input.damaged_qty || 0),
            missing_qty: Number(input.missing_qty || 0),
          };
        })
        .filter(
          (row) => row.accepted_qty + row.damaged_qty + row.missing_qty > 0
        );

      const { data, error: rpcError } = await supabase.rpc(
        "receive_purchase_order_goods",
        {
          p_po_id: Number(selectedPo.id),
          p_warehouse_id: Number(warehouseId),
          p_items: payloadItems,
          p_notes: receiptNotes.trim() || null,
          p_idempotency_key: idempotencyKey,
        }
      );

      if (rpcError) throw rpcError;

      setConfirmOpen(false);
      setReceiptNotes("");
      setIdempotencyKey(generateIdempotencyKey());
      setSuccess(
        `Receipt ${data?.receipt_number || ""} recorded for ${data?.po_number || selectedPo.po_number}. PO status: ${data?.status || "Updated"}. Accepted stock added: ${formatQuantity(data?.total_accepted_qty || 0)}.`
      );

      if (data?.status === "Received") {
        setSelectedPoId("");
        setSearchParams({});
      }

      await fetchReceivingData();
    } catch (err) {
      setConfirmOpen(false);
      setError(err.message || "Failed to record goods receiving.");
    } finally {
      setSubmitting(false);
    }
  }

  const filteredHistory = useMemo(() => {
    const query = searchHistory.trim().toLowerCase();
    if (!query) return receiptHistory;

    return receiptHistory.filter((grn) => {
      const warehouseName =
        warehouseMap.get(String(grn.warehouse_id))?.name || "";
      const poNumber = grn.purchase_orders?.po_number || `PO #${grn.po_id}`;
      return `${grn.receipt_number} ${poNumber} ${warehouseName} ${grn.notes || ""}`
        .toLowerCase()
        .includes(query);
    });
  }, [receiptHistory, searchHistory, warehouseMap]);

  const receivingTotals = useMemo(() => {
    if (!selectedPo) return { accepted: 0, damaged: 0, missing: 0 };
    return (selectedPo.po_items || []).reduce(
      (acc, item) => {
        const input = lineInputs[String(item.id)] || {};
        return {
          accepted: acc.accepted + Number(input.accepted_qty || 0),
          damaged: acc.damaged + Number(input.damaged_qty || 0),
          missing: acc.missing + Number(input.missing_qty || 0),
        };
      },
      { accepted: 0, damaged: 0, missing: 0 }
    );
  }, [selectedPo, lineInputs]);

  return (
    <div className="page-container">
      <div className="product-page-header">
        <div>
          <h1>Goods Receiving</h1>
          <p>
            Record full or partial deliveries, log damaged/missing units, and atomically update warehouse stock.
          </p>
        </div>

        <div className="purchase-header-actions">
          <button
            type="button"
            className="purchase-secondary-button"
            onClick={fetchReceivingData}
            disabled={loading}
          >
            ↻ Refresh
          </button>
        </div>
      </div>

      {success && <div className="product-message success">{success}</div>}
      {error && <div className="product-message error">{error}</div>}

      <div className="purchase-summary-grid">
        <div className="stock-summary-card">
          <h3>Orders Ready to Receive</h3>
          <h2>{eligibleOrders.length}</h2>
        </div>
        <div className="stock-summary-card">
          <h3>Approved (Unreceived)</h3>
          <h2>
            {eligibleOrders.filter((po) => po.status === "Approved").length}
          </h2>
        </div>
        <div className="stock-summary-card">
          <h3>Partially Received</h3>
          <h2>
            {
              eligibleOrders.filter((po) => po.status === "Partially Received")
                .length
            }
          </h2>
        </div>
        <div className="stock-summary-card">
          <h3>Recent Receipts</h3>
          <h2>{receiptHistory.length}</h2>
        </div>
      </div>

      <div className="purchase-card">
        <div className="purchase-card-header">
          <h3>Purchase Orders Awaiting Delivery</h3>
        </div>

        {loading ? (
          <p>Loading pending purchase orders...</p>
        ) : eligibleOrders.length === 0 ? (
          <div className="purchase-empty-state">
            No Approved or Partially Received purchase orders are awaiting delivery.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="purchase-line-items-table">
              <thead>
                <tr>
                  <th>PO Number</th>
                  <th>Supplier</th>
                  <th>Order Date</th>
                  <th>Expected Delivery</th>
                  <th>Progress</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {eligibleOrders.map((po) => {
                  const supplier = supplierMap.get(String(po.supplier_id));
                  const poItems = po.po_items || [];
                  const ordered = poItems.reduce(
                    (s, it) => s + Number(it.quantity || 0),
                    0
                  );
                  const received = poItems.reduce(
                    (s, it) => s + Number(it.received_qty || 0),
                    0
                  );
                  const isSelected = String(po.id) === String(selectedPoId);

                  return (
                    <tr
                      key={po.id}
                      style={isSelected ? { background: "#eff6ff" } : undefined}
                    >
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
                        {formatQuantity(received)} / {formatQuantity(ordered)}
                      </td>
                      <td>
                        <PurchaseStatusBadge status={po.status} />
                      </td>
                      <td>
                        {canReceiveGoods ? (
                          <button
                            type="button"
                            className={
                              isSelected
                                ? "purchase-secondary-button"
                                : "save-product-button"
                            }
                            style={{ padding: "7px 12px", fontSize: "12px" }}
                            onClick={() => handleSelectPo(String(po.id))}
                          >
                            {isSelected ? "Selected" : "Receive"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="purchase-secondary-button"
                            style={{ padding: "7px 12px", fontSize: "12px" }}
                            onClick={() => navigate(`/purchase-orders/${po.id}`)}
                          >
                            View
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {canReceiveGoods && selectedPo && (
        <div className="product-form-card">
          <div className="purchase-card-header">
            <h3>
              Record Delivery for {selectedPo.po_number} (
              {supplierMap.get(String(selectedPo.supplier_id))?.company_name ||
                "Supplier"}
              )
            </h3>
            <PurchaseStatusBadge status={selectedPo.status} />
          </div>

          <form onSubmit={handlePreSubmit}>
            <div className="product-form-grid" style={{ marginBottom: "20px" }}>
              <div className="product-form-group">
                <label>Receiving Warehouse *</label>
                <select
                  value={warehouseId}
                  onChange={(e) => setWarehouseId(e.target.value)}
                  required
                >
                  <option value="">Select warehouse</option>
                  {warehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.name}
                      {warehouse.location ? ` (${warehouse.location})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="product-form-group">
                <label>Delivery / Inspection Notes</label>
                <input
                  type="text"
                  value={receiptNotes}
                  onChange={(e) => setReceiptNotes(e.target.value)}
                  placeholder="Challan #, vehicle #, condition notes..."
                />
              </div>
            </div>

            <div style={{ overflowX: "auto" }}>
              <table className="purchase-line-items-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Ordered</th>
                    <th>Already Received</th>
                    <th>Outstanding</th>
                    <th style={{ width: "130px" }}>Accepted Qty *</th>
                    <th style={{ width: "120px" }}>Damaged Qty</th>
                    <th style={{ width: "120px" }}>Missing Qty</th>
                  </tr>
                </thead>
                <tbody>
                  {(selectedPo.po_items || []).map((item) => {
                    const product = productMap.get(String(item.product_id));
                    const outstanding = Math.max(
                      0,
                      Number(item.quantity || 0) - Number(item.received_qty || 0)
                    );
                    const input = lineInputs[String(item.id)] || {
                      accepted_qty: "0",
                      damaged_qty: "0",
                      missing_qty: "0",
                    };

                    return (
                      <tr key={item.id}>
                        <td>
                          <strong>
                            {product?.name || `Product #${item.product_id}`}
                          </strong>
                          <div style={{ fontSize: "11px", color: "#758096" }}>
                            {product?.sku || "-"} • {product?.unit || "units"}
                          </div>
                        </td>
                        <td>{formatQuantity(item.quantity)}</td>
                        <td>{formatQuantity(item.received_qty)}</td>
                        <td>
                          <strong>{formatQuantity(outstanding)}</strong>
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            max={outstanding}
                            step="0.01"
                            disabled={outstanding === 0}
                            value={input.accepted_qty}
                            onChange={(e) =>
                              handleLineInputChange(
                                item.id,
                                "accepted_qty",
                                e.target.value
                              )
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            max={outstanding}
                            step="0.01"
                            disabled={outstanding === 0}
                            value={input.damaged_qty}
                            onChange={(e) =>
                              handleLineInputChange(
                                item.id,
                                "damaged_qty",
                                e.target.value
                              )
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            max={outstanding}
                            step="0.01"
                            disabled={outstanding === 0}
                            value={input.missing_qty}
                            onChange={(e) =>
                              handleLineInputChange(
                                item.id,
                                "missing_qty",
                                e.target.value
                              )
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="purchase-totals-box">
              <div className="purchase-totals-row">
                <span>Accepted (Adds to Stock)</span>
                <strong style={{ color: "#166534" }}>
                  +{formatQuantity(receivingTotals.accepted)}
                </strong>
              </div>
              <div className="purchase-totals-row">
                <span>Damaged (Logged, not stocked)</span>
                <strong>{formatQuantity(receivingTotals.damaged)}</strong>
              </div>
              <div className="purchase-totals-row">
                <span>Missing (Logged, not stocked)</span>
                <strong>{formatQuantity(receivingTotals.missing)}</strong>
              </div>
            </div>

            <div className="product-form-actions">
              <button
                type="button"
                className="cancel-form-button"
                onClick={() => handleSelectPo("")}
                disabled={submitting}
              >
                Clear Selection
              </button>

              <button
                type="submit"
                className="save-product-button"
                disabled={submitting}
              >
                {submitting ? "Posting Receipt..." : "Confirm & Post Goods Receipt"}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="purchase-card">
        <div className="purchase-card-header">
          <h3>Goods Receiving History ({filteredHistory.length})</h3>
          <input
            type="text"
            placeholder="Search receipt #, PO #, warehouse, or notes..."
            value={searchHistory}
            onChange={(e) => setSearchHistory(e.target.value)}
            style={{
              minHeight: "38px",
              padding: "8px 12px",
              borderRadius: "7px",
              border: "1px solid #dce2eb",
              minWidth: "260px",
            }}
          />
        </div>

        {filteredHistory.length === 0 ? (
          <div className="purchase-empty-state">
            No goods receipts recorded yet.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="purchase-line-items-table">
                <thead>
                <tr>
                  <th>Receipt #</th>
                  <th>Received At</th>
                  <th>PO Number</th>
                  <th>Warehouse</th>
                  <th>Accepted</th>
                  <th>Damaged</th>
                  <th>Missing</th>
                  <th>Notes</th>
                  <th>View PO</th>
                </tr>
              </thead>
              <tbody>
                {filteredHistory.map((grn) => {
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
                      <td>{grn.purchase_orders?.po_number || `PO #${grn.po_id}`}</td>
                      <td>
                        {warehouse?.name || `Warehouse #${grn.warehouse_id}`}
                      </td>
                      <td className="dashboard-quantity-positive">
                        +{formatQuantity(accepted)}
                      </td>
                      <td>{formatQuantity(damaged)}</td>
                      <td>{formatQuantity(missing)}</td>
                      <td>{grn.notes || "-"}</td>
                      <td>
                        <button
                          type="button"
                          className="purchase-link-button"
                          onClick={() => navigate(`/purchase-orders/${grn.po_id}`)}
                        >
                          View PO →
                        </button>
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
        open={confirmOpen}
        title="Confirm Goods Receipt"
        message={`Post delivery for ${selectedPo?.po_number} into "${warehouseMap.get(String(warehouseId))?.name || "selected warehouse"}"? This will atomically add +${formatQuantity(receivingTotals.accepted)} accepted units to stock movements and update the purchase order status.`}
        confirmLabel="Post Goods Receipt"
        confirmVariant="success"
        loading={submitting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={submitGoodsReceipt}
      />
    </div>
  );
}

export default GoodsReceiving;
