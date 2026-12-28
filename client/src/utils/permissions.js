/**
 * Unified role-based permission definitions for StockPilot
 * (Member 1 Inventory + Member 2 Purchase + Member 3 Sales Management).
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

    // Member 3 Sales Management permissions
    canViewCustomers: [
      "admin",
      "manager",
      "sales",
      "warehouse",
      "accountant",
      "viewer",
    ].includes(r),
    canManageCustomers:
      r === "admin" || r === "manager" || r === "sales",

    canViewSalesOrders: [
      "admin",
      "manager",
      "sales",
      "warehouse",
      "accountant",
      "viewer",
    ].includes(r),
    canManageSalesOrders:
      r === "admin" || r === "manager" || r === "sales",
    canConfirmSalesOrders:
      r === "admin" || r === "manager" || r === "sales",
    canApplySalesDiscount:
      r === "admin" || r === "manager" || r === "sales",
    canReverseSalesOrders: r === "admin" || r === "manager",

    canViewPayments: [
      "admin",
      "manager",
      "sales",
      "accountant",
      "viewer",
    ].includes(r),
    canManagePayments:
      r === "admin" || r === "manager" || r === "accountant",

    canViewInvoices: [
      "admin",
      "manager",
      "sales",
      "warehouse",
      "accountant",
      "viewer",
    ].includes(r),
    canGenerateInvoices:
      r === "admin" ||
      r === "manager" ||
      r === "sales" ||
      r === "accountant",

    canViewSalesReports: [
      "admin",
      "manager",
      "sales",
      "accountant",
      "viewer",
    ].includes(r),
  };
}
