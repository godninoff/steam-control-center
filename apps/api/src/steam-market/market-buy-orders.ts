import { getQueryAction, postMutation, sleep } from "./steam-client";
import { num, resolve, rub } from "./market-utils";
import { fetchMyListings } from "./market-listings";

export type MarketBuyOrder = {
  id: string;
  item: string;
  game: string;
  price: number;
  quantity: number;
  total: number;
  marketAppId: string;
  marketHashName: string;
};

const fetchOrdersPage = async (
  steamId: string,
  offset: number,
  count: number,
) => {
  const attempts: Array<{ q: string; qp: unknown[] }> = [
    { q: "QueryMyBuyOrders", qp: [offset, count, false] },
    {
      q: "QueryMyListings",
      qp: [offset, count, { category: "buy_orders", bGetAllData: true }],
    },
    {
      q: "QueryMyBuyOrders",
      qp: [offset, count, { category: "buy_orders", bGetAllData: true }],
    },
  ];

  for (const { q, qp } of attempts) {
    try {
      const d = await getQueryAction(steamId, q, qp, { withSessionId: true });
      const p = d?.data ?? d;
      const orders = (p?.rgBuyOrders ?? p?.rgItems ?? []) as any[];

      console.log(
        `[orders] q=${q} offset=${offset} items=${orders.length} cTotal=${p?.cTotal}`,
      );

      if (orders.length > 0) {
        if (offset === 0) {
          console.log(
            `[orders] sample=${JSON.stringify(orders[0]).slice(0, 800)}`,
          );
        }

        return {
          orders,
          bMore: p?.bMore ?? orders.length >= count,
          cTotal: p?.cTotal ?? null,
        };
      }
    } catch {
      continue;
    }
  }

  return { orders: [] as any[], bMore: false, cTotal: null };
};

export const getMarketBuyOrders = async (
  steamId: string,
): Promise<MarketBuyOrder[]> => {
  const data = await fetchMyListings(steamId);
  const all: any[] = [...data.buy_orders];

  const seen = new Set<string>(
    all.map((o, i) =>
      String(o.buy_order?.buy_orderid ?? o.buy_orderid ?? o.id ?? `bidx${i}`),
    ),
  );

  let offset = 0;

  for (let i = 0; i < 20; i++) {
    const { orders, bMore, cTotal } = await fetchOrdersPage(
      steamId,
      offset,
      50,
    );
    let added = 0;

    for (const order of orders) {
      const id = String(
        order.buy_order?.buy_orderid ??
          order.buy_orderid ??
          order.id ??
          `bidx${all.length}`,
      );

      if (seen.has(id)) continue;

      seen.add(id);
      all.push(order);
      added++;
    }

    if (added === 0 || !bMore) break;
    if (cTotal != null && offset + 50 >= cTotal) break;

    offset += 50;
    await sleep(300);
  }

  return Promise.all(
    all.map(async (order, i) => {
      const desc = (
        order.description && typeof order.description === "object"
          ? order.description
          : {}
      ) as Record<string, unknown>;
      const inner = (
        order.buy_order && typeof order.buy_order === "object"
          ? order.buy_order
          : {}
      ) as Record<string, unknown>;

      const price = rub(order.price ?? inner.price);
      const quantity = num(
        order.quantity_remaining ??
          inner.quantity_remaining ??
          order.quantity ??
          inner.quantity,
      );

      const marketAppId = String(
        desc.market_fee_app ??
          desc.appid ??
          order.appid ??
          inner.appid ??
          "753",
      );

      const marketHashName = String(
        order.hash_name ??
          inner.hash_name ??
          desc.market_hash_name ??
          desc.market_name ??
          desc.name ??
          "",
      );

      const name = String(
        desc.name ??
          desc.market_name ??
          order.hash_name ??
          inner.hash_name ??
          "Неизвестный предмет",
      );

      const icon =
        (desc.icon_url_large as string | undefined) ??
        (desc.icon_url as string | undefined);

      const { game, imageUrl } = await resolve(
        marketAppId,
        marketHashName,
        icon,
      );

      return {
        id: String(order.buy_orderid ?? inner.buy_orderid ?? order.id ?? i),
        item: name.replace(/^\d+-/, ""),
        game: game.iconUrl ?? "",
        iconUrl: imageUrl,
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

  const created = await postMutation(steamId, "CreateBuyOrder", [
    {
      appid: Number(appId),
      market_hash_name: name,
      eCurrency: 5,
      price_total: total,
      quantity: quantity || 1,
      tradefee_tax: 0,
      bSaveAddress: true,
    },
  ]);

  const newOrderId = String(
    created?.data?.buy_orderid ?? created?.buy_orderid ?? "",
  );

  if (!newOrderId) throw new Error(JSON.stringify(created).slice(0, 300));

  await postMutation(steamId, "CancelBuyOrder", [buyOrderId]);

  return { ok: true, buyOrderId: newOrderId };
};
