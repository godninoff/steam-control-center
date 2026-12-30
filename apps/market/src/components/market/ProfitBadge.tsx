import type { ItemAnalytics } from "../../model/types";

export const ProfitBadge = ({
  a,
  className = "absolute top-2 left-2",
}: {
  a?: ItemAnalytics;
  className?: string;
}) => {
  if (!a) return null;

  if (a.profit == null) {
    return (
      <span
        className={`${className} rounded-full px-2 py-0.5 text-xs font-semibold`}
        style={{ background: "rgba(148,163,184,.15)", color: "#94a3b8" }}
      >
        нет данных
      </span>
    );
  }

  const pos = a.profit >= 0;

  return (
    <span
      className={`${className} rounded-full px-2 py-0.5 text-xs font-semibold`}
      style={{
        background: pos ? "rgba(34,197,94,.15)" : "rgba(239,68,68,.15)",
        color: pos ? "#22c55e" : "#ef4444",
      }}
    >
      {pos ? "+" : ""}
      {a.profit.toFixed(1)}% · {a.buyCount}/нед
    </span>
  );
};
