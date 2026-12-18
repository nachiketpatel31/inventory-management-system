

import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import "./../App.css";

function Dashboard() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [stockData, setStockData] = useState([]);
  const [recentMovements, setRecentMovements] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchDashboardData();
  }, []);

  // Fetch dashboard data from Supabase
  const fetchDashboardData = async () => {
    setRefreshing(true);
    setError("");

    try {
      const [
        productResult,
        categoryResult,
        warehouseResult,
        stockResult,
        movementResult
      ] = await Promise.all([
        supabase
          .from("products")
          .select("id, name, sku, reorder_level")
          .eq("active", true)
          .order("name"),

        supabase
          .from("categories")
          .select("id"),

        supabase
          .from("warehouses")
          .select("id, name, location")
          .order("name"),

        supabase
          .from("v_current_stock")
          .select("product_id, warehouse_id, current_stock"),

        supabase
          .from("stock_movements")
          .select("id, product_id, warehouse_id, qty_change, type, notes, created_at")
          .order("created_at", { ascending: false })
          .limit(8)
      ]);

      if (productResult.error) throw productResult.error;
      if (categoryResult.error) throw categoryResult.error;
      if (warehouseResult.error) throw warehouseResult.error;
      if (stockResult.error) throw stockResult.error;
      if (movementResult.error) throw movementResult.error;

      setProducts(productResult.data || []);
      setCategories(categoryResult.data || []);
      setWarehouses(warehouseResult.data || []);
      setStockData(stockResult.data || []);
      setRecentMovements(movementResult.data || []);

    } catch (err) {
      console.error("Dashboard loading error:", err);
      setError(err.message || "Unable to load dashboard data.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Calculate product-wise current stock
  const productReports = products.map((product) => {
    const totalStock = stockData
      .filter(
        (stock) =>
          String(stock.product_id) === String(product.id)
      )
      .reduce(
        (total, stock) =>
          total + Number(stock.current_stock || 0),
        0
      );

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
      status
    };
  });

  // Dashboard summary calculations
  const totalStockQuantity = stockData.reduce(
    (total, stock) =>
      total + Number(stock.current_stock || 0),
    0
  );

  const inStockProducts = productReports.filter(
    (product) => product.status === "In Stock"
  );

  const lowStockProducts = productReports.filter(
    (product) => product.status === "Low Stock"
  );

  const outOfStockProducts = productReports.filter(
    (product) => product.status === "Out of Stock"
  );

  // Calculate warehouse-wise stock
  const warehouseReports = warehouses.map((warehouse) => {
    const warehouseStock = stockData.filter(
      (stock) =>
        String(stock.warehouse_id) === String(warehouse.id)
    );

    const totalQuantity = warehouseStock.reduce(
      (total, stock) =>
        total + Number(stock.current_stock || 0),
      0
    );

    const totalProducts = new Set(
      warehouseStock
        .filter(
          (stock) => Number(stock.current_stock || 0) > 0
        )
        .map((stock) => String(stock.product_id))
    ).size;

    return {
      ...warehouse,
      totalQuantity,
      totalProducts
    };
  });

  // Find product and warehouse names for recent movements
  const getProductName = (productId) => {
    const product = products.find(
      (item) => String(item.id) === String(productId)
    );

    return product?.name || `Product #${productId}`;
  };

  const getWarehouseName = (warehouseId) => {
    const warehouse = warehouses.find(
      (item) => String(item.id) === String(warehouseId)
    );

    return warehouse?.name || `Warehouse #${warehouseId}`;
  };

  // Format quantity
  const formatQuantity = (quantity) =>
    Number(quantity || 0).toLocaleString("en-IN", {
      maximumFractionDigits: 2
    });

  // Format date and time
  const formatDate = (date) => {
    if (!date) return "-";

    return new Date(date).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  };

  // Movement type label
  const formatMovementType = (type) => {
    if (!type) return "-";

    return type.charAt(0).toUpperCase() + type.slice(1);
  };

  if (loading) {
    return (
      <div className="page-container">
        <h2>Loading dashboard...</h2>
      </div>
    );
  }

  return (
    <div className="page-container dashboard-page-content">

      {/* Dashboard Header */}
      <div className="dashboard-header">
        <div>
          <h1>Dashboard</h1>
          <p>Welcome to your StockPilot Inventory Management System.</p>
        </div>

        <button
          type="button"
          className="dashboard-refresh-button"
          onClick={fetchDashboardData}
          disabled={refreshing}
        >
          {refreshing ? "Refreshing..." : "↻ Refresh Dashboard"}
        </button>
      </div>

      {/* Error Message */}
      {error && (
        <div className="dashboard-error">
          <span>{error}</span>

          <button
            type="button"
            onClick={fetchDashboardData}
            disabled={refreshing}
          >
            Try Again
          </button>
        </div>
      )}

      {/* Main Summary Cards */}
      <div className="dashboard-stats">

        <div className="stat-card">
          <div className="dashboard-stat-icon">📦</div>
          <h3>Total Active Products</h3>
          <p>{products.length}</p>
        </div>

        <div className="stat-card">
          <div className="dashboard-stat-icon">📁</div>
          <h3>Total Categories</h3>
          <p>{categories.length}</p>
        </div>

        <div className="stat-card">
          <div className="dashboard-stat-icon">🏭</div>
          <h3>Total Warehouses</h3>
          <p>{warehouses.length}</p>
        </div>

        <div className="stat-card">
          <div className="dashboard-stat-icon">📊</div>
          <h3>Total Stock Quantity</h3>
          <p>{formatQuantity(totalStockQuantity)}</p>
        </div>

      </div>

      {/* Stock Status Overview */}
      <div className="dashboard-section">
        <div className="dashboard-section-header">
          <h2>Stock Status Overview</h2>
          <span>Current inventory status</span>
        </div>

        <div className="dashboard-stock-grid">

          <div className="dashboard-stock-card in-stock-card">
            <span className="dashboard-stock-label">In Stock</span>
            <strong>{inStockProducts.length}</strong>
            <small>Products available</small>
          </div>

          <div className="dashboard-stock-card low-stock-card">
            <span className="dashboard-stock-label">Low Stock</span>
            <strong>{lowStockProducts.length}</strong>
            <small>Need restocking</small>
          </div>

          <div className="dashboard-stock-card out-stock-card">
            <span className="dashboard-stock-label">Out of Stock</span>
            <strong>{outOfStockProducts.length}</strong>
            <small>Currently unavailable</small>
          </div>

        </div>
      </div>

      {/* Low Stock Alerts */}
      <div className="dashboard-section">
        <div className="dashboard-section-header">
          <h2>Low Stock Alerts</h2>
          <span>{lowStockProducts.length} products need attention</span>
        </div>

        <div className="dashboard-table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Product Name</th>
                <th>SKU</th>
                <th>Current Stock</th>
                <th>Reorder Level</th>
                <th>Shortage</th>
              </tr>
            </thead>

            <tbody>
              {lowStockProducts.map((product) => (
                <tr key={product.id}>
                  <td>{product.name}</td>
                  <td>{product.sku || "-"}</td>
                  <td>{formatQuantity(product.totalStock)}</td>
                  <td>{formatQuantity(product.reorderLevel)}</td>
                  <td>
                    {formatQuantity(
                      Math.max(
                        0,
                        product.reorderLevel - product.totalStock
                      )
                    )}
                  </td>
                </tr>
              ))}

              {lowStockProducts.length === 0 && (
                <tr>
                  <td colSpan="5" className="dashboard-empty">
                    No low-stock products found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Warehouse Overview */}
      <div className="dashboard-section">
        <div className="dashboard-section-header">
          <h2>Warehouse Overview</h2>
          <span>Current stock across warehouses</span>
        </div>

        <div className="dashboard-table-wrapper">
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
              {warehouseReports.map((warehouse) => (
                <tr key={warehouse.id}>
                  <td>{warehouse.name}</td>
                  <td>{warehouse.location || "-"}</td>
                  <td>{warehouse.totalProducts}</td>
                  <td>{formatQuantity(warehouse.totalQuantity)}</td>
                </tr>
              ))}

              {warehouseReports.length === 0 && (
                <tr>
                  <td colSpan="4" className="dashboard-empty">
                    No warehouses found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Stock Movements */}
      <div className="dashboard-section">
        <div className="dashboard-section-header">
          <h2>Recent Stock Movements</h2>
          <span>Latest 8 inventory transactions</span>
        </div>

        <div className="dashboard-table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Date & Time</th>
                <th>Product</th>
                <th>Warehouse</th>
                <th>Movement Type</th>
                <th>Quantity Change</th>
                <th>Notes</th>
              </tr>
            </thead>

            <tbody>
              {recentMovements.map((movement) => (
                <tr key={movement.id}>
                  <td>{formatDate(movement.created_at)}</td>
                  <td>{getProductName(movement.product_id)}</td>
                  <td>{getWarehouseName(movement.warehouse_id)}</td>
                  <td>
                    <span className={`dashboard-movement-badge ${movement.type || ""}`}>
                      {formatMovementType(movement.type)}
                    </span>
                  </td>
                  <td className={
                    Number(movement.qty_change) > 0
                      ? "dashboard-quantity-positive"
                      : "dashboard-quantity-negative"
                  }>
                    {Number(movement.qty_change) > 0 ? "+" : ""}
                    {formatQuantity(movement.qty_change)}
                  </td>
                  <td>{movement.notes || "-"}</td>
                </tr>
              ))}

              {recentMovements.length === 0 && (
                <tr>
                  <td colSpan="6" className="dashboard-empty">
                    No stock movements recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}

export default Dashboard;

