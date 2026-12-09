import { useEffect, useState } from "react";
import type { BuyOrder } from "../model/types";
import {
  bumpBuyOrder,
  cancelBuyOrder,
  fetchMarketPrices,
  fetchRate,
  fetchSteamPrices,
  type MarketInfo,
  type SteamInfo,
} from "../model/buy-orders";

const ENV =
  (import.meta as unknown as { env?: Record<string, string | undefined> })
    .env ?? {};
const IS_UAH = ENV.VITE_UAH === "1";

type PricePair = { uah: number | null; rub: number } | null;

const PANEL = "overflow-x-auto rounded-xl border border-slate-800 bg-[#0b1524]";
const PANEL_HEADER =
  "flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4";
const REFRESH_BUTTON =
  "rounded-lg bg-[#1b2838] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#2a475e] disabled:cursor-not-allowed disabled:opacity-50";
const THEAD =
  "border-b border-slate-800 bg-slate-900/60 text-xs uppercase text-slate-500";
const EMPTY = "px-5 py-12 text-center text-sm text-slate-500";
const LINK = "font-medium text-slate-200 transition hover:text-emerald-400";
const GAME_IMG = "h-8 w-auto rounded";
const ITEM_IMG = "h-9 w-9 rounded object-cover";
const ROW = "transition hover:bg-slate-800/50";
const CELL = "px-5 py-4";
const CELL_RIGHT = "px-5 py-4 text-right";
const PAIR_RUB = "text-xs tabular-nums text-slate-500";
const TOTAL_UAH = "font-semibold tabular-nums text-emerald-400";
const TOTAL_MAIN = "font-semibold tabular-nums text-emerald-400";
const TOTAL_RUB = "text-xs tabular-nums text-slate-400";
const ACTION_BUTTON =
  "rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-300 transition hover:border-emerald-500 hover:text-emerald-400 disabled:opacity-40";

const fmt = (v: number | null | undefined) =>
  v == null
    ? "—"
    : v.toLocaleString("ru-RU", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });

const placeInSteam = (buyOrders: number[], myPriceRub: number) => {
  const sorted = [...buyOrders].sort((a, b) => b - a);
  return {
    place: sorted.filter((price) => price > myPriceRub).length + 1,
    top: sorted[0] ?? null,
  };
};

const savedRate = () => {
  const value = parseFloat(localStorage.getItem("marketRate") ?? "");
  return Number.isFinite(value) ? value : null;
};

const PriceCell = ({ pair }: { pair: PricePair }) => (
  <td className={CELL_RIGHT}>
    {pair ? (
      <>
        {pair.uah != null && (
          <div className="tabular-nums text-slate-300">{fmt(pair.uah)} ₴</div>
        )}
        <div
          className={
            pair.uah != null ? PAIR_RUB : "tabular-nums text-slate-300"
          }
        >
          {fmt(pair.rub)} ₽
        </div>
      </>
    ) : (
      "—"
    )}
  </td>
);

const DiffCell = ({
  diff,
}: {
  diff: { rub: number; uah: number | null; percent: number } | null;
}) => (
  <td className={CELL_RIGHT}>
    {diff ? (
      <>
        {diff.uah != null && (
          <div className="tabular-nums text-slate-300">{fmt(diff.uah)} ₴</div>
        )}
        <div
          className={
            diff.uah != null ? PAIR_RUB : "tabular-nums text-slate-300"
          }
        >
          {fmt(diff.rub)} ₽
        </div>
        <div
          className={`text-xs tabular-nums ${
            diff.percent >= 0 ? "text-emerald-400" : "text-rose-400"
          }`}
        >
          {diff.percent >= 0 ? "+" : ""}
          {diff.percent.toFixed(2)}%
        </div>
      </>
    ) : (
      "—"
    )}
  </td>
);

const PlaceCell = ({
  place,
  topPair,
}: {
  place: number;
  topPair: PricePair;
}) => (
  <td className={`${CELL_RIGHT} whitespace-nowrap`}>
    <div className="tabular-nums text-slate-300">
      {place > 0 ? `${place}-е` : "—"}
    </div>
    <div className={PAIR_RUB}>
      {place === 1
        ? "твой сверху"
        : topPair
          ? `топ: ${topPair.uah != null ? `${fmt(topPair.uah)} ₴ / ` : ""}${fmt(topPair.rub)} ₽`
          : "—"}
    </div>
  </td>
);

