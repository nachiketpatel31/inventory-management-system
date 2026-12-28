

import { useState, useEffect } from "react";
import {
  Link,
  Routes,
  Route,
  Navigate,
  useNavigate,
} from "react-router-dom";

import Dashboard from "./pages/Dashboard";
import Products from "./pages/Products";
import Categories from "./pages/Categories";
import Warehouses from "./pages/Warehouses";
import StockManagement from "./pages/StockManagement";
import InventoryReports from "./pages/InventoryReports";
import AuditLog from "./pages/AuditLog";
import Suppliers from "./pages/Suppliers";
import PurchaseOrders from "./pages/PurchaseOrders";
import PurchaseOrderDetails from "./pages/PurchaseOrderDetails";
import GoodsReceiving from "./pages/GoodsReceiving";
import RestockingAlerts from "./pages/RestockingAlerts";
import SupplierReports from "./pages/SupplierReports";
import Customers from "./pages/Customers";
import SalesOrders from "./pages/SalesOrders";
import SalesOrderDetails from "./pages/SalesOrderDetails";
import Payments from "./pages/Payments";
import Invoices from "./pages/Invoices";
import SalesReports from "./pages/SalesReports";

import { getPermissions } from "./utils/permissions";
import { isSupabaseConfigured, supabase } from "./lib/supabase";
import "./App.css";

