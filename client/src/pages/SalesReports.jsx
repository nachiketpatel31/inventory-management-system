import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import SalesChart from "../components/SalesChart";
import SalesStatusBadge from "../components/SalesStatusBadge";
import {
  PAYMENT_METHODS,
  exportCSV,
  formatCurrency,
  formatDate,
  formatQuantity,
  formatSalesError,
  groupSalesByPeriod,
  roundMoney,
} from "../utils/salesHelpers";
import "../styles/sales.css";

const REPORTS = [
  { id: "daily", label: "Daily Sales" },
  { id: "weekly", label: "Weekly Sales" },
  { id: "monthly", label: "Monthly Sales" },
  { id: "range", label: "Custom Date Range" },
  { id: "product", label: "Product-wise" },
  { id: "customer", label: "Customer-wise" },
  { id: "warehouse", label: "Warehouse-wise" },
  { id: "collections", label: "Payment Collections" },
  { id: "outstanding", label: "Outstanding Payments" },
  { id: "top-products", label: "Top-selling Products" },
];

function SalesReports() {
  const [activeReport, setActiveReport] = useState("daily");

  const [orders, setOrders] = useState([]);
  const [orderItems, setOrderItems] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [payments, setPayments] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [customerFilter, setCustomerFilter] = useState("all");
  const [warehouseFilter, setWarehouseFilter] = useState("all");
  const [methodFilter, setMethodFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortDir, setSortDir] = useState("desc");

  const fetchReportData = useCallback(async () => {
    if (!supabase) {
      setError("Supabase is not configured.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const [
        ordersRes,
        itemsRes,
        invRes,
        payRes,
        custRes,
        prodRes,
        whRes,
      ] = await Promise.all([
        supabase
          .from("sales_orders")
          .select("*")
          .order("order_date", { ascending: false }),
        supabase.from("sales_order_items").select("*"),
        supabase.from("invoices").select("*"),
        supabase
          .from("payments")
          .select("*")
          .order("payment_date", { ascending: false }),
        supabase.from("customers").select("id, customer_name, phone"),
        supabase.from("products").select("id, name, sku, unit"),
        supabase.from("warehouses").select("id, name, location"),
      ]);

      if (ordersRes.error) throw ordersRes.error;
      if (itemsRes.error) throw itemsRes.error;
      if (invRes.error) throw invRes.error;
      if (payRes.error) throw payRes.error;
      if (custRes.error) throw custRes.error;
      if (prodRes.error) throw prodRes.error;
      if (whRes.error) throw whRes.error;

      setOrders(ordersRes.data || []);
      setOrderItems(itemsRes.data || []);
      setInvoices(invRes.data || []);
      setPayments(payRes.data || []);
      setCustomers(custRes.data || []);
      setProducts(prodRes.data || []);
      setWarehouses(whRes.data || []);
    } catch (err) {
      setError(formatSalesError(err, "Unable to load sales report data."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      if (active) {
        await fetchReportData();
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [fetchReportData]);

  const customerMap = useMemo(() => {
    const map = new Map();
    customers.forEach((c) => map.set(String(c.id), c));
    return map;
  }, [customers]);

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

  const invoiceMap = useMemo(() => {
    const map = new Map();
    invoices.forEach((inv) => map.set(String(inv.id), inv));
    return map;
  }, [invoices]);

  // Valid (non-cancelled, non-draft) orders matching global date/customer/warehouse filters
  const filteredValidOrders = useMemo(() => {
    return orders.filter((order) => {
      if (!["Confirmed", "Processing", "Completed"].includes(order.status)) {
        return false;
      }
      if (dateFrom && order.order_date && order.order_date < dateFrom) {
        return false;
      }
      if (dateTo && order.order_date && order.order_date > dateTo) {
        return false;
      }
      if (
        customerFilter !== "all" &&
        String(order.customer_id) !== String(customerFilter)
      ) {
        return false;
      }
      if (
        warehouseFilter !== "all" &&
        String(order.warehouse_id) !== String(warehouseFilter)
      ) {
        return false;
      }
      return true;
    });
  }, [orders, dateFrom, dateTo, customerFilter, warehouseFilter]);

  const validOrderMap = useMemo(() => {
    const map = new Map();
    filteredValidOrders.forEach((o) => map.set(String(o.id), o));
    return map;
  }, [filteredValidOrders]);

  const filteredIssuedInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (inv.status !== "Issued") return false;
      if (dateFrom && inv.invoice_date && inv.invoice_date < dateFrom) {
        return false;
      }
      if (dateTo && inv.invoice_date && inv.invoice_date > dateTo) {
        return false;
      }
      if (
        customerFilter !== "all" &&
        String(inv.customer_id) !== String(customerFilter)
      ) {
        return false;
      }
      return true;
    });
  }, [invoices, dateFrom, dateTo, customerFilter]);

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      if (dateFrom && p.payment_date && p.payment_date < dateFrom) return false;
      if (dateTo && p.payment_date && p.payment_date > dateTo) return false;
      if (
        customerFilter !== "all" &&
        String(p.customer_id) !== String(customerFilter)
      ) {
        return false;
      }
      if (methodFilter !== "all" && p.payment_method !== methodFilter) {
        return false;
      }
      return true;
    });
  }, [payments, dateFrom, dateTo, customerFilter, methodFilter]);

  // Distinct totals: Order Value vs Invoiced Value vs Collected vs Outstanding
  const kpis = useMemo(() => {
    const orderValue = roundMoney(
      filteredValidOrders.reduce((s, o) => s + Number(o.grand_total || 0), 0)
    );
    const invoicedValue = roundMoney(
      filteredIssuedInvoices.reduce(
        (s, inv) => s + Number(inv.grand_total || 0),
        0
      )
    );
    const collectedValue = roundMoney(
      filteredPayments.reduce((s, p) => s + Number(p.amount || 0), 0)
    );
    const outstandingValue = roundMoney(
      filteredIssuedInvoices.reduce(
        (s, inv) => s + Number(inv.balance_due || 0),
        0
      )
    );
    return { orderValue, invoicedValue, collectedValue, outstandingValue };
  }, [filteredValidOrders, filteredIssuedInvoices, filteredPayments]);

  const query = searchTerm.trim().toLowerCase();

  // Period reports: daily, weekly, monthly
  const periodRows = useMemo(() => {
    if (!["daily", "weekly", "monthly"].includes(activeReport)) return [];
    const grouped = groupSalesByPeriod(filteredValidOrders, activeReport);
    const filtered = query
      ? grouped.filter((r) => r.label.toLowerCase().includes(query) || r.key.includes(query))
      : grouped;
    return sortDir === "asc" ? filtered : [...filtered].reverse();
  }, [activeReport, filteredValidOrders, query, sortDir]);

  // Product-wise & Top-selling Products
  const productRows = useMemo(() => {
    const map = new Map();
    orderItems.forEach((item) => {
      const ord = validOrderMap.get(String(item.sales_order_id));
      if (!ord) return;
      const prod = productMap.get(String(item.product_id));
      const key = String(item.product_id);
      const curr = map.get(key) || {
        id: item.product_id,
        name: prod?.name || `Product #${item.product_id}`,
        sku: prod?.sku || "-",
        unit: prod?.unit || "units",
        qtySold: 0,
        orderIds: new Set(),
        taxableTotal: 0,
        gstTotal: 0,
        revenue: 0,
      };
      curr.qtySold = roundMoney(curr.qtySold + Number(item.quantity || 0));
      curr.orderIds.add(String(ord.id));
      curr.taxableTotal = roundMoney(
        curr.taxableTotal + Number(item.line_taxable || 0)
      );
      curr.gstTotal = roundMoney(curr.gstTotal + Number(item.line_gst || 0));
      curr.revenue = roundMoney(curr.revenue + Number(item.line_total || 0));
      map.set(key, curr);
    });

    const list = Array.from(map.values())
      .map((r) => ({ ...r, orderCount: r.orderIds.size }))
      .filter(
        (r) =>
          !query ||
          r.name.toLowerCase().includes(query) ||
          r.sku.toLowerCase().includes(query)
      );

    list.sort((a, b) =>
      sortDir === "asc" ? a.revenue - b.revenue : b.revenue - a.revenue
    );

    return activeReport === "top-products" ? list.slice(0, 10) : list;
  }, [orderItems, validOrderMap, productMap, query, sortDir, activeReport]);

  // Customer-wise
  const customerRows = useMemo(() => {
    const map = new Map();
    const ensure = (id) => {
      const key = String(id);
      if (!map.has(key)) {
        const c = customerMap.get(key);
        map.set(key, {
          id,
          name: c?.customer_name || `Customer #${id}`,
          phone: c?.phone || "-",
          orderCount: 0,
          orderValue: 0,
          invoiced: 0,
          paid: 0,
          outstanding: 0,
        });
      }
      return map.get(key);
    };

    filteredValidOrders.forEach((o) => {
      const r = ensure(o.customer_id);
      r.orderCount += 1;
      r.orderValue = roundMoney(r.orderValue + Number(o.grand_total || 0));
    });

    filteredIssuedInvoices.forEach((inv) => {
      const r = ensure(inv.customer_id);
      r.invoiced = roundMoney(r.invoiced + Number(inv.grand_total || 0));
      r.paid = roundMoney(r.paid + Number(inv.amount_paid || 0));
      r.outstanding = roundMoney(r.outstanding + Number(inv.balance_due || 0));
    });

    const list = Array.from(map.values()).filter(
      (r) => !query || r.name.toLowerCase().includes(query)
    );
    list.sort((a, b) =>
      sortDir === "asc"
        ? a.orderValue - b.orderValue
        : b.orderValue - a.orderValue
    );
    return list;
  }, [filteredValidOrders, filteredIssuedInvoices, customerMap, query, sortDir]);

  // Warehouse-wise
  const warehouseRows = useMemo(() => {
    const map = new Map();
    filteredValidOrders.forEach((o) => {
      const key = String(o.warehouse_id);
      const wh = warehouseMap.get(key);
      const curr = map.get(key) || {
        id: o.warehouse_id,
        name: wh?.name || `Warehouse #${o.warehouse_id}`,
        location: wh?.location || "-",
        orderCount: 0,
        subtotal: 0,
        discountTotal: 0,
        gstTotal: 0,
        grandTotal: 0,
      };
      curr.orderCount += 1;
      curr.subtotal = roundMoney(curr.subtotal + Number(o.subtotal || 0));
      curr.discountTotal = roundMoney(
        curr.discountTotal + Number(o.discount_total || 0)
      );
      curr.gstTotal = roundMoney(curr.gstTotal + Number(o.gst_total || 0));
      curr.grandTotal = roundMoney(
        curr.grandTotal + Number(o.grand_total || 0)
      );
      map.set(key, curr);
    });

    const list = Array.from(map.values()).filter(
      (r) =>
        !query ||
        r.name.toLowerCase().includes(query) ||
        r.location.toLowerCase().includes(query)
    );
    list.sort((a, b) =>
      sortDir === "asc"
        ? a.grandTotal - b.grandTotal
        : b.grandTotal - a.grandTotal
    );
    return list;
  }, [filteredValidOrders, warehouseMap, query, sortDir]);

  // Custom date range orders
  const rangeRows = useMemo(() => {
    const list = filteredValidOrders.filter((o) => {
      const custName = (
        customerMap.get(String(o.customer_id))?.customer_name || ""
      ).toLowerCase();
      return (
        !query ||
        (o.order_number || "").toLowerCase().includes(query) ||
        custName.includes(query)
      );
    });
    return [...list].sort((a, b) =>
      sortDir === "asc"
        ? Number(a.grand_total || 0) - Number(b.grand_total || 0)
        : Number(b.grand_total || 0) - Number(a.grand_total || 0)
    );
  }, [filteredValidOrders, customerMap, query, sortDir]);

  // Collections & Outstanding
  const collectionRows = useMemo(() => {
    const list = filteredPayments.filter((p) => {
      const custName = (
        customerMap.get(String(p.customer_id))?.customer_name || ""
      ).toLowerCase();
      const invNo = (
        invoiceMap.get(String(p.invoice_id))?.invoice_number || ""
      ).toLowerCase();
      return (
        !query ||
        (p.payment_number || "").toLowerCase().includes(query) ||
        custName.includes(query) ||
        invNo.includes(query)
      );
    });
    return [...list].sort((a, b) =>
      sortDir === "asc"
        ? Number(a.amount || 0) - Number(b.amount || 0)
        : Number(b.amount || 0) - Number(a.amount || 0)
    );
  }, [filteredPayments, customerMap, invoiceMap, query, sortDir]);

  const outstandingRows = useMemo(() => {
    const list = filteredIssuedInvoices
      .filter((inv) => Number(inv.balance_due || 0) > 0)
      .filter((inv) => {
        const custName = (
          inv.customer_snapshot?.customer_name ||
          customerMap.get(String(inv.customer_id))?.customer_name ||
          ""
        ).toLowerCase();
        return (
          !query ||
          (inv.invoice_number || "").toLowerCase().includes(query) ||
          custName.includes(query)
        );
      });
    return [...list].sort((a, b) =>
      sortDir === "asc"
        ? Number(a.balance_due || 0) - Number(b.balance_due || 0)
        : Number(b.balance_due || 0) - Number(a.balance_due || 0)
    );
  }, [filteredIssuedInvoices, customerMap, query, sortDir]);

  const chartData = useMemo(() => {
    if (["daily", "weekly", "monthly"].includes(activeReport)) {
      return [...periodRows]
        .sort((a, b) => a.key.localeCompare(b.key))
        .slice(-10)
        .map((r) => ({ label: r.label, value: r.grandTotal }));
    }
    if (activeReport === "product" || activeReport === "top-products") {
      return productRows.slice(0, 8).map((r) => ({
        label: r.name,
        value: r.revenue,
      }));
    }
    if (activeReport === "customer") {
      return customerRows.slice(0, 8).map((r) => ({
        label: r.name,
        value: r.orderValue,
      }));
    }
    if (activeReport === "warehouse") {
      return warehouseRows.slice(0, 8).map((r) => ({
        label: r.name,
        value: r.grandTotal,
      }));
    }
    if (activeReport === "collections") {
      const byMethod = new Map();
      collectionRows.forEach((p) => {
        byMethod.set(
          p.payment_method,
          roundMoney((byMethod.get(p.payment_method) || 0) + Number(p.amount || 0))
        );
      });
      return Array.from(byMethod.entries()).map(([label, value]) => ({
        label,
        value,
      }));
    }
    if (activeReport === "outstanding") {
      return outstandingRows.slice(0, 8).map((inv) => ({
        label: inv.invoice_number,
        value: Number(inv.balance_due || 0),
      }));
    }
    return [];
  }, [
    activeReport,
    periodRows,
    productRows,
    customerRows,
    warehouseRows,
    collectionRows,
    outstandingRows,
  ]);

  function handleExportCSV() {
    const stamp = new Date().toISOString().slice(0, 10);

    if (["daily", "weekly", "monthly"].includes(activeReport)) {
      exportCSV(
        `sales-${activeReport}-${stamp}.csv`,
        ["Period", "Orders", "Subtotal", "Discount", "GST", "Grand Total"],
        periodRows.map((r) => [
          r.label,
          r.orderCount,
          r.subtotal,
          r.discountTotal,
          r.gstTotal,
          r.grandTotal,
        ])
      );
      return;
    }

    if (activeReport === "range") {
      exportCSV(
        `sales-date-range-${stamp}.csv`,
        ["Order #", "Date", "Customer", "Warehouse", "Status", "Subtotal", "Discount", "GST", "Grand Total"],
        rangeRows.map((o) => [
          o.order_number,
          o.order_date,
          customerMap.get(String(o.customer_id))?.customer_name || "",
          warehouseMap.get(String(o.warehouse_id))?.name || "",
          o.status,
          o.subtotal,
          o.discount_total,
          o.gst_total,
          o.grand_total,
        ])
      );
      return;
    }

    if (activeReport === "product" || activeReport === "top-products") {
      exportCSV(
        `sales-${activeReport}-${stamp}.csv`,
        ["Product", "SKU", "Qty Sold", "Unit", "Orders", "Taxable", "GST", "Revenue"],
        productRows.map((r) => [
          r.name,
          r.sku,
          r.qtySold,
          r.unit,
          r.orderCount,
          r.taxableTotal,
          r.gstTotal,
          r.revenue,
        ])
      );
      return;
    }

    if (activeReport === "customer") {
      exportCSV(
        `sales-customer-wise-${stamp}.csv`,
        ["Customer", "Phone", "Orders", "Order Value", "Invoiced", "Paid", "Outstanding"],
        customerRows.map((r) => [
          r.name,
          r.phone,
          r.orderCount,
          r.orderValue,
          r.invoiced,
          r.paid,
          r.outstanding,
        ])
      );
      return;
    }

    if (activeReport === "warehouse") {
      exportCSV(
        `sales-warehouse-wise-${stamp}.csv`,
        ["Warehouse", "Location", "Orders", "Subtotal", "Discount", "GST", "Grand Total"],
        warehouseRows.map((r) => [
          r.name,
          r.location,
          r.orderCount,
          r.subtotal,
          r.discountTotal,
          r.gstTotal,
          r.grandTotal,
        ])
      );
      return;
    }

    if (activeReport === "collections") {
      exportCSV(
        `sales-payment-collections-${stamp}.csv`,
        ["Payment #", "Date", "Customer", "Invoice #", "Method", "Reference", "Amount"],
        collectionRows.map((p) => [
          p.payment_number,
          p.payment_date,
          customerMap.get(String(p.customer_id))?.customer_name || "",
          invoiceMap.get(String(p.invoice_id))?.invoice_number || "",
          p.payment_method,
          p.reference_number || "",
          p.amount,
        ])
      );
      return;
    }

    if (activeReport === "outstanding") {
      exportCSV(
        `sales-outstanding-payments-${stamp}.csv`,
        ["Invoice #", "Date", "Due Date", "Customer", "Grand Total", "Paid", "Balance Due", "Status"],
        outstandingRows.map((inv) => [
          inv.invoice_number,
          inv.invoice_date,
          inv.due_date || "",
          inv.customer_snapshot?.customer_name ||
            customerMap.get(String(inv.customer_id))?.customer_name ||
            "",
          inv.grand_total,
          inv.amount_paid,
          inv.balance_due,
          inv.payment_status,
        ])
      );
    }
  }

  if (loading) {
    return <div className="page-container">Loading sales reports...</div>;
  }

  return (
    <div className="page-container">
      <div className="product-page-header">
        <div>
          <h1>Sales Reports</h1>
          <p>
            Analyze sales trends, top products, collections, and outstanding
            balances. Cancelled and Draft orders are excluded from sales totals.
          </p>
        </div>

        <div className="sales-header-actions">
          <button
            type="button"
            className="sales-secondary-button"
            onClick={fetchReportData}
          >
            ↻ Refresh
          </button>
          <button
            type="button"
            className="add-product-button"
            onClick={handleExportCSV}
          >
            ↓ Export CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="notification error" role="alert">
          {error}
        </div>
      )}

      {/* Distinct KPI Cards: Order Value vs Invoiced vs Collected vs Outstanding */}
      <div className="sales-summary-grid">
        <div className="stock-summary-card">
          <h3>Confirmed Order Value</h3>
          <h2>{formatCurrency(kpis.orderValue)}</h2>
          <small style={{ color: "#64748b" }}>
            {filteredValidOrders.length} active orders
          </small>
        </div>

        <div className="stock-summary-card">
          <h3>Invoiced Value</h3>
          <h2>{formatCurrency(kpis.invoicedValue)}</h2>
          <small style={{ color: "#64748b" }}>
            {filteredIssuedInvoices.length} issued invoices
          </small>
        </div>

        <div className="stock-summary-card">
          <h3>Collected Payments</h3>
          <h2 className="sales-amount-positive">
            {formatCurrency(kpis.collectedValue)}
          </h2>
          <small style={{ color: "#64748b" }}>
            {filteredPayments.length} payment entries
          </small>
        </div>

        <div className="stock-summary-card">
          <h3>Outstanding Balance</h3>
          <h2
            className={
              kpis.outstandingValue > 0
                ? "sales-amount-due"
                : "sales-amount-positive"
            }
          >
            {formatCurrency(kpis.outstandingValue)}
          </h2>
          <small style={{ color: "#64748b" }}>Across issued invoices</small>
        </div>
      </div>

      <div className="sales-card">
        <div className="sales-tab-bar">
          {REPORTS.map((rep) => (
            <button
              key={rep.id}
              type="button"
              className={`sales-tab ${activeReport === rep.id ? "active" : ""}`}
              onClick={() => setActiveReport(rep.id)}
            >
              {rep.label}
            </button>
          ))}
        </div>

        <div className="product-filters">
          <input
            type="text"
            placeholder="Search within report..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Date from"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Date to"
          />

          <select
            value={customerFilter}
            onChange={(e) => setCustomerFilter(e.target.value)}
          >
            <option value="all">All Customers</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.customer_name}
              </option>
            ))}
          </select>

          {!["collections", "outstanding"].includes(activeReport) && (
            <select
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value)}
            >
              <option value="all">All Warehouses</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          )}

          {activeReport === "collections" && (
            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
            >
              <option value="all">All Methods</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          )}

          <select
            value={sortDir}
            onChange={(e) => setSortDir(e.target.value)}
          >
            <option value="desc">Sort: High / Newest</option>
            <option value="asc">Sort: Low / Oldest</option>
          </select>

          <button
            type="button"
            className="clear-filters-button"
            onClick={() => {
              setDateFrom("");
              setDateTo("");
              setCustomerFilter("all");
              setWarehouseFilter("all");
              setMethodFilter("all");
              setSearchTerm("");
              setSortDir("desc");
            }}
          >
            Clear
          </button>
        </div>

        {chartData.length > 0 && (
          <div style={{ marginBottom: "22px" }}>
            <SalesChart
              data={chartData}
              title={
                REPORTS.find((r) => r.id === activeReport)?.label +
                " — Visual Breakdown"
              }
              color={activeReport === "outstanding" ? "#d97706" : activeReport === "collections" ? "#16a34a" : "#2563eb"}
            />
          </div>
        )}

        {/* Daily / Weekly / Monthly */}
        {["daily", "weekly", "monthly"].includes(activeReport) && (
          <div className="stock-table-wrapper">
            <table className="products-table">
              <thead>
                <tr>
                  <th>Period</th>
                  <th>Orders</th>
                  <th>Subtotal</th>
                  <th>Discount</th>
                  <th>GST</th>
                  <th>Order Value</th>
                </tr>
              </thead>
              <tbody>
                {periodRows.map((r) => (
                  <tr key={r.key}>
                    <td><strong>{r.label}</strong></td>
                    <td>{r.orderCount}</td>
                    <td>{formatCurrency(r.subtotal)}</td>
                    <td>{formatCurrency(r.discountTotal)}</td>
                    <td>{formatCurrency(r.gstTotal)}</td>
                    <td style={{ fontWeight: 700 }}>{formatCurrency(r.grandTotal)}</td>
                  </tr>
                ))}
                {periodRows.length === 0 && (
                  <tr>
                    <td colSpan="6" className="dashboard-empty">
                      No confirmed sales found for the selected filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Custom Date Range */}
        {activeReport === "range" && (
          <div className="stock-table-wrapper">
            <table className="products-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Date</th>
                  <th>Customer</th>
                  <th>Warehouse</th>
                  <th>Status</th>
                  <th>Grand Total</th>
                </tr>
              </thead>
              <tbody>
                {rangeRows.map((o) => (
                  <tr key={o.id}>
                    <td><strong>{o.order_number}</strong></td>
                    <td>{formatDate(o.order_date)}</td>
                    <td>{customerMap.get(String(o.customer_id))?.customer_name || "-"}</td>
                    <td>{warehouseMap.get(String(o.warehouse_id))?.name || "-"}</td>
                    <td><SalesStatusBadge status={o.status} /></td>
                    <td style={{ fontWeight: 700 }}>{formatCurrency(o.grand_total)}</td>
                  </tr>
                ))}
                {rangeRows.length === 0 && (
                  <tr>
                    <td colSpan="6" className="dashboard-empty">
                      No sales orders found for this date range.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Product-wise & Top-selling */}
        {(activeReport === "product" || activeReport === "top-products") && (
          <div className="stock-table-wrapper">
            <table className="products-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>SKU</th>
                  <th>Qty Sold</th>
                  <th>Orders</th>
                  <th>Taxable Value</th>
                  <th>GST</th>
                  <th>Total Revenue</th>
                </tr>
              </thead>
              <tbody>
                {productRows.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.name}</strong></td>
                    <td>{r.sku}</td>
                    <td>{formatQuantity(r.qtySold)} {r.unit}</td>
                    <td>{r.orderCount}</td>
                    <td>{formatCurrency(r.taxableTotal)}</td>
                    <td>{formatCurrency(r.gstTotal)}</td>
                    <td style={{ fontWeight: 700 }}>{formatCurrency(r.revenue)}</td>
                  </tr>
                ))}
                {productRows.length === 0 && (
                  <tr>
                    <td colSpan="7" className="dashboard-empty">
                      No product sales data available.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Customer-wise */}
        {activeReport === "customer" && (
          <div className="stock-table-wrapper">
            <table className="products-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Phone</th>
                  <th>Orders</th>
                  <th>Order Value</th>
                  <th>Invoiced</th>
                  <th>Paid</th>
                  <th>Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {customerRows.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.name}</strong></td>
                    <td>{r.phone}</td>
                    <td>{r.orderCount}</td>
                    <td>{formatCurrency(r.orderValue)}</td>
                    <td>{formatCurrency(r.invoiced)}</td>
                    <td className="sales-amount-positive">{formatCurrency(r.paid)}</td>
                    <td className={r.outstanding > 0 ? "sales-amount-due" : "sales-amount-positive"}>
                      {formatCurrency(r.outstanding)}
                    </td>
                  </tr>
                ))}
                {customerRows.length === 0 && (
                  <tr>
                    <td colSpan="7" className="dashboard-empty">
                      No customer sales data available.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Warehouse-wise */}
        {activeReport === "warehouse" && (
          <div className="stock-table-wrapper">
            <table className="products-table">
              <thead>
                <tr>
                  <th>Warehouse</th>
                  <th>Location</th>
                  <th>Orders</th>
                  <th>Subtotal</th>
                  <th>Discount</th>
                  <th>GST</th>
                  <th>Grand Total</th>
                </tr>
              </thead>
              <tbody>
                {warehouseRows.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.name}</strong></td>
                    <td>{r.location}</td>
                    <td>{r.orderCount}</td>
                    <td>{formatCurrency(r.subtotal)}</td>
                    <td>{formatCurrency(r.discountTotal)}</td>
                    <td>{formatCurrency(r.gstTotal)}</td>
                    <td style={{ fontWeight: 700 }}>{formatCurrency(r.grandTotal)}</td>
                  </tr>
                ))}
                {warehouseRows.length === 0 && (
                  <tr>
                    <td colSpan="7" className="dashboard-empty">
                      No warehouse sales data available.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Payment Collections */}
        {activeReport === "collections" && (
          <div className="stock-table-wrapper">
            <table className="products-table">
              <thead>
                <tr>
                  <th>Payment #</th>
                  <th>Date</th>
                  <th>Customer</th>
                  <th>Invoice #</th>
                  <th>Method</th>
                  <th>Reference</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {collectionRows.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.payment_number}</strong></td>
                    <td>{formatDate(p.payment_date)}</td>
                    <td>{customerMap.get(String(p.customer_id))?.customer_name || "-"}</td>
                    <td>{invoiceMap.get(String(p.invoice_id))?.invoice_number || "-"}</td>
                    <td>{p.payment_method}</td>
                    <td>{p.reference_number || "-"}</td>
                    <td className="sales-amount-positive">{formatCurrency(p.amount)}</td>
                  </tr>
                ))}
                {collectionRows.length === 0 && (
                  <tr>
                    <td colSpan="7" className="dashboard-empty">
                      No payment collections found for the selected filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Outstanding Payments */}
        {activeReport === "outstanding" && (
          <div className="stock-table-wrapper">
            <table className="products-table">
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Invoice Date</th>
                  <th>Due Date</th>
                  <th>Customer</th>
                  <th>Grand Total</th>
                  <th>Paid</th>
                  <th>Balance Due</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {outstandingRows.map((inv) => (
                  <tr key={inv.id}>
                    <td><strong>{inv.invoice_number}</strong></td>
                    <td>{formatDate(inv.invoice_date)}</td>
                    <td>{formatDate(inv.due_date)}</td>
                    <td>
                      {inv.customer_snapshot?.customer_name ||
                        customerMap.get(String(inv.customer_id))?.customer_name ||
                        "-"}
                    </td>
                    <td>{formatCurrency(inv.grand_total)}</td>
                    <td className="sales-amount-positive">{formatCurrency(inv.amount_paid)}</td>
                    <td className="sales-amount-due">{formatCurrency(inv.balance_due)}</td>
                    <td><SalesStatusBadge status={inv.payment_status} /></td>
                  </tr>
                ))}
                {outstandingRows.length === 0 && (
                  <tr>
                    <td colSpan="8" className="dashboard-empty">
                      No outstanding invoices found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default SalesReports;
