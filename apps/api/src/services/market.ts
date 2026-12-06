import { getSteamSession, getSteamSessionId } from "./steam-session";

type SteamGame = {
  iconUrl?: string;
};

type SteamAsset = {
  id?: string;
  unowned_id?: string;
  name?: string;
  market_name?: string;
  market_hash_name?: string;
  type?: string;
  icon_url?: string;
  icon_url_large?: string;
  appid?: number | string;
  market_fee_app?: number | string;
  contextid?: string;
  unowned_contextid?: string;
  classid?: string;
  instanceid?: string;
  descriptions?: Array<{ value?: string; name?: string; type?: string }>;
  asset_properties?: {
    appid?: number | string;
  };
};

export type MarketSellListing = {
  id: string;
  item: string;
  game: string;
  price: number;
  imageUrl?: string;
  appId: string;
  marketAppId: string;
  marketHashName: string;
};

type SteamMarketListingData = {
  success?: boolean | number;
  listings?: Record<string, unknown>[] | Record<string, unknown>;
  buy_orders?: Record<string, unknown>[] | Record<string, unknown>;
  listinginfo?: Record<string, Record<string, unknown>>;
  assets?: unknown;
  results_html?: string;
  total_count?: number;
};

type MarketBuyOrder = {
  id: string;
  item: string;
  game: string;
  price: number;
  quantity: number;
  total: number;
  marketAppId: string;
  marketHashName: string;
};

const gamesCache = new Map<string, SteamGame>();

const iconCache = new Map<string, string | undefined>();

const getFallbackIcon = async (marketHashName: string, appId: string) => {
  if (!marketHashName) return undefined;

  const key = `${appId}:${marketHashName}`;
  if (iconCache.has(key)) return iconCache.get(key);

  const appidParam = appId && appId !== "753" ? `&appid=${appId}` : "";

  try {
    const response = await fetch(
      `https://steamcommunity.com/market/search/render/?query=${encodeURIComponent(marketHashName)}${appidParam}&norender=1&count=1`,
    );

    if (!response.ok) {
      iconCache.set(key, undefined);
      return undefined;
    }

    const data = await response.json();
    const icon = data.results?.[0]?.asset_description?.icon_url;

    iconCache.set(key, icon);
    return icon;
  } catch {
    iconCache.set(key, undefined);
    return undefined;
  }
};

const getGame = async (appid: string): Promise<SteamGame> => {
  const cached = gamesCache.get(appid);
  if (cached) return cached;

  const fallback: SteamGame = {
    iconUrl: `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`,
  };

  try {
    const response = await fetch(
      `https://store.steampowered.com/api/appdetails?appids=${appid}&l=russian`,
    );

    if (!response.ok) return fallback;

    const result = await response.json();
    const gameData = result?.[appid]?.data;

    const game: SteamGame = {
      iconUrl:
        gameData?.header_image ??
        `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`,
    };

    if (gameData?.name) {
      gamesCache.set(appid, game);
    }

    return game;
  } catch {
    return fallback;
  }
};

const flattenAssets = (assets: unknown): SteamAsset[] => {
  const result: SteamAsset[] = [];

  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const entry of value) visit(entry);
      return;
    }

    if (!value || typeof value !== "object") return;

    const object = value as Record<string, unknown>;

    if (
      ("id" in object || "unowned_id" in object) &&
      ("icon_url" in object ||
        "market_name" in object ||
        "market_hash_name" in object ||
        "name" in object ||
        "descriptions" in object)
    ) {
      result.push(object as SteamAsset);
      return;
    }

    for (const entry of Object.values(object)) visit(entry);
  };

  visit(assets);
  return result;
};

