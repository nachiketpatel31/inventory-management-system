/**
 * Shared formatting, calculation, validation, and CSV export helpers
 * for StockPilot Purchase Management (Member 2).
 */

export const PO_STATUSES = [
  "Draft",
  "Pending",
  "Approved",
  "Partially Received",
  "Received",
  "Cancelled",
];

export const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export const EMAIL_REGEX = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;

export const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

export function roundMoney(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

export function formatCurrency(value) {
  return `₹${Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatQuantity(value) {
  return Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  });
}

export function formatDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("en-IN", {
    dateStyle: "medium",
  });
}

export function formatDateTime(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function calculateLineAmounts(quantity, unitPrice, gstRate) {
  const qty = Number(quantity || 0);
  const price = Number(unitPrice || 0);
  const gst = Number(gstRate || 0);

  if (!Number.isFinite(qty) || qty < 0 || !Number.isFinite(price) || price < 0) {
    return { lineSubtotal: 0, lineGst: 0, lineTotal: 0 };
  }

  const safeGst = Number.isFinite(gst) && gst >= 0 ? gst : 0;
  const lineSubtotal = roundMoney(qty * price);
  const lineGst = roundMoney((lineSubtotal * safeGst) / 100);
  const lineTotal = roundMoney(lineSubtotal + lineGst);

  return { lineSubtotal, lineGst, lineTotal };
}

export function calculateOrderTotals(items = []) {
  return items.reduce(
    (acc, item) => {
      const { lineSubtotal, lineGst, lineTotal } = calculateLineAmounts(
        item.quantity,
        item.unit_price,
        item.gst_rate
      );
      return {
        subtotal: roundMoney(acc.subtotal + lineSubtotal),
        gstTotal: roundMoney(acc.gstTotal + lineGst),
        grandTotal: roundMoney(acc.grandTotal + lineTotal),
      };
    },
    { subtotal: 0, gstTotal: 0, grandTotal: 0 }
  );
}

export function validateSupplierForm(formData, existingSuppliers = [], editingId = null) {
  const companyName = (formData.company_name || "").trim();
  const contactPerson = (formData.contact_person || "").trim();
  const phone = (formData.phone || "").trim();
  const email = (formData.email || "").trim().toLowerCase();
  const gstin = (formData.gstin || "").trim().toUpperCase();

  if (!companyName) return "Company name is required.";
  if (!contactPerson) return "Contact person is required.";
  if (!phone) return "Phone number is required.";
  if (!PHONE_REGEX.test(phone)) {
    return "Enter a valid phone number (7-20 digits/characters).";
  }
  if (email && !EMAIL_REGEX.test(email)) {
    return "Enter a valid email address.";
  }
  if (gstin && !GSTIN_REGEX.test(gstin)) {
    return "Enter a valid 15-character GSTIN (e.g., 27AABCU9603R1ZM).";
  }

  const duplicateCompany = existingSuppliers.find(
    (s) =>
      String(s.id) !== String(editingId) &&
      (s.company_name || "").trim().toLowerCase() === companyName.toLowerCase()
  );
  if (duplicateCompany) {
    return `A supplier named "${duplicateCompany.company_name}" already exists.`;
  }

  if (gstin) {
    const duplicateGstin = existingSuppliers.find(
      (s) =>
        String(s.id) !== String(editingId) &&
        (s.gstin || "").trim().toUpperCase() === gstin
    );
    if (duplicateGstin) {
      return `GSTIN ${gstin} is already registered to "${duplicateGstin.company_name}".`;
    }
  }

  if (email) {
    const duplicateEmail = existingSuppliers.find(
      (s) =>
        String(s.id) !== String(editingId) &&
        (s.email || "").trim().toLowerCase() === email
    );
    if (duplicateEmail) {
      return `Email ${email} is already registered to "${duplicateEmail.company_name}".`;
    }
  }

  return null;
}

export function exportCSV(filename, headers, rows) {
  const escapeCSV = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;

  const csvContent = [
    headers.map(escapeCSV).join(","),
    ...rows.map((row) => row.map(escapeCSV).join(",")),
  ].join("\r\n");

  const blob = new Blob(["\uFEFF" + csvContent], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function generateIdempotencyKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Computes restocking status and suggested reorder quantity, accounting
 * for existing stock and outstanding (unreceived) quantities on open POs.
 */
export function calculateRestockSuggestion({
  currentStock,
  reorderLevel,
  onOrderQty = 0,
}) {
  const stock = Number(currentStock || 0);
  const reorder = Math.max(0, Number(reorderLevel || 0));
  const onOrder = Math.max(0, Number(onOrderQty || 0));
  const effectiveStock = stock + onOrder;

  let stockStatus = "In Stock";
  if (stock <= 0) {
    stockStatus = "Out of Stock";
  } else if (stock <= reorder) {
    stockStatus = "Low Stock";
  }

  const needsAttention = stock <= 0 || stock <= reorder;
  if (!needsAttention) {
    return {
      stockStatus,
      effectiveStock,
      suggestedQty: 0,
      urgency: "Normal",
      alreadyCovered: false,
    };
  }

  // Target stock level gives a 2x reorder buffer (minimum 1 unit when reorder_level is 0)
  const targetStock = reorder > 0 ? reorder * 2 : 1;
  const rawSuggested = Math.max(0, targetStock - effectiveStock);
  const alreadyCovered = onOrder > 0 && effectiveStock > reorder;
  const suggestedQty = alreadyCovered ? 0 : Math.ceil(rawSuggested);

  let urgency = "Low Stock";
  if (alreadyCovered) {
    urgency = "Covered by Open PO";
  } else if (stock <= 0 && onOrder === 0) {
    urgency = "Urgent";
  } else if (stock <= 0) {
    urgency = "Critical (Partial On Order)";
  }

  return {
    stockStatus,
    effectiveStock,
    suggestedQty,
    urgency,
    alreadyCovered,
  };
}
