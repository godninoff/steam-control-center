import { useEffect, useMemo, useState } from "react";
import { useLots } from "../hooks/useLots";
import type { Lot } from "../hooks/useLots";
import { getMarketHistory } from "../model/repository";
import type { MarketHistoryItem } from "../model/types";

const IS_UAH = import.meta.env.VITE_UAH === "1";
const API = "http://localhost:4000";

type PriceCellProps = {
  mine: number;
  market: number | null;
};

type PurchaseCellProps = PriceCellProps & {
  prices: number[] | undefined;
};

type ColumnDef = {
  label: string;
  hint?: string;
  align?: "right" | "center";
};

const CARD = "rounded-xl border border-slate-800 bg-[#0b1524]";
const CELL = "px-5 py-4";
const CELL_RIGHT = `${CELL} text-right`;
const TABLE_HEAD =
  "border-b border-slate-800 bg-slate-900/60 text-xs uppercase text-slate-500";
const NUM = "tabular-nums";
const MUTED = "text-slate-600";

const ALIGN: Record<NonNullable<ColumnDef["align"]>, string> = {
  right: "text-right",
  center: "text-center",
};

const BADGE =
  "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1";

const formatPrice = (price: number) =>
  new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(price);

const money = (price: number) => `${formatPrice(price)} ₽`;

const pct = (base: number, target: number) =>
  ((base / target - 1) * 100).toFixed(1);

const marginPct = (base: number, target: number) =>
  `${base >= target ? "+" : ""}${pct(base, target)}%`;

const marginClass = (base: number, target: number) =>
  base >= target ? "text-emerald-400" : "text-rose-400";

const StatusBadge = ({ position }: { position: number }) => {
  if (!position) {
    return (
      <span className={`${BADGE} bg-slate-800 text-slate-400 ring-slate-700`}>
        Оффлайн
      </span>
    );
  }
  if (position === 1) {
    return (
      <span
        className={`${BADGE} gap-1.5 bg-emerald-500/10 text-emerald-400 ring-emerald-500/30`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
        Лот №1 — первым
      </span>
    );
  }
  return (
    <span className={`${BADGE} bg-sky-500/10 text-sky-400 ring-sky-500/30`}>
      В очереди: #{position}
    </span>
  );
};

const PriceCell = ({ mine, market }: PriceCellProps) => {
  if (market == null) {
    return <span className={MUTED}>—</span>;
  }
  const diff = mine - market;
  if (diff <= 0) {
    return (
      <span className={`font-semibold ${NUM} text-emerald-400`}>
        {money(market)}
      </span>
    );
  }
  return (
    <span className={NUM}>
      {money(market)}
      <span className="ml-1.5 text-xs text-rose-400">+{money(diff)}</span>
    </span>
  );
};

const PurchaseCell = ({ prices, mine, market }: PurchaseCellProps) => {
  if (!prices?.length) {
    return <span className={MUTED}>—</span>;
  }
  const avg = prices.reduce((sum, p) => sum + p, 0) / prices.length;
  return (
    <span className="flex flex-col items-end">
      {prices.map((p, i) => (
        <span key={i} className={`whitespace-nowrap ${NUM} text-slate-400`}>
          {money(p)}
          <span
            className={`ml-2 text-xs font-semibold ${marginClass(mine, p)}`}
          >
            {marginPct(mine, p)}
          </span>
          {market != null && (
            <span className={`ml-1.5 text-xs ${marginClass(market, p)}`}>
              {marginPct(market, p)}
            </span>
          )}
        </span>
      ))}
      <span
        className={`mt-0.5 whitespace-nowrap text-xs font-semibold ${NUM} text-slate-300`}
      >
        ср. {money(avg)}
        <span className={`ml-2 ${marginClass(mine, avg)}`}>
          {marginPct(mine, avg)}
        </span>
        {market != null && (
          <span className={`ml-1.5 ${marginClass(market, avg)}`}>
            {marginPct(market, avg)}
          </span>
        )}
      </span>
    </span>
  );
};

const dateTs = (date: string): number => {
  const m = date.match(/(\d{2})\.(\d{2})\.(\d{4}), (\d{2}):(\d{2}):(\d{2})/);
  return m
    ? new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +m[6]).getTime()
    : 0;
};

const COLUMNS: ColumnDef[] = [
  { label: "Предмет" },
  { label: "Моя цена на маркете КС", align: "right" },
  {
    label: "Мин. цена маркета КС",
    hint: "в скобках: маржа моей цены к мин. цене",
    align: "right",
  },
  {
    label: "Покупка (Steam)",
    hint: "первая цифра: моя цена к покупке · вторая: мин. цена к покупке",
    align: "right",
  },
  { label: "Позиция", align: "center" },
];