function App() {
  const navigate = useNavigate();

  const [mode, setMode] = useState("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("");

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  function showNotification(text, type = "success") {
    setMessage(text);
    setMessageType(type);
  }

  // Restore existing login session
  useEffect(() => {
    async function restoreSession() {
      if (!isSupabaseConfigured || !supabase) {
        setCheckingSession(false);
        return;
      }

      const { data, error } = await supabase.auth.getSession();

      if (error || !data.session) {
        setCheckingSession(false);
        return;
      }

      const { data: userProfile, error: profileError } =
        await supabase
          .from("profiles")
          .select("full_name, role, active")
          .eq("id", data.session.user.id)
          .single();

      if (
        profileError ||
        !userProfile ||
        !userProfile.active
      ) {
        await supabase.auth.signOut();
        setCheckingSession(false);
        return;
      }

      setProfile(userProfile);
      setCheckingSession(false);
    }

    restoreSession();
  }, []);

  // Login function
  async function handleLogin(e) {
    e.preventDefault();

    if (!isSupabaseConfigured || !supabase) {
      showNotification(
        "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in client/.env and restart the dev server.",
        "error"
      );
      return;
    }

    setLoading(true);
    showNotification("Signing you in...", "info");

    const { data, error } =
      await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

    if (error) {
      showNotification(error.message, "error");
      setLoading(false);
      return;
    }

    const { data: userProfile, error: profileError } =
      await supabase
        .from("profiles")
        .select("full_name, role, active")
        .eq("id", data.user.id)
        .single();

    if (profileError || !userProfile) {
      await supabase.auth.signOut();

      showNotification(
        "Login successful, but profile could not be loaded: " +
          (profileError?.message || "Profile not found."),
        "error"
      );

      setLoading(false);
      return;
    }

    if (!userProfile.active) {
      await supabase.auth.signOut();

      showNotification(
        "Your account is inactive. Contact the administrator.",
        "error"
      );

      setLoading(false);
      return;
    }

    setProfile(userProfile);
    showNotification("Welcome back!", "success");
    setLoading(false);

    navigate("/dashboard");
  }

  // Registration function
  async function handleRegister(e) {
    e.preventDefault();

    if (!isSupabaseConfigured || !supabase) {
      showNotification(
        "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in client/.env and restart the dev server.",
        "error"
      );
      return;
    }

    setLoading(true);
    showNotification("Creating your account...", "info");

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          full_name: fullName.trim(),
        },
      },
    });

    if (error) {
      showNotification(error.message, "error");
      setLoading(false);
      return;
    }

    if (data.session) {
      await supabase.auth.signOut();
    }

    setFullName("");
    setPassword("");
    setMode("login");

    showNotification(
      "Registration successful! Your account has been created. You can log in now.",
      "success"
    );

    setLoading(false);
  }

  // Logout function
  async function handleLogout() {
    setLoading(true);

    const { error } = await supabase.auth.signOut();

    if (error) {
      showNotification(error.message, "error");
      setLoading(false);
      return;
    }

    setProfile(null);
    setPassword("");
    setMessage("");

    setLoading(false);
    navigate("/");
  }

  // Switch between login and registration
  function switchMode(nextMode) {
    setMode(nextMode);
    setMessage("");
    setPassword("");
    setShowPassword(false);
  }

  // Session loading screen
  if (checkingSession) {
    return (
      <div className="dashboard-page">
        <h2>Checking your session...</h2>
      </div>
    );
  }

  // Authenticated user layout
  if (profile) {
    const permissions = getPermissions(profile.role);

    return (
      <div className="app-shell">
        <aside className="app-sidebar">

          <div className="sidebar-brand">
            <div className="brand-icon">IM</div>
            <span>StockPilot</span>
          </div>

          <div className="sidebar-section">
            <p className="sidebar-label">WORKSPACE</p>

            <nav className="sidebar-nav">

              <Link to="/dashboard">
                <span>▦</span>
                Dashboard
              </Link>

              <Link to="/products">
                <span>▣</span>
                Products
              </Link>

              <Link to="/categories">
                <span>▤</span>
                Categories
              </Link>

              <Link to="/warehouses">
                <span>🏭</span>
                Warehouses
              </Link>

              <Link to="/stock">
                <span>▥</span>
                Stock Management
              </Link>

              <Link to="/inventory-reports">
                <span>📊</span>
                Inventory Reports
              </Link>

              {permissions.canViewAuditLog && (
                <Link to="/audit-logs">
                  <span>📋</span>
                  Audit Log
                </Link>
              )}

            </nav>

            <p className="sidebar-label" style={{ marginTop: "24px" }}>
              PURCHASING
            </p>

            <nav className="sidebar-nav">
              {permissions.canViewSuppliers && (
                <Link to="/suppliers">
                  <span>🏢</span>
                  Suppliers
                </Link>
              )}

              {permissions.canViewPurchaseOrders && (
                <Link to="/purchase-orders">
                  <span>🧾</span>
                  Purchase Orders
                </Link>
              )}

              {permissions.canViewGoodsReceiving && (
                <Link to="/goods-receiving">
                  <span>📦</span>
                  Goods Receiving
                </Link>
              )}

              {permissions.canViewRestockingAlerts && (
                <Link to="/restocking-alerts">
                  <span>🔔</span>
                  Restocking Alerts
                </Link>
              )}

              {permissions.canViewSupplierReports && (
                <Link to="/supplier-reports">
                  <span>📈</span>
                  Supplier Reports
                </Link>
              )}
            </nav>

            <p className="sidebar-label" style={{ marginTop: "24px" }}>
              SALES
            </p>

            <nav className="sidebar-nav">
              {permissions.canViewCustomers && (
                <Link to="/customers">
                  <span>👥</span>
                  Customer Management
                </Link>
              )}

              {permissions.canViewSalesOrders && (
                <Link to="/sales-orders">
                  <span>🛒</span>
                  Sales Orders
                </Link>
              )}

              {permissions.canViewPayments && (
                <Link to="/payments">
                  <span>💳</span>
                  Payment Management
                </Link>
              )}

              {permissions.canViewInvoices && (
                <Link to="/invoices">
                  <span>🧾</span>
                  Invoice Management
                </Link>
              )}

              {permissions.canViewSalesReports && (
                <Link to="/sales-reports">
                  <span>📉</span>
                  Sales Reports
                </Link>
              )}
            </nav>
          </div>

          <div className="sidebar-bottom">

            <div className="sidebar-user">
              <div className="user-avatar">
                {(profile.full_name || "U")
                  .charAt(0)
                  .toUpperCase()}
              </div>

              <div>
                <strong>
                  {profile.full_name || "User"}
                </strong>

                <span>
                  {profile.role}
                </span>
              </div>
            </div>

            <button
              className="logout-button"
              onClick={handleLogout}
              disabled={loading}
            >
              {loading ? "Please wait..." : "Logout"}
            </button>

          </div>
        </aside>

        <main className="app-main">

          <header className="topbar">
            <div>
              <span className="topbar-label">
                INVENTORY WORKSPACE
              </span>

              <h2>StockPilot</h2>
            </div>

            <div className="topbar-user">
              <span className="user-status"></span>
              {profile.full_name || "User"}
            </div>
          </header>

          {message && (
            <div className={`notification ${messageType}`}>
              {message}
            </div>
          )}

          <div className="content-area">

            <Routes>

              <Route
                path="/dashboard"
                element={<Dashboard />}
              />

              <Route
                path="/products"
                element={
                  <Products permissions={permissions} />
                }
              />

              <Route
                path="/categories"
                element={
                  <Categories permissions={permissions} />
                }
              />

              <Route
                path="/warehouses"
                element={
                  <Warehouses permissions={permissions} />
                }
              />

              <Route
                path="/stock"
                element={
                  <StockManagement permissions={permissions} />
                }
              />

              <Route
                path="/inventory-reports"
                element={
                  <InventoryReports permissions={permissions} />
                }
              />

              <Route
                path="/audit-logs"
                element={
                  permissions.canViewAuditLog ? (
                    <AuditLog />
                  ) : (
                    <Navigate to="/dashboard" replace />
                  )
                }
              />

              <Route
                path="/suppliers"
                element={
                  permissions.canViewSuppliers ? (
                    <Suppliers permissions={permissions} />
                  ) : (
                    <Navigate to="/dashboard" replace />
                  )
                }
              />

              <Route
                path="/purchase-orders"
                element={
                  permissions.canViewPurchaseOrders ? (
                    <PurchaseOrders permissions={permissions} />
                  ) : (
                    <Navigate to="/dashboard" replace />
                  )
                }
              />

              <Route
                path="/purchase-orders/:id"
                element={
                  permissions.canViewPurchaseOrders ? (
                    <PurchaseOrderDetails permissions={permissions} />
                  ) : (
                    <Navigate to="/dashboard" replace />
                  )
                }
              />

              <Route
                path="/goods-receiving"
                element={
                  permissions.canViewGoodsReceiving ? (
                    <GoodsReceiving permissions={permissions} />
                  ) : (
                    <Navigate to="/dashboard" replace />
                  )
                }
              />

              <Route
                path="/restocking-alerts"
                element={
                  permissions.canViewRestockingAlerts ? (
                    <RestockingAlerts permissions={permissions} />
                  ) : (
                    <Navigate to="/dashboard" replace />
                  )
                }
              />

              <Route
                path="/supplier-reports"
                element={
                  permissions.canViewSupplierReports ? (
                    <SupplierReports permissions={permissions} />
                  ) : (
                    <Navigate to="/dashboard" replace />
                  )
                }
              />

              <Route
                path="/customers"
                element={
                  permissions.canViewCustomers ? (
                    <Customers permissions={permissions} />
                  ) : (
                    <Navigate to="/dashboard" replace />
                  )
                }
              />

              <Route
                path="/sales-orders"
                element={
                  permissions.canViewSalesOrders ? (
                    <SalesOrders permissions={permissions} />
                  ) : (
                    <Navigate to="/dashboard" replace />
                  )
                }
              />

              <Route
                path="/sales-orders/:id"
                element={
                  permissions.canViewSalesOrders ? (
                    <SalesOrderDetails permissions={permissions} />
                  ) : (
                    <Navigate to="/dashboard" replace />
                  )
                }
              />

              <Route
                path="/payments"
                element={
                  permissions.canViewPayments ? (
                    <Payments permissions={permissions} />
                  ) : (
                    <Navigate to="/dashboard" replace />
                  )
                }
              />

              <Route
                path="/invoices"
                element={
                  permissions.canViewInvoices ? (
                    <Invoices permissions={permissions} />
                  ) : (
                    <Navigate to="/dashboard" replace />
                  )
                }
              />

              <Route
                path="/sales-reports"
                element={
                  permissions.canViewSalesReports ? (
                    <SalesReports permissions={permissions} />
                  ) : (
                    <Navigate to="/dashboard" replace />
                  )
                }
              />

              <Route
                path="*"
                element={
                  <Navigate to="/dashboard" replace />
                }
              />

            </Routes>

          </div>
        </main>
      </div>
    );
  }

  // Login and registration screen
  return (
    <main className="auth-page">
      <section className="auth-layout">

        <aside className="auth-sidebar">

          <div className="sidebar-brand">
            <div className="brand-icon">IM</div>
            <span>StockPilot</span>
          </div>

          <div className="sidebar-content">

            <p className="eyebrow">
              SMART INVENTORY MANAGEMENT
            </p>

            <h1>
              Manage your inventory with confidence.
            </h1>

            <p>
              Keep products organized, monitor stock movements,
              and manage your business from one place.
            </p>

            <div className="feature-list">

              <div className="feature-item">
                <span className="feature-check">✓</span>
                <span>Centralized product management</span>
              </div>

              <div className="feature-item">
                <span className="feature-check">✓</span>
                <span>Real-time stock tracking</span>
              </div>

              <div className="feature-item">
                <span className="feature-check">✓</span>
                <span>Role-based user access</span>
              </div>

            </div>
          </div>

          <div className="sidebar-footer">
            © 2026 StockPilot. All rights reserved.
          </div>

        </aside>

        <section className="auth-main">
          <div className="auth-card">

            <div className="mobile-brand">
              <div className="brand-icon">IM</div>
              <span>StockPilot</span>
            </div>

            <div className="form-heading">

              <p className="eyebrow">
                {mode === "login"
                  ? "WELCOME BACK"
                  : "GET STARTED"}
              </p>

              <h2>
                {mode === "login"
                  ? "Sign in to your account"
                  : "Create your account"}
              </h2>

              <p>
                {mode === "login"
                  ? "Enter your details to access your workspace."
                  : "Fill in your details to join the workspace."}
              </p>

            </div>

            {!isSupabaseConfigured && (
              <div className="notification error" role="alert" style={{ marginBottom: "18px" }}>
                <strong>Supabase not configured:</strong> Create{" "}
                <code>client/.env</code> with{" "}
                <code>VITE_SUPABASE_URL</code> and{" "}
                <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> (see{" "}
                <code>client/.env.example</code>) and restart Vite.
              </div>
            )}

            <div className="auth-tabs">

              <button
                type="button"
                className={mode === "login" ? "active" : ""}
                onClick={() => switchMode("login")}
              >
                Sign In
              </button>

              <button
                type="button"
                className={mode === "register" ? "active" : ""}
                onClick={() => switchMode("register")}
              >
                Register
              </button>

            </div>

            <form
              onSubmit={
                mode === "login"
                  ? handleLogin
                  : handleRegister
              }
            >

              {mode === "register" && (
                <div className="form-group">
                  <label htmlFor="fullName">
                    Full Name
                  </label>

                  <input
                    id="fullName"
                    type="text"
                    placeholder="Enter your full name"
                    value={fullName}
                    onChange={(e) =>
                      setFullName(e.target.value)
                    }
                    required
                    autoComplete="name"
                  />
                </div>
              )}

              <div className="form-group">
                <label htmlFor="email">
                  Email Address
                </label>

                <input
                  id="email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) =>
                    setEmail(e.target.value)
                  }
                  required
                  autoComplete="email"
                />
              </div>

              <div className="form-group">
                <label htmlFor="password">
                  Password
                </label>

                <div className="password-wrapper">

                  <input
                    id="password"
                    type={
                      showPassword ? "text" : "password"
                    }
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) =>
                      setPassword(e.target.value)
                    }
                    required
                    minLength={6}
                    autoComplete={
                      mode === "login"
                        ? "current-password"
                        : "new-password"
                    }
                  />

                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() =>
                      setShowPassword(!showPassword)
                    }
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>

                </div>

                {mode === "register" && (
                  <small className="input-hint">
                    Password must contain at least 6 characters.
                  </small>
                )}

              </div>

              <button
                type="submit"
                className="primary-button"
                disabled={loading}
              >
                {loading
                  ? "Please wait..."
                  : mode === "login"
                    ? "Sign In"
                    : "Create Account"}

                {!loading && <span>→</span>}
              </button>

            </form>

            {message && (
              <div
                className={`notification ${messageType}`}
                role="status"
              >
                {message}
              </div>
            )}

            <p className="form-bottom">
              {mode === "login"
                ? "Don't have an account? "
                : "Already have an account? "}

              <button
                type="button"
                onClick={() =>
                  switchMode(
                    mode === "login"
                      ? "register"
                      : "login"
                  )
                }
              >
                {mode === "login"
                  ? "Create one"
                  : "Sign in"}
              </button>
            </p>

            <div className="security-note">
              <span>🔒</span>
              Secure access with role-based permissions
            </div>

          </div>
        </section>

      </section>
    </main>
  );
}

export default App;
