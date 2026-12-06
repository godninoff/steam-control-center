import type { BuyOrder } from "./types";

const API = "http://localhost:4000";

export type MarketInfo = {
  marketPriceRub: number | null;
  marketBuyOrderRub: number | null;
};

export type SteamInfo = {
  steamPriceRub: number | null;
  buyOrders: number[];
};

const parseRate = (value: unknown) =>
  typeof value === "number" && value > 0 ? value : null;

export const fetchRate = async () => {
  const data = await fetch(`${API}/api/steam-rate`).then((r) => {
    if (!r.ok) throw new Error("failed");
    return r.json();
  });

  return (
    parseRate(data.marketRate) ??
    parseRate(data.steamRate) ??
    parseRate(data.rate)
  );
};

type MarketPriceItem = MarketInfo & { marketHashName: string };

const toMarketMap = (data: { items?: MarketPriceItem[] }) =>
  Object.fromEntries(
    (data.items ?? []).map((item) => [
      item.marketHashName,
      {
        marketPriceRub: item.marketPriceRub,
        marketBuyOrderRub: item.marketBuyOrderRub,
      },
    ]),
  ) as Record<string, MarketInfo>;

export const fetchMarketPrices = async (names: string[]) =>
  fetch(`${API}/api/market-prices`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ names }),
  })
    .then((r) => r.json())
    .then(toMarketMap)
    .catch(() => ({}) as Record<string, MarketInfo>);

const fetchSteamPrice = async (name: string): Promise<number[]> => {
  const d = await fetch(
    `${API}/api/steam-buy-order?name=${encodeURIComponent(name)}`,
  ).then((r) => r.json());

  return d.buyOrders ?? (d.buyOrderRub != null ? [d.buyOrderRub] : []);
};

export const fetchSteamPrices = (orders: BuyOrder[]) =>
  Promise.all(
    orders.map(async (o): Promise<[string, SteamInfo]> => {
      const buyOrders = await fetchSteamPrice(o.marketHashName).catch(() => []);
      return [
        o.marketHashName,
        { steamPriceRub: buyOrders[0] ?? null, buyOrders },
      ];
    }),
  ).then((entries) => Object.fromEntries(entries) as Record<string, SteamInfo>);

const post = (path: string, body?: unknown) =>
  fetch(`${API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).then((r) => {
    if (!r.ok) throw new Error("failed");
    return r.json();
  });

export const bumpBuyOrder = (
  id: string,
  steamId: string,
  newPriceKop: number,
) =>
  post(
    `/api/market/buy-orders/${id}/bump?steamId=${encodeURIComponent(steamId)}`,
    {
      newPriceKop,
      quantity: 1, // если хранить quantity у ордера — подставь его
    },
  );

export const cancelBuyOrder = (id: string, steamId: string) =>
  post(
    `/api/market/buy-orders/${id}/cancel?steamId=${encodeURIComponent(steamId)}`,
  );
