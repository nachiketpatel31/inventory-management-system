
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

const initialForm = {
  name: "",
  sku: "",
  category_id: "",
  description: "",
  unit: "pcs",
  cost_price: "",
  sell_price: "",
  gst_rate: "0",
  reorder_level: "0",
  lead_time_days: "0",
  active: true,
};

function Products({ permissions }) {
  const canManageProducts =
    permissions?.canManageProducts === true;

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [formData, setFormData] = useState(initialForm);

  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("all");

  useEffect(() => {
    fetchProducts();
    fetchCategories();
  }, []);

  async function fetchProducts() {
    setLoading(true);

    const { data, error } = await supabase
      .from("products")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setError(error.message);
    } else {
      setProducts(data || []);
    }

    setLoading(false);
  }

  async function fetchCategories() {
    const { data, error } = await supabase
      .from("categories")
      .select("id, name")
      .order("name");

    if (error) {
      setError(error.message);
    } else {
      setCategories(data || []);
    }
  }

  function handleChange(e) {
    const { name, value, type, checked } = e.target;

    setFormData((previous) => ({
      ...previous,
      [name]: type === "checkbox" ? checked : value,
    }));
  }

  function handleEdit(product) {
    if (!canManageProducts) {
      setError("You do not have permission to edit products.");
      return;
    }

    setEditingProduct(product);

    setFormData({
      name: product.name || "",
      sku: product.sku || "",
      category_id: product.category_id || "",
      description: product.description || "",
      unit: product.unit || "pcs",
      cost_price: String(product.cost_price ?? ""),
      sell_price: String(product.sell_price ?? ""),
      gst_rate: String(product.gst_rate ?? "0"),
      reorder_level: String(product.reorder_level ?? "0"),
      lead_time_days: String(product.lead_time_days ?? "0"),
      active: product.active ?? true,
    });

    setShowForm(true);
    setError("");
    setSuccess("");
  }

  function resetForm() {
    setFormData(initialForm);
    setEditingProduct(null);
    setShowForm(false);
    setError("");
  }

  async function handleToggleStatus(product) {
    if (!canManageProducts) {
      setError("You do not have permission to change product status.");
      return;
    }

    const action = product.active ? "deactivate" : "reactivate";

    const confirmed = window.confirm(
      `Are you sure you want to ${action} "${product.name}"?`
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");

    const { error } = await supabase
      .from("products")
      .update({ active: !product.active })
      .eq("id", product.id);

    if (error) {
      setError(error.message);
      return;
    }

    setSuccess(
      product.active
        ? "Product deactivated successfully!"
        : "Product reactivated successfully!"
    );

    await fetchProducts();
  }

  async function handleSubmit(e) {
    e.preventDefault();

    if (!canManageProducts) {
      setError("You do not have permission to manage products.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    const sellingPrice = Number(formData.sell_price);

    const productData = {
      name: formData.name.trim(),
      sku: formData.sku.trim(),
      category_id: formData.category_id || null,
      description: formData.description.trim(),
      unit: formData.unit.trim(),
      cost_price: Number(formData.cost_price),
      sell_price: sellingPrice,
      price: sellingPrice,
      gst_rate: Number(formData.gst_rate),
      reorder_level: Number(formData.reorder_level),
      lead_time_days: Number(formData.lead_time_days),
      active: formData.active,
    };

    let result;

    if (editingProduct) {
      result = await supabase
        .from("products")
        .update(productData)
        .eq("id", editingProduct.id);
    } else {
      result = await supabase
        .from("products")
        .insert([productData]);
    }

    if (result.error) {
      setError(result.error.message);
      setSaving(false);
      return;
    }

    setSuccess(
      editingProduct
        ? "Product updated successfully!"
        : "Product added successfully!"
    );

    resetForm();
    await fetchProducts();

    setSaving(false);
  }

  const filteredProducts = products.filter((product) => {
    const search = searchTerm.toLowerCase().trim();

    const matchesSearch =
      (product.name || "").toLowerCase().includes(search) ||
      (product.sku || "").toLowerCase().includes(search);

    const matchesCategory =
      selectedCategory === "" ||
      String(product.category_id) === String(selectedCategory);

    const matchesStatus =
      selectedStatus === "all" ||
      (selectedStatus === "active" && product.active) ||
      (selectedStatus === "inactive" && !product.active);

    return matchesSearch && matchesCategory && matchesStatus;
  });

  return (
    <div className="page-container">
      <div className="product-page-header">
        <div>
          <h1>Product Management</h1>
          <p>Manage and monitor your inventory products.</p>
        </div>

        {canManageProducts && (
          <button
            className="add-product-button"
            onClick={() => {
              if (showForm) {
                resetForm();
              } else {
                setEditingProduct(null);
                setFormData(initialForm);
                setShowForm(true);
                setError("");
                setSuccess("");
              }
            }}
          >
            {showForm ? "Cancel" : "+ Add Product"}
          </button>
        )}
      </div>

      {success && (
        <div className="product-message success">{success}</div>
      )}

      {error && (
        <div className="product-message error">{error}</div>
      )}

      {showForm && canManageProducts && (
        <div className="product-form-card">
          <h3>{editingProduct ? "Edit Product" : "Add New Product"}</h3>

          <form onSubmit={handleSubmit}>
            <div className="product-form-grid">
              <div className="product-form-group">
                <label>Product Name *</label>
                <input
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  placeholder="Enter product name"
                  required
                />
              </div>

              <div className="product-form-group">
                <label>SKU *</label>
                <input
                  name="sku"
                  value={formData.sku}
                  onChange={handleChange}
                  placeholder="Enter unique SKU"
                  required
                />
              </div>

              <div className="product-form-group">
                <label>Category</label>
                <select
                  name="category_id"
                  value={formData.category_id}
                  onChange={handleChange}
                >
                  <option value="">Select category</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="product-form-group">
                <label>Unit *</label>
                <input
                  name="unit"
                  value={formData.unit}
                  onChange={handleChange}
                  placeholder="pcs, box, kg, etc."
                  required
                />
              </div>

              <div className="product-form-group">
                <label>Cost Price (₹) *</label>
                <input
                  type="number"
                  name="cost_price"
                  value={formData.cost_price}
                  onChange={handleChange}
                  min="0"
                  step="0.01"
                  required
                />
              </div>

              <div className="product-form-group">
                <label>Selling Price (₹) *</label>
                <input
                  type="number"
                  name="sell_price"
                  value={formData.sell_price}
                  onChange={handleChange}
                  min="0"
                  step="0.01"
                  required
                />
              </div>

              <div className="product-form-group">
                <label>GST Rate (%)</label>
                <input
                  type="number"
                  name="gst_rate"
                  value={formData.gst_rate}
                  onChange={handleChange}
                  min="0"
                  max="100"
                  step="0.01"
                />
              </div>

              <div className="product-form-group">
                <label>Reorder Level</label>
                <input
                  type="number"
                  name="reorder_level"
                  value={formData.reorder_level}
                  onChange={handleChange}
                  min="0"
                />
              </div>

              <div className="product-form-group">
                <label>Lead Time (Days)</label>
                <input
                  type="number"
                  name="lead_time_days"
                  value={formData.lead_time_days}
                  onChange={handleChange}
                  min="0"
                />
              </div>

              <div className="product-form-group full-width">
                <label>Description</label>
                <textarea
                  name="description"
                  value={formData.description}
                  onChange={handleChange}
                  placeholder="Enter product description"
                  rows="3"
                />
              </div>

              <div className="product-form-group full-width">
                <label className="product-active-label">
                  <input
                    type="checkbox"
                    name="active"
                    checked={formData.active}
                    onChange={handleChange}
                  />
                  Product is active
                </label>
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
                  : editingProduct
                    ? "Save Changes"
                    : "Save Product"}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="product-filters">
        <div className="product-search">
          <input
            type="text"
            placeholder="Search by product name or SKU..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
        >
          <option value="">All Categories</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>

        <select
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value)}
        >
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>

        <button
          type="button"
          className="clear-filters-button"
          onClick={() => {
            setSearchTerm("");
            setSelectedCategory("");
            setSelectedStatus("all");
          }}
        >
          Clear Filters
        </button>
      </div>

      <div className="products-placeholder">
        <h3>Products Found ({filteredProducts.length})</h3>

        {loading ? (
          <p>Loading products...</p>
        ) : filteredProducts.length === 0 ? (
          <p>No products found. Try changing your search or filters.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>Product Name</th>
                  <th>SKU</th>
                  <th>Category</th>
                  <th>Cost Price</th>
                  <th>Selling Price</th>
                  <th>GST</th>
                  <th>Reorder Level</th>
                  <th>Status</th>
                  {canManageProducts && <th>Action</th>}
                </tr>
              </thead>

              <tbody>
                {filteredProducts.map((product) => (
                  <tr key={product.id}>
                    <td>{product.name}</td>
                    <td>{product.sku}</td>
                    <td>
                      {categories.find(
                        (category) =>
                          String(category.id) === String(product.category_id)
                      )?.name || "-"}
                    </td>
                    <td>₹{product.cost_price ?? 0}</td>
                    <td>₹{product.sell_price ?? 0}</td>
                    <td>{product.gst_rate ?? 0}%</td>
                    <td>{product.reorder_level ?? 0}</td>

                    <td>
                      <span
                        className={
                          product.active
                            ? "status-active"
                            : "status-inactive"
                        }
                      >
                        {product.active ? "Active" : "Inactive"}
                      </span>
                    </td>

                    {canManageProducts && (
                      <td>
                        <div className="product-action-buttons">
                          <button
                            type="button"
                            className="edit-product-button"
                            onClick={() => handleEdit(product)}
                          >
                            Edit
                          </button>

                          <button
                            type="button"
                            className={
                              product.active
                                ? "deactivate-product-button"
                                : "reactivate-product-button"
                            }
                            onClick={() => handleToggleStatus(product)}
                          >
                            {product.active ? "Deactivate" : "Reactivate"}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default Products;
