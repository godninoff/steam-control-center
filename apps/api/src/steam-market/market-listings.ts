import { getQueryAction, getRouteData, sleep } from "./steam-client";
import {
  flatten,
  num,
  realAppId,
  resolve,
  type SteamAsset,
} from "./market-utils";

export type MarketSellListing = {
  id: string;
  item: string;
  game: string;
  price: number;
  sellerPrice?: number;
  imageUrl?: string;
  appId: string;
  marketAppId: string;
  marketHashName: string;
};

type SteamMarketListingData = {
  listings: Record<string, unknown>[];
  buy_orders: any[];
  assets: unknown;
};

const fetchListings = async (steamId: string, offset: number) => {
  const d = await getQueryAction(
    steamId,
    "QueryMyListings",
    [offset, 50, { category: "active", bGetAllData: true }],
    {
      withSessionId: true,
      referer: "https://steamcommunity.com/market/activelistings?p=2",
    },
  );

  const p = d?.data ?? d;
  const items = (p?.rgItems ?? p?.rgListings ?? []) as any[];

  console.log(
    `[listings] offset=${offset} items=${items.length} cTotal=${p?.cTotal}`,
  );

  return {
    items,
    bMore: p?.bMore ?? items.length > 0,
    cTotal: p?.cTotal ?? null,
  };
};

export const fetchMyListings = async (
  steamId: string,
): Promise<SteamMarketListingData> => {
  const qd = await getRouteData(steamId, "/market/activelistings/");
  const find = (name: string) =>
    qd?.queries?.find((q: any) => q.queryKey?.[0] === name);

  const listingEvents: any[] = (
    find("listings")?.state?.data?.pages ?? []
  ).flatMap((p: any) => p?.listings ?? []);

  const buyOrders: any[] = (
    find("buy_orders")?.state?.data?.pages ?? []
  ).flatMap((p: any) => p?.buy_orders ?? []);

  const seen = new Set<string>();

  listingEvents.forEach((ev, i) => {
    seen.add(String(ev.listing?.listingid ?? `idx${i}`));
  });

  let offset = 50;

  for (let i = 0; i < 50; i++) {
    const { items, bMore, cTotal } = await fetchListings(steamId, offset);
    let added = 0;

    for (const ev of items) {
      const id = String(ev.listing?.listingid ?? `idx${listingEvents.length}`);

      if (seen.has(id)) continue;

      seen.add(id);
      listingEvents.push(ev);
      added++;
    }

    if (added === 0 || !bMore) break;
    if (cTotal != null && offset + 50 >= cTotal) break;

    offset += 50;
    await sleep(300);
  }

  listingEvents.sort(
    (a, b) => (b.listing?.time_created ?? 0) - (a.listing?.time_created ?? 0),
  );

  const bucket: Record<string, Record<string, unknown>> = {};
  const out: Record<string, unknown>[] = [];

  listingEvents.forEach((ev, i) => {
    const id = String(ev.listing?.listingid ?? `idx${i}`);
    const desc = ev.description ?? {};
    const asset = { ...desc, ...(ev.listing?.asset ?? {}) };

    bucket[id] = asset;

    out.push({
      listingid: id,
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

  return { listings: out, buy_orders: buyOrders, assets: { "0": bucket } };
};

const getAsset = (
  assets: SteamAsset[],
  listing: Record<string, unknown>,
): SteamAsset | undefined => {
  const ref = listing.asset as Record<string, unknown> | undefined;

  if (!ref) return undefined;

  return assets.find(
    (c) =>
      String(c.id ?? "") === String(ref.id ?? "") &&
      String(c.contextid ?? "") === String(ref.contextid ?? ""),
  );
};

export const getMarketSellListings = async (
  steamId: string,
): Promise<MarketSellListing[]> => {
  const data = await fetchMyListings(steamId);
  const assets = flatten(data.assets);

  return Promise.all(
    data.listings.map(async (listing, i) => {
      const asset = getAsset(assets, listing);
      const ref = (
        listing.asset && typeof listing.asset === "object" ? listing.asset : {}
      ) as Record<string, unknown>;

      const marketAppId = String(asset?.appid ?? ref.appid ?? "753");
      const appId = realAppId(asset);

      const raw =
        asset?.market_hash_name ??
        asset?.market_name ??
        asset?.name ??
        listing.market_hash_name ??
        listing.market_name ??
        listing.name;

      const name = typeof raw === "string" ? raw.replace(/^\d+-/, "") : "";
      const icon =
        (asset?.icon_url_large as string | undefined) ??
        (asset?.icon_url as string | undefined);

      const { game, imageUrl } = await resolve(appId, name, icon);

      return {
        id: String(listing.listingid ?? i),
        item: name || `Лот ${i + 1}`,
        game: game.iconUrl ?? "",
        price:
          (num(listing.converted_price ?? listing.price) +
            num(listing.converted_fee ?? listing.fee)) /
          100,
        sellerPrice: num(listing.converted_price ?? listing.price) / 100,
        imageUrl,
        appId,
        marketAppId,
        marketHashName: name,
      };
    }),
  );
};
