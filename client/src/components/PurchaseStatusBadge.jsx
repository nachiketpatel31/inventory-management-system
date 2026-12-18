function PurchaseStatusBadge({ status }) {
  const slug = String(status || "")
    .toLowerCase()
    .replace(/\s+/g, "-");

  return (
    <span className={`purchase-badge ${slug}`}>
      {status || "Unknown"}
    </span>
  );
}

export default PurchaseStatusBadge;