const fetchRouteData = async (path: string, steamLoginSecure: string) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const response = await fetch(`https://steamcommunity.com${path}`, {
      headers: {
        Cookie: `steamLoginSecure=${steamLoginSecure}`,
        "x-valve-request-type": "routeData",
        Referer: `https://steamcommunity.com${path}`,
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36",
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(
        `Steam routeData failed: status=${response.status}, ${path}`,
      );
    }

    const raw = await response.text();
    const m = raw.match(/"queryData"\s*:\s*"((?:[^"\\]|\\.)*)"/);

    if (!m) throw new Error(`Steam routeData: queryData not found (${path})`);

    let str = m[1];

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return JSON.parse(str);
      } catch {
        str = str.replace(/\\(["\\])/g, "$1");
      }
    }

    throw new Error(`Steam routeData: queryData unparseable (${path})`);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Steam routeData request timed out (${path})`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

const fetchActionsData = async (
  path: string,
  steamLoginSecure: string,
  extraHeaders: Record<string, string> = {},
) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const response = await fetch(`https://steamcommunity.com${path}`, {
      headers: {
        Cookie: `steamLoginSecure=${steamLoginSecure}`,
        Referer: "https://steamcommunity.com/market",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36",
        ...extraHeaders,
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(
        `Steam actions failed: status=${response.status}, ${path}, body=${body.slice(0, 200)}`,
      );
    }

    const raw = await response.text();

    try {
      return JSON.parse(raw);
    } catch {
      const m = raw.match(/"queryData"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      if (!m) throw new Error(`Steam actions: unparseable response (${path})`);

      let str = m[1];
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          return JSON.parse(str);
        } catch {
          str = str.replace(/\\(["\\])/g, "$1");
        }
      }
      throw new Error(`Steam actions: queryData unparseable (${path})`);
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Steam actions request timed out (${path})`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

const fetchLegacyHistoryEvents = async (steamLoginSecure: string) => {
  const queryData = await fetchRouteData(
    "/market/history/?start=0&count=500",
    steamLoginSecure,
  );

  const hist = queryData.queries?.find((q: any) =>
    q.state?.data?.pages?.some((p: any) => Array.isArray(p.events)),
  );

  return hist?.state.data.pages.flatMap((p: any) => p.events) ?? [];
};

const fetchQueryHistoryEvents = async (
  steamLoginSecure: string,
  offset: number,
) => {
  const data = await fetchActionsData(
    `/market/actions/?q=QueryMyHistory&qp=${encodeURIComponent(
      JSON.stringify([offset, 25]),
    )}`,
    steamLoginSecure,
  );

  const payload = data?.data ?? data;
  const events = payload?.rgEvents ?? [];

  if (events.length === 0 && payload?.eResult !== 1) {
    throw new Error(`Steam QueryMyHistory failed: eResult=${payload?.eResult}`);
  }

  return {
    events,
    bMore: payload?.bMore ?? false,
  };
};

export const getMarketHistory = async (
  steamId: string,
  start = 0,
  pageCount = 27,
) => {
  const steamLoginSecure = getSteamSession(steamId);

  if (!steamLoginSecure) {
    throw new Error("Steam session not found");
  }

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const seen = new Set<string>();
  const all: any[] = [];
  let offset = start;

  for (let page = 0; page < pageCount; page++) {
    const result =
      offset === 0
        ? {
            events: await fetchLegacyHistoryEvents(steamLoginSecure),
            bMore: true,
          }
        : await fetchQueryHistoryEvents(steamLoginSecure, offset);

    let added = 0;

    for (const ev of result.events) {
      const id = String(
        ev.listing?.listingid ??
          ev.purchase?.purchaseid ??
          `${offset}:${all.length}`,
      );

      if (seen.has(id)) continue;

      seen.add(id);
      all.push(ev);
      added++;
    }

    if (added === 0 || !result.bMore) break;

    offset += offset === 0 ? 50 : 25;

    await sleep(300);
  }

  const items = await Promise.all(
    all.map(async (ev: any) => {
      const desc = ev.description ?? {};
      const isSell = ev.event_type === 3;
      const marketAppId = String(desc.appid ?? "753");
      const appId =
        marketAppId === "753"
          ? String(desc.market_fee_app ?? 753)
          : marketAppId;
      const game = await getGame(appId);

      let icon = desc.icon_url_large || desc.icon_url;

      if (!icon) {
        icon = await getFallbackIcon(
          String(desc.market_hash_name ?? desc.market_name ?? ""),
          appId,
        );
      }

      const amount = isSell
        ? Number(ev.purchase?.received_amount ?? 0)
        : Number(ev.purchase?.paid_amount ?? 0) +
          Number(ev.purchase?.paid_fee ?? 0);

      return {
        id: String(ev.listing?.listingid ?? ""),
        date: new Date(ev.time_event).toLocaleString("ru-RU"),
        item:
          desc.market_name ??
          desc.market_hash_name ??
          `Asset ${ev.listing?.listingid}`,
        game,
        type: isSell ? ("sell" as const) : ("buy" as const),
        received: amount / 100,
        imageUrl: icon
          ? `https://community.cloudflare.steamstatic.com/economy/image/${icon}`
          : undefined,
        appId,
        marketAppId,
        marketHashName: desc.market_hash_name ?? "",
      };
    }),
  );

  return {
    items,
    nextStart: all.length > 0 ? start + all.length : null,
  };
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const fetchQueryListings = async (steamLoginSecure: string, offset: number) => {
  const data = await fetchActionsData(
    `/market/actions/?q=QueryMyListings&qp=${encodeURIComponent(
      JSON.stringify([offset, 25, { bGetAllData: true, category: "active" }]),
    )}`,
    steamLoginSecure,
  );

  const payload = data?.data ?? data;
  return {
    listings: payload?.rgListings ?? [],
    bMore: payload?.bMore ?? false,
  };
};

const fetchMyListings = async (
  steamLoginSecure: string,
): Promise<SteamMarketListingData> => {
  const queryData = await fetchRouteData(
    "/market/activelistings/",
    steamLoginSecure,
  );

  const findQuery = (name: string) =>
    queryData.queries?.find((q: any) => q.queryKey?.[0] === name);

  const listingEvents: any[] =
    findQuery("listings")?.state?.data?.pages?.flatMap(
      (p: any) => p.listings ?? [],
    ) ?? [];

  const buyOrders: any[] =
    findQuery("buy_orders")?.state?.data?.pages?.flatMap(
      (p: any) => p.buy_orders ?? [],
    ) ?? [];

  const seen = new Set<string>();
  listingEvents.forEach((ev, i) =>
    seen.add(String(ev.listing?.listingid ?? `idx${i}`)),
  );

  let offset = 50;

  for (let page = 0; page < 100; page++) {
    const { listings, bMore } = await fetchQueryListings(
      steamLoginSecure,
      offset,
    );

    let added = 0;

    for (const ev of listings) {
      const id = String(ev.listing?.listingid ?? `idx${listingEvents.length}`);

      if (seen.has(id)) continue;

      seen.add(id);
      listingEvents.push(ev);
      added++;
    }

    if (added === 0 || !bMore) break;

    offset += 25;
    await sleep(300);
  }

  listingEvents.sort(
    (a, b) => (b.listing?.time_created ?? 0) - (a.listing?.time_created ?? 0),
  );

  const buyData = await fetchActionsData(
    `/market/actions/?q=QueryMyBuyOrders&qp=${encodeURIComponent(
      JSON.stringify([0, 50, false]),
    )}`,
    steamLoginSecure,
  );

  const buyPayload = buyData?.data ?? buyData;
  const fetchedBuyOrders: any[] = buyPayload?.rgBuyOrders ?? [];

  const assetsBucket: Record<string, Record<string, unknown>> = {};
  const allListings: Record<string, unknown>[] = [];

  listingEvents.forEach((ev, index) => {
    const listingId = String(ev.listing?.listingid ?? `idx${index}`);
    const desc = ev.description ?? {};
    const asset = { ...desc, ...(ev.listing?.asset ?? {}) };

    assetsBucket[listingId] = asset;

    allListings.push({
      listingid: listingId,
      price: ev.listing?.price ?? ev.listing?.converted_price ?? 0,
      fee: ev.listing?.fee ?? ev.listing?.converted_fee ?? 0,
      converted_price: ev.listing?.converted_price ?? ev.listing?.price ?? 0,
      converted_fee: ev.listing?.converted_fee ?? ev.listing?.fee ?? 0,
      market_hash_name: desc.market_hash_name,
      market_name: desc.market_name,
      name: desc.name,
      asset,
    });
  });

  const allAssets: Record<string, unknown> = { "0": assetsBucket };

  return {
    success: true,
    total_count: listingEvents.length,
    listings: allListings,
    listinginfo: {},
    buy_orders: buyOrders.length > 0 ? buyOrders : fetchedBuyOrders,
    assets: allAssets,
  } as unknown as SteamMarketListingData;
};

const asRecords = (value: unknown): Record<string, unknown>[] => {
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is Record<string, unknown> =>
        typeof item === "object" && item !== null,
    );
  }

  if (typeof value === "object" && value !== null) {
    return Object.values(value).filter(
      (item): item is Record<string, unknown> =>
        typeof item === "object" && item !== null,
    );
  }

  return [];
};

