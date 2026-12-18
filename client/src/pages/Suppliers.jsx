import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import ConfirmDialog from "../components/ConfirmDialog";
import PurchaseStatusBadge from "../components/PurchaseStatusBadge";
import {
  formatCurrency,
  formatDate,
  validateSupplierForm,
} from "../utils/purchaseHelpers";
import "../styles/purchase.css";

const initialSupplierForm = {
  company_name: "",
  contact_person: "",
  phone: "",
  email: "",
  gstin: "",
  address: "",
  notes: "",
  active: true,
};

function Suppliers({ permissions }) {
  const navigate = useNavigate();
  const canManageSuppliers = permissions?.canManageSuppliers === true;

  const [suppliers, setSuppliers] = useState([]);
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [formData, setFormData] = useState(initialSupplierForm);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState("name-asc");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggling, setToggling] = useState(false);

  const [historySupplier, setHistorySupplier] = useState(null);

  useEffect(() => {
    fetchSupplierData();
  }, []);

  async function fetchSupplierData() {
    setLoading(true);
    setError("");

    try {
      const [suppliersRes, posRes] = await Promise.all([
        supabase
          .from("suppliers")
          .select("*")
          .order("company_name", { ascending: true }),
        supabase
          .from("purchase_orders")
          .select(
            "id, po_number, supplier_id, status, order_date, expected_delivery_date, grand_total, created_at"
          )
          .order("created_at", { ascending: false }),
      ]);

      if (suppliersRes.error) throw suppliersRes.error;
      if (posRes.error) throw posRes.error;

      setSuppliers(suppliersRes.data || []);
      setPurchaseOrders(posRes.data || []);
    } catch (err) {
      setError(err.message || "Unable to load suppliers.");
    } finally {
      setLoading(false);
    }
  }

  const supplierMetrics = useMemo(() => {
    const map = new Map();
    purchaseOrders.forEach((po) => {
      const key = String(po.supplier_id);
      const current = map.get(key) || {
        orderCount: 0,
        totalSpend: 0,
        openOrders: 0,
      };
      current.orderCount += 1;
      if (po.status !== "Cancelled") {
        current.totalSpend += Number(po.grand_total || 0);
      }
      if (["Draft", "Pending", "Approved", "Partially Received"].includes(po.status)) {
        current.openOrders += 1;
      }
      map.set(key, current);
    });
    return map;
  }, [purchaseOrders]);

  const filteredSuppliers = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    const list = suppliers.filter((supplier) => {
      const matchesSearch =
        !query ||
        `${supplier.company_name} ${supplier.contact_person} ${supplier.phone} ${supplier.email || ""} ${supplier.gstin || ""}`
          .toLowerCase()
          .includes(query);

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && supplier.active) ||
        (statusFilter === "inactive" && !supplier.active);

      return matchesSearch && matchesStatus;
    });

    list.sort((a, b) => {
      if (sortBy === "name-desc") {
        return (b.company_name || "").localeCompare(a.company_name || "");
      }
      if (sortBy === "spend-high") {
        const spendA = supplierMetrics.get(String(a.id))?.totalSpend || 0;
        const spendB = supplierMetrics.get(String(b.id))?.totalSpend || 0;
        return spendB - spendA;
      }
      if (sortBy === "newest") {
        return new Date(b.created_at) - new Date(a.created_at);
      }
      return (a.company_name || "").localeCompare(b.company_name || "");
    });

    return list;
  }, [suppliers, searchTerm, statusFilter, sortBy, supplierMetrics]);

  const activeCount = suppliers.filter((s) => s.active).length;
  const inactiveCount = suppliers.length - activeCount;
  const totalSpend = Array.from(supplierMetrics.values()).reduce(
    (sum, item) => sum + item.totalSpend,
    0
  );

  function handleChange(e) {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  }

  function openAddForm() {
    if (!canManageSuppliers) {
      setError("You do not have permission to add suppliers.");
      return;
    }
    setEditingSupplier(null);
    setFormData(initialSupplierForm);
    setShowForm(true);
    setError("");
    setSuccess("");
  }

  function openEditForm(supplier) {
    if (!canManageSuppliers) {
      setError("You do not have permission to edit suppliers.");
      return;
    }
    setEditingSupplier(supplier);
    setFormData({
      company_name: supplier.company_name || "",
      contact_person: supplier.contact_person || "",
      phone: supplier.phone || "",
      email: supplier.email || "",
      gstin: supplier.gstin || "",
      address: supplier.address || "",
      notes: supplier.notes || "",
      active: supplier.active ?? true,
    });
    setShowForm(true);
    setError("");
    setSuccess("");
  }

  function resetForm() {
    setFormData(initialSupplierForm);
    setEditingSupplier(null);
    setShowForm(false);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canManageSuppliers) {
      setError("You do not have permission to manage suppliers.");
      return;
    }

    setError("");
    setSuccess("");

    const validationError = validateSupplierForm(
      formData,
      suppliers,
      editingSupplier?.id ?? null
    );
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);

    const payload = {
      company_name: formData.company_name.trim(),
      contact_person: formData.contact_person.trim(),
      phone: formData.phone.trim(),
      email: formData.email.trim().toLowerCase() || null,
      gstin: formData.gstin.trim().toUpperCase() || null,
      address: formData.address.trim() || null,
      notes: formData.notes.trim() || null,
      active: formData.active,
    };

    try {
      let result;
      if (editingSupplier) {
        result = await supabase
          .from("suppliers")
          .update(payload)
          .eq("id", editingSupplier.id);
      } else {
        result = await supabase.from("suppliers").insert([payload]);
      }

      if (result.error) throw result.error;

      setSuccess(
        editingSupplier
          ? "Supplier updated successfully!"
          : "Supplier added successfully!"
      );
      resetForm();
      await fetchSupplierData();
    } catch (err) {
      setError(err.message || "Unable to save supplier.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmToggleStatus() {
    if (!toggleTarget || !canManageSuppliers) return;

    setToggling(true);
    setError("");
    setSuccess("");

    try {
      const { error: updateError } = await supabase
        .from("suppliers")
        .update({ active: !toggleTarget.active })
        .eq("id", toggleTarget.id);

      if (updateError) throw updateError;

      setSuccess(
        toggleTarget.active
          ? `Supplier "${toggleTarget.company_name}" deactivated.`
          : `Supplier "${toggleTarget.company_name}" reactivated.`
      );
      setToggleTarget(null);
      await fetchSupplierData();
    } catch (err) {
      setError(err.message || "Unable to update supplier status.");
    } finally {
      setToggling(false);
    }
  }

  const selectedSupplierOrders = useMemo(() => {
    if (!historySupplier) return [];
    return purchaseOrders.filter(
      (po) => String(po.supplier_id) === String(historySupplier.id)
    );
  }, [historySupplier, purchaseOrders]);

  return (
    <div className="page-container">
      <div className="product-page-header">
        <div>
          <h1>Supplier Management</h1>
          <p>Maintain verified suppliers, tax details, and supplier-wise purchasing history.</p>
        </div>

        <div className="purchase-header-actions">
          <button
            type="button"
            className="purchase-secondary-button"
            onClick={fetchSupplierData}
            disabled={loading}
          >
            ↻ Refresh
          </button>

          {canManageSuppliers && (
            <button
              type="button"
              className="add-product-button"
              onClick={showForm ? resetForm : openAddForm}
            >
              {showForm ? "Cancel" : "+ Add Supplier"}
            </button>
          )}
        </div>
      </div>

      {success && <div className="product-message success">{success}</div>}
      {error && <div className="product-message error">{error}</div>}

      <div className="purchase-summary-grid">
        <div className="stock-summary-card">
          <h3>Total Suppliers</h3>
          <h2>{suppliers.length}</h2>
        </div>
        <div className="stock-summary-card">
          <h3>Active Suppliers</h3>
          <h2>{activeCount}</h2>
        </div>
        <div className="stock-summary-card">
          <h3>Inactive Suppliers</h3>
          <h2>{inactiveCount}</h2>
        </div>
        <div className="stock-summary-card">
          <h3>Total Purchase Spend</h3>
          <h2>{formatCurrency(totalSpend)}</h2>
        </div>
      </div>

      {showForm && canManageSuppliers && (
        <div className="product-form-card">
          <h3>{editingSupplier ? "Edit Supplier" : "Add New Supplier"}</h3>

          <form onSubmit={handleSubmit}>
            <div className="product-form-grid">
              <div className="product-form-group">
                <label>Company Name *</label>
                <input
                  name="company_name"
                  value={formData.company_name}
                  onChange={handleChange}
                  placeholder="e.g., Apex Industrial Supplies Pvt. Ltd."
                  required
                />
              </div>

              <div className="product-form-group">
                <label>Contact Person *</label>
                <input
                  name="contact_person"
                  value={formData.contact_person}
                  onChange={handleChange}
                  placeholder="Full name of primary contact"
                  required
                />
              </div>

              <div className="product-form-group">
                <label>Phone Number *</label>
                <input
                  name="phone"
                  value={formData.phone}
                  onChange={handleChange}
                  placeholder="+91 98765 43210"
                  required
                />
              </div>

              <div className="product-form-group">
                <label>Email Address</label>
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="orders@supplier.com"
                />
              </div>

              <div className="product-form-group">
                <label>GSTIN</label>
                <input
                  name="gstin"
                  value={formData.gstin}
                  onChange={handleChange}
                  placeholder="15-character GSTIN (e.g., 27AABCU9603R1ZM)"
                  maxLength={15}
                  style={{ textTransform: "uppercase" }}
                />
              </div>

              <div className="product-form-group">
                <label className="product-active-label" style={{ marginTop: "28px" }}>
                  <input
                    type="checkbox"
                    name="active"
                    checked={formData.active}
                    onChange={handleChange}
                  />
                  Supplier is Active
                </label>
              </div>

              <div className="product-form-group full-width">
                <label>Address</label>
                <textarea
                  name="address"
                  rows={2}
                  value={formData.address}
                  onChange={handleChange}
                  placeholder="Street address, city, state, PIN code"
                />
              </div>

              <div className="product-form-group full-width">
                <label>Supplier Notes</label>
                <textarea
                  name="notes"
                  rows={2}
                  value={formData.notes}
                  onChange={handleChange}
                  placeholder="Payment terms, lead time notes, delivery instructions..."
                />
              </div>
            </div>

            <div className="product-form-actions">
              <button
                type="button"
                className="cancel-form-button"
                onClick={resetForm}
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
                  : editingSupplier
                    ? "Save Changes"
                    : "Save Supplier"}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="product-filters">
        <div className="product-search">
          <input
            type="text"
            placeholder="Search company, contact, phone, email, or GSTIN..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All Status</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
        >
          <option value="name-asc">Name: A to Z</option>
          <option value="name-desc">Name: Z to A</option>
          <option value="spend-high">Spend: High to Low</option>
          <option value="newest">Recently Added</option>
        </select>

        <button
          type="button"
          className="clear-filters-button"
          onClick={() => {
            setSearchTerm("");
            setStatusFilter("all");
            setSortBy("name-asc");
          }}
        >
          Clear Filters
        </button>
      </div>

      <div className="products-placeholder">
        <h3>Suppliers ({filteredSuppliers.length})</h3>

        {loading ? (
          <p>Loading suppliers...</p>
        ) : filteredSuppliers.length === 0 ? (
          <div className="purchase-empty-state">
            {suppliers.length === 0
              ? "No suppliers added yet. Add your first supplier to begin creating purchase orders."
              : "No suppliers match your search or filter criteria."}
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Contact Person</th>
                  <th>Phone & Email</th>
                  <th>GSTIN</th>
                  <th>Orders</th>
                  <th>Total Spend</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredSuppliers.map((supplier) => {
                  const stats = supplierMetrics.get(String(supplier.id)) || {
                    orderCount: 0,
                    totalSpend: 0,
                  };

                  return (
                    <tr key={supplier.id}>
                      <td>
                        <strong>{supplier.company_name}</strong>
                        {supplier.address && (
                          <div style={{ fontSize: "11px", color: "#758096", marginTop: "3px" }}>
                            {supplier.address}
                          </div>
                        )}
                      </td>
                      <td>{supplier.contact_person}</td>
                      <td>
                        <div>{supplier.phone}</div>
                        <div style={{ fontSize: "11px", color: "#758096" }}>
                          {supplier.email || "-"}
                        </div>
                      </td>
                      <td>{supplier.gstin || "-"}</td>
                      <td>{stats.orderCount}</td>
                      <td>{formatCurrency(stats.totalSpend)}</td>
                      <td>
                        <span
                          className={
                            supplier.active ? "status-active" : "status-inactive"
                          }
                        >
                          {supplier.active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td>
                        <div className="product-action-buttons">
                          <button
                            type="button"
                            className="purchase-secondary-button"
                            style={{ padding: "6px 10px", fontSize: "12px" }}
                            onClick={() => setHistorySupplier(supplier)}
                          >
                            History
                          </button>

                          {canManageSuppliers && (
                            <>
                              <button
                                type="button"
                                className="edit-product-button"
                                onClick={() => openEditForm(supplier)}
                              >
                                Edit
                              </button>

                              <button
                                type="button"
                                className={
                                  supplier.active
                                    ? "deactivate-product-button"
                                    : "reactivate-product-button"
                                }
                                onClick={() => setToggleTarget(supplier)}
                              >
                                {supplier.active ? "Deactivate" : "Activate"}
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
      </div>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={
          toggleTarget?.active ? "Deactivate Supplier" : "Activate Supplier"
        }
        message={
          toggleTarget?.active
            ? `Are you sure you want to deactivate "${toggleTarget?.company_name}"? Inactive suppliers cannot be selected on new purchase orders.`
            : `Reactivate "${toggleTarget?.company_name}" so it can receive new purchase orders?`
        }
        confirmLabel={toggleTarget?.active ? "Deactivate" : "Activate"}
        confirmVariant={toggleTarget?.active ? "danger" : "success"}
        loading={toggling}
        onCancel={() => setToggleTarget(null)}
        onConfirm={confirmToggleStatus}
      />

      {historySupplier && (
        <div className="purchase-modal-backdrop" role="dialog" aria-modal="true">
          <div className="purchase-modal">
            <div className="purchase-modal-header">
              <div>
                <h3>{historySupplier.company_name} — Purchase History</h3>
                <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#64748b" }}>
                  Contact: {historySupplier.contact_person} ({historySupplier.phone})
                  {historySupplier.gstin ? ` • GSTIN: ${historySupplier.gstin}` : ""}
                </p>
              </div>
              <button
                type="button"
                className="purchase-secondary-button"
                onClick={() => setHistorySupplier(null)}
              >
                Close
              </button>
            </div>

            {historySupplier.notes && (
              <div
                style={{
                  padding: "10px 14px",
                  borderRadius: "8px",
                  background: "#f8fafc",
                  border: "1px solid #e5eaf2",
                  marginBottom: "16px",
                  fontSize: "13px",
                  color: "#475569",
                }}
              >
                <strong>Notes:</strong> {historySupplier.notes}
              </div>
            )}

            {selectedSupplierOrders.length === 0 ? (
              <div className="purchase-empty-state">
                No purchase orders recorded for this supplier yet.
              </div>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table className="purchase-line-items-table">
                  <thead>
                    <tr>
                      <th>PO Number</th>
                      <th>Order Date</th>
                      <th>Expected Delivery</th>
                      <th>Status</th>
                      <th>Grand Total</th>
                      <th>View</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedSupplierOrders.map((po) => (
                      <tr key={po.id}>
                        <td>
                          <strong>{po.po_number}</strong>
                        </td>
                        <td>{formatDate(po.order_date)}</td>
                        <td>{formatDate(po.expected_delivery_date)}</td>
                        <td>
                          <PurchaseStatusBadge status={po.status} />
                        </td>
                        <td>{formatCurrency(po.grand_total)}</td>
                        <td>
                          <button
                            type="button"
                            className="purchase-link-button"
                            onClick={() => {
                              setHistorySupplier(null);
                              navigate(`/purchase-orders/${po.id}`);
                            }}
                          >
                            Open PO →
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default Suppliers;
