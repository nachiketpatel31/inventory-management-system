# StockPilot – Member 3: Sales Management Module

## Overview
This document summarizes the **Member 3 – Sales Management Module** implemented on `feature/sales-billing` on top of `main` (`3e1c4be`), which includes Member 1's Inventory Management and Member 2's Purchase Management modules.

## 1. Database Migrations (`supabase/migrations/`)
Apply these SQL migrations **in order** in your Supabase SQL Editor **after** Member 1's base schema and Member 2's migrations (`202612180001`, `202612180002`):

1. [`202612270001_sales_management_schema.sql`](../supabase/migrations/202612270001_sales_management_schema.sql)
   - Creates `public.customers` with format checks (`phone`, `email`, `gstin`), case-insensitive unique indexes preventing duplicates, `status` (`active` / `inactive`), and normalization trigger `sp_normalize_customer()`.
   - Creates `public.sales_orders` (`SO-YYYY-NNNN` sequence) and `public.sales_order_items` with Draft-only editing, server-side pre-GST percentage discount + GST calculation triggers, and stock ledger idempotency guards (`stock_deducted_at`, `stock_deduction_key`, `stock_reversed_at`, `stock_reversal_key`).
   - Creates `public.invoices` (`INV-YYYY-NNNN` sequence) with unique `sales_order_id` (1 invoice per order), immutable `customer_snapshot`/`items_snapshot`/`business_snapshot` JSONB, and update-protection trigger `sp_invoice_before_update()`.
   - Creates `public.payments` (`PAY-YYYY-NNNN` sequence) as an immutable financial ledger with `idempotency_key` uniqueness and allowed methods (`Cash`, `UPI`, `Bank Transfer`, `Card`, `Cheque`). Stores only non-sensitive transaction references.
   - Creates `public.v_customer_balances` (`security_invoker = true`) summarizing order counts, invoiced totals, paid totals, and outstanding balances.

2. [`202612270002_sales_management_rls_and_rpc.sql`](../supabase/migrations/202612270002_sales_management_rls_and_rpc.sql)
   - Reuses Member 2's `sp_current_user_role()` and `sp_has_any_role(TEXT[])` role helpers.
   - Attaches `sp_audit_sales_changes()` triggers to `customers`, `sales_orders`, `invoices`, and `payments` to record events in Member 1's `public.audit_logs`.
   - Enables Row-Level Security (RLS) on all 5 tables across `admin`, `manager`, `sales`, `warehouse`, `accountant`, and `viewer`.
   - Blocks direct client writes to `invoices` and `payments`, and blocks client-side `Draft → Confirmed` or `→ Cancelled` status changes on `sales_orders`.
   - Implements **4 atomic `SECURITY DEFINER` RPCs**:
     - `confirm_sales_order(p_order_id, p_idempotency_key)`: Acquires deadlock-safe `pg_advisory_xact_lock` per `(product_id, warehouse_id)`, verifies `v_current_stock >= quantity`, inserts negative `type = 'sale'` movements into `public.stock_movements` (`reference_type = 'sales_order'`, `reference_id = order_id::TEXT`), and transitions `Draft → Confirmed`.
     - `cancel_sales_order(p_order_id, p_reason, p_idempotency_key)`: Allows `sales` to cancel `Draft` orders; restricts reversing deducted orders (`Confirmed`/`Processing`/`Completed`) to `admin`/`manager`; blocks cancellation when payments have been recorded; appends positive `type = 'return'` movements (`reference_type = 'sales_return'`); cancels any unpaid invoice.
     - `generate_sales_invoice(p_order_id, p_due_date, p_business_snapshot, p_notes)`: Creates one unique invoice per eligible order (`Confirmed`/`Processing`/`Completed`) with immutable snapshots.
     - `record_customer_payment(p_invoice_id, p_amount, p_payment_method, p_payment_date, p_reference_number, p_notes, p_idempotency_key)`: Records full/partial payments idempotently, blocks overpayment, and atomically updates invoice `amount_paid`, `balance_due`, and `payment_status`.

### Pre-Migration Checklist (Run Once Supabase Credentials Arrive)
1. Confirm `public.products.id` and `public.warehouses.id` are `BIGINT`/`INTEGER`.
2. Confirm `public.stock_movements.type` allows `'sale'` and `'return'`.
3. Confirm `public.stock_movements` has `reference_type` and `reference_id` (from Member 2 migration `202612180001`).
4. Confirm `public.profiles.role` stores lowercase values (`admin`, `manager`, `sales`, `warehouse`, `accountant`, `viewer`).