const getNumber = (value: unknown): number => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const getListingAsset = (
  assets: SteamAsset[],
  listing: Record<string, unknown>,
): SteamAsset | undefined => {
  const asset = listing.asset;

  if (!asset || typeof asset !== "object") {
    return undefined;
  }

  const reference = asset as Record<string, unknown>;

  return assets.find(
    (candidate) =>
      String(candidate.id ?? "") === String(reference.id ?? "") &&
      String(candidate.appid ?? reference.appid ?? "") ===
        String(reference.appid ?? "") &&
      String(candidate.contextid ?? reference.contextid ?? "") ===
        String(reference.contextid ?? ""),
  );
};

export const getMarketSellListings = async (
  steamId: string,
): Promise<MarketSellListing[]> => {
  const steamLoginSecure = getSteamSession(steamId);

  if (!steamLoginSecure) {
    throw new Error("Steam session not found");
  }

  const data = await fetchMyListings(steamLoginSecure);
  const assets = flattenAssets(data.assets);

  const rawListings: Record<string, unknown>[] =
    asRecords(data.listings).length > 0
      ? asRecords(data.listings)
      : Object.entries(data.listinginfo ?? {}).map(
          ([id, value]): Record<string, unknown> => ({
            ...value,
            listingid: id,
          }),
        );

  return Promise.all(
    rawListings.map(async (listing, index) => {
      const asset = getListingAsset(assets, listing);
      const assetReference =
        listing.asset && typeof listing.asset === "object"
          ? (listing.asset as Record<string, unknown>)
          : {};

      const marketAppId = String(asset?.appid ?? assetReference.appid ?? "753");

      const realAppId = String(
        asset?.market_fee_app ??
          assetReference.market_fee_app ??
          asset?.asset_properties?.appid ??
          (marketAppId === "753" ? 730 : marketAppId),
      );

      const game = await getGame(realAppId);

      const rawName =
        asset?.market_hash_name ??
        asset?.market_name ??
        asset?.name ??
        listing.market_hash_name ??
        listing.market_name ??
        listing.name;

      const marketHashName =
        typeof rawName === "string" ? rawName.replace(/^\d+-/, "") : "";

      const item =
        marketHashName || `Лот ${String(listing.listingid ?? index + 1)}`;

      const buyerPrice =
        getNumber(listing.converted_price ?? listing.price) +
        getNumber(listing.converted_fee ?? listing.fee);

      const sellerPrice = getNumber(listing.converted_price ?? listing.price);

      let icon = asset?.icon_url_large || asset?.icon_url;

      if (!icon) {
        icon = await getFallbackIcon(marketHashName, realAppId);
      }

      return {
        id: String(listing.listingid ?? listing.id ?? index),
        item,
        game: game.iconUrl ?? "",
        price: buyerPrice / 100,
        sellerPrice: sellerPrice / 100,
        imageUrl: icon
          ? `https://community.cloudflare.steamstatic.com/economy/image/${icon}`
          : undefined,
        appId: realAppId,
        marketAppId,
        marketHashName,
      };
    }),
  );
};

