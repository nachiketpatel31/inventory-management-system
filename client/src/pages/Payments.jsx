import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import SalesStatusBadge from "../components/SalesStatusBadge";
import {
  PAYMENT_METHODS,
  formatCurrency,
  formatDate,
  formatSalesError,
  generateIdempotencyKey,
  roundMoney,
  validatePaymentForm,
} from "../utils/salesHelpers";
import "../styles/sales.css";

const PAGE_SIZE = 10;
const todayISO = () => new Date().toISOString().slice(0, 10);

function Payments({ permissions }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const canManagePayments = permissions?.canManagePayments === true;
  const canViewInvoices = permissions?.canViewInvoices === true;
  const canViewSalesOrders = permissions?.canViewSalesOrders === true;

  const [payments, setPayments] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [orders, setOrders] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("UPI");
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [referenceNumber, setReferenceNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    generateIdempotencyKey()
  );

  const [activeTab, setActiveTab] = useState("history"); // "history" | "pending"
  const [searchTerm, setSearchTerm] = useState("");
  const [methodFilter, setMethodFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [page, setPage] = useState(1);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const fetchPaymentData = useCallback(async () => {
    if (!supabase) {
      setError("Supabase is not configured.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const [paymentsRes, invoicesRes, customersRes, ordersRes] =
        await Promise.all([
          supabase
            .from("payments")
            .select("*")
            .order("payment_date", { ascending: false })
            .order("created_at", { ascending: false }),
          supabase
            .from("invoices")
            .select("*")
            .order("invoice_date", { ascending: false }),
          supabase
            .from("customers")
            .select("id, customer_name, phone"),
          supabase
            .from("sales_orders")
            .select("id, order_number"),
        ]);

      if (paymentsRes.error) throw paymentsRes.error;
      if (invoicesRes.error) throw invoicesRes.error;
      if (customersRes.error) throw customersRes.error;
      if (ordersRes.error) throw ordersRes.error;

      const loadedPayments = paymentsRes.data || [];
      const loadedInvoices = invoicesRes.data || [];
      const loadedCustomers = customersRes.data || [];
      const loadedOrders = ordersRes.data || [];

      setPayments(loadedPayments);
      setInvoices(loadedInvoices);
      setCustomers(loadedCustomers);
      setOrders(loadedOrders);

      // Honor ?invoiceId= deep link from Invoices page
      const preselected = searchParams.get("invoiceId");
      if (preselected && canManagePayments) {
        const inv = loadedInvoices.find(
          (row) =>
            String(row.id) === String(preselected) &&
            row.status === "Issued" &&
            Number(row.balance_due || 0) > 0
        );
        if (inv) {
          setSelectedInvoiceId(String(inv.id));
          setAmount(String(inv.balance_due));
          setShowForm(true);
          setIdempotencyKey(generateIdempotencyKey());
          setSearchParams({}, { replace: true });
        }
      }
    } catch (err) {
      setError(formatSalesError(err, "Unable to load payment records."));
    } finally {
      setLoading(false);
    }
  }, [searchParams, canManagePayments, setSearchParams]);

  useEffect(() => {
    let active = true;
    async function load() {
      if (active) {
        await fetchPaymentData();
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [fetchPaymentData]);

  const customerMap = useMemo(() => {
    const map = new Map();
    customers.forEach((c) => map.set(String(c.id), c));
    return map;
  }, [customers]);

  const invoiceMap = useMemo(() => {
    const map = new Map();
    invoices.forEach((inv) => map.set(String(inv.id), inv));
    return map;
  }, [invoices]);

  const orderMap = useMemo(() => {
    const map = new Map();
    orders.forEach((o) => map.set(String(o.id), o));
    return map;
  }, [orders]);

  const openInvoices = useMemo(
    () =>
      invoices.filter(
        (inv) => inv.status === "Issued" && Number(inv.balance_due || 0) > 0
      ),
    [invoices]
  );

  const selectedInvoice = useMemo(
    () => invoiceMap.get(String(selectedInvoiceId)) || null,
    [invoiceMap, selectedInvoiceId]
  );

  const summary = useMemo(() => {
    const totalCollected = roundMoney(
      payments.reduce((sum, p) => sum + Number(p.amount || 0), 0)
    );
    const totalOutstanding = roundMoney(
      openInvoices.reduce((sum, inv) => sum + Number(inv.balance_due || 0), 0)
    );
    const partiallyPaidCount = openInvoices.filter(
      (inv) => inv.payment_status === "Partially Paid"
    ).length;

    return {
      totalCollected,
      totalOutstanding,
      pendingCount: openInvoices.length,
      partiallyPaidCount,
    };
  }, [payments, openInvoices]);

  const filteredPayments = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    const list = payments.filter((p) => {
      const custName = (
        customerMap.get(String(p.customer_id))?.customer_name || ""
      ).toLowerCase();
      const invNo = (
        invoiceMap.get(String(p.invoice_id))?.invoice_number || ""
      ).toLowerCase();
      const orderNo = (
        orderMap.get(String(p.sales_order_id))?.order_number || ""
      ).toLowerCase();

      const matchesSearch =
        !query ||
        (p.payment_number || "").toLowerCase().includes(query) ||
        (p.reference_number || "").toLowerCase().includes(query) ||
        custName.includes(query) ||
        invNo.includes(query) ||
        orderNo.includes(query);

      const matchesMethod =
        methodFilter === "all" || p.payment_method === methodFilter;
      const matchesFrom =
        !dateFrom || (p.payment_date && p.payment_date >= dateFrom);
      const matchesTo =
        !dateTo || (p.payment_date && p.payment_date <= dateTo);

      return matchesSearch && matchesMethod && matchesFrom && matchesTo;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case "oldest":
          return new Date(a.payment_date || 0) - new Date(b.payment_date || 0);
        case "amount-desc":
          return Number(b.amount || 0) - Number(a.amount || 0);
        case "amount-asc":
          return Number(a.amount || 0) - Number(b.amount || 0);
        case "newest":
        default:
          return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      }
    });
  }, [
    payments,
    customerMap,
    invoiceMap,
    orderMap,
    searchTerm,
    methodFilter,
    dateFrom,
    dateTo,
    sortBy,
  ]);

  const filteredPending = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return openInvoices.filter((inv) => {
      const custName = (
        customerMap.get(String(inv.customer_id))?.customer_name || ""
      ).toLowerCase();
      const orderNo = (
        orderMap.get(String(inv.sales_order_id))?.order_number || ""
      ).toLowerCase();
      return (
        !query ||
        (inv.invoice_number || "").toLowerCase().includes(query) ||
        custName.includes(query) ||
        orderNo.includes(query)
      );
    });
  }, [openInvoices, customerMap, orderMap, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredPayments.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedPayments = filteredPayments.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  function resetForm() {
    setSelectedInvoiceId("");
    setAmount("");
    setPaymentMethod("UPI");
    setPaymentDate(todayISO());
    setReferenceNumber("");
    setNotes("");
    setIdempotencyKey(generateIdempotencyKey());
    setShowForm(false);
    setError("");
  }

  function startPaymentForInvoice(inv) {
    setSelectedInvoiceId(String(inv.id));
    setAmount(String(inv.balance_due));
    setPaymentDate(todayISO());
    setReferenceNumber("");
    setNotes("");
    setIdempotencyKey(generateIdempotencyKey());
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!canManagePayments) {
      setError("You do not have permission to record customer payments.");
      return;
    }

    const validationError = validatePaymentForm({
      invoice: selectedInvoice,
      amount,
      paymentMethod,
      paymentDate,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "record_customer_payment",
        {
          p_invoice_id: Number(selectedInvoice.id),
          p_amount: roundMoney(amount),
          p_payment_method: paymentMethod,
          p_payment_date: paymentDate,
          p_reference_number: referenceNumber.trim() || null,
          p_notes: notes.trim() || null,
          p_idempotency_key: idempotencyKey,
        }
      );

      if (rpcError) throw rpcError;

      setSuccess(
        `Payment ${data?.payment_number || ""} of ${formatCurrency(data?.amount || amount)} recorded for ${data?.invoice_number || selectedInvoice.invoice_number}. Status: ${data?.payment_status || "Updated"} (Balance due: ${formatCurrency(data?.balance_due || 0)}).`
      );
      resetForm();
      await fetchPaymentData();
    } catch (err) {
      setError(formatSalesError(err, "Unable to record payment."));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="page-container">Loading payments...</div>;
  }

  return (
    <div className="page-container">
      <div className="product-page-header">
        <div>
          <h1>Payment Management</h1>
          <p>
            Record full or partial customer payments and track outstanding
            balances across issued invoices.
          </p>
        </div>

        <div className="sales-header-actions">
          <button
            type="button"
            className="sales-secondary-button"
            onClick={fetchPaymentData}
          >
            ↻ Refresh
          </button>

          {canManagePayments && (
            <button
              type="button"
              className="add-product-button"
              onClick={() => {
                if (showForm) {
                  resetForm();
                } else {
                  setIdempotencyKey(generateIdempotencyKey());
                  setShowForm(true);
                }
              }}
            >
              {showForm ? "Close Form" : "+ Record Payment"}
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
          <h3>Total Collected</h3>
          <h2 className="sales-amount-positive">
            {formatCurrency(summary.totalCollected)}
          </h2>
        </div>

        <div className="stock-summary-card">
          <h3>Total Outstanding</h3>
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

        <div className="stock-summary-card">
          <h3>Pending Invoices</h3>
          <h2>{summary.pendingCount}</h2>
        </div>

        <div className="stock-summary-card">
          <h3>Partially Paid Invoices</h3>
          <h2>{summary.partiallyPaidCount}</h2>
        </div>
      </div>

      {canManagePayments && showForm && (
        <div className="sales-card">
          <h2>Record Customer Payment</h2>

          {openInvoices.length === 0 ? (
            <p className="dashboard-empty">
              No unpaid or partially paid invoices are available right now.
            </p>
          ) : (
            <form onSubmit={handleSubmit}>
              <div className="product-form-grid">
                <div className="product-form-group">
                  <label htmlFor="pay_invoice">Invoice *</label>
                  <select
                    id="pay_invoice"
                    value={selectedInvoiceId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedInvoiceId(nextId);
                      const inv = invoiceMap.get(String(nextId));
                      setAmount(inv ? String(inv.balance_due) : "");
                    }}
                    required
                  >
                    <option value="">Select Unpaid / Partial Invoice</option>
                    {openInvoices.map((inv) => {
                      const custName =
                        customerMap.get(String(inv.customer_id))
                          ?.customer_name || `Customer #${inv.customer_id}`;
                      return (
                        <option key={inv.id} value={inv.id}>
                          {inv.invoice_number} — {custName} (Due:{" "}
                          {formatCurrency(inv.balance_due)})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="product-form-group">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <label htmlFor="pay_amount">Payment Amount (₹) *</label>
                    {selectedInvoice && (
                      <button
                        type="button"
                        className="sales-link-button"
                        style={{ fontSize: "11px" }}
                        onClick={() =>
                          setAmount(String(selectedInvoice.balance_due))
                        }
                      >
                        Fill full balance
                      </button>
                    )}
                  </div>
                  <input
                    id="pay_amount"
                    type="number"
                    min="0.01"
                    max={selectedInvoice?.balance_due || undefined}
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="Enter amount received"
                    required
                  />
                </div>

                <div className="product-form-group">
                  <label htmlFor="pay_method">Payment Method *</label>
                  <select
                    id="pay_method"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    required
                  >
                    {PAYMENT_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {method}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="product-form-group">
                  <label htmlFor="pay_date">Payment Date *</label>
                  <input
                    id="pay_date"
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    required
                  />
                </div>

                <div className="product-form-group">
                  <label htmlFor="pay_ref">
                    Reference Number (UTR / Cheque No.)
                  </label>
                  <input
                    id="pay_ref"
                    type="text"
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                    placeholder="Optional transaction reference"
                  />
                  <small className="input-hint">
                    Do not enter card numbers, CVVs, or banking passwords.
                  </small>
                </div>

                <div className="product-form-group">
                  <label htmlFor="pay_notes">Notes</label>
                  <textarea
                    id="pay_notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional payment note"
                  />
                </div>
              </div>

              {selectedInvoice && (
                <div className="sales-inline-meta" style={{ marginTop: "16px" }}>
                  <div className="sales-meta-box">
                    <span>Invoice Total</span>
                    <strong>
                      {formatCurrency(selectedInvoice.grand_total)}
                    </strong>
                  </div>
                  <div className="sales-meta-box">
                    <span>Already Paid</span>
                    <strong className="sales-amount-positive">
                      {formatCurrency(selectedInvoice.amount_paid)}
                    </strong>
                  </div>
                  <div className="sales-meta-box">
                    <span>Current Balance Due</span>
                    <strong className="sales-amount-due">
                      {formatCurrency(selectedInvoice.balance_due)}
                    </strong>
                  </div>
                  <div className="sales-meta-box">
                    <span>Remaining After Payment</span>
                    <strong>
                      {formatCurrency(
                        Math.max(
                          0,
                          roundMoney(
                            Number(selectedInvoice.balance_due || 0) -
                              Number(amount || 0)
                          )
                        )
                      )}
                    </strong>
                  </div>
                </div>
              )}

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
                  type="submit"
                  className="save-product-button"
                  disabled={saving}
                >
                  {saving ? "Recording..." : "Record Payment"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <div className="sales-card">
        <div className="sales-tab-bar">
          <button
            type="button"
            className={`sales-tab ${activeTab === "history" ? "active" : ""}`}
            onClick={() => setActiveTab("history")}
          >
            Payment History ({filteredPayments.length})
          </button>
          <button
            type="button"
            className={`sales-tab ${activeTab === "pending" ? "active" : ""}`}
            onClick={() => setActiveTab("pending")}
          >
            Pending Invoices ({filteredPending.length})
          </button>
        </div>

        <div className="product-filters">
          <input
            type="text"
            placeholder="Search payment #, invoice #, order #, customer, or ref..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
          />

          {activeTab === "history" && (
            <>
              <select
                value={methodFilter}
                onChange={(e) => {
                  setMethodFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All Methods</option>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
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
                aria-label="Payment date from"
              />

              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
                aria-label="Payment date to"
              />

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="newest">Sort: Newest</option>
                <option value="oldest">Sort: Oldest</option>
                <option value="amount-desc">Sort: Highest Amount</option>
                <option value="amount-asc">Sort: Lowest Amount</option>
              </select>
            </>
          )}

          <button
            type="button"
            className="clear-filters-button"
            onClick={() => {
              setSearchTerm("");
              setMethodFilter("all");
              setDateFrom("");
              setDateTo("");
              setSortBy("newest");
              setPage(1);
            }}
          >
            Clear
          </button>
        </div>

        {activeTab === "history" ? (
          <>
            {paginatedPayments.length === 0 ? (
              <p className="dashboard-empty">No payment records found.</p>
            ) : (
              <div className="stock-table-wrapper">
                <table className="products-table">
                  <thead>
                    <tr>
                      <th>Payment #</th>
                      <th>Date</th>
                      <th>Customer</th>
                      <th>Invoice</th>
                      <th>Order #</th>
                      <th>Method</th>
                      <th>Reference</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedPayments.map((payment) => {
                      const inv = invoiceMap.get(String(payment.invoice_id));
                      const order = orderMap.get(String(payment.sales_order_id));
                      const cust = customerMap.get(String(payment.customer_id));

                      return (
                        <tr key={payment.id}>
                          <td>
                            <strong>{payment.payment_number}</strong>
                          </td>
                          <td>{formatDate(payment.payment_date)}</td>
                          <td>
                            {cust?.customer_name ||
                              `Customer #${payment.customer_id}`}
                          </td>
                          <td>
                            {canViewInvoices && inv ? (
                              <button
                                type="button"
                                className="sales-link-button"
                                onClick={() =>
                                  navigate(`/invoices?invoiceId=${inv.id}`)
                                }
                              >
                                {inv.invoice_number}
                              </button>
                            ) : (
                              inv?.invoice_number || "-"
                            )}
                          </td>
                          <td>
                            {canViewSalesOrders && order ? (
                              <button
                                type="button"
                                className="sales-link-button"
                                onClick={() =>
                                  navigate(`/sales-orders/${order.id}`)
                                }
                              >
                                {order.order_number}
                              </button>
                            ) : (
                              order?.order_number || "-"
                            )}
                          </td>
                          <td>{payment.payment_method}</td>
                          <td>{payment.reference_number || "-"}</td>
                          <td className="sales-amount-positive">
                            {formatCurrency(payment.amount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {filteredPayments.length > PAGE_SIZE && (
              <div className="sales-pagination">
                <span>
                  Page {safePage} of {totalPages} ({filteredPayments.length}{" "}
                  total)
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
          </>
        ) : filteredPending.length === 0 ? (
          <p className="dashboard-empty">
            All issued invoices are fully paid!
          </p>
        ) : (
          <div className="stock-table-wrapper">
            <table className="products-table">
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Customer</th>
                  <th>Invoice Date</th>
                  <th>Due Date</th>
                  <th>Total</th>
                  <th>Paid</th>
                  <th>Outstanding</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredPending.map((inv) => {
                  const cust = customerMap.get(String(inv.customer_id));
                  return (
                    <tr key={inv.id}>
                      <td>
                        <strong>{inv.invoice_number}</strong>
                      </td>
                      <td>
                        {cust?.customer_name || `Customer #${inv.customer_id}`}
                      </td>
                      <td>{formatDate(inv.invoice_date)}</td>
                      <td>{formatDate(inv.due_date)}</td>
                      <td>{formatCurrency(inv.grand_total)}</td>
                      <td className="sales-amount-positive">
                        {formatCurrency(inv.amount_paid)}
                      </td>
                      <td className="sales-amount-due">
                        {formatCurrency(inv.balance_due)}
                      </td>
                      <td>
                        <SalesStatusBadge status={inv.payment_status} />
                      </td>
                      <td>
                        {canManagePayments ? (
                          <button
                            type="button"
                            className="sales-success-button"
                            style={{ padding: "6px 10px", fontSize: "12px" }}
                            onClick={() => startPaymentForInvoice(inv)}
                          >
                            Record Payment
                          </button>
                        ) : (
                          "-"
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
    </div>
  );
}

export default Payments;
