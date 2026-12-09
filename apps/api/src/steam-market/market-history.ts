import { getQueryAction, sleep } from "./steam-client";
import { num } from "./market-utils";
import type {
  HistoryPage,
  MarketHistoryItem,
  MarketHistoryResult,
  QueryMyHistoryResponse,
  SteamAsset,
  SteamDescription,
  SteamMarketEvent,
} from "../types/steam-market";

const HISTORY_PAGE_SIZE = 50;

const keyOf = (ev: SteamMarketEvent): string =>
  [
    ev.listing?.listingid ?? ev.purchase?.purchaseid ?? "none",
    ev.event_type,
    ev.time_event,
  ].join(":");

const collectAssets = (
  data: QueryMyHistoryResponse["data"],
): Map<string, SteamAsset> => {
  const assets = new Map<string, SteamAsset>();

  if (!data?.assets) return assets;

  for (const ctx of Object.values(data.assets)) {
    for (const bucket of Object.values(ctx)) {
      for (const [assetId, asset] of Object.entries(bucket)) {
        if (asset) assets.set(assetId, asset);
      }
    }
  }

  return assets;
};

const collectDescriptions = (
  data: QueryMyHistoryResponse["data"],
): Map<string, SteamDescription> => {
  const descriptions = new Map<string, SteamDescription>();

  for (const desc of data?.descriptions ?? []) {
    descriptions.set(`${desc.classid}_${desc.instanceid}`, desc);
  }

  return descriptions;
};

const fetchHistoryPage = async (
  steamId: string,
  start: number,
): Promise<HistoryPage> => {
  const raw = (await getQueryAction(
    steamId,
    "QueryMyHistory",
    [start, HISTORY_PAGE_SIZE],
    {
      withSessionId: true,
      referer: "https://steamcommunity.com/market/history",
    },
  )) as QueryMyHistoryResponse;

  const data = raw?.data;

  if (data?.eResult !== 1) {
    throw new Error(`QueryMyHistory: eResult=${data?.eResult}`);
  }

  const total = data.total_count ?? data.cTotal ?? 0;

  let events: SteamMarketEvent[] = [];

  if (Array.isArray(data.rgItems)) {
    events = data.rgItems;
  } else if (Array.isArray(data.events)) {
    const assets = collectAssets(data);
    const descriptions = collectDescriptions(data);

    events = data.events.map((ev) => {
      const asset = ev.listing?.asset ?? ev.purchase?.asset;
      if (!asset) return ev;

      const description =
        ev.description ??
        descriptions.get(`${asset.classid}_${asset.instanceid}`);

      return { ...ev, description };
    });
  }

  return {
    events,
    total,
    hasMore: events.length > 0 && start + events.length < total,
  };
};

const mapEv = (ev: SteamMarketEvent): MarketHistoryItem => {
  const d: SteamDescription = ev.description ?? {};
  const sell = ev.event_type === 3;
  const marketAppId = String(d.appid ?? "753");
  const appId =
    marketAppId === "753" ? String(d.market_fee_app ?? 753) : marketAppId;

  const icon = d.icon_url_large ?? d.icon_url;
  const imageUrl = icon
    ? `https://community.cloudflare.steamstatic.com/economy/image/${icon}`
    : "";
  const gameIconUrl = appId
    ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`
    : "";

  const amount = sell
    ? num(ev.purchase?.received_amount)
    : num(ev.purchase?.paid_amount) + num(ev.purchase?.paid_fee);

  return {
    id: String(ev.listing?.listingid ?? ""),
    date: new Date(ev.time_event ?? 0).toLocaleString("ru-RU"),
    item:
      d.market_name ?? d.market_hash_name ?? `Asset ${ev.listing?.listingid}`,
    game: appId,
    gameIconUrl,
    type: sell ? "sell" : "buy",
    received: amount / 100,
    imageUrl,
    appId,
    marketAppId,
    marketHashName: d.market_hash_name ?? "",
  };
};

export const getMarketHistory = async (
  steamId: string,
  start = 0,
): Promise<MarketHistoryResult> => {
  const seen = new Set<string>();
  const all: SteamMarketEvent[] = [];
  let offset = start;
  let total = 0;
  let hasMore = false;

  const push = (events: SteamMarketEvent[]): number => {
    let added = 0;
    for (const ev of events) {
      const k = keyOf(ev);
      if (seen.has(k)) continue;
      seen.add(k);
      all.push(ev);
      added++;
    }
    return added;
  };

  const MAX_ITEMS = 700;

  for (let i = 0; i < 400; i++) {
    let page: HistoryPage;
    try {
      page = await fetchHistoryPage(steamId, offset);
    } catch (e) {
      console.log(
        `[history] routeData: ${e instanceof Error ? e.message : String(e)}`,
      );
      break;
    }

    if (page.total > total) total = page.total;
    if (page.events.length === 0) {
      hasMore = false;
      break;
    }

    const added = push(page.events);
    if (added === 0) {
      hasMore = false;
      break;
    }

    offset += page.events.length;
    hasMore = all.length < total;

    if (all.length >= MAX_ITEMS) {
      hasMore = true;
      break;
    }

    if (!hasMore) break;

    await sleep(300);
  }

  console.log(
    `[history] fetched=${all.length} cTotal=${total} nextStart=${hasMore ? offset : null}`,
  );

  return {
    items: all.map(mapEv),
    total,
    nextStart: hasMore ? offset : null,
  };
};