const BuyOrdersTable = ({
  orders,
  steamId,
}: {
  orders: BuyOrder[];
  steamId: string;
}) => {
  const [rate, setRate] = useState<number | null>(savedRate);
  const [rateError, setRateError] = useState(false);
  const [marketData, setMarketData] = useState<Record<string, MarketInfo>>({});
  const [steamData, setSteamData] = useState<Record<string, SteamInfo>>({});
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!IS_UAH || rate !== null) return;

    fetchRate()
      .then((value) => {
        if (value == null) return setRateError(true);
        setRate(value);
        localStorage.setItem("marketRate", String(value));
      })
      .catch(() => setRateError(true));
  }, []);

  const loadPrices = () => {
    if (orders.length === 0 || loading) return;
    setLoading(true);

    Promise.all([
      fetchMarketPrices(orders.map((o) => o.marketHashName)).then(
        setMarketData,
      ),
      fetchSteamPrices(orders).then(setSteamData),
    ]).finally(() => setLoading(false));
  };

  const hasData =
    Object.keys(steamData).length > 0 || Object.keys(marketData).length > 0;

  const toPair = (rub: number | null | undefined): PricePair =>
    rub == null
      ? null
      : { uah: IS_UAH && rate != null ? rub / rate : null, rub };

  const runAction = (id: string, fn: () => Promise<unknown>) => {
    if (busyId != null) return;
    setBusyId(id);
    void (async () => {
      try {
        await fn();
        await loadPrices();
      } catch {
        setBusyId(null);
      } finally {
        setBusyId(null);
      }
    })();
  };

  return (
    <div className={PANEL}>
      <div className={PANEL_HEADER}>
        <h3 className="font-semibold text-white">Активные заявки на покупку</h3>
        <button
          type="button"
          onClick={loadPrices}
          disabled={loading || orders.length === 0}
          className={REFRESH_BUTTON}
        >
          {loading ? "Загрузка…" : hasData ? "Освежить цены" : "Проверить цены"}
        </button>
      </div>

      <table className="w-full min-w-190 text-left text-sm">
        <thead className={THEAD}>
          <tr>
            <th className={CELL}>Предмет</th>
            <th className={CELL}>Игра / приложение</th>
            <th className={CELL_RIGHT}>Цена за шт.</th>
            <th className={CELL_RIGHT}>Сумма</th>
            {hasData && (
              <>
                <th className={CELL_RIGHT}>Стим</th>
                <th className={CELL_RIGHT}>Маркет CSGO</th>
                <th className={CELL_RIGHT}>Разница (Стим)</th>
                <th className={CELL_RIGHT}>Место</th>
                <th className={CELL_RIGHT}>Действия</th>
              </>
            )}
          </tr>
        </thead>

        <tbody className="divide-y divide-slate-800/80">
          {orders.map((order) => {
            const steam = steamData[order.marketHashName];
            const steamRub = steam?.steamPriceRub ?? null;

            const myPriceRub = IS_UAH
              ? rate != null
                ? order.price * rate
                : null
              : order.price;

            const placeInfo =
              steam && steam.buyOrders.length > 0 && myPriceRub != null
                ? placeInSteam(steam.buyOrders, myPriceRub)
                : null;

            const totalPair: PricePair =
              IS_UAH && rate != null
                ? { uah: order.total, rub: order.total * rate }
                : IS_UAH
                  ? null
                  : { uah: null, rub: order.total };

            const diff =
              steamRub != null && myPriceRub != null && myPriceRub > 0
                ? {
                    rub: steamRub - myPriceRub,
                    uah:
                      IS_UAH && rate != null
                        ? (steamRub - myPriceRub) / rate
                        : null,
                    percent: ((steamRub - myPriceRub) / myPriceRub) * 100,
                  }
                : null;

            return (
              <tr key={order.id} className={ROW}>
                <td className={CELL}>
                  <a
                    href={`https://steamcommunity.com/market/listings/${order.marketAppId}/${encodeURIComponent(order.marketHashName)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3"
                  >
                    {order.iconUrl && (
                      <img
                        src={order.iconUrl}
                        alt=""
                        className={ITEM_IMG}
                        loading="lazy"
                      />
                    )}
                    <span className={LINK}>{order.item}</span>
                  </a>
                </td>
                <td className={CELL}>
                  {order.game && (
                    <a
                      href={`https://store.steampowered.com/app/${order.marketAppId}/`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <img src={order.game} alt="" className={GAME_IMG} />
                    </a>
                  )}
                </td>
                <td className="px-5 py-4 text-right text-slate-300">
                  {IS_UAH ? `${fmt(order.price)} ₴` : `${fmt(order.price)} ₽`}
                </td>

                <td className={CELL_RIGHT}>
                  {totalPair ? (
                    <>
                      {totalPair.uah != null && (
                        <div className={TOTAL_UAH}>{fmt(totalPair.uah)} ₴</div>
                      )}
                      <div
                        className={
                          totalPair.uah != null ? TOTAL_RUB : TOTAL_MAIN
                        }
                      >
                        {fmt(totalPair.rub)} ₽
                      </div>
                    </>
                  ) : (
                    "—"
                  )}
                </td>

                {hasData && (
                  <>
                    <PriceCell pair={toPair(steamRub)} />
                    <PriceCell
                      pair={toPair(
                        marketData[order.marketHashName]?.marketPriceRub,
                      )}
                    />
                    <DiffCell diff={diff} />
                    <PlaceCell
                      place={placeInfo?.place ?? 0}
                      topPair={toPair(placeInfo?.top ?? null)}
                    />
                    <td className={CELL_RIGHT}>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          className={ACTION_BUTTON}
                          disabled={busyId != null}
                          onClick={() =>
                            runAction(order.id, () =>
                              bumpBuyOrder(
                                order.id,
                                steamId,
                                Math.round(
                                  ((placeInfo?.top ?? order.price) + 0.01) *
                                    100,
                                ),
                              ),
                            )
                          }
                        >
                          {busyId === order.id ? "…" : "+1 коп."}
                        </button>
                        <button
                          type="button"
                          className={ACTION_BUTTON}
                          disabled={busyId != null}
                          onClick={() =>
                            runAction(order.id, () =>
                              cancelBuyOrder(order.id, steamId),
                            )
                          }
                        >
                          Снять
                        </button>
                      </div>
                    </td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      {orders.length === 0 && (
        <div className={EMPTY}>Активных заявок на покупку нет</div>
      )}

      {rateError && IS_UAH && (
        <div className="border-t border-slate-800 px-5 py-3 text-sm text-amber-400">
          Курс не загрузился — рублёвые суммы и разница скрыты. Обнови вкладку
          позже.
        </div>
      )}
    </div>
  );
};

export default BuyOrdersTable;
