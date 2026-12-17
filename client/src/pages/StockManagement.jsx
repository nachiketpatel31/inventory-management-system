

import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

function StockManagement({ permissions }) {
    const canRecordStockMovements =
        permissions?.canRecordStockMovements === true;

    const canAdjustStock =
        permissions?.canAdjustStock === true;

    const [products, setProducts] = useState([]);
    const [warehouses, setWarehouses] = useState([]);
    const [stockData, setStockData] = useState([]);
    const [movements, setMovements] = useState([]);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState("");

    const [showForm, setShowForm] = useState(false);
    const [search, setSearch] = useState("");
    const [typeFilter, setTypeFilter] = useState("all");

    const [formData, setFormData] = useState({
        product_id: "",
        warehouse_id: "",
        type: "purchase",
        quantity: "",
        notes: ""
    });

    useEffect(() => {
        fetchStockData();
    }, []);

    async function fetchStockData() {
        setLoading(true);
        setMessage("");

        try {
            const [
                productResult,
                warehouseResult,
                stockResult,
                movementResult
            ] = await Promise.all([
                supabase
                    .from("products")
                    .select("id, name, sku, unit, active")
                    .eq("active", true)
                    .order("name"),

                supabase
                    .from("warehouses")
                    .select("id, name, location")
                    .order("name"),

                supabase
                    .from("v_current_stock")
                    .select("*"),

                supabase
                    .from("stock_movements")
                    .select("*")
                    .order("created_at", { ascending: false })
                    .limit(200)
            ]);

            if (productResult.error) throw productResult.error;
            if (warehouseResult.error) throw warehouseResult.error;
            if (stockResult.error) throw stockResult.error;
            if (movementResult.error) throw movementResult.error;

            setProducts(productResult.data || []);
            setWarehouses(warehouseResult.data || []);
            setStockData(stockResult.data || []);
            setMovements(movementResult.data || []);

        } catch (error) {
            setMessage(error.message || "Unable to load stock data.");
        } finally {
            setLoading(false);
        }
    }

    function getCurrentStock(productId, warehouseId) {
        const record = stockData.find(
            item =>
                String(item.product_id) === String(productId) &&
                String(item.warehouse_id) === String(warehouseId)
        );

        return Number(record?.current_stock || 0);
    }

    function getProductName(id) {
        return products.find(
            product => String(product.id) === String(id)
        )?.name || "Unknown Product";
    }

    function getWarehouseName(id) {
        return warehouses.find(
            warehouse => String(warehouse.id) === String(id)
        )?.name || "Unknown Warehouse";
    }

    function getProductUnit(id) {
        return products.find(
            product => String(product.id) === String(id)
        )?.unit || "units";
    }

    function handleInputChange(event) {
        const { name, value } = event.target;

        setFormData(previous => ({
            ...previous,
            [name]: value
        }));
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setMessage("");

        // Permission check
        if (!canRecordStockMovements) {
            setMessage("You do not have permission to record stock movements.");
            return;
        }

        // Only Admin and Manager can make adjustments
        if (formData.type === "adjustment" && !canAdjustStock) {
            setMessage("You do not have permission to adjust stock.");
            return;
        }

        const allowedTypes = canAdjustStock
            ? ["purchase", "sale", "return", "adjustment"]
            : ["purchase", "sale", "return"];

        if (!allowedTypes.includes(formData.type)) {
            setMessage("You are not allowed to record this movement type.");
            return;
        }

        if (!formData.product_id || !formData.warehouse_id) {
            setMessage("Please select a product and warehouse.");
            return;
        }

        const enteredQuantity = Number(formData.quantity);

        if (!Number.isFinite(enteredQuantity) || enteredQuantity === 0) {
            setMessage("Please enter a valid non-zero quantity.");
            return;
        }

        let quantityChange;

        if (formData.type === "purchase" || formData.type === "return") {
            if (enteredQuantity < 0) {
                setMessage("Purchase and return quantities must be positive.");
                return;
            }

            quantityChange = enteredQuantity;

        } else if (formData.type === "sale") {
            if (enteredQuantity < 0) {
                setMessage("Sale quantity must be positive.");
                return;
            }

            quantityChange = -enteredQuantity;

        } else {
            quantityChange = enteredQuantity;
        }

        const currentStock = getCurrentStock(
            formData.product_id,
            formData.warehouse_id
        );

        if (currentStock + quantityChange < 0) {
            setMessage(
                `Insufficient stock. Available quantity: ${currentStock}`
            );
            return;
        }

        setSaving(true);

        try {
            const {
                data: { user },
                error: userError
            } = await supabase.auth.getUser();

            if (userError) throw userError;

            if (!user) {
                throw new Error("Please log in again.");
            }

            const { error } = await supabase
                .from("stock_movements")
                .insert([
                    {
                        product_id: Number(formData.product_id),
                        warehouse_id: Number(formData.warehouse_id),
                        qty_change: quantityChange,
                        type: formData.type,
                        notes: formData.notes.trim() || null,
                        created_by: user.id
                    }
                ]);

            if (error) throw error;

            setMessage("Stock movement recorded successfully!");

            setFormData({
                product_id: "",
                warehouse_id: "",
                type: "purchase",
                quantity: "",
                notes: ""
            });

            setShowForm(false);

            await fetchStockData();

        } catch (error) {
            setMessage(error.message || "Unable to record stock movement.");
        } finally {
            setSaving(false);
        }
    }

    const filteredStock = products.flatMap(product =>
        warehouses
            .filter(warehouse => {
                return (
                    product.name.toLowerCase().includes(search.toLowerCase()) ||
                    (product.sku || "").toLowerCase().includes(search.toLowerCase()) ||
                    warehouse.name.toLowerCase().includes(search.toLowerCase())
                );
            })
            .map(warehouse => ({
                product,
                warehouse,
                quantity: getCurrentStock(product.id, warehouse.id)
            }))
    );

    const filteredMovements = movements.filter(movement => {
        const matchesType =
            typeFilter === "all" || movement.type === typeFilter;

        const productName = getProductName(movement.product_id);
        const warehouseName = getWarehouseName(movement.warehouse_id);

        const matchesSearch =
            productName.toLowerCase().includes(search.toLowerCase()) ||
            warehouseName.toLowerCase().includes(search.toLowerCase());

        return matchesType && matchesSearch;
    });

    const totalStockItems = filteredStock.length;

    const totalQuantity = filteredStock.reduce(
        (total, item) => total + item.quantity,
        0
    );

    if (loading) {
        return <div className="page-container">Loading stock data...</div>;
    }

    return (
        <div className="page-container">

            <div className="product-page-header">
                <div>
                    <h1>Stock Management</h1>
                    <p>Track and manage inventory across your warehouses.</p>
                </div>

                {canRecordStockMovements && (
                    <button
                        className="add-product-button"
                        onClick={() => {
                            setShowForm(!showForm);
                            setMessage("");
                        }}
                    >
                        {showForm ? "Close Form" : "+ Record Stock"}
                    </button>
                )}
            </div>

            {message && (
                <div className="product-message">
                    {message}
                </div>
            )}

            <div className="stock-summary-grid">
                <div className="stock-summary-card">
                    <h3>Products</h3>
                    <h2>{products.length}</h2>
                </div>

                <div className="stock-summary-card">
                    <h3>Warehouses</h3>
                    <h2>{warehouses.length}</h2>
                </div>

                <div className="stock-summary-card">
                    <h3>Stock Records</h3>
                    <h2>{totalStockItems}</h2>
                </div>

                <div className="stock-summary-card">
                    <h3>Total Stock Quantity</h3>
                    <h2>{totalQuantity.toLocaleString()}</h2>
                </div>
            </div>

            {canRecordStockMovements && showForm && (
                <div className="product-form-card stock-form-card">
                    <h2>Record Stock Movement</h2>

                    <form onSubmit={handleSubmit}>
                        <div className="product-form-grid">

                            <div className="product-form-group">
                                <label>Product</label>

                                <select
                                    name="product_id"
                                    value={formData.product_id}
                                    onChange={handleInputChange}
                                    required
                                >
                                    <option value="">Select Product</option>

                                    {products.map(product => (
                                        <option
                                            key={product.id}
                                            value={product.id}
                                        >
                                            {product.name} ({product.sku})
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="product-form-group">
                                <label>Warehouse</label>

                                <select
                                    name="warehouse_id"
                                    value={formData.warehouse_id}
                                    onChange={handleInputChange}
                                    required
                                >
                                    <option value="">Select Warehouse</option>

                                    {warehouses.map(warehouse => (
                                        <option
                                            key={warehouse.id}
                                            value={warehouse.id}
                                        >
                                            {warehouse.name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="product-form-group">
                                <label>Movement Type</label>

                                <select
                                    name="type"
                                    value={formData.type}
                                    onChange={handleInputChange}
                                >
                                    <option value="purchase">Purchase / Stock In</option>
                                    <option value="sale">Sale / Stock Out</option>
                                    <option value="return">Customer Return</option>

                                    {canAdjustStock && (
                                        <option value="adjustment">
                                            Stock Adjustment
                                        </option>
                                    )}
                                </select>
                            </div>

                            <div className="product-form-group">
                                <label>
                                    Quantity
                                    {formData.type === "adjustment"
                                        ? " (Use negative value to reduce stock)"
                                        : ""}
                                </label>

                                <input
                                    type="number"
                                    name="quantity"
                                    value={formData.quantity}
                                    onChange={handleInputChange}
                                    step="0.01"
                                    required
                                    placeholder="Enter quantity"
                                />
                            </div>

                            <div className="product-form-group">
                                <label>Notes (Optional)</label>

                                <textarea
                                    name="notes"
                                    value={formData.notes}
                                    onChange={handleInputChange}
                                    placeholder="Enter movement details"
                                />
                            </div>

                        </div>

                        <div className="product-form-actions">
                            <button
                                type="button"
                                className="cancel-form-button"
                                onClick={() => setShowForm(false)}
                            >
                                Cancel
                            </button>

                            <button
                                type="submit"
                                className="save-product-button"
                                disabled={saving}
                            >
                                {saving ? "Saving..." : "Save Movement"}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            <div className="product-form-card stock-section">
                <h2>Current Stock Overview</h2>

                <div className="product-filters">
                    <input
                        type="text"
                        placeholder="Search product, SKU or warehouse..."
                        value={search}
                        onChange={event => setSearch(event.target.value)}
                    />

                    <button
                        className="clear-filters-button"
                        onClick={() => setSearch("")}
                    >
                        Clear Search
                    </button>
                </div>

                {filteredStock.length === 0 ? (
                    <p>No stock records found.</p>
                ) : (
                    <div className="stock-table-wrapper">
                        <table className="products-table">
                            <thead>
                                <tr>
                                    <th>Product</th>
                                    <th>SKU</th>
                                    <th>Warehouse</th>
                                    <th>Available Stock</th>
                                    <th>Unit</th>
                                </tr>
                            </thead>

                            <tbody>
                                {filteredStock.map(item => (
                                    <tr key={`${item.product.id}-${item.warehouse.id}`}>
                                        <td>{item.product.name}</td>
                                        <td>{item.product.sku}</td>
                                        <td>{item.warehouse.name}</td>
                                        <td>{item.quantity}</td>
                                        <td>{item.product.unit || "units"}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            <div className="product-form-card stock-section">
                <h2>Stock Movement History</h2>

                <div className="product-filters">
                    <select
                        value={typeFilter}
                        onChange={event => setTypeFilter(event.target.value)}
                    >
                        <option value="all">All Movement Types</option>
                        <option value="purchase">Purchase</option>
                        <option value="sale">Sale</option>
                        <option value="return">Return</option>
                        <option value="adjustment">Adjustment</option>
                    </select>
                </div>

                {filteredMovements.length === 0 ? (
                    <p>No stock movement history found.</p>
                ) : (
                    <div className="stock-table-wrapper">
                        <table className="products-table">
                            <thead>
                                <tr>
                                    <th>Date</th>
                                    <th>Product</th>
                                    <th>Warehouse</th>
                                    <th>Type</th>
                                    <th>Quantity Change</th>
                                    <th>Notes</th>
                                </tr>
                            </thead>

                            <tbody>
                                {filteredMovements.map(movement => (
                                    <tr key={movement.id}>
                                        <td>
                                            {movement.created_at
                                                ? new Date(movement.created_at).toLocaleString()
                                                : "-"}
                                        </td>

                                        <td>{getProductName(movement.product_id)}</td>

                                        <td>{getWarehouseName(movement.warehouse_id)}</td>

                                        <td>{movement.type}</td>

                                        <td>
                                            {Number(movement.qty_change) > 0
                                                ? `+${movement.qty_change}`
                                                : movement.qty_change}
                                        </td>

                                        <td>{movement.notes || "-"}</td>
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

export default StockManagement;