export const getMarketBuyOrders = async (
  steamId: string,
): Promise<MarketBuyOrder[]> => {
  const steamLoginSecure = getSteamSession(steamId);

  if (!steamLoginSecure) {
    throw new Error("Steam session not found");
  }

  const data = await fetchMyListings(steamLoginSecure);

  const rawOrders = asRecords(data.buy_orders);

  return Promise.all(
    rawOrders.map(async (order, index) => {
      const description =
        order.description && typeof order.description === "object"
          ? (order.description as Record<string, unknown>)
          : {};

      const price = getNumber(order.price) / 100;
      const quantity = getNumber(order.quantity_remaining ?? order.quantity);

      const appId = String(
        description.market_fee_app ?? description.appid ?? order.appid ?? "753",
      );

      const rawName = String(
        description.name ??
          description.market_name ??
          order.hash_name ??
          description.market_hash_name ??
          "Неизвестный предмет",
      );

      const marketHashName = String(
        order.hash_name ??
          description.market_hash_name ??
          description.market_name ??
          description.name ??
          "",
      );

      const marketAppId = String(
        description.market_fee_app ?? description.appid ?? order.appid ?? "753",
      );

      const game = await getGame(marketAppId);

      let icon = description.icon_url_large || description.icon_url;

      if (!icon) {
        icon = await getFallbackIcon(marketHashName, appId);
      }

      return {
        id: String(order.buy_orderid ?? order.id ?? index),
        item: rawName.replace(/^\d+-/, ""),
        game: game.iconUrl ?? "",
        iconUrl: icon
          ? `https://community.cloudflare.steamstatic.com/economy/image/${icon}`
          : undefined,
        marketAppId,
        marketHashName,
        price,
        quantity,
        total: price * quantity,
      };
    }),
  );
};

