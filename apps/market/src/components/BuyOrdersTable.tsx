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
import {
  PricePairCell,
  DiffCell,
  formatPrice,
  type PricePair,
} from "../helpers/buy-orders-table";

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
const ROW = "transition hover:bg-slate-800/50";
const CELL = "px-5 py-4";
const CELL_RIGHT = "px-5 py-4 text-right";
const PAIR_RUB = "text-xs tabular-nums text-slate-500";
const TOTAL_UAH = "font-semibold tabular-nums text-emerald-400";
const TOTAL_RUB = "text-xs tabular-nums text-slate-400";
const PRICE_TEXT = "text-right text-slate-300";
const ACTION_BUTTON =
  "rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-300 transition hover:border-emerald-500 hover:text-emerald-400 disabled:opacity-40";

const placeInSteam = (buyOrders: number[], myPriceRub: number) => {
  const above = buyOrders.filter((price) => price > myPriceRub);
  return { place: above.length + 1, top: buyOrders[0] ?? null };
};

const savedRate = () => {
  const value = parseFloat(localStorage.getItem("marketRate") ?? "");
  return Number.isFinite(value) ? value : null;
};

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
          ? `топ: ${formatPrice(topPair.uah)} ₴ / ${formatPrice(topPair.rub)} ₽`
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
    if (rate !== null) return;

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
    rub != null && rate != null ? { uah: rub / rate, rub } : null;

  const runAction = (id: string, fn: () => Promise<unknown>) => {
    if (busyId != null) return;
    setBusyId(id);
    void (async () => {
      try {
        await fn();
        await loadPrices();
      } catch {
        // показ фейла — на твой вкус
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
                <th className={CELL_RIGHT}>Маркет</th>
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

            const myPriceRub = rate != null ? order.price * rate : null;

            const placeInfo =
              steam && steam.buyOrders.length > 0 && myPriceRub != null
                ? placeInSteam(steam.buyOrders, myPriceRub)
                : null;

            const totalPair =
              rate != null
                ? { uah: order.total, rub: order.total * rate }
                : null;

            const diff =
              rate != null &&
              steamRub != null &&
              myPriceRub != null &&
              myPriceRub > 0
                ? {
                    uah: (steamRub - myPriceRub) / rate,
                    rub: steamRub - myPriceRub,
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
                    className={LINK}
                  >
                    {order.item}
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
                <td className={PRICE_TEXT}>{formatPrice(order.price)}</td>

                <td className={CELL_RIGHT}>
                  <div className={TOTAL_UAH}>{formatPrice(order.total)} ₴</div>
                  <div className={TOTAL_RUB}>
                    {totalPair ? `${formatPrice(totalPair.rub)} ₽` : "—"}
                  </div>
                </td>

                {hasData && (
                  <>
                    <PricePairCell pair={toPair(steamRub)} />
                    <PricePairCell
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

      {rateError && (
        <div className="border-t border-slate-800 px-5 py-3 text-sm text-amber-400">
          Курс не загрузился — рублёвые суммы и разница скрыты. Обнови вкладку
          позже.
        </div>
      )}
    </div>
  );
};

export default BuyOrdersTable;
