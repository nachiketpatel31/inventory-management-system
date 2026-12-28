import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import SalesStatusBadge from "../components/SalesStatusBadge";
import {
  DEFAULT_BUSINESS_INFO,
  PAYMENT_STATUSES,
  formatCurrency,
  formatDate,
  formatQuantity,
  formatSalesError,
  roundMoney,
} from "../utils/salesHelpers";
import "../styles/sales.css";

const PAGE_SIZE = 10;
const todayISO = () => new Date().toISOString().slice(0, 10);

function Invoices({ permissions }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const canGenerateInvoices = permissions?.canGenerateInvoices === true;
  const canManagePayments = permissions?.canManagePayments === true;
  const canViewSalesOrders = permissions?.canViewSalesOrders === true;

  const [invoices, setInvoices] = useState([]);
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const [showGenerateForm, setShowGenerateForm] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [invoiceNotes, setInvoiceNotes] = useState("");
  const [businessInfo, setBusinessInfo] = useState(DEFAULT_BUSINESS_INFO);

  const [previewInvoice, setPreviewInvoice] = useState(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [page, setPage] = useState(1);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const fetchInvoiceData = useCallback(async () => {
    if (!supabase) {
      setError("Supabase is not configured.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const [invRes, ordRes, custRes] = await Promise.all([
        supabase
          .from("invoices")
          .select("*")
          .order("invoice_date", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase
          .from("sales_orders")
          .select(
            "id, order_number, customer_id, status, order_date, grand_total"
          )
          .order("created_at", { ascending: false }),
        supabase
          .from("customers")
          .select("id, customer_name, phone, gstin"),
      ]);

      if (invRes.error) throw invRes.error;
      if (ordRes.error) throw ordRes.error;
      if (custRes.error) throw custRes.error;

      const loadedInvoices = invRes.data || [];
      const loadedOrders = ordRes.data || [];
      const loadedCustomers = custRes.data || [];

      setInvoices(loadedInvoices);
      setOrders(loadedOrders);
      setCustomers(loadedCustomers);

      // Honor ?orderId= or ?invoiceId= query links from Sales Orders / Payments
      const orderIdParam = searchParams.get("orderId");
      const invoiceIdParam = searchParams.get("invoiceId");

      if (invoiceIdParam) {
        const found = loadedInvoices.find(
          (inv) => String(inv.id) === String(invoiceIdParam)
        );
        if (found) {
          setPreviewInvoice(found);
          setSearchParams({}, { replace: true });
        }
      } else if (orderIdParam && canGenerateInvoices) {
        const alreadyInvoiced = loadedInvoices.some(
          (inv) => String(inv.sales_order_id) === String(orderIdParam)
        );
        const ord = loadedOrders.find(
          (o) =>
            String(o.id) === String(orderIdParam) &&
            ["Confirmed", "Processing", "Completed"].includes(o.status)
        );
        if (ord && !alreadyInvoiced) {
          setSelectedOrderId(String(ord.id));
          setShowGenerateForm(true);
          setSearchParams({}, { replace: true });
        }
      }
    } catch (err) {
      setError(formatSalesError(err, "Unable to load invoices."));
    } finally {
      setLoading(false);
    }
  }, [searchParams, canGenerateInvoices, setSearchParams]);

  useEffect(() => {
    let active = true;
    async function load() {
      if (active) {
        await fetchInvoiceData();
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [fetchInvoiceData]);

  const customerMap = useMemo(() => {
    const map = new Map();
    customers.forEach((c) => map.set(String(c.id), c));
    return map;
  }, [customers]);

  const orderMap = useMemo(() => {
    const map = new Map();
    orders.forEach((o) => map.set(String(o.id), o));
    return map;
  }, [orders]);

  const invoicedOrderIds = useMemo(
    () => new Set(invoices.map((inv) => String(inv.sales_order_id))),
    [invoices]
  );

  const eligibleOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          ["Confirmed", "Processing", "Completed"].includes(o.status) &&
          !invoicedOrderIds.has(String(o.id))
      ),
    [orders, invoicedOrderIds]
  );

  const summary = useMemo(() => {
    const issued = invoices.filter((inv) => inv.status === "Issued");
    return {
      totalInvoices: invoices.length,
      totalInvoiced: roundMoney(
        issued.reduce((sum, inv) => sum + Number(inv.grand_total || 0), 0)
      ),
      totalCollected: roundMoney(
        issued.reduce((sum, inv) => sum + Number(inv.amount_paid || 0), 0)
      ),
      totalOutstanding: roundMoney(
        issued.reduce((sum, inv) => sum + Number(inv.balance_due || 0), 0)
      ),
    };
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    const list = invoices.filter((inv) => {
      const custName = (
        inv.customer_snapshot?.customer_name ||
        customerMap.get(String(inv.customer_id))?.customer_name ||
        ""
      ).toLowerCase();
      const orderNo = (
        orderMap.get(String(inv.sales_order_id))?.order_number || ""
      ).toLowerCase();

      const matchesSearch =
        !query ||
        (inv.invoice_number || "").toLowerCase().includes(query) ||
        custName.includes(query) ||
        orderNo.includes(query);

      const matchesPayment =
        paymentFilter === "all" || inv.payment_status === paymentFilter;
      const matchesStatus =
        statusFilter === "all" || inv.status === statusFilter;
      const matchesFrom =
        !dateFrom || (inv.invoice_date && inv.invoice_date >= dateFrom);
      const matchesTo =
        !dateTo || (inv.invoice_date && inv.invoice_date <= dateTo);

      return (
        matchesSearch &&
        matchesPayment &&
        matchesStatus &&
        matchesFrom &&
        matchesTo
      );
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case "oldest":
          return new Date(a.invoice_date || 0) - new Date(b.invoice_date || 0);
        case "total-desc":
          return Number(b.grand_total || 0) - Number(a.grand_total || 0);
        case "due-desc":
          return Number(b.balance_due || 0) - Number(a.balance_due || 0);
        case "newest":
        default:
          return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      }
    });
  }, [
    invoices,
    customerMap,
    orderMap,
    searchTerm,
    paymentFilter,
    statusFilter,
    dateFrom,
    dateTo,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedInvoices = filteredInvoices.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  async function handleGenerateInvoice(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!canGenerateInvoices) {
      setError("You do not have permission to generate invoices.");
      return;
    }

    if (!selectedOrderId) {
      setError("Please select an eligible sales order.");
      return;
    }

    if (dueDate && dueDate < todayISO()) {
      setError("Due date cannot be earlier than today's invoice date.");
      return;
    }

    setGenerating(true);

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "generate_sales_invoice",
        {
          p_order_id: Number(selectedOrderId),
          p_due_date: dueDate || null,
          p_business_snapshot: {
            company_name: businessInfo.company_name.trim() || DEFAULT_BUSINESS_INFO.company_name,
            address: businessInfo.address.trim(),
            phone: businessInfo.phone.trim(),
            email: businessInfo.email.trim(),
            gstin: businessInfo.gstin.trim().toUpperCase(),
          },
          p_notes: invoiceNotes.trim() || null,
        }
      );

      if (rpcError) throw rpcError;

      setSuccess(
        `Invoice ${data?.invoice_number || ""} generated for ${data?.order_number || "order"} (Total: ${formatCurrency(data?.grand_total || 0)}).`
      );
      setSelectedOrderId("");
      setDueDate("");
      setInvoiceNotes("");
      setShowGenerateForm(false);
      await fetchInvoiceData();
    } catch (err) {
      setError(formatSalesError(err, "Unable to generate invoice."));
    } finally {
      setGenerating(false);
    }
  }

  function handlePrintInvoice() {
    window.print();
  }

  if (loading) {
    return <div className="page-container">Loading invoices...</div>;
  }

  const previewBiz = previewInvoice?.business_snapshot || DEFAULT_BUSINESS_INFO;
  const previewCust = previewInvoice?.customer_snapshot || {};
  const previewItems = Array.isArray(previewInvoice?.items_snapshot)
    ? previewInvoice.items_snapshot
    : [];
  const previewOrder = previewInvoice
    ? orderMap.get(String(previewInvoice.sales_order_id))
    : null;

  return (
    <div className="page-container">
      <div className="product-page-header">
        <div>
          <h1>Invoice Management</h1>
          <p>
            Generate unique GST-ready invoices from confirmed sales orders and
            print or export them as PDF.
          </p>
        </div>

        <div className="sales-header-actions">
          <button
            type="button"
            className="sales-secondary-button"
            onClick={fetchInvoiceData}
          >
            ↻ Refresh
          </button>

          {canGenerateInvoices && (
            <button
              type="button"
              className="add-product-button"
              onClick={() => setShowGenerateForm((prev) => !prev)}
            >
              {showGenerateForm ? "Close Form" : "+ Generate Invoice"}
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
          <h3>Total Invoices</h3>
          <h2>{summary.totalInvoices}</h2>
        </div>

        <div className="stock-summary-card">
          <h3>Total Invoiced</h3>
          <h2>{formatCurrency(summary.totalInvoiced)}</h2>
        </div>

        <div className="stock-summary-card">
          <h3>Collected</h3>
          <h2 className="sales-amount-positive">
            {formatCurrency(summary.totalCollected)}
          </h2>
        </div>

        <div className="stock-summary-card">
          <h3>Balance Due</h3>
          <h2
            className={
              summary.totalOutstanding > 0
                ? "sales-amount-due"
                : "sales-amount-positive"
            }
          >
            {formatCurrency(summary.totalOutstanding)}
          </h2>
        </div>
      </div>

      {canGenerateInvoices && showGenerateForm && (
        <div className="sales-card">
          <h2>Generate Invoice from Sales Order</h2>

          {eligibleOrders.length === 0 ? (
            <p className="dashboard-empty">
              No Confirmed, Processing, or Completed sales orders without an
              invoice are available.
            </p>
          ) : (
            <form onSubmit={handleGenerateInvoice}>
              <div className="product-form-grid">
                <div className="product-form-group">
                  <label htmlFor="inv_order">Eligible Sales Order *</label>
                  <select
                    id="inv_order"
                    value={selectedOrderId}
                    onChange={(e) => setSelectedOrderId(e.target.value)}
                    required
                  >
                    <option value="">Select Order</option>
                    {eligibleOrders.map((ord) => {
                      const custName =
                        customerMap.get(String(ord.customer_id))
                          ?.customer_name || `Customer #${ord.customer_id}`;
                      return (
                        <option key={ord.id} value={ord.id}>
                          {ord.order_number} — {custName} ({ord.status} •{" "}
                          {formatCurrency(ord.grand_total)})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="product-form-group">
                  <label htmlFor="inv_due_date">Payment Due Date</label>
                  <input
                    id="inv_due_date"
                    type="date"
                    min={todayISO()}
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>

                <div className="product-form-group">
                  <label htmlFor="biz_name">Business Name</label>
                  <input
                    id="biz_name"
                    type="text"
                    value={businessInfo.company_name}
                    onChange={(e) =>
                      setBusinessInfo((prev) => ({
                        ...prev,
                        company_name: e.target.value,
                      }))
                    }
                  />
                </div>

                <div className="product-form-group">
                  <label htmlFor="biz_gstin">Business GSTIN</label>
                  <input
                    id="biz_gstin"
                    type="text"
                    maxLength={15}
                    value={businessInfo.gstin}
                    onChange={(e) =>
                      setBusinessInfo((prev) => ({
                        ...prev,
                        gstin: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="Optional 15-char GSTIN"
                  />
                </div>

                <div className="product-form-group">
                  <label htmlFor="biz_phone">Business Phone</label>
                  <input
                    id="biz_phone"
                    type="text"
                    value={businessInfo.phone}
                    onChange={(e) =>
                      setBusinessInfo((prev) => ({
                        ...prev,
                        phone: e.target.value,
                      }))
                    }
                    placeholder="+91 ..."
                  />
                </div>

                <div className="product-form-group">
                  <label htmlFor="biz_email">Business Email</label>
                  <input
                    id="biz_email"
                    type="email"
                    value={businessInfo.email}
                    onChange={(e) =>
                      setBusinessInfo((prev) => ({
                        ...prev,
                        email: e.target.value,
                      }))
                    }
                    placeholder="billing@business.com"
                  />
                </div>

                <div className="product-form-group">
                  <label htmlFor="biz_address">Business Address</label>
                  <textarea
                    id="biz_address"
                    rows={2}
                    value={businessInfo.address}
                    onChange={(e) =>
                      setBusinessInfo((prev) => ({
                        ...prev,
                        address: e.target.value,
                      }))
                    }
                  />
                </div>

                <div className="product-form-group">
                  <label htmlFor="inv_notes">Invoice Notes / Terms</label>
                  <textarea
                    id="inv_notes"
                    rows={2}
                    value={invoiceNotes}
                    onChange={(e) => setInvoiceNotes(e.target.value)}
                    placeholder="e.g., Goods once sold will be returned only as per policy."
                  />
                </div>
              </div>

              <div className="product-form-actions">
                <button
                  type="button"
                  className="cancel-form-button"
                  onClick={() => setShowGenerateForm(false)}
                  disabled={generating}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="save-product-button"
                  disabled={generating}
                >
                  {generating ? "Generating..." : "Generate Invoice"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <div className="sales-card">
        <div className="sales-card-header">
          <h2>Invoice History ({filteredInvoices.length})</h2>
        </div>

        <div className="product-filters">
          <input
            type="text"
            placeholder="Search invoice #, order #, or customer..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
          />

          <select
            value={paymentFilter}
            onChange={(e) => {
              setPaymentFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Payment Statuses</option>
            {PAYMENT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Invoice Statuses</option>
            <option value="Issued">Issued</option>
            <option value="Cancelled">Cancelled</option>
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            aria-label="Invoice date from"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="Invoice date to"
          />

          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="newest">Sort: Newest</option>
            <option value="oldest">Sort: Oldest</option>
            <option value="total-desc">Sort: Highest Total</option>
            <option value="due-desc">Sort: Highest Balance</option>
          </select>

          <button
            type="button"
            className="clear-filters-button"
            onClick={() => {
              setSearchTerm("");
              setPaymentFilter("all");
              setStatusFilter("all");
              setDateFrom("");
              setDateTo("");
              setSortBy("newest");
              setPage(1);
            }}
          >
            Clear
          </button>
        </div>

        {paginatedInvoices.length === 0 ? (
          <p className="dashboard-empty">No invoices match your filters.</p>
        ) : (
          <div className="stock-table-wrapper">
            <table className="products-table">
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Order #</th>
                  <th>Customer</th>
                  <th>Date</th>
                  <th>Grand Total</th>
                  <th>Paid</th>
                  <th>Balance</th>
                  <th>Payment</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedInvoices.map((inv) => {
                  const custName =
                    inv.customer_snapshot?.customer_name ||
                    customerMap.get(String(inv.customer_id))?.customer_name ||
                    `Customer #${inv.customer_id}`;
                  const order = orderMap.get(String(inv.sales_order_id));

                  return (
                    <tr key={inv.id}>
                      <td>
                        <button
                          type="button"
                          className="sales-link-button"
                          onClick={() => setPreviewInvoice(inv)}
                        >
                          {inv.invoice_number}
                        </button>
                      </td>
                      <td>
                        {canViewSalesOrders && order ? (
                          <button
                            type="button"
                            className="sales-link-button"
                            onClick={() => navigate(`/sales-orders/${order.id}`)}
                          >
                            {order.order_number}
                          </button>
                        ) : (
                          order?.order_number || "-"
                        )}
                      </td>
                      <td>{custName}</td>
                      <td>{formatDate(inv.invoice_date)}</td>
                      <td style={{ fontWeight: 700 }}>
                        {formatCurrency(inv.grand_total)}
                      </td>
                      <td className="sales-amount-positive">
                        {formatCurrency(inv.amount_paid)}
                      </td>
                      <td
                        className={
                          Number(inv.balance_due) > 0
                            ? "sales-amount-due"
                            : "sales-amount-positive"
                        }
                      >
                        {formatCurrency(inv.balance_due)}
                      </td>
                      <td>
                        <SalesStatusBadge status={inv.payment_status} />
                      </td>
                      <td>
                        <div className="sales-header-actions">
                          <button
                            type="button"
                            className="sales-secondary-button"
                            style={{ padding: "6px 10px", fontSize: "12px" }}
                            onClick={() => setPreviewInvoice(inv)}
                          >
                            View / PDF
                          </button>

                          {canManagePayments &&
                            inv.status === "Issued" &&
                            Number(inv.balance_due) > 0 && (
                              <button
                                type="button"
                                className="sales-success-button"
                                style={{ padding: "6px 10px", fontSize: "12px" }}
                                onClick={() =>
                                  navigate(`/payments?invoiceId=${inv.id}`)
                                }
                              >
                                Pay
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

        {filteredInvoices.length > PAGE_SIZE && (
          <div className="sales-pagination">
            <span>
              Page {safePage} of {totalPages} ({filteredInvoices.length} total)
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

      {/* Printable Indian Business Invoice Modal */}
      {previewInvoice && (
        <div
          className="sales-modal-backdrop"
          role="dialog"
          aria-modal="true"
        >
          <div className="sales-modal wide">
            <div className="sales-modal-header no-print">
              <h3>Invoice Preview — {previewInvoice.invoice_number}</h3>
              <div className="sales-header-actions">
                <button
                  type="button"
                  className="add-product-button"
                  onClick={handlePrintInvoice}
                >
                  🖨 Print / Save PDF
                </button>
                <button
                  type="button"
                  className="sales-secondary-button"
                  onClick={() => setPreviewInvoice(null)}
                >
                  ✕ Close
                </button>
              </div>
            </div>

            <div className="invoice-sheet printable-invoice-area">
              <div className="invoice-sheet-header">
                <div>
                  <h2>{previewBiz.company_name || "StockPilot Trading Co."}</h2>
                  {previewBiz.address && <p>{previewBiz.address}</p>}
                  {previewBiz.phone && <p>Phone: {previewBiz.phone}</p>}
                  {previewBiz.email && <p>Email: {previewBiz.email}</p>}
                  {previewBiz.gstin && <p><strong>GSTIN:</strong> {previewBiz.gstin}</p>}
                </div>

                <div className="invoice-doc-badge">
                  <h3>Tax Invoice</h3>
                  <p>
                    <strong>Invoice #:</strong> {previewInvoice.invoice_number}
                  </p>
                  <p>
                    <strong>Order #:</strong> {previewOrder?.order_number || "-"}
                  </p>
                  <p>
                    <strong>Invoice Date:</strong>{" "}
                    {formatDate(previewInvoice.invoice_date)}
                  </p>
                  {previewInvoice.due_date && (
                    <p>
                      <strong>Due Date:</strong>{" "}
                      {formatDate(previewInvoice.due_date)}
                    </p>
                  )}
                  <div style={{ marginTop: "6px" }}>
                    <SalesStatusBadge status={previewInvoice.payment_status} />
                  </div>
                </div>
              </div>

              <div className="invoice-party-grid">
                <div className="invoice-party-box">
                  <h4>Bill To</h4>
                  <p>
                    <strong>{previewCust.customer_name || "-"}</strong>
                  </p>
                  {previewCust.contact_person && (
                    <p>{previewCust.contact_person}</p>
                  )}
                  <p>{previewCust.billing_address || "-"}</p>
                  <p>Phone: {previewCust.phone || "-"}</p>
                  {previewCust.email && <p>Email: {previewCust.email}</p>}
                  {previewCust.gstin && (
                    <p>
                      <strong>GSTIN:</strong> {previewCust.gstin}
                    </p>
                  )}
                </div>

                <div className="invoice-party-box">
                  <h4>Ship To</h4>
                  <p>
                    {previewCust.shipping_address ||
                      previewCust.billing_address ||
                      "-"}
                  </p>
                </div>
              </div>

              <table className="invoice-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Product</th>
                    <th className="num">Qty</th>
                    <th className="num">Rate (₹)</th>
                    <th className="num">Disc %</th>
                    <th className="num">Taxable (₹)</th>
                    <th className="num">GST %</th>
                    <th className="num">GST (₹)</th>
                    <th className="num">Total (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {previewItems.map((item, idx) => (
                    <tr key={`${item.product_id}-${idx}`}>
                      <td>{idx + 1}</td>
                      <td>
                        <strong>{item.product_name}</strong>
                        {item.sku && (
                          <div style={{ fontSize: "10px", color: "#64748b" }}>
                            SKU: {item.sku}
                          </div>
                        )}
                      </td>
                      <td className="num">
                        {formatQuantity(item.quantity)} {item.unit || ""}
                      </td>
                      <td className="num">{formatCurrency(item.unit_price)}</td>
                      <td className="num">
                        {Number(item.discount_percent || 0)}%
                      </td>
                      <td className="num">
                        {formatCurrency(item.line_taxable)}
                      </td>
                      <td className="num">{Number(item.gst_rate || 0)}%</td>
                      <td className="num">{formatCurrency(item.line_gst)}</td>
                      <td className="num">
                        <strong>{formatCurrency(item.line_total)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="invoice-footer-grid">
                <div style={{ maxWidth: "360px", fontSize: "12px", color: "#475569" }}>
                  {previewInvoice.notes && (
                    <>
                      <strong>Notes / Terms:</strong>
                      <p style={{ marginTop: "4px" }}>{previewInvoice.notes}</p>
                    </>
                  )}
                </div>

                <div className="invoice-summary-box">
                  <div className="sales-totals-row">
                    <span>Subtotal (Gross)</span>
                    <strong>{formatCurrency(previewInvoice.subtotal)}</strong>
                  </div>
                  <div className="sales-totals-row">
                    <span>Discount</span>
                    <strong>
                      − {formatCurrency(previewInvoice.discount_total)}
                    </strong>
                  </div>
                  <div className="sales-totals-row">
                    <span>Taxable Value</span>
                    <strong>
                      {formatCurrency(previewInvoice.taxable_total)}
                    </strong>
                  </div>
                  <div className="sales-totals-row">
                    <span>GST Amount</span>
                    <strong>{formatCurrency(previewInvoice.gst_total)}</strong>
                  </div>
                  <div className="sales-totals-row grand">
                    <span>Grand Total</span>
                    <span>{formatCurrency(previewInvoice.grand_total)}</span>
                  </div>
                  <div className="sales-totals-row" style={{ marginTop: "6px" }}>
                    <span>Amount Paid</span>
                    <strong className="sales-amount-positive">
                      {formatCurrency(previewInvoice.amount_paid)}
                    </strong>
                  </div>
                  <div className="sales-totals-row">
                    <span>Balance Due</span>
                    <strong className="sales-amount-due">
                      {formatCurrency(previewInvoice.balance_due)}
                    </strong>
                  </div>
                </div>
              </div>

              <p className="invoice-disclaimer">
                Computer-generated invoice document from StockPilot. Please
                verify applicable GST/tax compliance requirements (HSN/SAC,
                CGST/SGST/IGST split, e-invoicing) with your accountant before
                statutory filing.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Invoices;
