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

  return {
    items,
    bMore: data?.bMore ?? items.length > 0,
    cTotal: data?.cTotal ?? null,
  };
};

let listingsCache: { at: number; data: SteamMarketListingData } | null = null;
let listingsInFlight: Promise<SteamMarketListingData> | null = null;
const LISTINGS_TTL = 2 * 60 * 1000;

export const fetchMyListings = async (
  steamId: string,
): Promise<SteamMarketListingData> => {
  if (listingsCache && Date.now() - listingsCache.at < LISTINGS_TTL) {
    return listingsCache.data;
  }

  if (listingsInFlight) return listingsInFlight;

  listingsInFlight = (async (): Promise<SteamMarketListingData> => {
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
      find("buyorders")?.state?.data?.pages ?? []
    ).flatMap((p) => p?.buy_orders ?? []);

    const seen = new Set<string>();

    listingEvents.forEach((ev, i) => {
      seen.add(String(ev.listing?.listingid ?? `idx${i}`));
    });

    let offset = listingEvents.length;
    let cTotal: number | null = null;

    for (let i = 0; i < 50; i++) {
      if (cTotal != null && offset >= cTotal) break;

      let page: {
        items: SteamMarketEvent[];
        bMore: boolean;
        cTotal: number | null;
      };

      try {
        page = await fetchListings(steamId, offset);
      } catch (e) {
        console.error("fetchListings failed", e);
        break;
      }

      if (page.cTotal != null) cTotal = page.cTotal;

      let added = 0;

      for (const ev of page.items) {
        const id = String(
          ev.listing?.listingid ?? `idx${listingEvents.length}`,
        );

        if (seen.has(id)) continue;

        seen.add(id);
        listingEvents.push(ev);
        added++;
      }

      if (added === 0 || !page.bMore) break;

      offset += page.items.length;
      await sleep(1500);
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

    const result: SteamMarketListingData = {
      listings: rows,
      buy_orders: buyOrders,
      assets: { "0": bucket },
    };

    listingsCache = { at: Date.now(), data: result };
    return result;
  })().finally(() => {
    listingsInFlight = null;
  });

  return listingsInFlight;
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
      const icon = asset?.icon_url_large || asset?.icon_url;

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
