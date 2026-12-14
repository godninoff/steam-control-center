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

const API = "http://localhost:4000";
const PAGE_SIZE = 50;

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
    { label: "Ключ (Steam)", value: `${rate.keyPriceRub.toFixed(2)} ₽` },
    { label: "Ключ (BP buy)", value: `${rate.keyPriceInRef.toFixed(2)} ref` },
    { label: "Курс", value: `${rate.refRateRub} ₽/ref` },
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
    ) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          start: String(from),
          limit: String(PAGE_SIZE),
          sort: currentSort,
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

  const changeSort = (value: "price" | "quantity") => {
    setSort(value);
    setLoaded(false);
    setItems([]);
    setOffset(0);
    load(0, false, value);
  };

  return (
    <div className="space-y-6">
      <RefRateBlock rate={rate} onLoaded={setRate} />

      <div>
        <h2 className="text-lg font-semibold text-white">TF2 арбитраж</h2>
        <p className="mt-1 text-sm text-slate-500">
          Инструменты TF2 от 2.50 ₽ против buy-ордеров backpack.tf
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
        {loading && <Spinner className="h-5 w-5" />}
      </div>

      {items.length === 0 && !loading && (
        <button
          type="button"
          onClick={() => load(0, false, sort)}
          className="cursor-pointer rounded border px-4 py-2"
        >
          Загрузить инструменты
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
          onClick={() => load(offset, true, sort)}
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
  const [loading, setLoading] = useState(false);

  const loadBpRef = () => {
    setLoading(true);

    fetch(
      `${API}/api/tf2/bp-buy?name=${encodeURIComponent(item.marketHashName)}`,
    )
      .then((r) => r.json())
      .then((d) => setBpRef(d.bpBuyRef))
      .finally(() => setLoading(false));
  };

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

      <div>{item.steamPriceRub.toLocaleString("ru-RU")} ₽</div>

      {bpRef === undefined ? (
        <button
          type="button"
          onClick={loadBpRef}
          disabled={loading}
          className="mt-1 cursor-pointer rounded border px-2 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? <CardLoader /> : "Цена в рефах"}
        </button>
      ) : bpRef === null ? (
        <div className="text-sm opacity-60">Ордеров нет</div>
      ) : (
        <RefResult item={item} bpRef={bpRef} rate={rate} />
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
          onClick={() =>
            window.open(
              `https://backpack.tf/classifieds?item=${encodeURIComponent(item.marketHashName)}`,
              "_blank",
              "noopener,noreferrer",
            )
          }
          className="cursor-pointer text-emerald-400 hover:underline"
        >
          backpack.tf
        </button>
      </div>
    </div>
  );
};

const RefResult = ({
  item,
  bpRef,
  rate,
}: {
  item: Tf2Tool;
  bpRef: number;
  rate: Tf2RefRate | null;
}) => {
  if (rate === null) {
    return <div className="mt-1 text-sm opacity-60">Ждём курс рефа…</div>;
  }

  const bpValueRub = bpRef * rate.refRateRub;
  const profit = bpValueRub - item.steamPriceRub;
  const percent =
    item.steamPriceRub > 0 ? (profit / item.steamPriceRub) * 100 : 0;

  return (
    <div className="mt-1 text-sm">
      <div className="opacity-60">Buy-ордер backpack.tf:</div>
      <div>
        <span className="font-semibold">{bpRef} ref</span>
        <span className="ml-1 font-normal opacity-60">
          ≈ {bpValueRub.toLocaleString("ru-RU", { minimumFractionDigits: 2 })} ₽
        </span>
      </div>
      <div
        className="font-semibold"
        style={{ color: profit > 0 ? "#22c550" : "#ef4444" }}
      >
        Разница: {profit > 0 ? "+" : ""}
        {profit.toLocaleString("ru-RU", { minimumFractionDigits: 2 })} ₽
        <span className="ml-1 text-sm font-normal">
          ({percent > 0 ? "+" : ""}
          {percent.toFixed(2)}%)
        </span>
      </div>
    </div>
  );
};
