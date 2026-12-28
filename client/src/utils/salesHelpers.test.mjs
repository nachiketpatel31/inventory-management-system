import test from "node:test";
import assert from "node:assert/strict";

import {
  calculateSalesLineAmounts,
  calculateSalesOrderTotals,
  checkStockAvailability,
  getPaymentStatus,
  groupSalesByPeriod,
  validateCustomerForm,
  validatePaymentForm,
  validateSalesOrderForm,
} from "./salesHelpers.js";
import { getPermissions } from "./permissions.js";

test("Customer validation enforces required fields, formats, and duplicates", () => {
  const existing = [
    {
      id: 10,
      customer_name: "Shree Ganesh Tiles",
      phone: "+91 9876543210",
      email: "billing@ganeshtiles.in",
      gstin: "24AABCU9603R1ZM",
    },
  ];

  assert.equal(
    validateCustomerForm({ customer_name: "", phone: "9876543210" }, existing),
    "Customer name is required."
  );

  assert.equal(
    validateCustomerForm({ customer_name: "New Co", phone: "123" }, existing),
    "Enter a valid phone number (7-20 digits/characters)."
  );

  assert.match(
    validateCustomerForm(
      {
        customer_name: "New Co",
        phone: "9876543210",
        email: "bad-email",
      },
      existing
    ),
    /valid email/
  );

  assert.match(
    validateCustomerForm(
      {
        customer_name: "New Co",
        phone: "9876543210",
        gstin: "INVALID",
      },
      existing
    ),
    /15-character GSTIN/
  );

  assert.match(
    validateCustomerForm(
      {
        customer_name: "  shree ganesh tiles ",
        phone: "9876543210",
      },
      existing
    ),
    /already exists/
  );

  assert.match(
    validateCustomerForm(
      {
        customer_name: "Other Co",
        phone: "9876543210",
        gstin: "24aabcu9603r1zm",
      },
      existing
    ),
    /GSTIN 24AABCU9603R1ZM/
  );

  assert.match(
    validateCustomerForm(
      {
        customer_name: "Other Co",
        phone: "9876543210",
        email: "BILLING@GANESHTILES.IN",
      },
      existing
    ),
    /already registered/
  );

  // Editing same customer ID skips self-duplicate check
  assert.equal(
    validateCustomerForm(
      {
        customer_name: "Shree Ganesh Tiles",
        phone: "+91 9876543210",
        email: "billing@ganeshtiles.in",
        gstin: "24AABCU9603R1ZM",
      },
      existing,
      10
    ),
    null
  );
});

test("Sales line and order totals apply pre-GST discount and GST accurately", () => {
  // 20 boxes * ₹500 = ₹10,000 gross; 10% discount = ₹1,000; taxable = ₹9,000; 18% GST = ₹1,620; total = ₹10,620
  assert.deepEqual(calculateSalesLineAmounts(20, 500, 10, 18), {
    lineGross: 10000,
    lineDiscount: 1000,
    lineTaxable: 9000,
    lineGst: 1620,
    lineTotal: 10620,
  });

  // Negative values safely return zeroes
  assert.deepEqual(calculateSalesLineAmounts(-2, 500, 10, 18), {
    lineGross: 0,
    lineDiscount: 0,
    lineTaxable: 0,
    lineGst: 0,
    lineTotal: 0,
  });

  const totals = calculateSalesOrderTotals([
    { quantity: 20, unit_price: 500, discount_percent: 10, gst_rate: 18 },
    { quantity: 5, unit_price: 200, discount_percent: 0, gst_rate: 12 },
  ]);

  assert.deepEqual(totals, {
    subtotal: 11000,
    discountTotal: 1000,
    taxableTotal: 10000,
    gstTotal: 1740,
    grandTotal: 11740,
  });
});

test("Sales order validation blocks missing fields, duplicates, and invalid dates/rates", () => {
  assert.equal(
    validateSalesOrderForm({
      customerId: "",
      warehouseId: "1",
      orderDate: "2026-12-27",
      items: [{ product_id: "1", quantity: 1, unit_price: 100, discount_percent: 0, gst_rate: 18 }],
    }),
    "Please select a customer."
  );

  assert.match(
    validateSalesOrderForm({
      customerId: "1",
      warehouseId: "1",
      orderDate: "2026-12-27",
      expectedDeliveryDate: "2026-12-20",
      items: [{ product_id: "1", quantity: 1, unit_price: 100, discount_percent: 0, gst_rate: 18 }],
    }),
    /Expected delivery date/
  );

  assert.match(
    validateSalesOrderForm({
      customerId: "1",
      warehouseId: "1",
      orderDate: "2026-12-27",
      items: [
        { product_id: "1", quantity: 2, unit_price: 100, discount_percent: 0, gst_rate: 18 },
        { product_id: "1", quantity: 3, unit_price: 100, discount_percent: 0, gst_rate: 18 },
      ],
    }),
    /Duplicate product/
  );

  assert.equal(
    validateSalesOrderForm({
      customerId: "1",
      warehouseId: "1",
      orderDate: "2026-12-27",
      items: [{ product_id: "1", quantity: 5, unit_price: 250, discount_percent: 5, gst_rate: 18 }],
    }),
    null
  );
});

