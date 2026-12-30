import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ItemImage from "./ItemImage";
import { ItemAnalytics, MarketItem, SteamSellOrder } from "../../model/types";
import { MarketDetail } from "./MarketDetail";
import { useRates } from "../../lib/currency";
const API = "http://localhost:4000";

const PAGE_SIZE = 50;
const STEAM_FEE_DIVISOR = 1.15;
const STEAM_FEE_MIN_RUB = 0.83;
const STEAM_ID = "76561198010948615";

const steamNet = (price: number): number => {
  let net = price / STEAM_FEE_DIVISOR;

  for (let i = 0; i < 3; i++) {
    const steamFee = Math.max(Math.floor(net * 5) / 100, STEAM_FEE_MIN_RUB);
    const gameFee = Math.max(Math.floor(net * 10) / 100, STEAM_FEE_MIN_RUB);
    net = price - steamFee - gameFee;
  }

  return Math.max(0, net);
};

const Spinner = ({ className = "" }: { className?: string }) => (
  <div
    className={`inline-block animate-spin rounded-full border-2 border-slate-600 border-t-emerald-400 ${className}`}
  />
);

const PageLoader = () => (
  <div className="flex items-center justify-center py-16">
    <div className="flex flex-col items-center gap-3">
      <Spinner className="h-10 w-10" />
      <span className="text-sm text-slate-400">Загружаем данные…</span>
    </div>
  </div>
);

const CardLoader = () => (
  <div className="flex justify-center py-1">
    <Spinner className="h-4 w-4" />
  </div>
);

