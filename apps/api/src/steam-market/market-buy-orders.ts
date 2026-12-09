import {
  getQueryAction,
  getRouteData,
  postMutation,
  sleep,
} from "./steam-client";
import { num, resolve, rub } from "./market-utils";
import {
  CreateBuyOrderResponse,
  MarketBuyOrder,
  MarketRouteQuery,
  QueryOrdersData,
  QueryOrdersResponse,
  RawBuyOrder,
} from "../types/steam-market";

const asObject = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

const orderPrice = (order: RawBuyOrder): string | number =>
  order.price ?? order.buy_order?.price ?? 0;

const orderQuantity = (order: RawBuyOrder): string | number =>
  order.quantity_remaining ??
  order.buy_order?.quantity_remaining ??
  order.quantity ??
  order.buy_order?.quantity ??
  0;

const orderAppId = (
  order: RawBuyOrder,
  desc: Record<string, unknown>,
): string =>
  String(
    desc.market_fee_app ??
      desc.appid ??
      order.appid ??
      order.buy_order?.appid ??
      "753",
  );

const orderMarketHashName = (
  order: RawBuyOrder,
  desc: Record<string, unknown>,
): string =>
  String(
    order.hash_name ??
      order.buy_order?.hash_name ??
      desc.market_hash_name ??
      desc.market_name ??
      desc.name ??
      "",
  );

const orderName = (order: RawBuyOrder, desc: Record<string, unknown>): string =>
  String(
    desc.name ??
      desc.market_name ??
      order.hash_name ??
      order.buy_order?.hash_name ??
      "Неизвестный предмет",
  );

const orderId = (order: RawBuyOrder, fallback: string): string =>
  String(
    order.buy_order?.buy_orderid ?? order.buy_orderid ?? order.id ?? fallback,
  );

const fetchOrdersPage = async (
  steamId: string,
  offset: number,
  count: number,
): Promise<{
  orders: RawBuyOrder[];
  bMore: boolean;
  cTotal: number | null;
}> => {
  const attempts: Array<{ q: string; qp: unknown[] }> = [
    { q: "QueryMyBuyOrders", qp: [offset, count, { bCountOnly: false }] },
    {
      q: "QueryMyBuyOrders",
      qp: [offset, count, { bCountOnly: false, bGetAllData: true }],
    },
    { q: "QueryMyBuyOrders", qp: [{ bCountOnly: false }, offset, count] },
    { q: "QueryMyBuyOrders", qp: [offset, count, false] },
  ];

  for (const { q, qp } of attempts) {
    try {
      const d = (await getQueryAction(steamId, q, qp, {
        withSessionId: true,
      })) as QueryOrdersResponse;

      const data: QueryOrdersData | undefined =
        d?.data ?? (d as unknown as QueryOrdersData);
      const orders = data?.rgBuyOrders ?? data?.rgItems ?? [];

      if (orders.length > 0) {
        return {
          orders,
          bMore: data?.bMore ?? orders.length >= count,
          cTotal: data?.cTotal ?? null,
        };
      }
    } catch {
      continue;
    }
  }

  return { orders: [], bMore: false, cTotal: null };
};

const fetchOrdersFromRoute = async (
  steamId: string,
): Promise<{ orders: RawBuyOrder[]; cTotal: number | null }> => {
  const qd = (await getRouteData(steamId, "/market/buyorders/")) as {
    queries?: MarketRouteQuery[];
  };

  const all: RawBuyOrder[] = [];
  let cTotal: number | null = null;

  for (const q of qd?.queries ?? []) {
    if (q.queryKey?.[0] !== "buyorders") continue;

    const data = q.state?.data as
      | {
          pages?: Array<{ buy_orders?: RawBuyOrder[] }>;
          rgBuyOrders?: RawBuyOrder[];
          rgItems?: RawBuyOrder[];
          cTotal?: number;
        }
      | undefined;

    if (!data) continue;

    if (Array.isArray(data.pages)) {
      for (const p of data.pages) all.push(...(p?.buy_orders ?? []));
    }

    all.push(...(data.rgBuyOrders ?? data.rgItems ?? []));

    if (typeof data.cTotal === "number") cTotal = data.cTotal;
  }

  return { orders: all, cTotal };
};