test("Stock availability check catches insufficient warehouse stock accurately", () => {
  const stockRows = [
    { product_id: 1, warehouse_id: 10, current_stock: 15 },
    { product_id: 2, warehouse_id: 10, current_stock: 100 },
  ];
  const products = [
    { id: 1, name: "Vitrified Tile 600x600" },
    { id: 2, name: "Marble Slab" },
  ];

  const shortages = checkStockAvailability(
    [
      { product_id: 1, quantity: 20 },
      { product_id: 2, quantity: 10 },
      { product_id: 3, quantity: 5 },
    ],
    stockRows,
    10,
    products
  );

  assert.equal(shortages.length, 2);
  assert.equal(shortages[0].product_name, "Vitrified Tile 600x600");
  assert.equal(shortages[0].shortage, 5);
  assert.equal(shortages[1].available, 0);
  assert.equal(shortages[1].shortage, 5);
});

test("Payment validation prevents zero, negative, cancelled, and overpayment entries", () => {
  const openInvoice = {
    id: 1,
    status: "Issued",
    grand_total: 50000,
    amount_paid: 30000,
    balance_due: 20000,
    payment_status: "Partially Paid",
  };

  assert.equal(
    validatePaymentForm({
      invoice: openInvoice,
      amount: 0,
      paymentMethod: "UPI",
      paymentDate: "2026-12-27",
    }),
    "Payment amount must be greater than zero."
  );

  assert.match(
    validatePaymentForm({
      invoice: openInvoice,
      amount: 25000,
      paymentMethod: "UPI",
      paymentDate: "2026-12-27",
    }),
    /exceeds outstanding balance/
  );

  assert.equal(
    validatePaymentForm({
      invoice: openInvoice,
      amount: 20000,
      paymentMethod: "Bank Transfer",
      paymentDate: "2026-12-27",
    }),
    null
  );

  assert.equal(getPaymentStatus(50000, 0), "Unpaid");
  assert.equal(getPaymentStatus(50000, 30000), "Partially Paid");
  assert.equal(getPaymentStatus(50000, 50000), "Paid");
  assert.equal(getPaymentStatus(50000, 0, "Cancelled"), "Cancelled");
});

test("Sales period grouping excludes cancelled orders and aggregates correctly", () => {
  const orders = [
    { order_date: "2026-12-01", status: "Completed", subtotal: 1000, discount_total: 100, gst_total: 162, grand_total: 1062 },
    { order_date: "2026-12-01", status: "Confirmed", subtotal: 500, discount_total: 0, gst_total: 90, grand_total: 590 },
    { order_date: "2026-12-01", status: "Cancelled", subtotal: 9999, discount_total: 0, gst_total: 100, grand_total: 10099 },
    { order_date: "2026-12-02", status: "Processing", subtotal: 2000, discount_total: 0, gst_total: 360, grand_total: 2360 },
  ];

  const daily = groupSalesByPeriod(orders, "daily");
  assert.equal(daily.length, 2);
  assert.equal(daily[0].orderCount, 2);
  assert.equal(daily[0].grandTotal, 1652);
  assert.equal(daily[1].grandTotal, 2360);
});

test("RBAC enforces Member 3 sales permissions across all 6 roles", () => {
  const admin = getPermissions("admin");
  assert.equal(admin.canManageCustomers, true);
  assert.equal(admin.canManageSalesOrders, true);
  assert.equal(admin.canReverseSalesOrders, true);
  assert.equal(admin.canManagePayments, true);
  assert.equal(admin.canGenerateInvoices, true);
  assert.equal(admin.canViewSalesReports, true);

  const manager = getPermissions("manager");
  assert.equal(manager.canManageCustomers, true);
  assert.equal(manager.canReverseSalesOrders, true);
  assert.equal(manager.canManagePayments, true);
  assert.equal(manager.canGenerateInvoices, true);

  const sales = getPermissions("sales");
  assert.equal(sales.canManageCustomers, true);
  assert.equal(sales.canManageSalesOrders, true);
  assert.equal(sales.canConfirmSalesOrders, true);
  assert.equal(sales.canReverseSalesOrders, false);
  assert.equal(sales.canManagePayments, false);
  assert.equal(sales.canGenerateInvoices, true);
  assert.equal(sales.canViewPayments, true);

  const warehouse = getPermissions("warehouse");
  assert.equal(warehouse.canViewSalesOrders, true);
  assert.equal(warehouse.canManageSalesOrders, false);
  assert.equal(warehouse.canManageCustomers, false);
  assert.equal(warehouse.canViewPayments, false);
  assert.equal(warehouse.canViewSalesReports, false);

  const accountant = getPermissions("accountant");
  assert.equal(accountant.canManagePayments, true);
  assert.equal(accountant.canGenerateInvoices, true);
  assert.equal(accountant.canManageSalesOrders, false);
  assert.equal(accountant.canManageCustomers, false);
  assert.equal(accountant.canViewSalesReports, true);

  const viewer = getPermissions("viewer");
  assert.equal(viewer.canViewCustomers, true);
  assert.equal(viewer.canViewSalesOrders, true);
  assert.equal(viewer.canManageCustomers, false);
  assert.equal(viewer.canManageSalesOrders, false);
  assert.equal(viewer.canManagePayments, false);
  assert.equal(viewer.canGenerateInvoices, false);
  assert.equal(viewer.canViewSalesReports, true);
});
