import { formatCurrency } from "../utils/salesHelpers";

/**
 * Lightweight responsive SVG bar chart with zero external chart libraries.
 */
function SalesChart({
  data = [],
  title = "",
  valueFormatter = formatCurrency,
  color = "#2563eb",
}) {
  if (!Array.isArray(data) || data.length === 0) {
    return (
      <div className="sales-chart-empty">
        No chart data available for the selected filters.
      </div>
    );
  }

  const maxValue = Math.max(
    ...data.map((d) => Number(d.value || 0)),
    1
  );

  const barWidth = 52;
  const gap = 22;
  const paddingX = 28;
  const chartHeight = 180;
  const labelHeight = 46;
  const topPadding = 26;
  const totalWidth = Math.max(
    520,
    paddingX * 2 + data.length * (barWidth + gap)
  );
  const svgHeight = topPadding + chartHeight + labelHeight;

  return (
    <div className="sales-chart-wrapper">
      {title && (
        <h3 style={{ margin: "0 0 10px", fontSize: "14px", color: "#334155" }}>
          {title}
        </h3>
      )}

      <svg
        width="100%"
        viewBox={`0 0 ${totalWidth} ${svgHeight}`}
        style={{ maxWidth: `${totalWidth}px`, display: "block" }}
        role="img"
        aria-label={title || "Sales bar chart"}
      >
        {/* Baseline */}
        <line
          x1={paddingX - 8}
          y1={topPadding + chartHeight}
          x2={totalWidth - paddingX + 8}
          y2={topPadding + chartHeight}
          stroke="#cbd5e1"
          strokeWidth="1"
        />

        {data.map((item, idx) => {
          const val = Math.max(0, Number(item.value || 0));
          const height = Math.max(2, (val / maxValue) * (chartHeight - 10));
          const x = paddingX + idx * (barWidth + gap);
          const y = topPadding + chartHeight - height;
          const shortLabel =
            String(item.label || "").length > 10
              ? `${String(item.label).slice(0, 9)}…`
              : item.label;

          return (
            <g key={`${item.label}-${idx}`}>
              <title>
                {item.label}: {valueFormatter(val)}
              </title>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={height}
                rx="6"
                fill={color}
                opacity="0.9"
              />
              <text
                x={x + barWidth / 2}
                y={y - 6}
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                fill="#1e293b"
              >
                {val >= 100000
                  ? `${(val / 100000).toFixed(1)}L`
                  : val >= 1000
                    ? `${(val / 1000).toFixed(1)}k`
                    : Math.round(val)}
              </text>
              <text
                x={x + barWidth / 2}
                y={topPadding + chartHeight + 18}
                textAnchor="middle"
                fontSize="10"
                fill="#64748b"
              >
                {shortLabel}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default SalesChart;
