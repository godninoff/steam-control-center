import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type PriceChartProps = {
  market: number[];
  marketMin: number[];
  steam: number[];
  steamNet: number[];
  className?: string;
};

const buildData = (
  market: number[],
  marketMin: number[],
  steam: number[],
  steamNet: number[],
) => {
  const now = new Date();

  return market.map((v, i) => {
    const d = new Date(now);
    d.setDate(now.getDate() - (market.length - 1 - i));

    return {
      day: d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" }),
      market: v > 0 ? v : null,
      marketMin: marketMin[i] > 0 ? marketMin[i] : null,
      steam: steam[i] > 0 ? steam[i] : null,
      steamNet: steamNet[i] > 0 ? steamNet[i] : null,
    };
  });
};

const fmt = (v: number) =>
  `${v.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} ₽`;

const seriesName = (name: string) =>
  name === "market"
    ? "Маркет (средн.)"
    : name === "marketMin"
      ? "Маркет (мин.)"
      : name === "steamNet"
        ? "Steam (без комиссии)"
        : "Steam";

export const PriceChart = ({
  market,
  marketMin,
  steam,
  steamNet,
  className = "h-80 w-full",
}: PriceChartProps) => {
  const data = buildData(market, marketMin, steam, steamNet);
  const values = [...market, ...marketMin, ...steam, ...steamNet].filter(
    (v) => v > 0,
  );

  if (values.length < 2) {
    return <div className={className} />;
  }

  return (
    <div className={className}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{ top: 12, right: 12, bottom: 4, left: 4 }}
        >
          <XAxis
            dataKey="day"
            tick={{ fill: "#94a3b8", fontSize: 13 }}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={28}
          />
          <YAxis
            yAxisId="market"
            tick={{ fill: "#e2e8f0", fontSize: 13, fontWeight: 600 }}
            tickLine={false}
            axisLine={false}
            width={72}
            domain={["auto", "auto"]}
            tickFormatter={fmt}
          />
          <YAxis
            yAxisId="steam"
            orientation="right"
            tick={{ fill: "#93c5fd", fontSize: 13, fontWeight: 600 }}
            tickLine={false}
            axisLine={false}
            width={72}
            domain={["auto", "auto"]}
            tickFormatter={fmt}
          />
          <Tooltip
            contentStyle={{
              background: "#0f172a",
              border: "1px solid #475569",
              borderRadius: 8,
              fontSize: 14,
            }}
            labelStyle={{ color: "#f1f5f9", fontWeight: 600, fontSize: 14 }}
            itemStyle={{ fontSize: 14, padding: "2px 0" }}
            formatter={(value, name) => [
              fmt(Number(value ?? 0)),
              seriesName(String(name)),
            ]}
          />
          <Line
            yAxisId="market"
            type="monotone"
            dataKey="market"
            name="market"
            stroke="#34d399"
            strokeWidth={2.5}
            dot={{ r: 3, fill: "#34d399", strokeWidth: 0 }}
            activeDot={{ r: 5 }}
            connectNulls
          />
          <Line
            yAxisId="market"
            type="monotone"
            dataKey="marketMin"
            name="marketMin"
            stroke="#6ee7b7"
            strokeWidth={1.5}
            strokeDasharray="5 4"
            dot={false}
            activeDot={{ r: 4 }}
            connectNulls
          />
          <Line
            yAxisId="steam"
            type="monotone"
            dataKey="steam"
            name="steam"
            stroke="#60a5fa"
            strokeWidth={2.5}
            dot={{ r: 3, fill: "#60a5fa", strokeWidth: 0 }}
            activeDot={{ r: 5 }}
            connectNulls
          />
          <Line
            yAxisId="steam"
            type="monotone"
            dataKey="steamNet"
            name="steamNet"
            stroke="#93c5fd"
            strokeWidth={1.5}
            strokeDasharray="5 4"
            dot={false}
            activeDot={{ r: 4 }}
            connectNulls
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};
