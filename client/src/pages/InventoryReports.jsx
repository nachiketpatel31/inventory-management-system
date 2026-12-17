
import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import "./../App.css";

function InventoryReports() {
  const [products, setProducts] = useState([]);
  const [stockData, setStockData] = useState([]);
  const [warehouses, setWarehouses] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const [productSearch, setProductSearch] = useState("");
  const [productStatus, setProductStatus] = useState("all");
  const [productSort, setProductSort] = useState("name");

  const [warehouseSearch, setWarehouseSearch] = useState("");
  const [warehouseSort, setWarehouseSort] = useState("name");

  const [lowStockSearch, setLowStockSearch] = useState("");
  const [outStockSearch, setOutStockSearch] = useState("");

  useEffect(() => {
    fetchInventoryData();
  }, []);

  // Fetch inventory data
  const fetchInventoryData = async () => {
    setRefreshing(true);
    setError("");

    try {
      const [productResult, stockResult, warehouseResult] =
        await Promise.all([
          supabase
            .from("products")
            .select("id, name, sku, unit, reorder_level")
            .eq("active", true)
            .order("name"),

          supabase
            .from("v_current_stock")
            .select("product_id, warehouse_id, current_stock"),

          supabase
            .from("warehouses")
            .select("id, name, location")
            .order("name")
        ]);

      if (productResult.error) throw productResult.error;
      if (stockResult.error) throw stockResult.error;
      if (warehouseResult.error) throw warehouseResult.error;

      setProducts(productResult.data || []);
      setStockData(stockResult.data || []);
      setWarehouses(warehouseResult.data || []);

    } catch (err) {
      console.error("Inventory report error:", err);
      setError(err.message || "Unable to load inventory reports.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Calculate product-wise stock
  const productReports = useMemo(() => {
    const stockMap = new Map();

    stockData.forEach((stock) => {
      const productId = String(stock.product_id);
      const quantity = Number(stock.current_stock || 0);

      stockMap.set(
        productId,
        (stockMap.get(productId) || 0) + quantity
      );
    });

    return products.map((product) => {
      const totalStock = stockMap.get(String(product.id)) || 0;
      const reorderLevel = Number(product.reorder_level || 0);

      let status = "In Stock";

      if (totalStock <= 0) {
        status = "Out of Stock";
      } else if (totalStock <= reorderLevel) {
        status = "Low Stock";
      }

      return {
        ...product,
        totalStock,
        reorderLevel,
        shortage: Math.max(0, reorderLevel - totalStock),
        status
      };
    });
  }, [products, stockData]);

  // Calculate warehouse-wise stock
  const warehouseReports = useMemo(() => {
    return warehouses.map((warehouse) => {
      const warehouseStock = stockData.filter(
        (stock) => String(stock.warehouse_id) === String(warehouse.id)
      );

      const totalQuantity = warehouseStock.reduce(
        (total, stock) =>
          total + Number(stock.current_stock || 0),
        0
      );

      const totalProducts = new Set(
        warehouseStock
          .filter((stock) => Number(stock.current_stock || 0) > 0)
          .map((stock) => String(stock.product_id))
      ).size;

      return {
        ...warehouse,
        totalQuantity,
        totalProducts
      };
    });
  }, [warehouses, stockData]);

  // Summary calculations
  const totalProducts = productReports.length;

  const totalStockQuantity = productReports.reduce(
    (total, product) => total + product.totalStock,
    0
  );

  const lowStockProducts = productReports.filter(
    (product) => product.status === "Low Stock"
  );

  const outOfStockProducts = productReports.filter(
    (product) => product.status === "Out of Stock"
  );

  const inStockProducts = productReports.filter(
    (product) => product.status === "In Stock"
  );

  // Product search, filter and sorting
  const filteredProducts = useMemo(() => {
    let result = [...productReports];
    const search = productSearch.trim().toLowerCase();

    if (search) {
      result = result.filter((product) =>
        `${product.name} ${product.sku || ""}`
          .toLowerCase()
          .includes(search)
      );
    }

    if (productStatus !== "all") {
      result = result.filter(
        (product) => product.status === productStatus
      );
    }

    result.sort((a, b) => {
      if (productSort === "quantity-low") {
        return a.totalStock - b.totalStock;
      }

      if (productSort === "quantity-high") {
        return b.totalStock - a.totalStock;
      }

      if (productSort === "name-desc") {
        return b.name.localeCompare(a.name);
      }

      return a.name.localeCompare(b.name);
    });

    return result;
  }, [productReports, productSearch, productStatus, productSort]);

  // Warehouse search and sorting
  const filteredWarehouses = useMemo(() => {
    let result = [...warehouseReports];
    const search = warehouseSearch.trim().toLowerCase();

    if (search) {
      result = result.filter((warehouse) =>
        `${warehouse.name} ${warehouse.location || ""}`
          .toLowerCase()
          .includes(search)
      );
    }

    result.sort((a, b) => {
      if (warehouseSort === "quantity-high") {
        return b.totalQuantity - a.totalQuantity;
      }

      if (warehouseSort === "quantity-low") {
        return a.totalQuantity - b.totalQuantity;
      }

      return a.name.localeCompare(b.name);
    });

    return result;
  }, [warehouseReports, warehouseSearch, warehouseSort]);

  // Low-stock search
  const filteredLowStock = useMemo(() => {
    const search = lowStockSearch.trim().toLowerCase();

    return lowStockProducts.filter((product) =>
      `${product.name} ${product.sku || ""}`
        .toLowerCase()
        .includes(search)
    );
  }, [lowStockProducts, lowStockSearch]);

  // Out-of-stock search
  const filteredOutStock = useMemo(() => {
    const search = outStockSearch.trim().toLowerCase();

    return outOfStockProducts.filter((product) =>
      `${product.name} ${product.sku || ""}`
        .toLowerCase()
        .includes(search)
    );
  }, [outOfStockProducts, outStockSearch]);

  // CSV export
  const exportCSV = (filename, headers, rows) => {
    const escapeCSV = (value) => {
      const text = String(value ?? "");
      return `"${text.replace(/"/g, '""')}"`;
    };

    const csvContent = [
      headers.map(escapeCSV).join(","),
      ...rows.map((row) => row.map(escapeCSV).join(","))
    ].join("\r\n");

    const blob = new Blob(["\uFEFF" + csvContent], {
      type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);
  };

  // Stock status badge
  const statusStyle = (status) => {
    const colors = {
      "In Stock": { background: "#dcfce7", color: "#166534" },
      "Low Stock": { background: "#fef3c7", color: "#92400e" },
      "Out of Stock": { background: "#fee2e2", color: "#991b1b" }
    };

    return {
      display: "inline-block",
      padding: "5px 9px",
      borderRadius: "20px",
      fontSize: "12px",
      fontWeight: "600",
      ...colors[status]
    };
  };

  const formatQuantity = (quantity) =>
    Number(quantity || 0).toLocaleString("en-IN", {
      maximumFractionDigits: 2
    });

  if (loading) {
    return (
      <div className="page-container">
        <h2>Loading inventory reports...</h2>
      </div>
    );
  }

  return (
    <div className="page-container inventory-reports">

      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1>Inventory Reports</h1>
          <p>
            Monitor stock levels, warehouse inventory and product availability.
          </p>
        </div>

        <button
          type="button"
          className="report-refresh-button"
          onClick={fetchInventoryData}
          disabled={refreshing}
        >
          {refreshing ? "Refreshing..." : "↻ Refresh Reports"}
        </button>
      </div>

      {error && (
        <div className="error-message">
          {error}
          <button
            type="button"
            className="report-refresh-button"
            onClick={fetchInventoryData}
          >
            Try Again
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="stock-summary-grid">
        <div className="stock-summary-card">
          <h3>Total Active Products</h3>
          <h2>{totalProducts}</h2>
        </div>

        <div className="stock-summary-card">
          <h3>Total Stock Quantity</h3>
          <h2>{formatQuantity(totalStockQuantity)}</h2>
        </div>

        <div className="stock-summary-card">
          <h3>Low Stock Products</h3>
          <h2>{lowStockProducts.length}</h2>
        </div>

        <div className="stock-summary-card">
          <h3>Out of Stock Products</h3>
          <h2>{outOfStockProducts.length}</h2>
        </div>
      </div>

      {/* Product-wise Stock Report */}
      <div className="stock-section">
        <h2>Product-wise Stock Report</h2>

        <div className="report-controls">
          <input
            className="report-search"
            type="text"
            placeholder="Search product name or SKU..."
            value={productSearch}
            onChange={(e) => setProductSearch(e.target.value)}
          />

          <select
            className="report-select"
            value={productStatus}
            onChange={(e) => setProductStatus(e.target.value)}
          >
            <option value="all">All Stock Status</option>
            <option value="In Stock">In Stock</option>
            <option value="Low Stock">Low Stock</option>
            <option value="Out of Stock">Out of Stock</option>
          </select>

          <select
            className="report-select"
            value={productSort}
            onChange={(e) => setProductSort(e.target.value)}
          >
            <option value="name">Sort: Name A-Z</option>
            <option value="name-desc">Sort: Name Z-A</option>
            <option value="quantity-low">Stock: Low to High</option>
            <option value="quantity-high">Stock: High to Low</option>
          </select>

          <button
            type="button"
            className="report-export-button"
            onClick={() =>
              exportCSV(
                "product-wise-stock-report.csv",
                ["Product Name", "SKU", "Total Stock", "Reorder Level", "Unit", "Status"],
                filteredProducts.map((product) => [
                  product.name,
                  product.sku,
                  product.totalStock,
                  product.reorderLevel,
                  product.unit,
                  product.status
                ])
              )
            }
          >
            <span>↓</span> Export CSV
          </button>
        </div>

        <div className="stock-table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Product Name</th>
                <th>SKU</th>
                <th>Total Stock</th>
                <th>Reorder Level</th>
                <th>Unit</th>
                <th>Status</th>
              </tr>
            </thead>

            <tbody>
              {filteredProducts.map((product) => (
                <tr key={product.id}>
                  <td>{product.name}</td>
                  <td>{product.sku || "-"}</td>
                  <td>{formatQuantity(product.totalStock)}</td>
                  <td>{formatQuantity(product.reorderLevel)}</td>
                  <td>{product.unit || "-"}</td>
                  <td>
                    <span style={statusStyle(product.status)}>
                      {product.status}
                    </span>
                  </td>
                </tr>
              ))}

              {filteredProducts.length === 0 && (
                <tr>
                  <td colSpan="6">
                    No products match your search or filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <p className="report-result-count">
          Showing {filteredProducts.length} of {productReports.length} products.
        </p>
      </div>

      {/* Warehouse-wise Stock Report */}
      <div className="stock-section">
        <h2>Warehouse-wise Stock Report</h2>

        <div className="report-controls">
          <input
            className="report-search"
            type="text"
            placeholder="Search warehouse or location..."
            value={warehouseSearch}
            onChange={(e) => setWarehouseSearch(e.target.value)}
          />

          <select
            className="report-select"
            value={warehouseSort}
            onChange={(e) => setWarehouseSort(e.target.value)}
          >
            <option value="name">Sort: Name A-Z</option>
            <option value="quantity-high">Stock: High to Low</option>
            <option value="quantity-low">Stock: Low to High</option>
          </select>

          <button
            type="button"
            className="report-export-button"
            onClick={() =>
              exportCSV(
                "warehouse-wise-stock-report.csv",
                ["Warehouse Name", "Location", "Total Products", "Total Stock Quantity"],
                filteredWarehouses.map((warehouse) => [
                  warehouse.name,
                  warehouse.location,
                  warehouse.totalProducts,
                  warehouse.totalQuantity
                ])
              )
            }
          >
            <span>↓</span> Export CSV
          </button>
        </div>

        <div className="stock-table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Warehouse Name</th>
                <th>Location</th>
                <th>Total Products</th>
                <th>Total Stock Quantity</th>
              </tr>
            </thead>

            <tbody>
              {filteredWarehouses.map((warehouse) => (
                <tr key={warehouse.id}>
                  <td>{warehouse.name}</td>
                  <td>{warehouse.location || "-"}</td>
                  <td>{warehouse.totalProducts}</td>
                  <td>{formatQuantity(warehouse.totalQuantity)}</td>
                </tr>
              ))}

              {filteredWarehouses.length === 0 && (
                <tr>
                  <td colSpan="4">No matching warehouses found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Low Stock Report */}
      <div className="stock-section">
        <h2>Low Stock Products</h2>

        <p className="report-description">
          Products with positive stock that has reached or fallen below their reorder level.
        </p>

        <div className="report-controls">
          <input
            className="report-search"
            type="text"
            placeholder="Search low stock products..."
            value={lowStockSearch}
            onChange={(e) => setLowStockSearch(e.target.value)}
          />

          <button
            type="button"
            className="report-export-button"
            onClick={() =>
              exportCSV(
                "low-stock-report.csv",
                ["Product Name", "SKU", "Current Stock", "Reorder Level", "Shortage", "Unit"],
                filteredLowStock.map((product) => [
                  product.name,
                  product.sku,
                  product.totalStock,
                  product.reorderLevel,
                  product.shortage,
                  product.unit
                ])
              )
            }
          >
            <span>↓</span> Export CSV
          </button>
        </div>

        <div className="stock-table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Product Name</th>
                <th>SKU</th>
                <th>Current Stock</th>
                <th>Reorder Level</th>
                <th>Shortage</th>
                <th>Unit</th>
              </tr>
            </thead>

            <tbody>
              {filteredLowStock.map((product) => (
                <tr key={product.id}>
                  <td>{product.name}</td>
                  <td>{product.sku || "-"}</td>
                  <td>{formatQuantity(product.totalStock)}</td>
                  <td>{formatQuantity(product.reorderLevel)}</td>
                  <td>{formatQuantity(product.shortage)}</td>
                  <td>{product.unit || "-"}</td>
                </tr>
              ))}

              {filteredLowStock.length === 0 && (
                <tr>
                  <td colSpan="6">
                    {lowStockProducts.length === 0
                      ? "No low-stock products found."
                      : "No matching products found."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Out of Stock Report */}
      <div className="stock-section">
        <h2>Out of Stock Products</h2>

        <p className="report-description">
          Products that currently have zero or negative calculated stock.
        </p>

        <div className="report-controls">
          <input
            className="report-search"
            type="text"
            placeholder="Search out-of-stock products..."
            value={outStockSearch}
            onChange={(e) => setOutStockSearch(e.target.value)}
          />

          <button
            type="button"
            className="report-export-button"
            onClick={() =>
              exportCSV(
                "out-of-stock-report.csv",
                ["Product Name", "SKU", "Current Stock", "Reorder Level", "Unit"],
                filteredOutStock.map((product) => [
                  product.name,
                  product.sku,
                  product.totalStock,
                  product.reorderLevel,
                  product.unit
                ])
              )
            }
          >
            <span>↓</span> Export CSV
          </button>
        </div>

        <div className="stock-table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Product Name</th>
                <th>SKU</th>
                <th>Current Stock</th>
                <th>Reorder Level</th>
                <th>Unit</th>
                <th>Status</th>
              </tr>
            </thead>

            <tbody>
              {filteredOutStock.map((product) => (
                <tr key={product.id}>
                  <td>{product.name}</td>
                  <td>{product.sku || "-"}</td>
                  <td>{formatQuantity(product.totalStock)}</td>
                  <td>{formatQuantity(product.reorderLevel)}</td>
                  <td>{product.unit || "-"}</td>
                  <td>
                    <span style={statusStyle("Out of Stock")}>
                      Out of Stock
                    </span>
                  </td>
                </tr>
              ))}

              {filteredOutStock.length === 0 && (
                <tr>
                  <td colSpan="6">
                    {outOfStockProducts.length === 0
                      ? "No out-of-stock products found."
                      : "No matching products found."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inventory Overview */}
      <div className="stock-section">
        <h2>Inventory Overview</h2>

        <div className="inventory-overview">
          <div>
            <strong>In Stock:</strong> {inStockProducts.length}
          </div>

          <div>
            <strong>Low Stock:</strong> {lowStockProducts.length}
          </div>

          <div>
            <strong>Out of Stock:</strong> {outOfStockProducts.length}
          </div>

          <div>
            <strong>Total Warehouses:</strong> {warehouses.length}
          </div>
        </div>
      </div>

    </div>
  );
}

export default InventoryReports;