export const LotsTable = () => {
  const { lots, error, reload } = useLots(30000);
  const [history, setHistory] = useState<MarketHistoryItem[]>([]);

  const [rate, setRate] = useState(1);

  useEffect(() => {
    const steamId = localStorage.getItem("steamId");
    if (!steamId) return;

    let alive = true;

    (async () => {
      let start = 0;

      while (alive) {
        try {
          const { items, nextStart } = await getMarketHistory(steamId, start);
          if (!alive) return;
          setHistory((prev) => [...prev, ...items]);
          if (nextStart == null) break;
          start = nextStart;
        } catch {
          break;
        }
      }
    })();

    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!IS_UAH) return;
    fetch("https://www.cbr-xml-daily.ru/daily_json.js")
      .then((r) => r.json())
      .then((data) => {
        const uah = data.Valute?.UAH;
        if (uah?.Value && uah.Nominal) setRate(uah.Value / uah.Nominal);
      })
      .catch(() => {});
  }, []);

  const toRub = (item: MarketHistoryItem): number | null =>
    typeof item.received === "number" ? item.received * rate : null;

  const purchaseStats = useMemo(() => {
    const byName = new Map<string, MarketHistoryItem[]>();
    for (const item of history) {
      if (item.type !== "buy" || !item.marketHashName) continue;
      const arr = byName.get(item.marketHashName) ?? [];
      arr.push(item);
      byName.set(item.marketHashName, arr);
    }
    const map = new Map<string, number[]>();
    for (const [name, items] of byName) {
      const prices = items
        .sort((a, b) => dateTs(b.date) - dateTs(a.date))
        .slice(0, 3)
        .map(toRub)
        .filter((p): p is number => p !== null);
      map.set(name, prices);
    }
    return map;
  }, [history, rate]);

  const totalValue = lots.reduce((sum, lot) => sum + lot.price, 0);
  const firstInQueue = lots.filter((lot) => lot.position === 1).length;
  const aboveMarket = lots.filter(
    (lot) => lot.market_price != null && lot.price > lot.market_price,
  ).length;

  const summary = [
    { label: "Лотов", value: String(lots.length), valueClass: "text-white" },
    {
      label: "На сумму",
      value: money(totalValue),
      valueClass: `text-white ${NUM}`,
    },
    {
      label: "Первые в очереди",
      value: String(firstInQueue),
      valueClass: "text-emerald-400",
    },
    {
      label: "Выше рынка",
      value: String(aboveMarket),
      valueClass: "text-rose-400",
    },
  ];

  const bumpLot = async (lot: Lot) => {
    const base = Math.min(lot.price, lot.market_price ?? lot.price);
    const newPrice = Math.max(1, base - 0.01);
    if (newPrice >= lot.price) return;

    try {
      const res = await fetch(
        `${API}/api/set-price/${lot.item_id}/${newPrice}`,
      );
      if (!res.ok) throw new Error(`status ${res.status}`);
      reload();
    } catch (e) {
      console.error("set-price error:", e);
    }
  };

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 px-5 py-4 text-sm text-rose-300">
        Ошибка загрузки лотов market.csgo.com: {error}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summary.map(({ label, value, valueClass }) => (
          <div key={label} className={`${CARD} px-5 py-4`}>
            <p className="text-xs uppercase tracking-wide text-slate-500">
              {label}
            </p>
            <p className={`mt-1 text-2xl font-bold ${valueClass}`}>{value}</p>
          </div>
        ))}
      </div>

      <div className={`overflow-x-auto ${CARD}`}>
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h3 className="font-semibold text-white">Лоты market.csgo.com</h3>
            <p className="mt-1 text-sm text-slate-400">
              {lots.length
                ? "Зелёная маржа — продаёте дороже покупки в Steam"
                : "Лотов на продаже нет"}
            </p>
          </div>
          <button
            type="button"
            onClick={reload}
            className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-700"
          >
            Обновить
          </button>
        </div>

        {lots.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="font-medium text-slate-300">Пусто</p>
            <p className="mt-2 text-sm text-slate-500">
              Выставьте предметы на продажу в боте или через API
            </p>
          </div>
        ) : (
          <table className="w-full min-w-170 text-left text-sm">
            <thead className={TABLE_HEAD}>
              <tr>
                {COLUMNS.map(({ label, hint, align }) => (
                  <th
                    key={label}
                    className={`${CELL} ${align ? ALIGN[align] : ""}`}
                  >
                    <div>{label}</div>
                    {hint && (
                      <div className="mt-1 text-[13px] font-normal normal-case text-slate-600">
                        {hint}
                      </div>
                    )}
                  </th>
                ))}
                <th className={CELL}></th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-800/80">
              {lots.map((lot) => (
                <tr key={lot.id} className="transition hover:bg-slate-800/40">
                  <td className={CELL}>
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-linear-to-br from-slate-800 to-slate-900 ring-1 ring-slate-700/60">
                        <img
                          src={lot.image}
                          alt={lot.name}
                          loading="lazy"
                          className="h-9 w-auto"
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display =
                              "none";
                          }}
                        />
                      </div>
                      <a
                        href={lot.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-slate-200 transition hover:text-emerald-400"
                      >
                        {lot.name}
                      </a>
                    </div>
                  </td>

                  <td
                    className={`${CELL_RIGHT} text-base font-bold ${NUM} text-white`}
                  >
                    {money(lot.price)}
                  </td>
                  <td className={CELL_RIGHT}>
                    <PriceCell
                      mine={lot.price}
                      market={lot.market_price ?? null}
                    />
                  </td>
                  <td className={CELL_RIGHT}>
                    <PurchaseCell
                      prices={purchaseStats.get(lot.name)}
                      mine={lot.price}
                      market={lot.market_price ?? null}
                    />
                  </td>
                  <td className={`${CELL} text-center`}>
                    <StatusBadge position={lot.position} />
                  </td>
                  <td className={CELL_RIGHT}>
                    <button
                      type="button"
                      onClick={() => bumpLot(lot)}
                      disabled={lot.price <= 1}
                      className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                    >
                      Подогнать
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default LotsTable;
