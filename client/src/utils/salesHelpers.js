/**
 * Shared formatting, calculation, validation, and reporting helpers
 * for StockPilot Sales Management (Member 3).
 * Reuses common formatters/regexes from Member 2 purchaseHelpers.js.
 */

import {
  EMAIL_REGEX,
  GSTIN_REGEX,
  PHONE_REGEX,
  exportCSV,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatQuantity,
  generateIdempotencyKey,
  roundMoney,
} from "./purchaseHelpers.js";

export {
  EMAIL_REGEX,
  GSTIN_REGEX,
  PHONE_REGEX,
  exportCSV,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatQuantity,
  generateIdempotencyKey,
  roundMoney,
};

export const SO_STATUSES = [
  "Draft",
  "Confirmed",
  "Processing",
  "Completed",
  "Cancelled",
];

export const PAYMENT_METHODS = [
  "Cash",
  "UPI",
  "Bank Transfer",
  "Card",
  "Cheque",
];

export const PAYMENT_STATUSES = [
  "Unpaid",
  "Partially Paid",
  "Paid",
  "Cancelled",
];

export const DEFAULT_BUSINESS_INFO = {
  company_name: "StockPilot Trading Co.",
  address: "Vadodara, Gujarat, India",
  phone: "",
  email: "",
  gstin: "",
};

/**
 * Calculates authoritative sales line amounts with pre-GST percentage discount.
 * Matches server-side trigger sp_so_item_before_write().
 */
export function calculateSalesLineAmounts(
  quantity,
  unitPrice,
  discountPercent = 0,
  gstRate = 0
) {
  const qty = Number(quantity || 0);
  const price = Number(unitPrice || 0);
  const discount = Number(discountPercent || 0);
  const gst = Number(gstRate || 0);

  if (
    !Number.isFinite(qty) ||
    qty < 0 ||
    !Number.isFinite(price) ||
    price < 0
  ) {
    return {
      lineGross: 0,
      lineDiscount: 0,
      lineTaxable: 0,
      lineGst: 0,
      lineTotal: 0,
    };
  }

  const safeDiscount = Number.isFinite(discount)
    ? Math.min(100, Math.max(0, discount))
    : 0;
  const safeGst = Number.isFinite(gst) ? Math.min(100, Math.max(0, gst)) : 0;

  const lineGross = roundMoney(qty * price);
  const lineDiscount = roundMoney((lineGross * safeDiscount) / 100);
  const lineTaxable = roundMoney(lineGross - lineDiscount);
  const lineGst = roundMoney((lineTaxable * safeGst) / 100);
  const lineTotal = roundMoney(lineTaxable + lineGst);

  return {
    lineGross,
    lineDiscount,
    lineTaxable,
    lineGst,
    lineTotal,
  };
}

export function calculateSalesOrderTotals(items = []) {
  return items.reduce(
    (acc, item) => {
      const { lineGross, lineDiscount, lineTaxable, lineGst, lineTotal } =
        calculateSalesLineAmounts(
          item.quantity,
          item.unit_price,
          item.discount_percent,
          item.gst_rate
        );

      return {
        subtotal: roundMoney(acc.subtotal + lineGross),
        discountTotal: roundMoney(acc.discountTotal + lineDiscount),
        taxableTotal: roundMoney(acc.taxableTotal + lineTaxable),
        gstTotal: roundMoney(acc.gstTotal + lineGst),
        grandTotal: roundMoney(acc.grandTotal + lineTotal),
      };
    },
    {
      subtotal: 0,
      discountTotal: 0,
      taxableTotal: 0,
      gstTotal: 0,
      grandTotal: 0,
    }
  );
}

