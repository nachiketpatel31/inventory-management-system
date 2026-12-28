function SalesStatusBadge({ status }) {
  const normalized = String(status || "unknown")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");

  return (
    <span className={`sales-badge ${normalized}`}>
      {status || "Unknown"}
    </span>
  );
}

export default SalesStatusBadge;
