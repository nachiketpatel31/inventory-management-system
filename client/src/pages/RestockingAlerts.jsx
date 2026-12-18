import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import {
  calculateRestockSuggestion,
  formatQuantity,
} from "../utils/purchaseHelpers";
import "../styles/purchase.css";

function RestockingAlerts({ permissions }) {
  const navigate = useNavigate();
  const canManagePO = permissions?.canManagePurchaseOrders === true;

  const [products, setProducts] = useState([]);
  const [stockData, setStockData] = useState([]);
  const [openPoItems, setOpenPoItems] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchTerm, setSearchTerm] = useState("");
  const [urgencyFilter, setUrgencyFilter] = useState("needs-action");
  const [sortBy, setSortBy] = useState("urgency");
  const [selectedIds, setSelectedIds] = useState([]);

  useEffect(() => {
    fetchRestockingData();
  }, []);

  async function fetchRestockingData() {
    setLoading(true);
    setError("");

    try {
      const [productsRes, stockRes, openOrdersRes] = await Promise.all([
        supabase
          .from("products")
          .select("id, name, sku, unit, cost_price, gst_rate, reorder_level, lead_time_days, active")
          .eq("active", true)
          .order("name"),
        supabase
          .from("v_current_stock")
          .select("product_id, warehouse_id, current_stock"),
        supabase
          .from("purchase_orders")
          .select("id, po_number, status, po_items(id, product_id, quantity, received_qty)")
          .in("status", ["Pending", "Approved", "Partially Received"]),
      ]);

      if (productsRes.error) throw productsRes.error;
      if (stockRes.error) throw stockRes.error;
      if (openOrdersRes.error) throw openOrdersRes.error;

      setProducts(productsRes.data || []);
      setStockData(stockRes.data || []);
      setOpenPoItems(openOrdersRes.data || []);
    } catch (err) {
      setError(err.message || "Unable to load restocking alerts.");
    } finally {
      setLoading(false);
    }
  }

  const alertRows = useMemo(() => {
    const stockByProduct = new Map();
    stockData.forEach((row) => {
      const key = String(row.product_id);
      stockByProduct.set(
        key,
        (stockByProduct.get(key) || 0) + Number(row.current_stock || 0)
      );
    });

    const onOrderByProduct = new Map();
    const openPosByProduct = new Map();

    openPoItems.forEach((po) => {
      (po.po_items || []).forEach((item) => {
        const key = String(item.product_id);
        const outstanding = Math.max(
          0,
          Number(item.quantity || 0) - Number(item.received_qty || 0)
        );
        if (outstanding > 0) {
          onOrderByProduct.set(key, (onOrderByProduct.get(key) || 0) + outstanding);
          const list = openPosByProduct.get(key) || [];
          list.push(po.po_number);
          openPosByProduct.set(key, list);
        }
      });
    });

    return products
      .map((product) => {
        const key = String(product.id);
        const currentStock = stockByProduct.get(key) || 0;
        const onOrderQty = onOrderByProduct.get(key) || 0;
        const reorderLevel = Number(product.reorder_level || 0);

        const suggestion = calculateRestockSuggestion({
          currentStock,
          reorderLevel,
          onOrderQty,
        });

        return {
          ...product,
          currentStock,
          reorderLevel,
          onOrderQty,
          openPoNumbers: openPosByProduct.get(key) || [],
          ...suggestion,
        };
      })
      .filter((row) => row.stockStatus !== "In Stock");
  }, [products, stockData, openPoItems]);

  const summary = useMemo(() => {
    const urgent = alertRows.filter((r) => r.urgency === "Urgent").length;
    const outOfStock = alertRows.filter((r) => r.stockStatus === "Out of Stock").length;
    const lowStock = alertRows.filter((r) => r.stockStatus === "Low Stock").length;
    const actionable = alertRows.filter((r) => r.suggestedQty > 0).length;

    return { urgent, outOfStock, lowStock, actionable };
  }, [alertRows]);

  const filteredRows = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    const list = alertRows.filter((row) => {
      const matchesSearch =
        !query ||
        `${row.name} ${row.sku || ""}`.toLowerCase().includes(query);

      const matchesFilter =
        urgencyFilter === "all" ||
        (urgencyFilter === "needs-action" && row.suggestedQty > 0) ||
        (urgencyFilter === "urgent" && row.urgency === "Urgent") ||
        (urgencyFilter === "out-of-stock" && row.stockStatus === "Out of Stock") ||
        (urgencyFilter === "covered" && row.alreadyCovered);

      return matchesSearch && matchesFilter;
    });

    const urgencyRank = {
      Urgent: 0,
      "Critical (Partial On Order)": 1,
      "Low Stock": 2,
      "Covered by Open PO": 3,
      Normal: 4,
    };

    list.sort((a, b) => {
      if (sortBy === "stock-asc") return a.currentStock - b.currentStock;
      if (sortBy === "suggested-desc") return b.suggestedQty - a.suggestedQty;
      if (sortBy === "name") return a.name.localeCompare(b.name);
      const rankDiff = (urgencyRank[a.urgency] ?? 9) - (urgencyRank[b.urgency] ?? 9);
      return rankDiff !== 0 ? rankDiff : a.currentStock - b.currentStock;
    });

    return list;
  }, [alertRows, searchTerm, urgencyFilter, sortBy]);

  function toggleSelect(productId) {
    const key = String(productId);
    setSelectedIds((prev) =>
      prev.includes(key) ? prev.filter((id) => id !== key) : [...prev, key]
    );
  }

  function createPoFromItems(rows) {
    if (!canManagePO || rows.length === 0) return;

    const prefillItems = rows.map((row) => ({
      product_id: row.id,
      quantity: Math.max(1, row.suggestedQty || 1),
      unit_price: Number(row.cost_price || 0),
      gst_rate: Number(row.gst_rate || 0),
    }));

    navigate("/purchase-orders", {
      state: {
        prefillItems,
        prefillNotes: `Restocking PO for ${rows.length} low/out-of-stock product(s)`,
      },
    });
  }

  function handleCreateSelectedPo() {
    const rows = alertRows.filter((row) =>
      selectedIds.includes(String(row.id))
    );
    createPoFromItems(rows);
  }

  return (
    <div className="page-container">
      <div className="product-page-header">
        <div>
          <h1>Restocking & Low-Stock Alerts</h1>
          <p>
            Monitor urgent stock shortages using live inventory, reorder levels, and open purchase orders.
          </p>
        </div>

        <div className="purchase-header-actions">
          <button
            type="button"
            className="purchase-secondary-button"
            onClick={fetchRestockingData}
            disabled={loading}
          >
            ↻ Refresh Alerts
          </button>

          {canManagePO && selectedIds.length > 0 && (
            <button
              type="button"
              className="add-product-button"
              onClick={handleCreateSelectedPo}
            >
              + Create PO for Selected ({selectedIds.length})
            </button>
          )}
        </div>
      </div>

      {error && <div className="product-message error">{error}</div>}

      <div className="purchase-summary-grid">
        <div className="stock-summary-card">
          <h3>Urgent Restock Items</h3>
          <h2 style={{ color: "#b91c1c" }}>{summary.urgent}</h2>
        </div>
        <div className="stock-summary-card">
          <h3>Out of Stock</h3>
          <h2>{summary.outOfStock}</h2>
        </div>
        <div className="stock-summary-card">
          <h3>Low Stock</h3>
          <h2>{summary.lowStock}</h2>
        </div>
        <div className="stock-summary-card">
          <h3>Actionable Suggestions</h3>
          <h2>{summary.actionable}</h2>
        </div>
      </div>

      <div className="product-filters">
        <div className="product-search">
          <input
            type="text"
            placeholder="Search product name or SKU..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <select
          value={urgencyFilter}
          onChange={(e) => setUrgencyFilter(e.target.value)}
        >
          <option value="needs-action">Needs Reorder (Excludes Covered)</option>
          <option value="all">All Low & Out-of-Stock</option>
          <option value="urgent">Urgent Only (0 Stock, 0 On Order)</option>
          <option value="out-of-stock">Out of Stock</option>
          <option value="covered">Already Covered by Open PO</option>
        </select>

        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
          <option value="urgency">Sort: Most Urgent</option>
          <option value="stock-asc">Current Stock: Lowest First</option>
          <option value="suggested-desc">Suggested Qty: Highest First</option>
          <option value="name">Product Name A-Z</option>
        </select>

        <button
          type="button"
          className="clear-filters-button"
          onClick={() => {
            setSearchTerm("");
            setUrgencyFilter("needs-action");
            setSortBy("urgency");
          }}
        >
          Reset
        </button>
      </div>

      <div className="products-placeholder">
        <h3>Restocking Suggestions ({filteredRows.length})</h3>

        {loading ? (
          <p>Analyzing stock levels and open purchase orders...</p>
        ) : filteredRows.length === 0 ? (
          <div className="purchase-empty-state">
            {alertRows.length === 0
              ? "All active products are healthy and above reorder levels."
              : "No items match the selected restocking filter."}
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead>
                <tr>
                  {canManagePO && <th style={{ width: "40px" }}>Select</th>}
                  <th>Product</th>
                  <th>SKU</th>
                  <th>Current Stock</th>
                  <th>Reorder Level</th>
                  <th>On Order (Open POs)</th>
                  <th>Suggested Reorder</th>
                  <th>Priority</th>
                  {canManagePO && <th>Action</th>}
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => {
                  const badgeClass =
                    row.urgency === "Urgent" || row.urgency.startsWith("Critical")
                      ? "urgent"
                      : row.alreadyCovered
                        ? "covered"
                        : "warning";

                  return (
                    <tr key={row.id}>
                      {canManagePO && (
                        <td>
                          <input
                            type="checkbox"
                            disabled={row.suggestedQty <= 0}
                            checked={selectedIds.includes(String(row.id))}
                            onChange={() => toggleSelect(row.id)}
                          />
                        </td>
                      )}
                      <td>
                        <strong>{row.name}</strong>
                        <div style={{ fontSize: "11px", color: "#758096" }}>
                          Status: {row.stockStatus}
                          {row.lead_time_days
                            ? ` • Lead time: ${row.lead_time_days}d`
                            : ""}
                        </div>
                      </td>
                      <td>{row.sku || "-"}</td>
                      <td>
                        <strong>{formatQuantity(row.currentStock)}</strong>{" "}
                        {row.unit || ""}
                      </td>
                      <td>{formatQuantity(row.reorderLevel)}</td>
                      <td>
                        {row.onOrderQty > 0 ? (
                          <div>
                            <strong>{formatQuantity(row.onOrderQty)}</strong>
                            <div style={{ fontSize: "11px", color: "#245fc4" }}>
                              {row.openPoNumbers.join(", ")}
                            </div>
                          </div>
                        ) : (
                          "0"
                        )}
                      </td>
                      <td>
                        {row.suggestedQty > 0 ? (
                          <strong style={{ color: "#1d4ed8" }}>
                            {formatQuantity(row.suggestedQty)} {row.unit || ""}
                          </strong>
                        ) : (
                          <span style={{ color: "#64748b" }}>0 (Covered)</span>
                        )}
                      </td>
                      <td>
                        <span className={`purchase-badge ${badgeClass}`}>
                          {row.urgency}
                        </span>
                      </td>
                      {canManagePO && (
                        <td>
                          {row.suggestedQty > 0 ? (
                            <button
                              type="button"
                              className="edit-product-button"
                              onClick={() => createPoFromItems([row])}
                            >
                              Create PO
                            </button>
                          ) : (
                            <span style={{ fontSize: "12px", color: "#64748b" }}>
                              Open PO active
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default RestockingAlerts;