export function validateCustomerForm(
  formData,
  existingCustomers = [],
  editingId = null
) {
  const customerName = (formData.customer_name || "").trim();
  const phone = (formData.phone || "").trim();
  const email = (formData.email || "").trim().toLowerCase();
  const gstin = (formData.gstin || "").trim().toUpperCase();

  if (!customerName) return "Customer name is required.";
  if (!phone) return "Phone number is required.";
  if (!PHONE_REGEX.test(phone)) {
    return "Enter a valid phone number (7-20 digits/characters).";
  }
  if (email && !EMAIL_REGEX.test(email)) {
    return "Enter a valid email address.";
  }
  if (gstin && !GSTIN_REGEX.test(gstin)) {
    return "Enter a valid 15-character GSTIN (e.g., 24AABCU9603R1ZM).";
  }

  const duplicateName = existingCustomers.find(
    (c) =>
      String(c.id) !== String(editingId) &&
      (c.customer_name || "").trim().toLowerCase() ===
        customerName.toLowerCase()
  );
  if (duplicateName) {
    return `A customer named "${duplicateName.customer_name}" already exists.`;
  }

  if (gstin) {
    const duplicateGstin = existingCustomers.find(
      (c) =>
        String(c.id) !== String(editingId) &&
        (c.gstin || "").trim().toUpperCase() === gstin
    );
    if (duplicateGstin) {
      return `GSTIN ${gstin} is already registered to "${duplicateGstin.customer_name}".`;
    }
  }

  if (email) {
    const duplicateEmail = existingCustomers.find(
      (c) =>
        String(c.id) !== String(editingId) &&
        (c.email || "").trim().toLowerCase() === email
    );
    if (duplicateEmail) {
      return `Email ${email} is already registered to "${duplicateEmail.customer_name}".`;
    }
  }

  return null;
}

export function validateSalesOrderForm({
  customerId,
  warehouseId,
  orderDate,
  expectedDeliveryDate,
  items = [],
}) {
  if (!customerId) return "Please select a customer.";
  if (!warehouseId) return "Please select a warehouse.";
  if (!orderDate) return "Order date is required.";
  if (expectedDeliveryDate && expectedDeliveryDate < orderDate) {
    return "Expected delivery date cannot be earlier than the order date.";
  }

  if (!Array.isArray(items) || items.length === 0) {
    return "Add at least one product to the sales order.";
  }

  const seenProducts = new Set();

  for (let idx = 0; idx < items.length; idx += 1) {
    const item = items[idx];
    const rowLabel = `Line ${idx + 1}`;

    if (!item.product_id) {
      return `${rowLabel}: Please select a product.`;
    }
    if (seenProducts.has(String(item.product_id))) {
      return `${rowLabel}: Duplicate product selected. Combine quantities on one line.`;
    }
    seenProducts.add(String(item.product_id));

    const qty = Number(item.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      return `${rowLabel}: Quantity must be greater than 0.`;
    }

    const price = Number(item.unit_price);
    if (!Number.isFinite(price) || price < 0) {
      return `${rowLabel}: Unit selling price cannot be negative.`;
    }

    const discount = Number(item.discount_percent || 0);
    if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
      return `${rowLabel}: Discount must be between 0% and 100%.`;
    }

    const gst = Number(item.gst_rate || 0);
    if (!Number.isFinite(gst) || gst < 0 || gst > 100) {
      return `${rowLabel}: GST rate must be between 0% and 100%.`;
    }
  }

  return null;
}

export function validatePaymentForm({
  invoice,
  amount,
  paymentMethod,
  paymentDate,
}) {
  if (!invoice) return "Please select an invoice.";
  if (invoice.status !== "Issued") {
    return "Payments can only be recorded for issued invoices.";
  }

  const balance = roundMoney(invoice.balance_due);
  if (balance <= 0 || invoice.payment_status === "Paid") {
    return "This invoice is already fully paid.";
  }

  const paidAmount = roundMoney(amount);
  if (!Number.isFinite(paidAmount) || paidAmount <= 0) {
    return "Payment amount must be greater than zero.";
  }

  if (paidAmount > balance) {
    return `Payment amount (${formatCurrency(paidAmount)}) exceeds outstanding balance (${formatCurrency(balance)}).`;
  }

  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    return "Please select a valid payment method.";
  }

  if (!paymentDate) {
    return "Payment date is required.";
  }

  return null;
}