## 2. Coordinated Changes to Shared Files
- [`client/src/utils/permissions.js`](../client/src/utils/permissions.js): Appended Member 3 Sales permission flags while keeping Member 1 & 2 flags untouched.
- [`client/src/App.jsx`](../client/src/App.jsx): Added the `SALES` sidebar section and 6 routes (`/customers`, `/sales-orders`, `/sales-orders/:id`, `/payments`, `/invoices`, `/sales-reports`) gated by permissions.
- Member 1's pages, Member 2's pages, `App.css`, `index.css`, `purchaseHelpers.js`, `purchase.css`, and `server/` were **not modified**.

## 3. Frontend Modules Implemented
- **Customer Management** ([`Customers.jsx`](../client/src/pages/Customers.jsx)): Add/edit/activate/deactivate customers, duplicate/format validation, search/filter/sort/pagination, and Sales History + Outstanding Balance modal.
- **Sales Orders & Stock Integration** ([`SalesOrders.jsx`](../client/src/pages/SalesOrders.jsx), [`SalesOrderDetails.jsx`](../client/src/pages/SalesOrderDetails.jsx)): Draft order creation/editing, live warehouse stock check, pre-GST discount & GST preview, atomic confirmation/stock deduction, fulfilment progression (`Processing`/`Completed`), reversal/cancellation with required reason, and stock ledger audit trail.
- **Payment Management** ([`Payments.jsx`](../client/src/pages/Payments.jsx)): Full/partial payments via RPC, pending invoices tab, payment history, non-sensitive reference field, search/method/date filters, sort, and pagination.
- **Invoice Management** ([`Invoices.jsx`](../client/src/pages/Invoices.jsx)): Generate unique invoices from eligible orders, editable business details snapshot, Indian business invoice layout, and print/PDF export via `@media print` (`window.print()`).
- **Sales Reports** ([`SalesReports.jsx`](../client/src/pages/SalesReports.jsx), [`SalesChart.jsx`](../client/src/components/SalesChart.jsx)): All 10 reports (Daily, Weekly, Monthly, Custom Date Range, Product-wise, Customer-wise, Warehouse-wise, Payment Collections, Outstanding Payments, Top-selling Products), distinct KPI cards (Order Value vs Invoiced vs Collected vs Outstanding), date/customer/warehouse/method filters, SVG bar charts, and CSV export.

## 4. Role-Based Access Control Matrix
| Role | Customers | Sales Orders | Stock Deduction / Reversal | Payments | Invoices | Sales Reports |
|---|---|---|---|---|---|---|
| `admin` | Full | Full | Confirm & Reverse | Record & View | Generate & View | View |
| `manager` | Full | Full | Confirm & Reverse | Record & View | Generate & View | View |
| `sales` | Manage | Create/Edit/Confirm/Draft Cancel | Confirm only | View only | Generate & View | View |
| `warehouse` | View | View (fulfilment) | None | No access | View | No access |
| `accountant` | View | View | None | Record & View | Generate & View | View |
| `viewer` | View | View | None | View only | View | View |

## 5. Verification Status (Without Live Supabase Credentials)
- **Unit tests:** `node --test client/src/utils/purchaseHelpers.test.mjs client/src/utils/salesHelpers.test.mjs`
- **ESLint:** Verified clean across all Member 3 files and `App.jsx`
- **Production build:** `npm --prefix client run build`
- **End-to-end live DB test:** Pending Supabase `.env` credentials (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`).

## 6. End-to-End Integration Smoke Test (Once Credentials Are Added)
1. Member 2 creates PO & receives goods → stock increases in `v_current_stock`.
2. Member 3 creates customer → creates Draft sales order → checks shortage validation.
3. Confirm order → verify `-qty` `'sale'` row in `stock_movements` and updated Member 1 Dashboard stock.
4. Generate invoice (`INV-YYYY-NNNN`) → Print/Save PDF → verify duplicate invoice is blocked.
5. Record partial payment → verify status is `Partially Paid` & outstanding balance updates.
6. Record remaining payment → verify status is `Paid` & `balance_due = 0`.
7. Check Sales Reports, Inventory Reports, and Audit Log reflect all transactions consistently.
8. Verify secondary features (Weekly AI Business Brief, Payment Reminders, WhatsApp sharing) can be layered safely on top of these real tables/views once live credentials are connected.
