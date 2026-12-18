import test from "node:test";
import assert from "node:assert/strict";

import {
  calculateLineAmounts,
  calculateOrderTotals,
  calculateRestockSuggestion,
  generateIdempotencyKey,
  validateSupplierForm,
} from "./purchaseHelpers.js";
import { getPermissions } from "./permissions.js";

test("Supplier validation enforces required fields, GSTIN/email formats, and duplicate checks", () => {
  const existing = [
    {
      id: 1,
      company_name: "Apex Industrial Supplies",
      contact_person: "Ravi Mehta",
      phone: "+91 9876543210",
      email: "orders@apex.in",
      gstin: "27AABCU9603R1ZM",
    },
  ];

  // Missing company name
  assert.equal(
    validateSupplierForm({ company_name: "", contact_person: "A", phone: "1234567" }, existing),
    "Company name is required."
  );

  // Invalid GSTIN
  assert.match(
    validateSupplierForm(
      {
        company_name: "Beta Corp",
        contact_person: "Neha",
        phone: "9876543210",
        gstin: "INVALID123",
      },
      existing
    ),
    /15-character GSTIN/
  );

  // Duplicate company name (case-insensitive)
  assert.match(
    validateSupplierForm(
      {
        company_name: "  apex industrial supplies ",
        contact_person: "Neha",
        phone: "9876543210",
      },
      existing
    ),
    /already exists/
  );

  // Duplicate GSTIN
  assert.match(
    validateSupplierForm(
      {
        company_name: "Beta Corp",
        contact_person: "Neha",
        phone: "9876543210",
        gstin: "27aabcu9603r1zm",
      },
      existing
    ),
    /GSTIN 27AABCU9603R1ZM is already registered/
  );

  // Duplicate email
  assert.match(
    validateSupplierForm(
      {
        company_name: "Beta Corp",
        contact_person: "Neha",
        phone: "9876543210",
        email: "ORDERS@APEX.IN",
      },
      existing
    ),
    /already registered/
  );

  // Editing same supplier ID skips self-duplication
  assert.equal(
    validateSupplierForm(
      {
        company_name: "Apex Industrial Supplies",
        contact_person: "Ravi Mehta",
        phone: "+91 9876543210",
        email: "orders@apex.in",
        gstin: "27AABCU9603R1ZM",
      },
      existing,
      1
    ),
    null
  );
});

test("Purchase order line and order totals calculate subtotal, GST, and grand total accurately", () => {
  const line1 = calculateLineAmounts(10, 250, 18);
  assert.deepEqual(line1, {
    lineSubtotal: 2500,
    lineGst: 450,
    lineTotal: 2950,
  });

  const line2 = calculateLineAmounts(3, 99.99, 5);
  assert.deepEqual(line2, {
    lineSubtotal: 299.97,
    lineGst: 15,
    lineTotal: 314.97,
  });

  const orderTotals = calculateOrderTotals([
    { quantity: 10, unit_price: 250, gst_rate: 18 },
    { quantity: 3, unit_price: 99.99, gst_rate: 5 },
  ]);

  assert.deepEqual(orderTotals, {
    subtotal: 2799.97,
    gstTotal: 465,
    grandTotal: 3264.97,
  });

  // Guards negative values
  assert.deepEqual(calculateLineAmounts(-5, 100, 18), {
    lineSubtotal: 0,
    lineGst: 0,
    lineTotal: 0,
  });
});

test("Restocking alerts identify urgent, low-stock, and already-covered items without duplicate suggestions", () => {
  // Out of stock with 0 on order -> Urgent
  const urgent = calculateRestockSuggestion({
    currentStock: 0,
    reorderLevel: 15,
    onOrderQty: 0,
  });
  assert.equal(urgent.stockStatus, "Out of Stock");
  assert.equal(urgent.urgency, "Urgent");
  assert.equal(urgent.suggestedQty, 30);
  assert.equal(urgent.alreadyCovered, false);

  // Low stock already covered by open PO -> Avoid duplicate suggestion
  const covered = calculateRestockSuggestion({
    currentStock: 5,
    reorderLevel: 10,
    onOrderQty: 15,
  });
  assert.equal(covered.stockStatus, "Low Stock");
  assert.equal(covered.urgency, "Covered by Open PO");
  assert.equal(covered.suggestedQty, 0);
  assert.equal(covered.alreadyCovered, true);

  // Healthy stock -> No suggestion
  const healthy = calculateRestockSuggestion({
    currentStock: 50,
    reorderLevel: 10,
    onOrderQty: 0,
  });
  assert.equal(healthy.stockStatus, "In Stock");
  assert.equal(healthy.suggestedQty, 0);
});

test("RBAC permissions enforce Member 1 and Member 2 rules across all 6 roles", () => {
  const admin = getPermissions("admin");
  assert.equal(admin.canManageSuppliers, true);
  assert.equal(admin.canManagePurchaseOrders, true);
  assert.equal(admin.canApprovePurchaseOrders, true);
  assert.equal(admin.canReceiveGoods, true);
  assert.equal(admin.canViewSupplierReports, true);
  assert.equal(admin.canManageUsers, true);

  const manager = getPermissions("manager");
  assert.equal(manager.canManageSuppliers, true);
  assert.equal(manager.canManagePurchaseOrders, true);
  assert.equal(manager.canApprovePurchaseOrders, true);
  assert.equal(manager.canReceiveGoods, true);
  assert.equal(manager.canViewSupplierReports, true);
  assert.equal(manager.canManageUsers, false);

  const warehouse = getPermissions("warehouse");
  assert.equal(warehouse.canManageSuppliers, false);
  assert.equal(warehouse.canManagePurchaseOrders, false);
  assert.equal(warehouse.canApprovePurchaseOrders, false);
  assert.equal(warehouse.canReceiveGoods, true);
  assert.equal(warehouse.canViewPurchaseOrders, true);

  const sales = getPermissions("sales");
  assert.equal(sales.canManageSuppliers, false);
  assert.equal(sales.canManagePurchaseOrders, false);
  assert.equal(sales.canReceiveGoods, false);
  assert.equal(sales.canViewPurchaseOrders, true);

  const accountant = getPermissions("accountant");
  assert.equal(accountant.canManageSuppliers, false);
  assert.equal(accountant.canReceiveGoods, false);
  assert.equal(accountant.canViewSupplierReports, true);
  assert.equal(accountant.canViewPurchaseOrders, true);

  const viewer = getPermissions("viewer");
  assert.equal(viewer.canManageSuppliers, false);
  assert.equal(viewer.canManagePurchaseOrders, false);
  assert.equal(viewer.canApprovePurchaseOrders, false);
  assert.equal(viewer.canReceiveGoods, false);
  assert.equal(viewer.canViewSupplierReports, true);
});

test("Idempotency key generator produces unique UUID-formatted keys", () => {
  const k1 = generateIdempotencyKey();
  const k2 = generateIdempotencyKey();
  assert.notEqual(k1, k2);
  assert.match(k1, /^[0-9a-f-]{36}$/i);
});
