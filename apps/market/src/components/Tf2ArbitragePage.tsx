import { useCallback, useEffect, useState } from "react";

type Tf2Tool = {
  name: string;
  marketHashName: string;
  imageUrl: string | null;
  steamPriceRub: number;
  listings: number;
};

type Tf2RefRate = {
  keyPriceRub: number;
  keyPriceInRef: number;
  refRateRub: number;
};

type SteamSellOrder = { price: number; quantity: number };

const API = "http://localhost:4000";
const PAGE_SIZE = 50;

const STEAM_FEE_DIVISOR = 1.15;
const STEAM_FEE_MIN_RUB = 0.83;

const Spinner = ({ className = "" }: { className?: string }) => (
  <div
    className={`inline-block animate-spin rounded-full border-2 border-slate-600 border-t-emerald-400 ${className}`}
  />
);

const CardLoader = () => (
  <div className="flex justify-center py-1">
    <Spinner className="h-4 w-4" />
  </div>
);

const RefRateBlock = ({
  rate,
  onLoaded,
}: {
  rate: Tf2RefRate | null;
  onLoaded: (rate: Tf2RefRate) => void;
}) => {
  useEffect(() => {
    let alive = true;

    const load = async () => {
      try {
        const res = await fetch(`${API}/api/tf2/ref-rate`);
        if (!res.ok) return;
        const data = (await res.json()) as Tf2RefRate;
        if (alive) onLoaded(data);
      } catch {}
    };

    load();
    const timer = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  if (!rate) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#0b1524] px-5 py-8 text-center">
        <p className="text-sm text-slate-500">Курс рефа загружается…</p>
      </div>
    );
  }

  const stats = [
    { label: "Ключ (Steam)", value: rate.keyPriceRub.toFixed(2) },
    { label: "Ключ (BP buy)", value: `${rate.keyPriceInRef.toFixed(2)} ref` },
    { label: "Курс", value: `${rate.refRateRub} / ref` },
  ];

  return (
    <div>
      <h2 className="text-lg font-semibold text-white">Курс рефа</h2>
      <div className="mt-3 grid grid-cols-3 gap-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-slate-800 bg-[#0b1524] p-5"
          >
            <div className="text-sm text-slate-400">{stat.label}</div>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-emerald-400">
              {stat.value}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const Tf2ArbitragePage = () => {
  const [rate, setRate] = useState<Tf2RefRate | null>(null);
  const [sort, setSort] = useState<"price" | "quantity">("quantity");
  const [types, setTypes] = useState<string[]>([]);
  const [items, setItems] = useState<Tf2Tool[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(
    async (
      from: number,
      append: boolean,
      currentSort: "price" | "quantity",
      currentTypes: string[],
    ) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          start: String(from),
          limit: String(PAGE_SIZE),
          sort: currentSort,
          types: currentTypes.join(","),
        });

        const res = await fetch(`${API}/api/tf2/tools?${params}`);
        if (!res.ok) throw new Error("failed");
        const data = await res.json();

        setItems((prev) => (append ? [...prev, ...data.items] : data.items));
        setTotal(data.total);
        setOffset(from + data.items.length);
        setLoaded(true);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const reload = (nextSort: "price" | "quantity", nextTypes: string[]) => {
    setSort(nextSort);
    setTypes(nextTypes);
    setLoaded(false);
    setItems([]);
    setOffset(0);
    load(0, false, nextSort, nextTypes);
  };

  const changeSort = (value: "price" | "quantity") => reload(value, types);

  const toggleType = (value: string) => {
    const next = types.includes(value)
      ? types.filter((t) => t !== value)
      : [...types, value];
    reload(sort, next);
  };

  return (
    <div className="space-y-6">
      <RefRateBlock rate={rate} onLoaded={setRate} />

      <div>
        <h2 className="text-lg font-semibold text-white">TF2 арбитраж</h2>
        <p className="mt-1 text-sm text-slate-500">
          Предметы TF2 против buy-ордеров backpack.tf
        </p>
      </div>

      <div className="flex items-center gap-2">
        <select
          value={sort}
          onChange={(e) => changeSort(e.target.value as "price" | "quantity")}
          className="rounded border px-2 py-1"
        >
          <option value="quantity">Популярные</option>
          <option value="price">Дешёвые сначала</option>
        </select>

        {[
          { value: "tool", label: "Инструменты" },
          { value: "crate", label: "Ящики" },
        ].map(({ value, label }) => (
          <label
            key={value}
            className="flex cursor-pointer items-center gap-1 text-sm"
          >
            <input
              type="checkbox"
              checked={types.includes(value)}
              onChange={() => toggleType(value)}
            />
            {label}
          </label>
        ))}

        {loading && <Spinner className="h-5 w-5" />}
      </div>

      {items.length === 0 && !loading && (
        <button
          type="button"
          onClick={() => load(0, false, sort, types)}
          className="cursor-pointer rounded border px-4 py-2"
        >
          Загрузить предметы
        </button>
      )}

      <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4">
        {items.map((item) => (
          <Tf2Card key={item.marketHashName} item={item} rate={rate} />
        ))}
      </div>

      {loaded && items.length < total && (
        <button
          disabled={loading}
          onClick={() => load(offset, true, sort, types)}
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
    </div>
  );
};

const Tf2Card = ({
  item,
  rate,
}: {
  item: Tf2Tool;
  rate: Tf2RefRate | null;
}) => {
  const [bpRef, setBpRef] = useState<number | null | undefined>(undefined);
  const [sellData, setSellData] = useState<SteamSellOrder[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [showAllOrders, setShowAllOrders] = useState(false);

  const loadOrders = () => {
    setLoading(true);
    const name = encodeURIComponent(item.marketHashName);

    Promise.all([
      fetch(`${API}/api/tf2/bp-buy?name=${name}`).then((r) => r.json()),
      fetch(`${API}/api/steam-sell-orders?appid=440&name=${name}`).then((r) =>
        r.json(),
      ),
    ])
      .then(([bp, steam]) => {
        setBpRef(bp.bpBuyRef);
        setSellData(steam.sellOrders ?? []);
      })
      .finally(() => setLoading(false));
  };

  const bpCost = rate != null && bpRef != null ? bpRef * rate.refRateRub : null;

  return (
    <div className="relative rounded-lg border p-3">
      {item.listings > 0 && (
        <div className="absolute top-2 right-2 text-xs">📦 {item.listings}</div>
      )}

      {item.imageUrl && (
        <img
          src={item.imageUrl}
          alt={item.name}
          loading="lazy"
          className="mb-2 h-32 w-full object-contain"
        />
      )}

      <div className="mb-1 min-h-10 wrap-break-word font-semibold leading-snug">
        {item.name}
      </div>

      <div>{item.steamPriceRub.toLocaleString("ru-RU")}</div>

      {bpRef === undefined ? (
        <button
          type="button"
          onClick={loadOrders}
          disabled={loading}
          className="mt-1 cursor-pointer rounded border px-2 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? <CardLoader /> : "Сравнить с BP"}
        </button>
      ) : bpRef === null ? (
        <div className="text-sm opacity-60">Нет buy-ордеров на BP</div>
      ) : (
        <div className="mt-1 text-sm">
          <span className="font-semibold">{bpRef} ref</span>
          {bpCost != null && (
            <span className="ml-1 opacity-60">
              ≈{" "}
              {bpCost.toLocaleString("ru-RU", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </span>
          )}
          {sellData?.[0] != null &&
            bpCost != null &&
            bpCost > sellData[0].price && (
              <span
                className="ml-1 text-sm font-semibold"
                style={{ color: "#22c550" }}
              >
                (+
                {(
                  ((bpCost - sellData[0].price) / sellData[0].price) *
                  100
                ).toFixed(2)}
                %)
              </span>
            )}
        </div>
      )}

      {sellData != null && (
        <div className="mt-1 text-sm">
          {sellData.length === 0 ? (
            <div className="opacity-60">Ордеров на стиме нет</div>
          ) : (
            <>
              <div className="mt-1 flex items-center gap-2 text-xs opacity-50">
                <span className="w-16">Цена</span>
                <span className="w-10 text-center">Кол-во</span>
                <span className="w-20 text-right">Без комиссии</span>
                <span className="flex-1 text-right">Профит</span>
              </div>

              <div className="mt-1 space-y-1">
                {sellData
                  .slice(0, showAllOrders ? sellData.length : 5)
                  .map((order, index) => {
                    const net = steamNet(order.price);
                    const profit = bpCost != null ? net - bpCost : null;
                    const percent =
                      bpCost != null && bpCost > 0
                        ? ((net - bpCost) / bpCost) * 100
                        : null;

                    return (
                      <div key={index} className="flex items-center gap-2">
                        <span className="w-16 font-semibold tabular-nums">
                          {order.price.toLocaleString("ru-RU")}
                        </span>
                        <span className="w-10 text-center opacity-60">
                          × {order.quantity}
                        </span>
                        <span className="w-20 text-right tabular-nums opacity-60">
                          {net.toLocaleString("ru-RU", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </span>
                        {profit != null && (
                          <span
                            className="flex-1 text-right tabular-nums"
                            style={{
                              color: profit > 0 ? "#22c550" : "#ef4444",
                            }}
                          >
                            {profit > 0 ? "+" : ""}
                            {profit.toLocaleString("ru-RU", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                            {percent != null && (
                              <>
                                {" ("}
                                {percent > 0 ? "+" : ""}
                                {percent.toFixed(2)}%)
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    );
                  })}
              </div>

              {sellData.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAllOrders((prev) => !prev)}
                  className="mt-1 cursor-pointer text-xs text-violet-400 hover:text-violet-300"
                >
                  {showAllOrders
                    ? "Свернуть ▲"
                    : `Показать ещё ${Math.min(20, sellData.length) - 5} ▼`}
                </button>
              )}
            </>
          )}
        </div>
      )}

      <div className="mt-2 flex gap-3 text-sm">
        <button
          type="button"
          onClick={() =>
            window.open(
              `https://steamcommunity.com/market/listings/440/${encodeURIComponent(item.marketHashName)}`,
              "_blank",
              "noopener,noreferrer",
            )
          }
          className="cursor-pointer text-emerald-400 hover:underline"
        >
          Steam
        </button>
        <button
          type="button"
          onClick={() => {
            const m = item.marketHashName.match(/\sSeries\s#(\d+)$/i);
            let name = item.marketHashName.replace(
              /^(?:Professional |Specialized )?Killstreak (?!Kit|Faber)/,
              "",
            );
            let quality = "Unique";
            for (const q of [
              "Unusual",
              "Strange",
              "Genuine",
              "Vintage",
              "Haunted",
              "Collector's",
            ]) {
              if (name.startsWith(`${q} `)) {
                quality = q;
                name = name.slice(q.length + 1);
                break;
              }
            }
            const url = m
              ? `https://backpack.tf/stats/${quality}/${encodeURIComponent(
                  name.slice(0, name.length - m[0].length),
                )}/Tradable/Craftable/${m[1]}`
              : `https://backpack.tf/stats/${quality}/${encodeURIComponent(name)}/Tradable/Craftable`;

            window.open(url, "_blank", "noopener,noreferrer");
          }}
          className="cursor-pointer text-emerald-400 hover:underline"
        >
          backpack.tf
        </button>
      </div>
    </div>
  );
};

const steamNet = (price: number): number => {
  let net = price / STEAM_FEE_DIVISOR;

  for (let i = 0; i < 3; i++) {
    const steamFee = Math.max(Math.floor(net * 5) / 100, STEAM_FEE_MIN_RUB);
    const gameFee = Math.max(Math.floor(net * 10) / 100, STEAM_FEE_MIN_RUB);
    net = price - steamFee - gameFee;
  }

  return Math.max(0, net);
};