const Sparkline = ({
  a,
  b,
  className = "h-9 w-full",
}: {
  a: number[];
  b: number[];
  className?: string;
}) => {
  const all = [...a, ...b].filter((v) => v > 0);
  if (all.length < 2) return null;

  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;
  const W = 200;
  const H = 36;

  const toPath = (arr: number[]) =>
    arr
      .map((v, i) => {
        const x = (i / Math.max(arr.length - 1, 1)) * W;
        const y = H - ((v - min) / span) * (H - 4) - 2;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={className}
      preserveAspectRatio="none"
    >
      <path d={toPath(a)} fill="none" stroke="#22c55e" strokeWidth="1.5" />
      <path d={toPath(b)} fill="none" stroke="#60a5fa" strokeWidth="1.5" />
    </svg>
  );
};

const ProfitBadge = ({
  a,
  item,
  className = "absolute top-2 left-2",
}: {
  a?: ItemAnalytics;
  item: MarketItem;
  className?: string;
}) => {
  const steamRub = item.steamPriceRub ?? null;

  const net = steamRub != null ? steamNet(steamRub) : null;
  const min = a?.stats?.marketMin7d ?? null;
  const roi =
    net != null && min != null && min > 0 ? ((net - min) / min) * 100 : null;

  if (!a) return null;

  const pill = (label: string, pos: boolean) => (
    <span
      className="rounded-full  text-xs font-semibold"
      style={{
        background: pos ? "rgba(34,197,94,.15)" : "rgba(239,68,68,.15)",
        color: pos ? "#22c55e" : "#ef4444",
      }}
    >
      {label}
    </span>
  );

  return (
    <div className={`${className} group relative flex w-fit gap-1`}>
      {a.profit == null ? (
        <span
          className="rounded-full text-xs font-semibold"
          style={{ background: "rgba(148,163,184,.15)", color: "#94a3b8" }}
        >
          нет данных
        </span>
      ) : (
        pill(
          `${a.profit >= 0 ? "+" : ""}${a.profit.toFixed(1)}% · ${a.buyCount}/нед`,
          a.profit >= 0,
        )
      )}

      {roi != null &&
        pill(`ROI ${roi >= 0 ? "+" : ""}${roi.toFixed(1)}%`, roi >= 0)}

      <span className="invisible absolute top-full left-0 z-20 mt-1 w-72 rounded-lg border border-slate-700 bg-slate-900 p-3 text-xs font-normal leading-relaxed text-slate-300 opacity-0 shadow-xl transition-opacity group-hover:visible group-hover:opacity-100">
        <b>Профит</b> — считается на бэкенде: медиана дневных цен Steam за 30
        дней без комиссии, делённая на k-ю самую дешёвую покупку маркета за 7
        дней (k = 5% от числа продаж).
        <br />
        <br />
        <b>ROI</b> — считается на фронте: (Steam без комиссии − мин. продажа за
        7 дней) ÷ мин. продажа × 100.
      </span>
    </div>
  );
};

const SellOrderRow = ({
  order,
  marketPriceRub,
  index,
  toRub,
}: {
  order: SteamSellOrder;
  marketPriceRub: number;
  index: number;
  toRub: (n: number) => number;
}) => {
  const rubPrice = toRub(order.price);
  const diff = marketPriceRub - rubPrice;
  const net = steamNet(rubPrice);
  const netPercent =
    marketPriceRub > 0 ? ((net - marketPriceRub) / marketPriceRub) * 100 : null;
  const percent = marketPriceRub > 0 ? (diff / marketPriceRub) * 100 : null;

  return (
    <div>
      {index + 1}.{" "}
      <span
        className="font-semibold"
        style={{ color: diff > 0 ? "#22c550" : "#ef4444" }}
      >
        {rubPrice.toLocaleString("ru-RU")} ₽
      </span>
      <span className="ml-1 font-normal opacity-60">× {order.quantity}</span>
      {percent != null && (
        <span
          className="ml-1 text-sm font-normal"
          style={{ color: diff > 0 ? "#22c550" : "#ef4444" }}
        >
          ({diff > 0 ? "+" : ""}
          {percent.toFixed(2)}%)
        </span>
      )}
      {netPercent != null && (
        <span
          className="ml-1 text-sm font-normal"
          style={
            netPercent > 20
              ? { color: "#22c550", fontWeight: 600 }
              : { opacity: 0.6 }
          }
        >
          ({netPercent > 0 ? "+" : ""}
          {netPercent.toFixed(2)}%)
        </span>
      )}
    </div>
  );
};

export const MarketTab = () => {
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [selected, setSelected] = useState<MarketItem | null>(null);

  const [applied, setApplied] = useState<{ min: string; max: string } | null>(
    null,
  );

  const [items, setItems] = useState<MarketItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [onlyCases, setOnlyCases] = useState(false);
  const [analytics, setAnalytics] = useState<Record<string, ItemAnalytics>>({});
  const [pendingAnalytics, setPendingAnalytics] = useState(false);

  const toRub = (n: number) => n;

  const refreshAnalytics = useCallback(async (names: string[]) => {
    if (names.length === 0) return;

    try {
      const res = await fetch(`${API}/api/analytics-batch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ names, steamId: STEAM_ID }),
      }).then((r) => r.json());

      setAnalytics((prev) => ({ ...prev, ...res.items }));
      setPendingAnalytics(Boolean(res.pending));
    } catch {
      setPendingAnalytics(false);
    }
  }, []);

  useEffect(() => {
    if (!pendingAnalytics) return;

    const t = setInterval(() => {
      refreshAnalytics(items.map((i) => i.marketHashName));
    }, 15000);

    return () => clearInterval(t);
  }, [pendingAnalytics, items, refreshAnalytics]);

  const load = useCallback(
    async (
      from: number,
      append: boolean,
      filters: { min: string; max: string },
    ) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          appid: "730",
          minPrice: filters.min,
          maxPrice: filters.max,
          limit: String(PAGE_SIZE),
          offset: String(from),
        });

        const res = await fetch(`${API}/api/market-items?${params}`);
        const data = await res.json();

        setItems((prev) => (append ? [...prev, ...data.items] : data.items));
        setTotal(data.total);
        setOffset(from + data.items.length);
        setLoaded(true);

        const names = data.items.map((i: MarketItem) => i.marketHashName);
        void refreshAnalytics(names);
      } finally {
        setLoading(false);
      }
    },
    [refreshAnalytics],
  );

  const applyFilters = () => {
    if (!minPrice.trim() || !maxPrice.trim()) return;
    const filters = { min: minPrice, max: maxPrice };
    setApplied(filters);
    load(0, false, filters);
  };

  const visibleItems = useMemo(() => {
    if (!onlyCases) return items;
    const containerPattern = /\b(case|capsule|package|graffiti)\b/i;
    return items.filter((item) => containerPattern.test(item.marketHashName));
  }, [items, onlyCases]);

  return (
    <div className="p-4">
      <div className="mb-4 flex items-center gap-2">
        <input
          type="number"
          value={minPrice}
          onChange={(e) => setMinPrice(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && applyFilters()}
          placeholder="Цена от, ₽"
          className="rounded border px-2 py-1"
        />
        <input
          type="number"
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && applyFilters()}
          placeholder="до, ₽"
          className="rounded border px-2 py-1"
        />
        <button
          type="button"
          onClick={applyFilters}
          disabled={loading || !minPrice.trim() || !maxPrice.trim()}
          className="cursor-pointer rounded border px-3 py-1 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Применить
        </button>
        <label className="ml-4 flex items-center gap-1 text-sm">
          <input
            type="checkbox"
            checked={onlyCases}
            onChange={(e) => setOnlyCases(e.target.checked)}
          />
          Только кейсы
        </label>

        {loading && <Spinner className="h-5 w-5" />}
        {pendingAnalytics && <Spinner className="h-5 w-5" />}
      </div>

      {loading && !loaded ? (
        <PageLoader />
      ) : (
        <>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4">
            {visibleItems.map((item) => (
              <MarketCard
                key={item.marketHashName}
                item={item}
                analytics={analytics[item.marketHashName]}
                onSelect={setSelected}
                toRub={toRub}
              />
            ))}
          </div>

          {!loaded && (
            <div className="mt-4 text-sm opacity-60">
              Задай диапазон цен и нажми «Применить»
            </div>
          )}

          {loaded && applied && items.length < total && (
            <button
              disabled={loading}
              onClick={() => load(offset, true, applied)}
              className="mt-4 cursor-pointer rounded border px-4 py-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Подгрузить ещё {PAGE_SIZE}
            </button>
          )}

          {loaded && (
            <div className="mt-2 text-sm opacity-60">
              Показано {items.length} из {total}
            </div>
          )}
        </>
      )}

      {selected && (
        <MarketDetail
          item={selected}
          analytics={analytics[selected.marketHashName]}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
};

const MarketCard = ({
  item,
  analytics,
  onSelect,
  toRub,
}: {
  item: MarketItem;
  analytics?: ItemAnalytics;
  onSelect: (item: MarketItem) => void;
  toRub: (n: number) => number;
}) => {
  const [steamData, setSteamData] = useState<{
    buyOrderRub: number | null;
    buyOrders: number[];
  } | null>(null);
  const [loading, setLoading] = useState(false);

  const [sellData, setSellData] = useState<SteamSellOrder[] | null>(null);
  const [sellLoading, setSellLoading] = useState(false);
  const [showAllOrders, setShowAllOrders] = useState(false);

  const sellRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showAllOrders) return;
    const onDoc = (e: MouseEvent) => {
      if (sellRef.current && !sellRef.current.contains(e.target as Node)) {
        setShowAllOrders(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [showAllOrders]);

  const loadSteamData = () => {
    setLoading(true);

    fetch(
      `${API}/api/steam-buy-order?name=${encodeURIComponent(item.marketHashName)}`,
    )
      .then((r) => r.json())
      .then((d) => setSteamData(d))
      .finally(() => setLoading(false));
  };

  const loadSellData = () => {
    setSellLoading(true);

    fetch(
      `${API}/api/steam-sell-orders?name=${encodeURIComponent(item.marketHashName)}`,
    )
      .then((r) => r.json())
      .then((d) => setSellData(d.sellOrders ?? []))
      .finally(() => setSellLoading(false));
  };

  const profit =
    steamData?.buyOrderRub != null
      ? item.marketPriceRub - steamData.buyOrderRub
      : null;

  const profitPercent =
    profit != null && item.marketPriceRub > 0
      ? (profit / item.marketPriceRub) * 100
      : null;

  return (
    <div
      className="relative cursor-pointer rounded-lg border p-3 transition-colors hover:border-slate-500"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("button, a")) return;
        onSelect(item);
      }}
    >
      <ProfitBadge a={analytics} item={item} />
      {item.sales7d != null && (
        <div className="absolute top-2 right-2 text-xs">📈 {item.sales7d}</div>
      )}

      <ItemImage item={item} />

      <div className="mb-1 min-h-10 wrap-break-word font-semibold leading-snug">
        {item.marketHashName}
      </div>

      <div>{item.marketPriceRub.toLocaleString("ru-RU")} ₽</div>

      {steamData == null ? (
        <button
          type="button"
          onClick={loadSteamData}
          disabled={loading}
          className="mt-1 cursor-pointer rounded border px-2 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? <CardLoader /> : "Ордер стима"}
        </button>
      ) : (
        <>
          {steamData.buyOrders.length > 0 ? (
            <div className="mt-1 text-sm">
              <div className="opacity-60">Ордера стима:</div>
              {steamData.buyOrders.map((order, index) => {
                const diff = item.marketPriceRub - order;
                const percent =
                  item.marketPriceRub > 0
                    ? (diff / item.marketPriceRub) * 100
                    : null;

                return (
                  <div key={index}>
                    {index + 1}.{" "}
                    <span
                      className="font-semibold"
                      style={{ color: diff > 0 ? "#22c550" : "#ef4444" }}
                    >
                      {order.toLocaleString("ru-RU")} ₽
                    </span>
                    {percent != null && (
                      <span className="ml-1 text-sm font-normal opacity-60">
                        ({diff > 0 ? "+" : ""}
                        {percent.toFixed(2)}%)
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-sm opacity-60">Ордеров нет</div>
          )}

          {profit != null && (
            <div
              className="font-semibold"
              style={{ color: profit > 0 ? "#22c550" : "#ef4444" }}
            >
              Разница: {profit > 0 ? "+" : ""}
              {profit.toLocaleString("ru-RU", {
                minimumFractionDigits: 2,
              })}{" "}
              ₽
              {profitPercent != null && (
                <span className="ml-1 text-sm font-normal">
                  ({profitPercent > 0 ? "+" : ""}
                  {profitPercent.toFixed(2)}%)
                </span>
              )}
            </div>
          )}
        </>
      )}

      {sellData == null ? (
        <button
          type="button"
          onClick={loadSellData}
          disabled={sellLoading}
          className="mt-1 cursor-pointer rounded border px-2 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-50"
        >
          {sellLoading ? <CardLoader /> : "Автобай стима"}
        </button>
      ) : (
        sellData.length > 0 && (
          <div ref={sellRef} className="relative mt-1 text-sm">
            <div className="opacity-60">Автобай (покупка на Стиме):</div>

            {sellData.slice(0, 5).map((order, index) => (
              <SellOrderRow
                key={index}
                order={order}
                marketPriceRub={item.marketPriceRub}
                index={index}
                toRub={toRub}
              />
            ))}

            {sellData.length > 5 && !showAllOrders && (
              <button
                type="button"
                onClick={() => setShowAllOrders(true)}
                className="mt-1 cursor-pointer text-xs text-violet-400 hover:text-violet-300"
              >
                Показать ещё {Math.min(20, sellData.length) - 5} ▼
              </button>
            )}

            {sellData.length > 5 && showAllOrders && (
              <div className="absolute inset-x-0 top-full z-10 mt-1 rounded-lg border border-slate-700 bg-slate-900 p-2 shadow-xl">
                {sellData
                  .slice(5, Math.min(20, sellData.length))
                  .map((order, i) => (
                    <SellOrderRow
                      key={i}
                      order={order}
                      marketPriceRub={item.marketPriceRub}
                      index={i + 5}
                      toRub={toRub}
                    />
                  ))}
              </div>
            )}
          </div>
        )
      )}

      <div className="mt-2 flex gap-3 text-sm">
        <button
          type="button"
          onClick={() => {
            const wear = [
              ["Factory New", "WearCategory0"],
              ["Minimal Wear", "WearCategory1"],
              ["Field-Tested", "WearCategory2"],
              ["Well-Worn", "WearCategory3"],
              ["Battle-Scarred", "WearCategory4"],
            ].find(([label]) => item.marketHashName.includes(label));

            const params = new URLSearchParams({ appid: "730" });
            if (wear) params.set("category_Exterior", wear[1]);

            window.open(
              `https://steamcommunity.com/market/listings/730/${encodeURIComponent(item.marketHashName)}?${params}`,
              "_blank",
              "noopener,noreferrer",
            );
          }}
          className="cursor-pointer text-emerald-400 hover:underline"
        >
          Steam
        </button>

        <button
          type="button"
          onClick={() => {
            const firstWord = item.marketHashName.split(" ")[0];

            window.open(
              `https://market.csgo.com/en/${encodeURIComponent(firstWord)}/${encodeURIComponent(item.marketHashName)}`,
              "_blank",
              "noopener,noreferrer",
            );
          }}
          className="cursor-pointer text-emerald-400 hover:underline"
        >
          Маркет
        </button>
      </div>
    </div>
  );
};
