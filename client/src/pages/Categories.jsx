
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

function Categories({ permissions }) {
  const canManageCategories =
    permissions?.canManageCategories === true;

  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const [categoryName, setCategoryName] = useState("");
  const [description, setDescription] = useState("");

  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");

  const [deletingId, setDeletingId] = useState(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [sortOrder, setSortOrder] = useState("asc");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    fetchCategories();
  }, []);

  async function fetchCategories() {
    setLoading(true);
    setError("");

    const { data, error } = await supabase
      .from("categories")
      .select("*")
      .order("name");

    if (error) {
      setError(error.message);
    } else {
      setCategories(data || []);
    }

    setLoading(false);
  }

  async function handleAddCategory(e) {
    e.preventDefault();

    if (!canManageCategories) {
      setError("You do not have permission to add categories.");
      return;
    }

    if (!categoryName.trim()) {
      setError("Please enter a category name.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    const { error } = await supabase
      .from("categories")
      .insert([
        {
          name: categoryName.trim(),
          description: description.trim(),
        },
      ]);

    if (error) {
      setError(error.message);
      setSaving(false);
      return;
    }

    setSuccess("Category added successfully!");
    setCategoryName("");
    setDescription("");
    setShowForm(false);

    await fetchCategories();
    setSaving(false);
  }

  function startEditing(category) {
    if (!canManageCategories) {
      setError("You do not have permission to edit categories.");
      return;
    }

    setEditingId(category.id);
    setEditName(category.name);
    setEditDescription(category.description || "");
    setError("");
    setSuccess("");
    setShowForm(false);
  }

  function cancelEditing() {
    setEditingId(null);
    setEditName("");
    setEditDescription("");
  }

  async function handleEditCategory(e) {
    e.preventDefault();

    if (!canManageCategories) {
      setError("You do not have permission to edit categories.");
      return;
    }

    if (!editName.trim()) {
      setError("Please enter a category name.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    const { error } = await supabase
      .from("categories")
      .update({
        name: editName.trim(),
        description: editDescription.trim(),
      })
      .eq("id", editingId);

    if (error) {
      setError(error.message);
      setSaving(false);
      return;
    }

    setSuccess("Category updated successfully!");

    cancelEditing();
    await fetchCategories();

    setSaving(false);
  }

  async function handleDeleteCategory(category) {
    if (!canManageCategories) {
      setError("You do not have permission to delete categories.");
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to delete "${category.name}"?`
    );

    if (!confirmed) return;

    setDeletingId(category.id);
    setError("");
    setSuccess("");

    const { data: products, error: productError } = await supabase
      .from("products")
      .select("id")
      .eq("category_id", category.id)
      .limit(1);

    if (productError) {
      setError(productError.message);
      setDeletingId(null);
      return;
    }

    if (products && products.length > 0) {
      setError(
        "This category cannot be deleted because products are assigned to it. Reassign those products first."
      );
      setDeletingId(null);
      return;
    }

    const { data: childCategories, error: childError } = await supabase
      .from("categories")
      .select("id")
      .eq("parent_id", category.id)
      .limit(1);

    if (childError) {
      setError(childError.message);
      setDeletingId(null);
      return;
    }

    if (childCategories && childCategories.length > 0) {
      setError(
        "This category cannot be deleted because subcategories are linked to it."
      );
      setDeletingId(null);
      return;
    }

    const { error } = await supabase
      .from("categories")
      .delete()
      .eq("id", category.id);

    if (error) {
      setError(error.message);
      setDeletingId(null);
      return;
    }

    setSuccess("Category deleted successfully!");

    if (editingId === category.id) {
      cancelEditing();
    }

    await fetchCategories();
    setDeletingId(null);
  }

  // Search and sorting
  const filteredCategories = categories
    .filter((category) =>
      category.name.toLowerCase().includes(searchTerm.toLowerCase().trim())
    )
    .sort((a, b) => {
      const comparison = a.name.localeCompare(b.name);
      return sortOrder === "asc" ? comparison : -comparison;
    });

  function clearFilters() {
    setSearchTerm("");
    setSortOrder("asc");
  }

  return (
    <div className="page-container">
      <div className="product-page-header">
        <div>
          <h1>Category Management</h1>
          <p>Manage your inventory product categories.</p>
        </div>

        {canManageCategories && (
          <button
            className="add-product-button"
            onClick={() => {
              setShowForm(!showForm);
              cancelEditing();
              setError("");
              setSuccess("");
            }}
          >
            {showForm ? "Cancel" : "+ Add Category"}
          </button>
        )}
      </div>

      {success && (
        <div className="product-message success">{success}</div>
      )}

      {error && (
        <div className="product-message error">{error}</div>
      )}

      {canManageCategories && showForm && (
        <div className="product-form-card">
          <h3>Add New Category</h3>

          <form onSubmit={handleAddCategory}>
            <div className="product-form-grid">
              <div className="product-form-group">
                <label>Category Name *</label>
                <input
                  type="text"
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  placeholder="Enter category name"
                  required
                />
              </div>

              <div className="product-form-group full-width">
                <label>Description</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Enter category description"
                  rows="3"
                />
              </div>
            </div>

            <div className="product-form-actions">
              <button
                type="button"
                className="cancel-form-button"
                onClick={() => {
                  setShowForm(false);
                  setCategoryName("");
                  setDescription("");
                  setError("");
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="save-product-button"
                disabled={saving}
              >
                {saving ? "Saving..." : "Save Category"}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="products-placeholder">
        <h3>Categories ({filteredCategories.length})</h3>

        {/* Search and filter controls */}
        <div className="product-filters">
          <input
            type="text"
            placeholder="Search category by name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />

          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
          >
            <option value="asc">Name: A to Z</option>
            <option value="desc">Name: Z to A</option>
          </select>

          <button
            type="button"
            className="clear-filters-button"
            onClick={clearFilters}
          >
            Clear Filters
          </button>
        </div>

        {loading ? (
          <p>Loading categories...</p>
        ) : filteredCategories.length === 0 ? (
          <p>
            {categories.length === 0
              ? "No categories found. Add your first category."
              : "No matching categories found."}
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>Category Name</th>
                  <th>Description</th>
                  {canManageCategories && <th>Actions</th>}
                </tr>
              </thead>

              <tbody>
                {filteredCategories.map((category) => (
                  <tr key={category.id}>
                    {canManageCategories &&
                    editingId === category.id ? (
                      <td colSpan="3">
                        <form onSubmit={handleEditCategory}>
                          <div className="product-form-grid">
                            <div className="product-form-group">
                              <label>Category Name *</label>
                              <input
                                type="text"
                                value={editName}
                                onChange={(e) =>
                                  setEditName(e.target.value)
                                }
                                required
                              />
                            </div>

                            <div className="product-form-group">
                              <label>Description</label>
                              <input
                                type="text"
                                value={editDescription}
                                onChange={(e) =>
                                  setEditDescription(e.target.value)
                                }
                              />
                            </div>
                          </div>

                          <div className="product-form-actions">
                            <button
                              type="button"
                              className="cancel-form-button"
                              onClick={cancelEditing}
                            >
                              Cancel
                            </button>

                            <button
                              type="submit"
                              className="save-product-button"
                              disabled={saving}
                            >
                              {saving ? "Updating..." : "Update Category"}
                            </button>
                          </div>
                        </form>
                      </td>
                    ) : (
                      <>
                        <td>{category.name}</td>
                        <td>{category.description || "-"}</td>

                        {canManageCategories && (
                          <td>
                            <div className="product-action-buttons">
                              <button
                                type="button"
                                className="edit-product-button"
                                onClick={() => startEditing(category)}
                              >
                                Edit
                              </button>

                              <button
                                type="button"
                                className="delete-product-button"
                                onClick={() => handleDeleteCategory(category)}
                                disabled={deletingId === category.id}
                              >
                                {deletingId === category.id
                                  ? "Deleting..."
                                  : "Delete"}
                              </button>
                            </div>
                          </td>
                        )}
                      </>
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

export default Categories;
