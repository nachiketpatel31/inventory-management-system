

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
import { supabase } from "./lib/supabase";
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
      const { data, error } = await supabase.auth.getSession();

      if (error || !data.session) {
        setCheckingSession(false);
        return;
      }

      const { data: userProfile, error: profileError } = await supabase
        .from("profiles")
        .select("full_name, role, active")
        .eq("id", data.session.user.id)
        .single();

      if (profileError || !userProfile || !userProfile.active) {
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

    setLoading(true);
    showNotification("Signing you in...", "info");

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      showNotification(error.message, "error");
      setLoading(false);
      return;
    }

    const { data: userProfile, error: profileError } = await supabase
      .from("profiles")
      .select("full_name, role, active")
      .eq("id", data.user.id)
      .single();

    if (profileError) {
      await supabase.auth.signOut();

      showNotification(
        "Login successful, but profile could not be loaded: " +
          profileError.message,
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

    // Navigate to dashboard after successful login
    navigate("/dashboard");
  }

  // Registration function
  async function handleRegister(e) {
    e.preventDefault();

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

    // Sign out if Supabase automatically creates a session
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
    return (
      <div className="dashboard-page">

        <header className="dashboard-header">
          <div className="sidebar-brand">
            <div className="brand-icon">IM</div>
            <span>StockPilot</span>
          </div>

          <nav className="dashboard-nav">
            <Link to="/dashboard">Dashboard</Link>
            <Link to="/products">Products</Link>
          </nav>

          <div className="user-info">
            <span>
              {profile.full_name || "User"} ({profile.role})
            </span>

            <button
              className="primary-button"
              onClick={handleLogout}
              disabled={loading}
            >
              {loading ? "Please wait..." : "Logout"}
            </button>
          </div>
        </header>

        {message && (
          <div className={`notification ${messageType}`}>
            {message}
          </div>
        )}

        <Routes>
          <Route
            path="/dashboard"
            element={<Dashboard />}
          />

          <Route
            path="/products"
            element={<Products />}
          />

          <Route
            path="*"
            element={<Navigate to="/dashboard" replace />}
          />
        </Routes>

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
                {mode === "login" ? "WELCOME BACK" : "GET STARTED"}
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
              onSubmit={mode === "login" ? handleLogin : handleRegister}
            >
              {mode === "register" && (
                <div className="form-group">
                  <label htmlFor="fullName">Full Name</label>

                  <input
                    id="fullName"
                    type="text"
                    placeholder="Enter your full name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                    autoComplete="name"
                  />
                </div>
              )}

              <div className="form-group">
                <label htmlFor="email">Email Address</label>

                <input
                  id="email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                />
              </div>

              <div className="form-group">
                <label htmlFor="password">Password</label>

                <div className="password-wrapper">
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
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
                    onClick={() => setShowPassword(!showPassword)}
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
                    mode === "login" ? "register" : "login"
                  )
                }
              >
                {mode === "login" ? "Create one" : "Sign in"}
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

