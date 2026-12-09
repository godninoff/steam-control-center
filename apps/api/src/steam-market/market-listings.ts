import { getQueryAction, getRouteData, sleep } from "./steam-client";
import { flatten, num, realAppId, resolve } from "./market-utils";
import type {
  ListingRow,
  MarketRouteQuery,
  MarketSellListing,
  QueryMyListingsData,
  QueryMyListingsResponse,
  RawBuyOrder,
  SteamAsset,
  SteamMarketEvent,
  SteamMarketListingData,
} from "../types/steam-market";

const PAGE_SIZE = 50;

const fetchListings = async (steamId: string, offset: number) => {
  const d = (await getQueryAction(
    steamId,
    "QueryMyListings",
    [offset, PAGE_SIZE, { category: "active", bGetAllData: true }],
    {
      withSessionId: true,
      referer: "https://steamcommunity.com/market/activelistings?p=2",
    },
  )) as QueryMyListingsResponse;

  const data: QueryMyListingsData | undefined =
    d?.data ?? (d as unknown as QueryMyListingsData);
  const items = data?.rgItems ?? data?.rgListings ?? [];

  console.log(JSON.stringify(data).slice(0, 1500));

  return {
    items,
    bMore: data?.bMore ?? items.length > 0,
    cTotal: data?.cTotal ?? null,
  };
};

export const fetchMyListings = async (
  steamId: string,
): Promise<SteamMarketListingData> => {
  const qd = (await getRouteData(steamId, "/market/activelistings/")) as {
    queries?: MarketRouteQuery[];
  };

  const queries = qd?.queries ?? [];
  const find = (name: string): MarketRouteQuery | undefined =>
    queries.find((q) => q.queryKey?.[0] === name);

  const listingEvents: SteamMarketEvent[] = (
    find("listings")?.state?.data?.pages ?? []
  ).flatMap((p) => p?.listings ?? []);

  const buyOrders: RawBuyOrder[] = (
    find("buy_orders")?.state?.data?.pages ?? []
  ).flatMap((p) => p?.buy_orders ?? []);

  const seen = new Set<string>();

  listingEvents.forEach((ev, i) => {
    seen.add(String(ev.listing?.listingid ?? `idx${i}`));
  });

  let offset = PAGE_SIZE;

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
    if (cTotal != null && offset + PAGE_SIZE >= cTotal) break;

    offset += PAGE_SIZE;
    await sleep(300);
  }

  listingEvents.sort(
    (a, b) => (b.listing?.time_created ?? 0) - (a.listing?.time_created ?? 0),
  );

  const bucket: Record<string, SteamAsset> = {};
  const rows: ListingRow[] = [];

  listingEvents.forEach((ev, i) => {
    const id = String(ev.listing?.listingid ?? `idx${i}`);
    const desc = ev.description ?? {};
    const asset = { ...desc, ...(ev.listing?.asset ?? {}) } as SteamAsset;

    bucket[id] = asset;

    rows.push({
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

  return { listings: rows, buy_orders: buyOrders, assets: { "0": bucket } };
};

const getAsset = (
  assets: SteamAsset[],
  listing: ListingRow,
): SteamAsset | undefined => {
  const ref = listing.asset;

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

      const marketAppId = String(asset?.appid ?? listing.asset?.appid ?? "753");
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
          (num(listing.converted_price) + num(listing.converted_fee)) / 100,
        sellerPrice: num(listing.converted_price) / 100,
        imageUrl,
        appId,
        marketAppId,
        marketHashName: name,
      };
    }),
  );
};