export function getPaymentStatus(
  grandTotal,
  amountPaid,
  invoiceStatus = "Issued"
) {
  if (invoiceStatus === "Cancelled") return "Cancelled";
  const total = roundMoney(grandTotal);
  const paid = roundMoney(amountPaid);
  if (paid <= 0) return "Unpaid";
  if (paid >= total) return "Paid";
  return "Partially Paid";
}

/**
 * Checks whether requested line quantities are available in the selected warehouse.
 */
export function checkStockAvailability(
  items = [],
  stockRows = [],
  warehouseId,
  products = []
) {
  if (!warehouseId) return [];

  const stockLookup = new Map();
  stockRows.forEach((row) => {
    if (String(row.warehouse_id) === String(warehouseId)) {
      stockLookup.set(String(row.product_id), Number(row.current_stock || 0));
    }
  });

  const productLookup = new Map();
  products.forEach((p) => productLookup.set(String(p.id), p));

  const shortages = [];

  items.forEach((item) => {
    if (!item.product_id) return;
    const qty = Number(item.quantity || 0);
    const available = stockLookup.get(String(item.product_id)) ?? 0;

    if (qty > available) {
      const product = productLookup.get(String(item.product_id));
      shortages.push({
        product_id: item.product_id,
        product_name:
          item.product_name || product?.name || `Product #${item.product_id}`,
        required: qty,
        available,
        shortage: roundMoney(qty - available),
      });
    }
  });

  return shortages;
}

/**
 * Maps a friendly message for common PostgreSQL/Supabase errors.
 */
export function formatSalesError(error, fallback = "Operation failed.") {
  if (!error) return fallback;
  const code = error.code;
  const message = error.message || fallback;

  if (code === "23505") {
    if (message.includes("uq_customers_name")) {
      return "A customer with this name already exists.";
    }
    if (message.includes("uq_customers_gstin")) {
      return "A customer with this GSTIN is already registered.";
    }
    if (message.includes("uq_customers_email")) {
      return "A customer with this email is already registered.";
    }
    if (message.includes("sales_orders_sales_order_id") || message.includes("invoices_sales_order_id")) {
      return "An invoice already exists for this sales order.";
    }
    if (message.includes("idempotency_key") || message.includes("stock_deduction_key")) {
      return "Duplicate submission detected. Please refresh and check the latest status.";
    }
  }

  return message;
}

/**
 * Groups non-cancelled sales orders by daily, weekly (ISO week start Monday), or monthly key.
 */
export function groupSalesByPeriod(orders = [], period = "daily") {
  const buckets = new Map();

  orders
    .filter((o) => o && o.status !== "Cancelled")
    .forEach((order) => {
      const rawDate = order.order_date || order.created_at;
      if (!rawDate) return;
      const d = new Date(rawDate);
      if (Number.isNaN(d.getTime())) return;

      let key;
      let label;

      if (period === "monthly") {
        key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
        label = d.toLocaleDateString("en-IN", {
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        });
      } else if (period === "weekly") {
        const weekStart = new Date(
          Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
        );
        const day = weekStart.getUTCDay();
        const diff = day === 0 ? -6 : 1 - day;
        weekStart.setUTCDate(weekStart.getUTCDate() + diff);
        key = weekStart.toISOString().slice(0, 10);
        label = `Wk of ${weekStart.toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          timeZone: "UTC",
        })}`;
      } else {
        key = d.toISOString().slice(0, 10);
        label = d.toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        });
      }

      const current = buckets.get(key) || {
        key,
        label,
        orderCount: 0,
        subtotal: 0,
        discountTotal: 0,
        gstTotal: 0,
        grandTotal: 0,
      };

      current.orderCount += 1;
      current.subtotal = roundMoney(current.subtotal + Number(order.subtotal || 0));
      current.discountTotal = roundMoney(
        current.discountTotal + Number(order.discount_total || 0)
      );
      current.gstTotal = roundMoney(current.gstTotal + Number(order.gst_total || 0));
      current.grandTotal = roundMoney(
        current.grandTotal + Number(order.grand_total || 0)
      );

      buckets.set(key, current);
    });

  return Array.from(buckets.values()).sort((a, b) => a.key.localeCompare(b.key));
}
