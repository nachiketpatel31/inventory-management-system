function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  confirmVariant = "primary",
  loading = false,
  reasonLabel = "",
  reasonValue = "",
  onReasonChange = null,
  reasonRequired = false,
  onCancel,
  onConfirm,
}) {
  if (!open) return null;

  const confirmClass =
    confirmVariant === "danger"
      ? "purchase-danger-button"
      : confirmVariant === "success"
        ? "purchase-success-button"
        : "save-product-button";

  const canConfirm =
    !loading && (!reasonRequired || String(reasonValue || "").trim().length > 0);

  return (
    <div className="purchase-modal-backdrop" role="dialog" aria-modal="true">
      <div className="purchase-modal compact">
        <div className="purchase-modal-header">
          <h3>{title}</h3>
          <button
            type="button"
            className="purchase-secondary-button"
            onClick={onCancel}
            disabled={loading}
          >
            ✕
          </button>
        </div>

        <p style={{ color: "#475569", fontSize: "14px", lineHeight: 1.6, marginBottom: "18px" }}>
          {message}
        </p>

        {reasonLabel && (
          <div className="product-form-group" style={{ marginBottom: "18px" }}>
            <label>
              {reasonLabel} {reasonRequired ? "*" : ""}
            </label>
            <textarea
              rows={3}
              value={reasonValue}
              onChange={(e) => onReasonChange?.(e.target.value)}
              placeholder="Enter details..."
            />
          </div>
        )}

        <div className="product-form-actions">
          <button
            type="button"
            className="cancel-form-button"
            onClick={onCancel}
            disabled={loading}
          >
            Cancel
          </button>

          <button
            type="button"
            className={confirmClass}
            onClick={onConfirm}
            disabled={!canConfirm}
          >
            {loading ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default ConfirmDialog;