export const getMarketBuyOrders = async (
  steamId: string,
): Promise<MarketBuyOrder[]> => {
  const all: RawBuyOrder[] = [];
  const seen = new Set<string>();

  let cTotal: number | null = null;

  try {
    const route = await fetchOrdersFromRoute(steamId);

    for (const order of route.orders) {
      const id = orderId(order, `bidx${all.length}`);

      if (seen.has(id)) continue;

      seen.add(id);
      all.push(order);
    }

    cTotal = route.cTotal;
  } catch {
    // routeData недоступен — фолбэк на queryAction
  }

  let offset = all.length;

  for (let i = 0; i < 20; i++) {
    if (cTotal != null && offset >= cTotal) break;

    const {
      orders,
      bMore,
      cTotal: pageTotal,
    } = await fetchOrdersPage(steamId, offset, 50);

    if (pageTotal != null) cTotal = pageTotal;

    let added = 0;

    for (const order of orders) {
      const id = orderId(order, `bidx${all.length}`);

      if (seen.has(id)) continue;

      seen.add(id);
      all.push(order);
      added++;
    }

    if (added === 0 || !bMore) break;

    offset += 50;
    await sleep(300);
  }

  const normalized = all.map((raw) => {
    const wrap = asObject((raw as Record<string, unknown>).order);
    return wrap && Object.keys(wrap).length > 0
      ? { ...(wrap as RawBuyOrder), description: raw.description }
      : raw;
  });

  return Promise.all(
    normalized.map(async (order, i) => {
      const desc = asObject(order.description);

      const price = rub(orderPrice(order));
      const quantity = num(orderQuantity(order));

      const marketAppId = orderAppId(order, desc);
      const marketHashName = orderMarketHashName(order, desc);
      const name = orderName(order, desc);

      const iconHash =
        (desc.icon_url_large as string | undefined) ||
        (desc.icon_url as string | undefined) ||
        "";

      const iconUrl = iconHash
        ? `https://community.cloudflare.steamstatic.com/economy/image/${iconHash}`
        : "";

      const { game } = await resolve(
        marketAppId,
        marketHashName,
        iconHash || undefined,
      );

      return {
        id: orderId(order, String(i)),
        item: name.replace(/^\d+-/, ""),
        game: game.iconUrl ?? "",
        iconUrl,
        marketAppId,
        marketHashName,
        price,
        quantity,
        total: price * quantity,
      };
    }),
  );
};

export const cancelBuyOrder = (steamId: string, buyOrderId: string) =>
  postMutation(steamId, "CancelBuyOrder", [buyOrderId]);

export const bumpBuyOrder = async (
  steamId: string,
  buyOrderId: string,
  newPriceKop: number,
  quantity: number,
  marketAppId: string,
  marketHashName: string,
) => {
  let name = marketHashName;
  let appId = marketAppId;

  if (!name) {
    const orders = await getMarketBuyOrders(steamId);
    const order = orders.find((o) => o.id === String(buyOrderId));

    if (!order) throw new Error(`order ${buyOrderId} not found`);

    name = order.marketHashName;
    appId = order.marketAppId;

    if (!quantity) quantity = order.quantity;
  }

  const fee = Math.max(1, Math.ceil(newPriceKop * 0.05));
  const total = newPriceKop + fee;

  const created = (await postMutation(steamId, "CreateBuyOrder", [
    {
      appid: Number(appId),
      market_hash_name: name,
      eCurrency: 5,
      price_total: total,
      quantity: quantity || 1,
      tradefee_tax: 0,
      bSaveAddress: true,
    },
  ])) as CreateBuyOrderResponse;

  const newOrderId = String(
    created?.data?.buy_orderid ?? created?.buy_orderid ?? "",
  );

  if (!newOrderId) throw new Error(JSON.stringify(created).slice(0, 300));

  await postMutation(steamId, "CancelBuyOrder", [buyOrderId]);

  return { ok: true, buyOrderId: newOrderId };
};
