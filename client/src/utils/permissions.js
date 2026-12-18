/**
 * Unified role-based permission definitions for StockPilot
 * (Member 1 Inventory + Member 2 Purchase Management).
 */
export function getPermissions(role) {
  const r = String(role || "").trim().toLowerCase();

  return {
    // Member 1 permissions (preserved)
    canManageUsers: r === "admin",
    canManageProducts: r === "admin" || r === "manager",
    canManageCategories: r === "admin" || r === "manager",
    canManageWarehouses: r === "admin" || r === "manager",
    canRecordStockMovements:
      r === "admin" || r === "manager" || r === "warehouse",
    canAdjustStock: r === "admin" || r === "manager",
    canViewInventoryReports: true,
    canViewAuditLog: r === "admin" || r === "manager",

    // Member 2 Purchase Management permissions
    canViewSuppliers: [
      "admin",
      "manager",
      "warehouse",
      "sales",
      "accountant",
      "viewer",
    ].includes(r),
    canManageSuppliers: r === "admin" || r === "manager",

    canViewPurchaseOrders: [
      "admin",
      "manager",
      "warehouse",
      "sales",
      "accountant",
      "viewer",
    ].includes(r),
    canManagePurchaseOrders: r === "admin" || r === "manager",
    canApprovePurchaseOrders: r === "admin" || r === "manager",

    canViewGoodsReceiving: [
      "admin",
      "manager",
      "warehouse",
      "accountant",
      "viewer",
    ].includes(r),
    canReceiveGoods: r === "admin" || r === "manager" || r === "warehouse",

    canViewRestockingAlerts: [
      "admin",
      "manager",
      "warehouse",
      "sales",
      "accountant",
      "viewer",
    ].includes(r),
    canViewSupplierReports: [
      "admin",
      "manager",
      "accountant",
      "viewer",
    ].includes(r),
  };
}
