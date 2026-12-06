export type MarketInfo = {
  marketPriceRub: number | null;
  marketBuyOrderRub: number | null;
};

export type SteamInfo = {
  steamPriceRub: number | null;
};

export type PricePair = { uah: number; rub: number } | null;
type Diff = PricePair & { percent: number };
export const formatPrice = (price: number) =>
  new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(price);

export const pairToUah = (rub: number, rate: number) => ({
  uah: rub / rate,
  rub,
});

export const formatPair = ({ uah, rub }: { uah: number; rub: number }) => ({
  uah: `${formatPrice(uah)} ₴`,
  rub: `${formatPrice(rub)} ₽`,
});

export const PAIR_CELL = {
  uah: "tabular-nums text-slate-300",
  rub: "text-xs tabular-nums",
};

export const PAIR_CELL_MUTED = {
  uah: PAIR_CELL.uah,
  rub: "text-xs tabular-nums text-slate-500",
};

export const DIFF_CELL =
  "whitespace-nowrap px-5 py-4 text-right font-semibold tabular-nums";
export const DIFF_RUB = "text-xs font-normal text-slate-500";

export const diffColor = (diff: number) => (diff > 0 ? "#22c550" : "#ef4444");

export const signed = (value: number) => `${value > 0 ? "+" : ""}${value}`;

export const TABLE_CELL_RIGHT = "px-5 py-4 text-right";

export const PricePairCell = ({
  pair,
  muted = false,
}: {
  pair: PricePair;
  muted?: boolean;
}) => {
  const styles = muted ? PAIR_CELL_MUTED : PAIR_CELL;

  return (
    <td className={`${TABLE_CELL_RIGHT} whitespace-nowrap`}>
      {pair ? (
        <>
          <div className={styles.uah}>{formatPair(pair).uah}</div>
          <div className={styles.rub}>{formatPair(pair).rub}</div>
        </>
      ) : (
        "—"
      )}
    </td>
  );
};

export const DiffCell = ({ diff }: { diff: Diff | null }) =>
  diff ? (
    <td
      className={`${TABLE_CELL_RIGHT} whitespace-nowrap font-semibold tabular-nums`}
      style={{ color: diffColor(diff.uah) }}
    >
      <div>{signed(diff.uah)} ₴</div>
      <div className={DIFF_RUB}>
        {signed(diff.rub)} ₽ · {signed(diff.percent)}%
      </div>
    </td>
  ) : (
    <td
      className={`${TABLE_CELL_RIGHT} whitespace-nowrap font-semibold tabular-nums`}
    >
      —
    </td>
  );
