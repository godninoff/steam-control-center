export const parsePrice = (s: string | null): number | null => {
  if (!s) return null;
  const cleaned = s
    .replace(/\u00A0/g, "")
    .replace(/\s/g, "")
    .replace(",", ".");
  const m = cleaned.match(/-?\d+(\.\d+)?/);
  return m ? Number.parseFloat(m[0]) : null;
};

export const pct = (net: number, buyPrice: number): number =>
  ((net - buyPrice) / buyPrice) * 100;

export const fmtPct = (v: number): { text: string; color: string } => {
  const rounded = v >= 0 ? Math.floor(v * 10) / 10 : Math.ceil(v * 10) / 10;
  return {
    text: `${rounded > 0 ? "+" : ""}${rounded.toFixed(1)}%`,
    color: rounded >= 0 ? "#2ecc71" : "#e74c3c",
  };
};
