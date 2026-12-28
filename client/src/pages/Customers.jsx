import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import ConfirmDialog from "../components/ConfirmDialog";
import SalesStatusBadge from "../components/SalesStatusBadge";
import {
  formatCurrency,
  formatDate,
  formatSalesError,
  roundMoney,
  validateCustomerForm,
} from "../utils/salesHelpers";
import "../styles/purchase.css";
import "../styles/sales.css";

const PAGE_SIZE = 10;

const initialCustomerForm = {
  customer_name: "",
  contact_person: "",
  phone: "",
  email: "",
  gstin: "",
  billing_address: "",
  shipping_address: "",
  notes: "",
  status: "active",
};

function Customers({ permissions }) {
  const navigate = useNavigate();
  const canManageCustomers = permissions?.canManageCustomers === true;
  const canViewSalesOrders = permissions?.canViewSalesOrders === true;

  const [customers, setCustomers] = useState([]);
  const [salesOrders, setSalesOrders] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [formData, setFormData] = useState(initialCustomerForm);
  const [sameAsBilling, setSameAsBilling] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [balanceFilter, setBalanceFilter] = useState("all");
  const [sortBy, setSortBy] = useState("name-asc");
  const [page, setPage] = useState(1);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggling, setToggling] = useState(false);

  const [historyCustomer, setHistoryCustomer] = useState(null);

  useEffect(() => {
    fetchCustomerData();
  }, []);

  async function fetchCustomerData() {
    if (!supabase) {
      setError("Supabase is not configured.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const [customersRes, ordersRes, invoicesRes] = await Promise.all([
        supabase
          .from("customers")
          .select("*")
          .order("customer_name", { ascending: true }),
        supabase
          .from("sales_orders")
          .select(
            "id, order_number, customer_id, status, order_date, expected_delivery_date, grand_total, created_at"
          )
          .order("created_at", { ascending: false }),
        supabase
          .from("invoices")
          .select(
            "id, invoice_number, sales_order_id, customer_id, invoice_date, grand_total, amount_paid, balance_due, payment_status, status"
          )
          .order("created_at", { ascending: false }),
      ]);

      if (customersRes.error) throw customersRes.error;
      if (ordersRes.error) throw ordersRes.error;
      if (invoicesRes.error) throw invoicesRes.error;

      setCustomers(customersRes.data || []);
      setSalesOrders(ordersRes.data || []);
      setInvoices(invoicesRes.data || []);
    } catch (err) {
      setError(formatSalesError(err, "Unable to load customers."));
    } finally {
      setLoading(false);
    }
  }

  const customerMetrics = useMemo(() => {
    const map = new Map();

    const ensure = (id) => {
      const key = String(id);
      if (!map.has(key)) {
        map.set(key, {
          orderCount: 0,
          activeOrderValue: 0,
          totalInvoiced: 0,
          totalPaid: 0,
          outstandingBalance: 0,
        });
      }
      return map.get(key);
    };

    salesOrders.forEach((order) => {
      const current = ensure(order.customer_id);
      if (order.status !== "Cancelled") {
        current.orderCount += 1;
      }
      if (["Confirmed", "Processing", "Completed"].includes(order.status)) {
        current.activeOrderValue = roundMoney(
          current.activeOrderValue + Number(order.grand_total || 0)
        );
      }
    });

    invoices.forEach((inv) => {
      if (inv.status !== "Issued") return;
      const current = ensure(inv.customer_id);
      current.totalInvoiced = roundMoney(
        current.totalInvoiced + Number(inv.grand_total || 0)
      );
      current.totalPaid = roundMoney(
        current.totalPaid + Number(inv.amount_paid || 0)
      );
      current.outstandingBalance = roundMoney(
        current.outstandingBalance + Number(inv.balance_due || 0)
      );
    });

    return map;
  }, [salesOrders, invoices]);

  const activeCustomersCount = useMemo(
    () => customers.filter((c) => c.status === "active").length,
    [customers]
  );

  const totalInvoicedAll = useMemo(
    () =>
      roundMoney(
        Array.from(customerMetrics.values()).reduce(
          (sum, m) => sum + m.totalInvoiced,
          0
        )
      ),
    [customerMetrics]
  );

  const totalOutstandingAll = useMemo(
    () =>
      roundMoney(
        Array.from(customerMetrics.values()).reduce(
          (sum, m) => sum + m.outstandingBalance,
          0
        )
      ),
    [customerMetrics]
  );

  const filteredCustomers = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    const list = customers.filter((customer) => {
      const matchesSearch =
        !query ||
        (customer.customer_name || "").toLowerCase().includes(query) ||
        (customer.contact_person || "").toLowerCase().includes(query) ||
        (customer.phone || "").toLowerCase().includes(query) ||
        (customer.email || "").toLowerCase().includes(query) ||
        (customer.gstin || "").toLowerCase().includes(query);

      const matchesStatus =
        statusFilter === "all" || customer.status === statusFilter;

      const metrics = customerMetrics.get(String(customer.id));
      const balance = metrics?.outstandingBalance || 0;
      const matchesBalance =
        balanceFilter === "all" ||
        (balanceFilter === "outstanding" && balance > 0) ||
        (balanceFilter === "clear" && balance === 0);

      return matchesSearch && matchesStatus && matchesBalance;
    });

    return [...list].sort((a, b) => {
      const mA = customerMetrics.get(String(a.id)) || {
        orderCount: 0,
        outstandingBalance: 0,
      };
      const mB = customerMetrics.get(String(b.id)) || {
        orderCount: 0,
        outstandingBalance: 0,
      };

      switch (sortBy) {
        case "name-desc":
          return (b.customer_name || "").localeCompare(a.customer_name || "");
        case "balance-desc":
          return mB.outstandingBalance - mA.outstandingBalance;
        case "orders-desc":
          return mB.orderCount - mA.orderCount;
        case "newest":
          return new Date(b.created_at || 0) - new Date(a.created_at || 0);
        case "name-asc":
        default:
          return (a.customer_name || "").localeCompare(b.customer_name || "");
      }
    });
  }, [customers, customerMetrics, searchTerm, statusFilter, balanceFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredCustomers.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedCustomers = filteredCustomers.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  function openAddForm() {
    setEditingCustomer(null);
    setFormData(initialCustomerForm);
    setSameAsBilling(false);
    setShowForm(true);
    setError("");
    setSuccess("");
  }

  function openEditForm(customer) {
    if (!canManageCustomers) {
      setError("You do not have permission to edit customers.");
      return;
    }

    const billing = customer.billing_address || "";
    const shipping = customer.shipping_address || "";

    setEditingCustomer(customer);
    setFormData({
      customer_name: customer.customer_name || "",
      contact_person: customer.contact_person || "",
      phone: customer.phone || "",
      email: customer.email || "",
      gstin: customer.gstin || "",
      billing_address: billing,
      shipping_address: shipping,
      notes: customer.notes || "",
      status: customer.status || "active",
    });
    setSameAsBilling(Boolean(billing) && billing === shipping);
    setShowForm(true);
    setError("");
    setSuccess("");
  }

  function resetForm() {
    setEditingCustomer(null);
    setFormData(initialCustomerForm);
    setSameAsBilling(false);
    setShowForm(false);
    setError("");
  }

  function handleChange(e) {
    const { name, value } = e.target;
    setFormData((prev) => {
      const next = { ...prev, [name]: value };
      if (name === "billing_address" && sameAsBilling) {
        next.shipping_address = value;
      }
      return next;
    });
  }

  function handleSameAsBillingChange(e) {
    const checked = e.target.checked;
    setSameAsBilling(checked);
    if (checked) {
      setFormData((prev) => ({
        ...prev,
        shipping_address: prev.billing_address,
      }));
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!canManageCustomers) {
      setError("You do not have permission to manage customers.");
      return;
    }

    const validationError = validateCustomerForm(
      formData,
      customers,
      editingCustomer?.id || null
    );
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);

    const payload = {
      customer_name: formData.customer_name.trim(),
      contact_person: formData.contact_person.trim() || null,
      phone: formData.phone.trim(),
      email: formData.email.trim().toLowerCase() || null,
      gstin: formData.gstin.trim().toUpperCase() || null,
      billing_address: formData.billing_address.trim() || null,
      shipping_address: sameAsBilling
        ? formData.billing_address.trim() || null
        : formData.shipping_address.trim() || null,
      notes: formData.notes.trim() || null,
      status: formData.status,
    };

    try {
      let result;
      if (editingCustomer) {
        result = await supabase
          .from("customers")
          .update(payload)
          .eq("id", editingCustomer.id);
      } else {
        result = await supabase.from("customers").insert([payload]);
      }

      if (result.error) throw result.error;

      setSuccess(
        editingCustomer
          ? `Customer "${payload.customer_name}" updated successfully.`
          : `Customer "${payload.customer_name}" added successfully.`
      );
      resetForm();
      await fetchCustomerData();
    } catch (err) {
      setError(formatSalesError(err, "Unable to save customer."));
    } finally {
      setSaving(false);
    }
  }

  async function confirmToggleStatus() {
    if (!toggleTarget || !canManageCustomers) return;

    setToggling(true);
    setError("");
    setSuccess("");

    const nextStatus =
      toggleTarget.status === "active" ? "inactive" : "active";

    try {
      const { error: updateError } = await supabase
        .from("customers")
        .update({ status: nextStatus })
        .eq("id", toggleTarget.id);

      if (updateError) throw updateError;

      setSuccess(
        `Customer "${toggleTarget.customer_name}" is now ${nextStatus}.`
      );
      setToggleTarget(null);
      await fetchCustomerData();
    } catch (err) {
      setError(formatSalesError(err, "Unable to update customer status."));
    } finally {
      setToggling(false);
    }
  }

  const historyOrders = useMemo(() => {
    if (!historyCustomer) return [];
    return salesOrders.filter(
      (order) => String(order.customer_id) === String(historyCustomer.id)
    );
  }, [historyCustomer, salesOrders]);

  const historyInvoicesByOrder = useMemo(() => {
    const map = new Map();
    if (!historyCustomer) return map;
    invoices
      .filter((inv) => String(inv.customer_id) === String(historyCustomer.id))
      .forEach((inv) => map.set(String(inv.sales_order_id), inv));
    return map;
  }, [historyCustomer, invoices]);

  const historyMetrics = historyCustomer
    ? customerMetrics.get(String(historyCustomer.id)) || {
        orderCount: 0,
        activeOrderValue: 0,
        totalInvoiced: 0,
        totalPaid: 0,
        outstandingBalance: 0,
      }
    : null;

  if (loading) {
    return <div className="page-container">Loading customers...</div>;
  }

  return (
    <div className="page-container">
      <div className="product-page-header">
        <div>
          <h1>Customer Management</h1>
          <p>
            Manage customer profiles, GST details, sales history, and
            outstanding balances.
          </p>
        </div>

        <div className="sales-header-actions">
          <button
            type="button"
            className="sales-secondary-button"
            onClick={fetchCustomerData}
          >
            ↻ Refresh
          </button>

          {canManageCustomers && (
            <button
              type="button"
              className="add-product-button"
              onClick={() => (showForm ? resetForm() : openAddForm())}
            >
              {showForm ? "Close Form" : "+ Add Customer"}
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
          <h3>Total Customers</h3>
          <h2>{customers.length}</h2>
        </div>

        <div className="stock-summary-card">
          <h3>Active Customers</h3>
          <h2>{activeCustomersCount}</h2>
        </div>

        <div className="stock-summary-card">
          <h3>Total Invoiced</h3>
          <h2>{formatCurrency(totalInvoicedAll)}</h2>
        </div>

        <div className="stock-summary-card">
          <h3>Outstanding Balance</h3>
          <h2
            className={
              totalOutstandingAll > 0 ? "sales-amount-due" : "sales-amount-positive"
            }
          >
            {formatCurrency(totalOutstandingAll)}
          </h2>
        </div>
      </div>

      {canManageCustomers && showForm && (
        <div className="sales-card">
          <h2>{editingCustomer ? "Edit Customer" : "Add New Customer"}</h2>

          <form onSubmit={handleSubmit}>
            <div className="product-form-grid">
              <div className="product-form-group">
                <label htmlFor="customer_name">Customer / Business Name *</label>
                <input
                  id="customer_name"
                  type="text"
                  name="customer_name"
                  value={formData.customer_name}
                  onChange={handleChange}
                  placeholder="e.g., Shree Ganesh Marble & Tiles"
                  required
                />
              </div>

              <div className="product-form-group">
                <label htmlFor="contact_person">Contact Person</label>
                <input
                  id="contact_person"
                  type="text"
                  name="contact_person"
                  value={formData.contact_person}
                  onChange={handleChange}
                  placeholder="Primary contact name"
                />
              </div>

              <div className="product-form-group">
                <label htmlFor="phone">Phone Number *</label>
                <input
                  id="phone"
                  type="text"
                  name="phone"
                  value={formData.phone}
                  onChange={handleChange}
                  placeholder="+91 9876543210"
                  required
                />
              </div>

              <div className="product-form-group">
                <label htmlFor="email">Email Address</label>
                <input
                  id="email"
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="accounts@customer.com"
                />
              </div>

              <div className="product-form-group">
                <label htmlFor="gstin">GSTIN (Optional)</label>
                <input
                  id="gstin"
                  type="text"
                  name="gstin"
                  value={formData.gstin}
                  onChange={handleChange}
                  placeholder="24AABCU9603R1ZM"
                  maxLength={15}
                  style={{ textTransform: "uppercase" }}
                />
              </div>

              <div className="product-form-group">
                <label htmlFor="status">Status</label>
                <select
                  id="status"
                  name="status"
                  value={formData.status}
                  onChange={handleChange}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>

              <div className="product-form-group">
                <label htmlFor="billing_address">Billing Address</label>
                <textarea
                  id="billing_address"
                  name="billing_address"
                  rows={3}
                  value={formData.billing_address}
                  onChange={handleChange}
                  placeholder="Full billing address"
                />
              </div>

              <div className="product-form-group">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                  }}
                >
                  <label htmlFor="shipping_address">Shipping Address</label>
                  <label className="sales-checkbox-row">
                    <input
                      type="checkbox"
                      checked={sameAsBilling}
                      onChange={handleSameAsBillingChange}
                    />
                    Same as billing
                  </label>
                </div>
                <textarea
                  id="shipping_address"
                  name="shipping_address"
                  rows={3}
                  value={formData.shipping_address}
                  onChange={handleChange}
                  disabled={sameAsBilling}
                  placeholder="Delivery / site address"
                />
              </div>

              <div className="product-form-group" style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="notes">Notes (Optional)</label>
                <textarea
                  id="notes"
                  name="notes"
                  rows={2}
                  value={formData.notes}
                  onChange={handleChange}
                  placeholder="Credit terms, delivery instructions, etc."
                />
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
                type="submit"
                className="save-product-button"
                disabled={saving}
              >
                {saving
                  ? "Saving..."
                  : editingCustomer
                    ? "Update Customer"
                    : "Save Customer"}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="sales-card">
        <div className="sales-card-header">
          <h2>Customers ({filteredCustomers.length})</h2>
        </div>

        <div className="product-filters">
          <input
            type="text"
            placeholder="Search by name, contact, phone, email, or GSTIN..."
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
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>

          <select
            value={balanceFilter}
            onChange={(e) => {
              setBalanceFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Balances</option>
            <option value="outstanding">Has Outstanding Balance</option>
            <option value="clear">Balance Clear (₹0)</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="name-asc">Sort: Name (A–Z)</option>
            <option value="name-desc">Sort: Name (Z–A)</option>
            <option value="balance-desc">Sort: Highest Balance</option>
            <option value="orders-desc">Sort: Most Orders</option>
            <option value="newest">Sort: Recently Added</option>
          </select>

          <button
            type="button"
            className="clear-filters-button"
            onClick={() => {
              setSearchTerm("");
              setStatusFilter("all");
              setBalanceFilter("all");
              setSortBy("name-asc");
              setPage(1);
            }}
          >
            Clear
          </button>
        </div>

        {paginatedCustomers.length === 0 ? (
          <p className="dashboard-empty">
            No customers match the current filters.
          </p>
        ) : (
          <div className="stock-table-wrapper">
            <table className="products-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Contact</th>
                  <th>Phone / Email</th>
                  <th>GSTIN</th>
                  <th>Orders</th>
                  <th>Outstanding</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedCustomers.map((customer) => {
                  const metrics = customerMetrics.get(String(customer.id)) || {
                    orderCount: 0,
                    outstandingBalance: 0,
                  };

                  return (
                    <tr key={customer.id}>
                      <td>
                        <strong>{customer.customer_name}</strong>
                      </td>
                      <td>{customer.contact_person || "-"}</td>
                      <td>
                        <div>{customer.phone}</div>
                        {customer.email && (
                          <small style={{ color: "#64748b" }}>
                            {customer.email}
                          </small>
                        )}
                      </td>
                      <td>{customer.gstin || "-"}</td>
                      <td>{metrics.orderCount}</td>
                      <td
                        className={
                          metrics.outstandingBalance > 0
                            ? "sales-amount-due"
                            : "sales-amount-positive"
                        }
                      >
                        {formatCurrency(metrics.outstandingBalance)}
                      </td>
                      <td>
                        <SalesStatusBadge status={customer.status} />
                      </td>
                      <td>
                        <div className="sales-header-actions">
                          <button
                            type="button"
                            className="sales-secondary-button"
                            style={{ padding: "6px 10px", fontSize: "12px" }}
                            onClick={() => setHistoryCustomer(customer)}
                          >
                            History
                          </button>

                          {canManageCustomers && (
                            <>
                              <button
                                type="button"
                                className="sales-secondary-button"
                                style={{ padding: "6px 10px", fontSize: "12px" }}
                                onClick={() => openEditForm(customer)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className={
                                  customer.status === "active"
                                    ? "sales-danger-button"
                                    : "sales-success-button"
                                }
                                style={{ padding: "6px 10px", fontSize: "12px" }}
                                onClick={() => setToggleTarget(customer)}
                              >
                                {customer.status === "active"
                                  ? "Deactivate"
                                  : "Activate"}
                              </button>
                            </>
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

        {filteredCustomers.length > PAGE_SIZE && (
          <div className="sales-pagination">
            <span>
              Page {safePage} of {totalPages} ({filteredCustomers.length} total)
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

      {/* Customer Sales History & Outstanding Balance Modal */}
      {historyCustomer && (
        <div
          className="sales-modal-backdrop"
          role="dialog"
          aria-modal="true"
        >
          <div className="sales-modal wide">
            <div className="sales-modal-header">
              <div>
                <h2>{historyCustomer.customer_name}</h2>
                <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: "13px" }}>
                  {historyCustomer.phone}
                  {historyCustomer.email ? ` • ${historyCustomer.email}` : ""}
                  {historyCustomer.gstin ? ` • GSTIN: ${historyCustomer.gstin}` : ""}
                </p>
              </div>
              <button
                type="button"
                className="sales-secondary-button"
                onClick={() => setHistoryCustomer(null)}
              >
                ✕
              </button>
            </div>

            <div className="sales-inline-meta">
              <div className="sales-meta-box">
                <span>Active Orders</span>
                <strong>{historyMetrics.orderCount}</strong>
              </div>
              <div className="sales-meta-box">
                <span>Total Invoiced</span>
                <strong>{formatCurrency(historyMetrics.totalInvoiced)}</strong>
              </div>
              <div className="sales-meta-box">
                <span>Total Paid</span>
                <strong className="sales-amount-positive">
                  {formatCurrency(historyMetrics.totalPaid)}
                </strong>
              </div>
              <div className="sales-meta-box">
                <span>Outstanding Balance</span>
                <strong
                  className={
                    historyMetrics.outstandingBalance > 0
                      ? "sales-amount-due"
                      : "sales-amount-positive"
                  }
                >
                  {formatCurrency(historyMetrics.outstandingBalance)}
                </strong>
              </div>
            </div>

            {(historyCustomer.billing_address ||
              historyCustomer.shipping_address) && (
              <div className="invoice-party-grid" style={{ marginBottom: "18px" }}>
                <div className="invoice-party-box">
                  <h4>Billing Address</h4>
                  <p>{historyCustomer.billing_address || "-"}</p>
                </div>
                <div className="invoice-party-box">
                  <h4>Shipping Address</h4>
                  <p>{historyCustomer.shipping_address || "-"}</p>
                </div>
              </div>
            )}

            <h3 style={{ margin: "0 0 12px" }}>Sales Order History</h3>

            {historyOrders.length === 0 ? (
              <p className="dashboard-empty">
                No sales orders found for this customer.
              </p>
            ) : (
              <div className="stock-table-wrapper">
                <table className="products-table">
                  <thead>
                    <tr>
                      <th>Order #</th>
                      <th>Date</th>
                      <th>Order Status</th>
                      <th>Order Total</th>
                      <th>Invoice</th>
                      <th>Payment Status</th>
                      <th>Balance Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyOrders.map((order) => {
                      const inv = historyInvoicesByOrder.get(String(order.id));
                      return (
                        <tr key={order.id}>
                          <td>
                            {canViewSalesOrders ? (
                              <button
                                type="button"
                                className="sales-link-button"
                                onClick={() => {
                                  setHistoryCustomer(null);
                                  navigate(`/sales-orders/${order.id}`);
                                }}
                              >
                                {order.order_number}
                              </button>
                            ) : (
                              order.order_number
                            )}
                          </td>
                          <td>{formatDate(order.order_date)}</td>
                          <td>
                            <SalesStatusBadge status={order.status} />
                          </td>
                          <td>{formatCurrency(order.grand_total)}</td>
                          <td>{inv?.invoice_number || "-"}</td>
                          <td>
                            {inv ? (
                              <SalesStatusBadge status={inv.payment_status} />
                            ) : (
                              "-"
                            )}
                          </td>
                          <td>
                            {inv ? formatCurrency(inv.balance_due) : "-"}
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
      )}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={
          toggleTarget?.status === "active"
            ? "Deactivate Customer"
            : "Activate Customer"
        }
        message={
          toggleTarget?.status === "active"
            ? `Are you sure you want to deactivate "${toggleTarget?.customer_name}"? Existing orders and invoices remain intact, and new orders cannot be confirmed while inactive.`
            : `Activate "${toggleTarget?.customer_name}" so new sales orders can be confirmed for them?`
        }
        confirmLabel={
          toggleTarget?.status === "active" ? "Deactivate" : "Activate"
        }
        confirmVariant={
          toggleTarget?.status === "active" ? "danger" : "success"
        }
        loading={toggling}
        onCancel={() => setToggleTarget(null)}
        onConfirm={confirmToggleStatus}
      />
    </div>
  );
}

export default Customers;
