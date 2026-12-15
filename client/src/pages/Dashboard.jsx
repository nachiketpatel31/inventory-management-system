
function Dashboard() {
  return (
    <div className="page-container">
      <h1>Dashboard</h1>
      <p>Welcome to your Inventory Management System.</p>

      <div className="dashboard-stats">
        <div className="stat-card">
          <h3>Total Products</h3>
          <p>0</p>
        </div>

        <div className="stat-card">
          <h3>Total Categories</h3>
          <p>0</p>
        </div>

        <div className="stat-card">
          <h3>Total Warehouses</h3>
          <p>0</p>
        </div>
      </div>
    </div>
  );
}

export default Dashboard;
