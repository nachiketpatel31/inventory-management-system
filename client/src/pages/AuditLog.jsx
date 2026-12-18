
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

function AuditLog() {
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function fetchAuditLogs() {
    setLoading(true);
    setError("");

    const { data, error } = await supabase
      .from("audit_logs")
      .select(`
        id,
        user_id,
        user_role,
        action,
        entity_type,
        entity_id,
        old_values,
        new_values,
        details,
        created_at
      `)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Audit Log Error:", error.message);
      setError(error.message);
      setLogs([]);
      setLoading(false);
      return;
    }

    setLogs(data || []);
    setLoading(false);
  }

  useEffect(() => {
    fetchAuditLogs();
  }, []);

  // Search and action filtering
  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      const searchText = search.toLowerCase();

      const matchesSearch =
        (log.entity_type || "").toLowerCase().includes(searchText) ||
        String(log.entity_id || "").toLowerCase().includes(searchText) ||
        String(log.user_id || "").toLowerCase().includes(searchText) ||
        (log.user_role || "").toLowerCase().includes(searchText) ||
        (log.details || "").toLowerCase().includes(searchText);

      const matchesAction =
        actionFilter === "ALL" ||
        log.action === actionFilter;

      return matchesSearch && matchesAction;
    });
  }, [logs, search, actionFilter]);

  function formatDate(date) {
    if (!date) return "N/A";

    return new Date(date).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  }

  function formatUserId(userId) {
    if (!userId) return "System / Unknown";

    return userId.length > 12
      ? `${userId.slice(0, 8)}...`
      : userId;
  }

  function formatModule(entity) {
    if (!entity) return "Unknown";

    return entity
      .replaceAll("_", " ")
      .replace(/\b\w/g, (char) => char.toUpperCase());
  }

  function getActionClass(action) {
    switch (action) {
      case "INSERT":
        return "audit-action insert";

      case "UPDATE":
        return "audit-action update";

      case "DELETE":
        return "audit-action delete";

      default:
        return "audit-action";
    }
  }

  return (
    <div className="page-container audit-log-page">

      <div className="page-header">
        <div>
          <h1>Audit Log</h1>
          <p>
            Track inventory activities and changes performed by users.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchAuditLogs}
          disabled={loading}
          className="primary-button audit-refresh-button"
        >
          {loading ? "Refreshing..." : "↻ Refresh"}
        </button>
      </div>

      {/* Summary */}
      <div className="audit-summary">
        <div className="audit-summary-card">
          <h3>Total Activities</h3>
          <p>{logs.length}</p>
        </div>

        <div className="audit-summary-card">
          <h3>Insert Activities</h3>
          <p>
            {logs.filter((log) => log.action === "INSERT").length}
          </p>
        </div>

        <div className="audit-summary-card">
          <h3>Update Activities</h3>
          <p>
            {logs.filter((log) => log.action === "UPDATE").length}
          </p>
        </div>

        <div className="audit-summary-card">
          <h3>Delete Activities</h3>
          <p>
            {logs.filter((log) => log.action === "DELETE").length}
          </p>
        </div>
      </div>

      {/* Search and Filter */}
      <div className="audit-controls">

        <input
          type="text"
          placeholder="Search module, record ID or user ID..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
        >
          <option value="ALL">All Actions</option>
          <option value="INSERT">Insert</option>
          <option value="UPDATE">Update</option>
          <option value="DELETE">Delete</option>
        </select>

        <button
          type="button"
          onClick={() => {
            setSearch("");
            setActionFilter("ALL");
          }}
        >
          Clear Filters
        </button>

      </div>

      {/* Error */}
      {error && (
        <div className="notification error">
          Unable to load audit records: {error}
        </div>
      )}

      {/* Loading */}
      {loading && (
        <p>Loading audit records...</p>
      )}

      {/* Audit Table */}
      {!loading && !error && (
        <div className="audit-table-wrapper">

          <div className="audit-result-count">
            Showing {filteredLogs.length} of {logs.length} activities
          </div>

          <table className="audit-table">

            <thead>
              <tr>
                <th>Date & Time</th>
                <th>User ID</th>
                <th>Role</th>
                <th>Action</th>
                <th>Module</th>
                <th>Record ID</th>
                <th>Details</th>
              </tr>
            </thead>

            <tbody>
              {filteredLogs.length > 0 ? (
                filteredLogs.map((log) => (
                  <tr key={log.id}>

                    <td>{formatDate(log.created_at)}</td>

                    <td title={log.user_id || ""}>
                      {formatUserId(log.user_id)}
                    </td>

                    <td>
                      {log.user_role || "Unknown"}
                    </td>

                    <td>
                      <span className={getActionClass(log.action)}>
                        {log.action}
                      </span>
                    </td>

                    <td>
                      {formatModule(log.entity_type)}
                    </td>

                    <td>
                      {log.entity_id || "N/A"}
                    </td>

                    <td>
                      <details className="audit-details">
                        <summary>View Changes</summary>

                        <div className="audit-change-content">

                          <h4>Activity Description</h4>
                          <p>{log.details || "No description available."}</p>

                          <h4>Previous Values</h4>
                          <pre>
                            {log.old_values
                              ? JSON.stringify(log.old_values, null, 2)
                              : "No previous values"}
                          </pre>

                          <h4>New Values</h4>
                          <pre>
                            {log.new_values
                              ? JSON.stringify(log.new_values, null, 2)
                              : "No new values"}
                          </pre>

                        </div>
                      </details>
                    </td>

                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="7" className="audit-empty">
                    No audit activities found.
                  </td>
                </tr>
              )}
            </tbody>

          </table>
        </div>
      )}

    </div>
  );
}

export default AuditLog;
