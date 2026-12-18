# StockPilot – Member 2: Purchase Management Module

## Overview
This document summarizes the **Member 2 – Purchase Management Module** implemented on `feature/purchase-management` on top of Member 1's `feature/inventory-management` foundation (`ce125a7`).

## 1. Database Migrations (`supabase/migrations/`)
Apply the SQL migrations in order in your Supabase SQL Editor (or via Supabase CLI):

1. [`202612180001_purchase_management_schema.sql`](../supabase/migrations/202612180001_purchase_management_schema.sql)
   - Adds non-breaking `reference_type` and `reference_id` columns (with index) to `public.stock_movements` so purchase orders and future Member 3 Sales/Billing transactions can reference source records cleanly.
   - Creates `public.suppliers` with format checks (GSTIN, email, phone) and case-insensitive unique indexes on company name, GSTIN, and email.
   - Creates `public.purchase_orders` and `public.po_items` with auto-generated `PO-YYYY-NNNN` numbers, strict status transitions (`Draft -> Pending -> Approved -> Partially Received -> Received` and eligible `Cancelled`), Draft-only editing protection, and server-side subtotal/GST/grand total recalculation triggers.
   - Creates `public.goods_receipts` and `public.goods_receipt_items` with `GRN-YYYY-NNNN` numbering and `idempotency_key` uniqueness.

2. [`202612180002_purchase_management_rls_and_rpc.sql`](../supabase/migrations/202612180002_purchase_management_rls_and_rpc.sql)
   - Adds namespaced role helpers (`sp_current_user_role()`, `sp_has_any_role(...)`) reading `public.profiles`.
   - Attaches audit triggers (`sp_audit_purchase_changes()`) to `suppliers`, `purchase_orders`, and `goods_receipts` to log `INSERT`/`UPDATE`/`DELETE` events into Member 1's `public.audit_logs`.
   - Enables Row-Level Security (RLS) on all new tables across `admin`, `manager`, `warehouse`, `sales`, `accountant`, and `viewer`.
   - Disallows direct client writes to `goods_receipts` / `goods_receipt_items`; all receiving goes through `public.receive_purchase_order_goods(p_po_id, p_warehouse_id, p_items, p_notes, p_idempotency_key)`.
   - Inside one atomic PostgreSQL transaction, `receive_purchase_order_goods` locks the PO and line items, prevents duplicate submissions and over-receiving, inserts receipt records, adds `stock_movements` (`type = 'purchase'`, positive `qty_change` for accepted goods only, `reference_type = 'purchase_order'`, `reference_id = po_id`), and transitions PO status to `Partially Received` or `Received`.

> **Pre-migration check**: Verify that `public.products.id` and `public.warehouses.id` in your live Supabase database are `BIGINT`/`INTEGER` (consistent with `Number(...)` casts in Member 1's `StockManagement.jsx`) and that `public.profiles.role` stores lowercase values (`admin`, `manager`, `warehouse`, `sales`, `accountant`, `viewer`).

## 2. Coordinated Changes to Shared Files
- [`client/src/App.jsx`](../client/src/App.jsx): Minimal updates to import [`getPermissions`](../client/src/utils/permissions.js), add the `PURCHASING` sidebar links gated by permissions, and register the 6 Purchase routes (`/suppliers`, `/purchase-orders`, `/purchase-orders/:id`, `/goods-receiving`, `/restocking-alerts`, `/supplier-reports`).
- Member 1's pages (`Dashboard.jsx`, `Products.jsx`, `Categories.jsx`, `Warehouses.jsx`, `StockManagement.jsx`, `InventoryReports.jsx`, `AuditLog.jsx`), `App.css`, and `index.css` were **not modified**.

## 3. Frontend Modules Implemented
- **Suppliers** ([`Suppliers.jsx`](../client/src/pages/Suppliers.jsx)): Add/edit/activate/deactivate suppliers, duplicate & format validation, search/filter/sort, and supplier-wise purchase history modal.
- **Purchase Orders** ([`PurchaseOrders.jsx`](../client/src/pages/PurchaseOrders.jsx), [`PurchaseOrderDetails.jsx`](../client/src/pages/PurchaseOrderDetails.jsx)): Multi-product order creation, live subtotal/GST/grand total preview (re-verified by DB triggers), Draft editing, submission, approval, eligible cancellation, search/filter/sort, and full line-item/receipt history view.
- **Goods Receiving** ([`GoodsReceiving.jsx`](../client/src/pages/GoodsReceiving.jsx)): View Approved/Partially Received POs, select warehouse, record accepted/damaged/missing quantities, partial deliveries, duplicate-submit idempotency protection, and receiving history.
- **Restocking Alerts** ([`RestockingAlerts.jsx`](../client/src/pages/RestockingAlerts.jsx)): Reuses `v_current_stock` + `products.reorder_level` + open PO quantities (`Pending`/`Approved`/`Partially Received`) to highlight urgent shortages, avoid duplicate suggestions when covered by open POs, and prefill new POs.
- **Supplier Reports** ([`SupplierReports.jsx`](../client/src/pages/SupplierReports.jsx)): Implements all 7 reports (Purchase History, Supplier-wise Amount, Pending Orders, Partially Received Orders, Supplier-wise Products, Product Price History, Date-wise Trends) with date/supplier/product/status filters, search, sorting, summary cards, and CSV export.

## 4. Compatibility with Member 3 (Sales & Billing)
- `stock_movements` remains the single source of truth feeding `v_current_stock`, with `reference_type` / `reference_id` ready for `sales_order` / `invoice` references.
- `getPermissions(role)` in `client/src/utils/permissions.js` can be extended with Sales & Billing flags without affecting Inventory or Purchasing permissions.
