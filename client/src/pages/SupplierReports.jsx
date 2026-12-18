import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import PurchaseStatusBadge from "../components/PurchaseStatusBadge";
import {
  PO_STATUSES,
  exportCSV,
  formatCurrency,
  formatDate,
  formatQuantity,
} from "../utils/purchaseHelpers";
import "../styles/purchase.css";

const REPORT_TABS = [
  { id: "purchase-history", label: "1. Purchase History" },
  { id: "supplier-spend", label: "2. Supplier-wise Amount" },
  { id: "pending-pos", label: "3. Pending Orders" },
  { id: "partial-pos", label: "4. Partially Received" },
  { id: "supplier-products", label: "5. Supplier-wise Products" },
  { id: "price-history", label: "6. Product Price History" },
  { id: "date-trends", label: "7. Date-wise Trends" },
];

function SupplierReports() {
  const navigate = useNavigate();

  const [orders, setOrders] = useState([]);
  const [orderItems, setOrderItems] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const [activeTab, setActiveTab] = useState("purchase-history");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("all");
  const [productFilter, setProductFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState("date-desc");

  useEffect(() => {
    fetchReportData();
  }, []);

  async function fetchReportData() {
    setRefreshing(true);
    setError("");

    try {
      const [ordersRes, itemsRes, suppliersRes, productsRes] = await Promise.all([
        supabase
          .from("purchase_orders")
          .select("*")
          .order("order_date", { ascending: false }),
        supabase.from("po_items").select("*"),
        supabase
          .from("suppliers")
          .select("id, company_name, contact_person, gstin, active")
          .order("company_name"),
        supabase
          .from("products")
          .select("id, name, sku, unit")
          .order("name"),
      ]);

      if (ordersRes.error) throw ordersRes.error;
      if (itemsRes.error) throw itemsRes.error;
      if (suppliersRes.error) throw suppliersRes.error;
      if (productsRes.error) throw productsRes.error;

      setOrders(ordersRes.data || []);
      setOrderItems(itemsRes.data || []);
      setSuppliers(suppliersRes.data || []);
      setProducts(productsRes.data || []);
    } catch (err) {
      setError(err.message || "Unable to load supplier reports.");
    } finally {
      setLoading(false);
      setRefreshing(false);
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

  const orderMap = useMemo(() => {
    const map = new Map();
    orders.forEach((o) => map.set(String(o.id), o));
    return map;
  }, [orders]);

  // Base PO filter (date, supplier, status, product, search)
  const filteredOrders = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    const poIdsMatchingProduct =
      productFilter === "all"
        ? null
        : new Set(
            orderItems
              .filter((it) => String(it.product_id) === String(productFilter))
              .map((it) => String(it.po_id))
          );

    const list = orders.filter((po) => {
      if (fromDate && (po.order_date || "") < fromDate) return false;
      if (toDate && (po.order_date || "") > toDate) return false;
      if (
        supplierFilter !== "all" &&
        String(po.supplier_id) !== String(supplierFilter)
      ) {
        return false;
      }
      if (statusFilter !== "all" && po.status !== statusFilter) return false;
      if (poIdsMatchingProduct && !poIdsMatchingProduct.has(String(po.id))) {
        return false;
      }
      if (query) {
        const supName =
          supplierMap.get(String(po.supplier_id))?.company_name || "";
        if (
          !`${po.po_number} ${supName} ${po.status} ${po.notes || ""}`
            .toLowerCase()
            .includes(query)
        ) {
          return false;
        }
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === "date-asc") {
        return (a.order_date || "").localeCompare(b.order_date || "");
      }
      if (sortBy === "amount-desc") {
        return Number(b.grand_total || 0) - Number(a.grand_total || 0);
      }
      if (sortBy === "amount-asc") {
        return Number(a.grand_total || 0) - Number(b.grand_total || 0);
      }
      return (b.order_date || "").localeCompare(a.order_date || "");
    });

    return list;
  }, [
    orders,
    orderItems,
    fromDate,
    toDate,
    supplierFilter,
    productFilter,
    statusFilter,
    searchTerm,
    sortBy,
    supplierMap,
  ]);

  const filteredOrderIds = useMemo(
    () => new Set(filteredOrders.map((po) => String(po.id))),
    [filteredOrders]
  );

  // Filtered line items matching date, supplier, product, and search
  const filteredLineItems = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    return orderItems
      .filter((item) => {
        if (!filteredOrderIds.has(String(item.po_id))) return false;
        if (
          productFilter !== "all" &&
          String(item.product_id) !== String(productFilter)
        ) {
          return false;
        }
        if (query) {
          const po = orderMap.get(String(item.po_id));
          const sup = po ? supplierMap.get(String(po.supplier_id)) : null;
          const prod = productMap.get(String(item.product_id));
          const text = `${po?.po_number || ""} ${sup?.company_name || ""} ${prod?.name || ""} ${prod?.sku || ""}`.toLowerCase();
          if (!text.includes(query)) return false;
        }
        return true;
      })
      .map((item) => {
        const po = orderMap.get(String(item.po_id));
        const supplier = po ? supplierMap.get(String(po.supplier_id)) : null;
        const product = productMap.get(String(item.product_id));
        return {
          ...item,
          po,
          supplier,
          product,
        };
      });
  }, [
    orderItems,
    filteredOrderIds,
    productFilter,
    searchTerm,
    orderMap,
    supplierMap,
    productMap,
  ]);

  // Summary cards across filtered non-cancelled POs
  const summary = useMemo(() => {
    const nonCancelled = filteredOrders.filter((po) => po.status !== "Cancelled");
    const totalSpend = nonCancelled.reduce(
      (sum, po) => sum + Number(po.grand_total || 0),
      0
    );
    const totalGst = nonCancelled.reduce(
      (sum, po) => sum + Number(po.gst_total || 0),
      0
    );
    const pendingCount = filteredOrders.filter((po) =>
      ["Draft", "Pending", "Approved"].includes(po.status)
    ).length;
    const partialCount = filteredOrders.filter(
      (po) => po.status === "Partially Received"
    ).length;

    return {
      orderCount: filteredOrders.length,
      totalSpend,
      totalGst,
      pendingCount,
      partialCount,
    };
  }, [filteredOrders]);

  // Report 2: Supplier-wise purchase amount
  const supplierSpendRows = useMemo(() => {
    const map = new Map();
    filteredOrders
      .filter((po) => po.status !== "Cancelled")
      .forEach((po) => {
        const key = String(po.supplier_id);
        const supplier = supplierMap.get(key);
        const row = map.get(key) || {
          supplierId: po.supplier_id,
          companyName: supplier?.company_name || `Supplier #${po.supplier_id}`,
          gstin: supplier?.gstin || "-",
          orderCount: 0,
          subtotal: 0,
          gstTotal: 0,
          grandTotal: 0,
        };
        row.orderCount += 1;
        row.subtotal += Number(po.subtotal || 0);
        row.gstTotal += Number(po.gst_total || 0);
        row.grandTotal += Number(po.grand_total || 0);
        map.set(key, row);
      });

    const rows = Array.from(map.values());
    rows.sort((a, b) =>
      sortBy === "amount-asc"
        ? a.grandTotal - b.grandTotal
        : b.grandTotal - a.grandTotal
    );
    return rows;
  }, [filteredOrders, supplierMap, sortBy]);

  // Report 3: Pending purchase orders
  const pendingOrdersRows = useMemo(
    () =>
      filteredOrders.filter((po) =>
        ["Draft", "Pending", "Approved"].includes(po.status)
      ),
    [filteredOrders]
  );

  // Report 4: Partially received orders
  const partialOrdersRows = useMemo(() => {
    return filteredOrders
      .filter((po) => po.status === "Partially Received")
      .map((po) => {
        const lines = orderItems.filter(
          (it) => String(it.po_id) === String(po.id)
        );
        const orderedQty = lines.reduce(
          (s, it) => s + Number(it.quantity || 0),
          0
        );
        const receivedQty = lines.reduce(
          (s, it) => s + Number(it.received_qty || 0),
          0
        );
        const outstandingQty = Math.max(0, orderedQty - receivedQty);
        const completionPct =
          orderedQty > 0 ? Math.round((receivedQty / orderedQty) * 100) : 0;
        return {
          ...po,
          orderedQty,
          receivedQty,
          outstandingQty,
          completionPct,
        };
      });
  }, [filteredOrders, orderItems]);

  // Report 5: Supplier-wise product purchase history
  const supplierProductRows = useMemo(() => {
    const map = new Map();
    filteredLineItems
      .filter((row) => row.po?.status !== "Cancelled")
      .forEach((row) => {
        const key = `${row.po?.supplier_id}-${row.product_id}`;
        const existing = map.get(key) || {
          key,
          supplierName: row.supplier?.company_name || "-",
          productName: row.product?.name || `Product #${row.product_id}`,
          sku: row.product?.sku || "-",
          unit: row.product?.unit || "",
          orderCount: 0,
          orderedQty: 0,
          receivedQty: 0,
          totalSpend: 0,
          lastOrderDate: "",
        };
        existing.orderCount += 1;
        existing.orderedQty += Number(row.quantity || 0);
        existing.receivedQty += Number(row.received_qty || 0);
        existing.totalSpend += Number(row.line_total || 0);
        const poDate = row.po?.order_date || "";
        if (poDate > existing.lastOrderDate) {
          existing.lastOrderDate = poDate;
        }
        map.set(key, existing);
      });

    const rows = Array.from(map.values());
    rows.sort((a, b) =>
      sortBy === "amount-asc"
        ? a.totalSpend - b.totalSpend
        : b.totalSpend - a.totalSpend
    );
    return rows;
  }, [filteredLineItems, sortBy]);

  // Report 6: Product purchase price history
  const priceHistoryRows = useMemo(() => {
    const rows = filteredLineItems
      .filter((row) => row.po?.status !== "Cancelled")
      .map((row) => ({
        id: row.id,
        orderDate: row.po?.order_date || "",
        poId: row.po?.id,
        poNumber: row.po?.po_number || "-",
        supplierName: row.supplier?.company_name || "-",
        productName: row.product?.name || `Product #${row.product_id}`,
        sku: row.product?.sku || "-",
        quantity: Number(row.quantity || 0),
        unitPrice: Number(row.unit_price || 0),
        gstRate: Number(row.gst_rate || 0),
        lineTotal: Number(row.line_total || 0),
      }));

    rows.sort((a, b) =>
      sortBy === "date-asc"
        ? a.orderDate.localeCompare(b.orderDate)
        : sortBy === "amount-desc"
          ? b.unitPrice - a.unitPrice
          : sortBy === "amount-asc"
            ? a.unitPrice - b.unitPrice
            : b.orderDate.localeCompare(a.orderDate)
    );
    return rows;
  }, [filteredLineItems, sortBy]);

  // Report 7: Date-wise purchasing trends
  const dateTrendRows = useMemo(() => {
    const map = new Map();
    filteredOrders
      .filter((po) => po.status !== "Cancelled")
      .forEach((po) => {
        const key = po.order_date || "Unknown";
        const row = map.get(key) || {
          date: key,
          orderCount: 0,
          subtotal: 0,
          gstTotal: 0,
          grandTotal: 0,
        };
        row.orderCount += 1;
        row.subtotal += Number(po.subtotal || 0);
        row.gstTotal += Number(po.gst_total || 0);
        row.grandTotal += Number(po.grand_total || 0);
        map.set(key, row);
      });

    const rows = Array.from(map.values());
    rows.sort((a, b) =>
      sortBy === "date-asc"
        ? a.date.localeCompare(b.date)
        : sortBy === "amount-desc"
          ? b.grandTotal - a.grandTotal
          : b.date.localeCompare(a.date)
    );
    return rows;
  }, [filteredOrders, sortBy]);

  function handleExportActiveReport() {
    if (activeTab === "purchase-history") {
      exportCSV(
        "purchase-history-report.csv",
        ["PO Number", "Order Date", "Expected Delivery", "Supplier", "Status", "Subtotal", "GST", "Grand Total"],
        filteredOrders.map((po) => [
          po.po_number,
          po.order_date,
          po.expected_delivery_date || "",
          supplierMap.get(String(po.supplier_id))?.company_name || "",
          po.status,
          po.subtotal,
          po.gst_total,
          po.grand_total,
        ])
      );
    } else if (activeTab === "supplier-spend") {
      exportCSV(
        "supplier-wise-purchase-amount.csv",
        ["Supplier", "GSTIN", "Orders", "Subtotal", "GST Total", "Grand Total"],
        supplierSpendRows.map((r) => [
          r.companyName,
          r.gstin,
          r.orderCount,
          r.subtotal,
          r.gstTotal,
          r.grandTotal,
        ])
      );
    } else if (activeTab === "pending-pos") {
      exportCSV(
        "pending-purchase-orders.csv",
        ["PO Number", "Supplier", "Order Date", "Expected Delivery", "Status", "Grand Total"],
        pendingOrdersRows.map((po) => [
          po.po_number,
          supplierMap.get(String(po.supplier_id))?.company_name || "",
          po.order_date,
          po.expected_delivery_date || "",
          po.status,
          po.grand_total,
        ])
      );
    } else if (activeTab === "partial-pos") {
      exportCSV(
        "partially-received-orders.csv",
        ["PO Number", "Supplier", "Order Date", "Ordered Qty", "Received Qty", "Outstanding Qty", "Completion %", "Grand Total"],
        partialOrdersRows.map((po) => [
          po.po_number,
          supplierMap.get(String(po.supplier_id))?.company_name || "",
          po.order_date,
          po.orderedQty,
          po.receivedQty,
          po.outstandingQty,
          `${po.completionPct}%`,
          po.grand_total,
        ])
      );
    } else if (activeTab === "supplier-products") {
      exportCSV(
        "supplier-product-purchase-history.csv",
        ["Supplier", "Product", "SKU", "Orders", "Ordered Qty", "Received Qty", "Total Spend", "Last Order Date"],
        supplierProductRows.map((r) => [
          r.supplierName,
          r.productName,
          r.sku,
          r.orderCount,
          r.orderedQty,
          r.receivedQty,
          r.totalSpend,
          r.lastOrderDate,
        ])
      );
    } else if (activeTab === "price-history") {
      exportCSV(
        "product-purchase-price-history.csv",
        ["Order Date", "PO Number", "Supplier", "Product", "SKU", "Quantity", "Unit Price", "GST %", "Line Total"],
        priceHistoryRows.map((r) => [
          r.orderDate,
          r.poNumber,
          r.supplierName,
          r.productName,
          r.sku,
          r.quantity,
          r.unitPrice,
          r.gstRate,
          r.lineTotal,
        ])
      );
    } else if (activeTab === "date-trends") {
      exportCSV(
        "date-wise-purchasing-trends.csv",
        ["Date", "PO Count", "Subtotal", "GST Total", "Grand Total"],
        dateTrendRows.map((r) => [
          r.date,
          r.orderCount,
          r.subtotal,
          r.gstTotal,
          r.grandTotal,
        ])
      );
    }
  }

  if (loading) {
    return (
      <div className="page-container">
        <h2>Loading supplier reports...</h2>
      </div>
    );
  }

  return (
    <div className="page-container inventory-reports">
      <div className="product-page-header">
        <div>
          <h1>Supplier & Purchasing Reports</h1>
          <p>
            Analyze purchase history, supplier spend, pending deliveries, price trends, and export CSV reports.
          </p>
        </div>

        <button
          type="button"
          className="report-refresh-button"
          onClick={fetchReportData}
          disabled={refreshing}
        >
          {refreshing ? "Refreshing..." : "↻ Refresh Reports"}
        </button>
      </div>

      {error && <div className="product-message error">{error}</div>}

      <div className="stock-summary-grid">
        <div className="stock-summary-card">
          <h3>Matching Orders</h3>
          <h2>{summary.orderCount}</h2>
        </div>
        <div className="stock-summary-card">
          <h3>Total Purchase Value</h3>
          <h2>{formatCurrency(summary.totalSpend)}</h2>
        </div>
        <div className="stock-summary-card">
          <h3>Pending Orders</h3>
          <h2>{summary.pendingCount}</h2>
        </div>
        <div className="stock-summary-card">
          <h3>Partially Received</h3>
          <h2>{summary.partialCount}</h2>
        </div>
      </div>

      <div className="stock-section">
        <div className="purchase-report-tabs">
          {REPORT_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`purchase-report-tab ${
                activeTab === tab.id ? "active" : ""
              }`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="report-controls" style={{ flexWrap: "wrap" }}>
          <input
            className="report-search"
            type="text"
            placeholder="Search PO #, supplier, product, SKU..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />

          <input
            className="report-select"
            type="date"
            aria-label="From Date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />

          <input
            className="report-select"
            type="date"
            aria-label="To Date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />

          <select
            className="report-select"
            value={supplierFilter}
            onChange={(e) => setSupplierFilter(e.target.value)}
          >
            <option value="all">All Suppliers</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.company_name}
              </option>
            ))}
          </select>

          <select
            className="report-select"
            value={productFilter}
            onChange={(e) => setProductFilter(e.target.value)}
          >
            <option value="all">All Products</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku})
              </option>
            ))}
          </select>

          <select
            className="report-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All Statuses</option>
            {PO_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            className="report-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="date-desc">Date: Newest First</option>
            <option value="date-asc">Date: Oldest First</option>
            <option value="amount-desc">Amount: High to Low</option>
            <option value="amount-asc">Amount: Low to High</option>
          </select>

          <button
            type="button"
            className="clear-filters-button"
            onClick={() => {
              setFromDate("");
              setToDate("");
              setSupplierFilter("all");
              setProductFilter("all");
              setStatusFilter("all");
              setSearchTerm("");
              setSortBy("date-desc");
            }}
          >
            Reset
          </button>

          <button
            type="button"
            className="report-export-button"
            onClick={handleExportActiveReport}
          >
            <span>↓</span> Export CSV
          </button>
        </div>

        <div className="stock-table-wrapper">
          {activeTab === "purchase-history" && (
            <table>
              <thead>
                <tr>
                  <th>PO Number</th>
                  <th>Order Date</th>
                  <th>Expected Delivery</th>
                  <th>Supplier</th>
                  <th>Status</th>
                  <th>Subtotal</th>
                  <th>GST</th>
                  <th>Grand Total</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((po) => (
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
                    <td>{formatDate(po.order_date)}</td>
                    <td>{formatDate(po.expected_delivery_date)}</td>
                    <td>
                      {supplierMap.get(String(po.supplier_id))?.company_name ||
                        `Supplier #${po.supplier_id}`}
                    </td>
                    <td>
                      <PurchaseStatusBadge status={po.status} />
                    </td>
                    <td>{formatCurrency(po.subtotal)}</td>
                    <td>{formatCurrency(po.gst_total)}</td>
                    <td>
                      <strong>{formatCurrency(po.grand_total)}</strong>
                    </td>
                  </tr>
                ))}
                {filteredOrders.length === 0 && (
                  <tr>
                    <td colSpan="8">No purchase orders match these filters.</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          {activeTab === "supplier-spend" && (
            <table>
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>GSTIN</th>
                  <th>Orders</th>
                  <th>Subtotal</th>
                  <th>GST Total</th>
                  <th>Grand Total</th>
                </tr>
              </thead>
              <tbody>
                {supplierSpendRows.map((row) => (
                  <tr key={row.supplierId}>
                    <td>
                      <strong>{row.companyName}</strong>
                    </td>
                    <td>{row.gstin}</td>
                    <td>{row.orderCount}</td>
                    <td>{formatCurrency(row.subtotal)}</td>
                    <td>{formatCurrency(row.gstTotal)}</td>
                    <td>
                      <strong>{formatCurrency(row.grandTotal)}</strong>
                    </td>
                  </tr>
                ))}
                {supplierSpendRows.length === 0 && (
                  <tr>
                    <td colSpan="6">No supplier spend records found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          {activeTab === "pending-pos" && (
            <table>
              <thead>
                <tr>
                  <th>PO Number</th>
                  <th>Supplier</th>
                  <th>Order Date</th>
                  <th>Expected Delivery</th>
                  <th>Status</th>
                  <th>Grand Total</th>
                </tr>
              </thead>
              <tbody>
                {pendingOrdersRows.map((po) => (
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
                    <td>
                      {supplierMap.get(String(po.supplier_id))?.company_name ||
                        "-"}
                    </td>
                    <td>{formatDate(po.order_date)}</td>
                    <td>{formatDate(po.expected_delivery_date)}</td>
                    <td>
                      <PurchaseStatusBadge status={po.status} />
                    </td>
                    <td>
                      <strong>{formatCurrency(po.grand_total)}</strong>
                    </td>
                  </tr>
                ))}
                {pendingOrdersRows.length === 0 && (
                  <tr>
                    <td colSpan="6">No pending purchase orders found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          {activeTab === "partial-pos" && (
            <table>
              <thead>
                <tr>
                  <th>PO Number</th>
                  <th>Supplier</th>
                  <th>Order Date</th>
                  <th>Ordered Qty</th>
                  <th>Received Qty</th>
                  <th>Outstanding Qty</th>
                  <th>Completion</th>
                  <th>Grand Total</th>
                </tr>
              </thead>
              <tbody>
                {partialOrdersRows.map((po) => (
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
                    <td>
                      {supplierMap.get(String(po.supplier_id))?.company_name ||
                        "-"}
                    </td>
                    <td>{formatDate(po.order_date)}</td>
                    <td>{formatQuantity(po.orderedQty)}</td>
                    <td>{formatQuantity(po.receivedQty)}</td>
                    <td>
                      <strong>{formatQuantity(po.outstandingQty)}</strong>
                    </td>
                    <td>{po.completionPct}%</td>
                    <td>{formatCurrency(po.grand_total)}</td>
                  </tr>
                ))}
                {partialOrdersRows.length === 0 && (
                  <tr>
                    <td colSpan="8">No partially received orders found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          {activeTab === "supplier-products" && (
            <table>
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Product</th>
                  <th>SKU</th>
                  <th>Orders</th>
                  <th>Ordered Qty</th>
                  <th>Received Qty</th>
                  <th>Total Spend</th>
                  <th>Last Order</th>
                </tr>
              </thead>
              <tbody>
                {supplierProductRows.map((row) => (
                  <tr key={row.key}>
                    <td>{row.supplierName}</td>
                    <td>
                      <strong>{row.productName}</strong>
                    </td>
                    <td>{row.sku}</td>
                    <td>{row.orderCount}</td>
                    <td>
                      {formatQuantity(row.orderedQty)} {row.unit}
                    </td>
                    <td>
                      {formatQuantity(row.receivedQty)} {row.unit}
                    </td>
                    <td>
                      <strong>{formatCurrency(row.totalSpend)}</strong>
                    </td>
                    <td>{formatDate(row.lastOrderDate)}</td>
                  </tr>
                ))}
                {supplierProductRows.length === 0 && (
                  <tr>
                    <td colSpan="8">
                      No supplier-wise product purchases match these filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          {activeTab === "price-history" && (
            <table>
              <thead>
                <tr>
                  <th>Order Date</th>
                  <th>PO Number</th>
                  <th>Supplier</th>
                  <th>Product</th>
                  <th>SKU</th>
                  <th>Qty</th>
                  <th>Unit Price</th>
                  <th>GST %</th>
                  <th>Line Total</th>
                </tr>
              </thead>
              <tbody>
                {priceHistoryRows.map((row) => (
                  <tr key={row.id}>
                    <td>{formatDate(row.orderDate)}</td>
                    <td>
                      <button
                        type="button"
                        className="purchase-link-button"
                        onClick={() => navigate(`/purchase-orders/${row.poId}`)}
                      >
                        {row.poNumber}
                      </button>
                    </td>
                    <td>{row.supplierName}</td>
                    <td>
                      <strong>{row.productName}</strong>
                    </td>
                    <td>{row.sku}</td>
                    <td>{formatQuantity(row.quantity)}</td>
                    <td>
                      <strong>{formatCurrency(row.unitPrice)}</strong>
                    </td>
                    <td>{row.gstRate}%</td>
                    <td>{formatCurrency(row.lineTotal)}</td>
                  </tr>
                ))}
                {priceHistoryRows.length === 0 && (
                  <tr>
                    <td colSpan="9">No product price history records found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          {activeTab === "date-trends" && (
            <table>
              <thead>
                <tr>
                  <th>Order Date</th>
                  <th>PO Count</th>
                  <th>Subtotal</th>
                  <th>GST Total</th>
                  <th>Grand Total</th>
                </tr>
              </thead>
              <tbody>
                {dateTrendRows.map((row) => (
                  <tr key={row.date}>
                    <td>
                      <strong>{formatDate(row.date)}</strong>
                    </td>
                    <td>{row.orderCount}</td>
                    <td>{formatCurrency(row.subtotal)}</td>
                    <td>{formatCurrency(row.gstTotal)}</td>
                    <td>
                      <strong>{formatCurrency(row.grandTotal)}</strong>
                    </td>
                  </tr>
                ))}
                {dateTrendRows.length === 0 && (
                  <tr>
                    <td colSpan="5">No purchasing trend data found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

export default SupplierReports;
