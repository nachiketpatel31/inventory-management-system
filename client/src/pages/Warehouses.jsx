

import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

function Warehouses({ permissions }) {
  const canManageWarehouses =
    permissions?.canManageWarehouses === true;

  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const [showForm, setShowForm] = useState(false);

  const [warehouseName, setWarehouseName] = useState("");
  const [location, setLocation] = useState("");

  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [editLocation, setEditLocation] = useState("");

  const [searchTerm, setSearchTerm] = useState("");
  const [sortOrder, setSortOrder] = useState("asc");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    fetchWarehouses();
  }, []);

  // Fetch warehouses from Supabase
  async function fetchWarehouses() {
    setLoading(true);
    setError("");

    const { data, error } = await supabase
      .from("warehouses")
      .select("*")
      .order("name");

    if (error) {
      setError(error.message);
    } else {
      setWarehouses(data || []);
    }

    setLoading(false);
  }

  // Add warehouse
  async function handleAddWarehouse(e) {
    e.preventDefault();

    if (!canManageWarehouses) {
      setError("You do not have permission to add warehouses.");
      return;
    }

    if (!warehouseName.trim()) {
      setError("Please enter a warehouse name.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    const { error } = await supabase
      .from("warehouses")
      .insert([
        {
          name: warehouseName.trim(),
          location: location.trim(),
        },
      ]);

    if (error) {
      setError(error.message);
      setSaving(false);
      return;
    }

    setSuccess("Warehouse added successfully!");

    setWarehouseName("");
    setLocation("");
    setShowForm(false);

    await fetchWarehouses();
    setSaving(false);
  }

  // Start editing
  function startEditing(warehouse) {
    if (!canManageWarehouses) {
      setError("You do not have permission to edit warehouses.");
      return;
    }

    setEditingId(warehouse.id);
    setEditName(warehouse.name);
    setEditLocation(warehouse.location || "");

    setShowForm(false);
    setError("");
    setSuccess("");
  }

  // Cancel editing
  function cancelEditing() {
    setEditingId(null);
    setEditName("");
    setEditLocation("");
  }

  // Update warehouse
  async function handleEditWarehouse(e) {
    e.preventDefault();

    if (!canManageWarehouses) {
      setError("You do not have permission to edit warehouses.");
      return;
    }

    if (!editName.trim()) {
      setError("Please enter a warehouse name.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    const { error } = await supabase
      .from("warehouses")
      .update({
        name: editName.trim(),
        location: editLocation.trim(),
      })
      .eq("id", editingId);

    if (error) {
      setError(error.message);
      setSaving(false);
      return;
    }

    setSuccess("Warehouse updated successfully!");

    cancelEditing();
    await fetchWarehouses();

    setSaving(false);
  }

  // Delete warehouse
  async function handleDeleteWarehouse(warehouse) {
    if (!canManageWarehouses) {
      setError("You do not have permission to delete warehouses.");
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to delete "${warehouse.name}"?`
    );

    if (!confirmed) return;

    setDeletingId(warehouse.id);
    setError("");
    setSuccess("");

    // Check whether stock movements are linked to this warehouse.
    const { data: movements, error: movementError } = await supabase
      .from("stock_movements")
      .select("id")
      .eq("warehouse_id", warehouse.id)
      .limit(1);

    if (movementError) {
      setError(movementError.message);
      setDeletingId(null);
      return;
    }

    if (movements && movements.length > 0) {
      setError(
        "This warehouse cannot be deleted because stock movements are linked to it."
      );
      setDeletingId(null);
      return;
    }

    const { error } = await supabase
      .from("warehouses")
      .delete()
      .eq("id", warehouse.id);

    if (error) {
      setError(error.message);
      setDeletingId(null);
      return;
    }

    setSuccess("Warehouse deleted successfully!");

    if (editingId === warehouse.id) {
      cancelEditing();
    }

    await fetchWarehouses();
    setDeletingId(null);
  }

  // Search and sorting
  const filteredWarehouses = warehouses
    .filter((warehouse) => {
      const search = searchTerm.toLowerCase().trim();

      return (
        warehouse.name.toLowerCase().includes(search) ||
        (warehouse.location || "").toLowerCase().includes(search)
      );
    })
    .sort((a, b) => {
      const comparison = a.name.localeCompare(b.name);

      return sortOrder === "asc" ? comparison : -comparison;
    });

  // Clear filters
  function clearFilters() {
    setSearchTerm("");
    setSortOrder("asc");
  }

  return (
    <div className="page-container">
      {/* Page Header */}
      <div className="product-page-header">
        <div>
          <h1>Warehouse Management</h1>
          <p>Manage your inventory storage locations.</p>
        </div>

        {canManageWarehouses && (
          <button
            className="add-product-button"
            onClick={() => {
              setShowForm(!showForm);
              cancelEditing();
              setError("");
              setSuccess("");
            }}
          >
            {showForm ? "Cancel" : "+ Add Warehouse"}
          </button>
        )}
      </div>

      {/* Success Message */}
      {success && (
        <div className="product-message success">
          {success}
        </div>
      )}

      {/* Error Message */}
      {error && (
        <div className="product-message error">
          {error}
        </div>
      )}

      {/* Add Warehouse Form */}
      {canManageWarehouses && showForm && (
        <div className="product-form-card">
          <h3>Add New Warehouse</h3>

          <form onSubmit={handleAddWarehouse}>
            <div className="product-form-grid">
              <div className="product-form-group">
                <label>Warehouse Name *</label>

                <input
                  type="text"
                  value={warehouseName}
                  onChange={(e) => setWarehouseName(e.target.value)}
                  placeholder="Enter warehouse name"
                  required
                />
              </div>

              <div className="product-form-group">
                <label>Warehouse Location</label>

                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Enter warehouse location"
                />
              </div>
            </div>

            <div className="product-form-actions">
              <button
                type="button"
                className="cancel-form-button"
                onClick={() => {
                  setShowForm(false);
                  setWarehouseName("");
                  setLocation("");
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
                {saving ? "Saving..." : "Save Warehouse"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Warehouse List */}
      <div className="products-placeholder">
        <h3>Warehouses ({filteredWarehouses.length})</h3>

        {/* Search and Filters */}
        <div className="product-filters">
          <input
            type="text"
            placeholder="Search warehouse by name or location..."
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
          <p>Loading warehouses...</p>
        ) : filteredWarehouses.length === 0 ? (
          <p>
            {warehouses.length === 0
              ? "No warehouses found. Add your first warehouse."
              : "No matching warehouses found."}
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>Warehouse Name</th>
                  <th>Location</th>
                  {canManageWarehouses && <th>Actions</th>}
                </tr>
              </thead>

              <tbody>
                {filteredWarehouses.map((warehouse) => (
                  <tr key={warehouse.id}>
                    {canManageWarehouses &&
                    editingId === warehouse.id ? (
                      <td colSpan="3">
                        <form onSubmit={handleEditWarehouse}>
                          <div className="product-form-grid">
                            <div className="product-form-group">
                              <label>Warehouse Name *</label>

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
                              <label>Warehouse Location</label>

                              <input
                                type="text"
                                value={editLocation}
                                onChange={(e) =>
                                  setEditLocation(e.target.value)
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
                              {saving
                                ? "Updating..."
                                : "Update Warehouse"}
                            </button>
                          </div>
                        </form>
                      </td>
                    ) : (
                      <>
                        <td>{warehouse.name}</td>

                        <td>{warehouse.location || "-"}</td>

                        {canManageWarehouses && (
                          <td>
                            <div className="product-action-buttons">
                              <button
                                type="button"
                                className="edit-product-button"
                                onClick={() =>
                                  startEditing(warehouse)
                                }
                              >
                                Edit
                              </button>

                              <button
                                type="button"
                                className="delete-product-button"
                                onClick={() =>
                                  handleDeleteWarehouse(warehouse)
                                }
                                disabled={
                                  deletingId === warehouse.id
                                }
                              >
                                {deletingId === warehouse.id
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

export default Warehouses;