const steamFormPost = async (
  steamId: string,
  method: string,
  params: unknown[],
) => {
  const steamLoginSecure = getSteamSession(steamId);
  const sessionId = getSteamSessionId(steamId);

  if (!steamLoginSecure || !sessionId) {
    throw new Error("Steam session not found");
  }

  const response = await fetch("https://steamcommunity.com/market/actions", {
    method: "POST",
    headers: {
      Cookie: `steamLoginSecure=${steamLoginSecure}; sessionid=${sessionId}`,
      "Content-Type": "application/json; charset=utf-8",
      Origin: "https://steamcommunity.com",
      Referer: "https://steamcommunity.com/market",
      "X-Requested-With": "XMLHttpRequest",
      "x-valve-request-type": "mutationAction",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36",
    },
    body: JSON.stringify({ m: method, mp: params }),
  });

  const raw = await response.text();
  console.log(
    `[steam ${method}] status=${response.status} raw="${raw.slice(0, 300)}"`,
  );

  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(
      `Steam ${method}: status=${response.status}, body="${raw.slice(0, 300)}"`,
    );
  }

  if (data?.success !== 1) {
    throw new Error(JSON.stringify(data));
  }

  return data;
};

export const cancelBuyOrder = async (steamId: string, buyOrderId: string) =>
  steamFormPost(steamId, "CancelBuyOrder", [buyOrderId]);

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

    if (!order) {
      throw new Error(`Buy order ${buyOrderId} not found`);
    }

    name = order.marketHashName;
    appId = order.marketAppId;
    if (!quantity) quantity = order.quantity;
  }

  const fee = Math.max(1, Math.ceil(newPriceKop * 0.05));
  const total = newPriceKop + fee;

  const created = await steamFormPost(steamId, "CreateBuyOrder", [
    {
      appid: Number(appId),
      market_hash_name: name,
      eCurrency: 18,
      price_total: total,
      quantity: quantity || 1,
      tradefee_tax: 0,
      bSaveAddress: true,
    },
  ]);

  const newOrderId = String(
    created?.data?.buy_orderid ?? created?.buy_orderid ?? "",
  );

  if (!newOrderId) {
    throw new Error(JSON.stringify(created));
  }

  await steamFormPost(steamId, "CancelBuyOrder", [buyOrderId]);

  return { ok: true, buyOrderId: newOrderId };
};
