import { getActiveSteamSession } from "../services/steam-session";
import { getRefRate } from "./tf2-ref-rate";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0 Safari/537.36";
// const MIN_PRICE_RUB = 2.5;
const BP_CACHE_TTL_MS = 10 * 60 * 1000;
const BP_FAIL_CACHE_TTL_MS = 60 * 1000;
const BP_MIN_INTERVAL_MS = 2000;
const SERIES_TTL_MS = 24 * 60 * 60 * 1000;

export type Tf2Tool = {
  name: string;
  marketHashName: string;
  imageUrl: string | null;
  steamPriceRub: number;
  listings: number;
};

const bpCache = new Map<string, { value: number | null; at: number }>();
const toolsCache = new Map<
  string,
  { data: { total: number; items: Tf2Tool[] }; at: number }
>();
const TOOLS_CACHE_TTL_MS = 60 * 1000;

let seriesCache: { map: Map<string, number>; at: number } | null = null;

let lastBpCallAt = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const bpThrottle = async () => {
  const wait = lastBpCallAt + BP_MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastBpCallAt = Date.now();
};

interface SteamActionQuery {
  appid: number;
  filters: { Type?: string[] };
  price: { eCurrency: number };
  accessoryFilters: Record<string, unknown>;
  sort: number;
  direction: number;
  start: number;
  count: number;
}

interface RawItem {
  strHash?: string;
  cSellOrders?: number;
  strMinSellSubtotal?: string;
  asset_description?: {
    market_hash_name?: string;
    icon_url?: string;
  };
}

interface SteamActionsResponse {
  total_count?: number;
  results?: RawItem[];
}

type BpListing = {
  intent: string;
  price?: number;
  currencies?: { keys?: number; metal?: number };
};

const requestSteam = async (params: URLSearchParams, cookie: string) => {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(
      `https://steamcommunity.com/market/actions?${params}`,
      {
        headers: {
          Accept: "*/*",
          Referer:
            "https://steamcommunity.com/market/search?category_Type=TF_T&appid=440",
          "X-Valve-Request-Type": "queryAction",
          "User-Agent": UA,
          Cookie: cookie,
        },
      },
    );

    if (res.status === 429) {
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 5000 * (attempt + 1)));
        continue;
      }
      throw new Error("steam: rate limited, попробуй позже");
    }

    return res;
  }

  throw new Error("unreachable");
};

const parsePriceString = (value: string): number => {
  const cleaned = value.replace(/[^\d.,]/g, "").replace(",", ".");
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
};

const TYPE_TAGS: Record<string, string> = {
  tool: "TF_T",
  crate: "Supply Crate",
};

export const fetchTf2Tools = async (
  start: number,
  limit: number,
  sort: "price" | "quantity",
  types: string[] = [],
): Promise<{ total: number; items: Tf2Tool[] }> => {
  const session = getActiveSteamSession();
  if (!session) throw new Error("Steam session not found");

  const tags = types.map((t) => TYPE_TAGS[t]).filter(Boolean);

  const query: SteamActionQuery[] = [
    {
      appid: 440,
      filters: tags.length > 0 ? { Type: tags } : {},
      price: { eCurrency: 5 },
      accessoryFilters: {},
      sort: sort === "quantity" ? 4 : 2,
      direction: sort === "quantity" ? 2 : 1,
      start,
      count: limit,
    },
  ];

  const params = new URLSearchParams({
    q: "Search",
    qp: JSON.stringify(query),
  });

  const cacheKey = params.toString();
  const cached = toolsCache.get(cacheKey);
  if (cached && Date.now() - cached.at < TOOLS_CACHE_TTL_MS) {
    return cached.data;
  }

  const cookie = `steamLoginSecure=${session.steamLoginSecure}; steamCurrencyId=5`;
  const res = await requestSteam(params, cookie);

  const raw = await res.text();
  if (!raw || raw.trimStart().startsWith("<")) {
    throw new Error(
      `steam actions: status=${res.status} body=${raw.slice(0, 200)}`,
    );
  }

  const parsed = JSON.parse(raw) as SteamActionsResponse;
  const data =
    parsed.results !== undefined
      ? parsed
      : ((parsed as { data?: SteamActionsResponse }).data ?? parsed);

  const arr = data.results ?? [];

  if (arr.length === 0) {
    throw new Error(`steam actions: пустая выдача, статус ${res.status}`);
  }

  const total = data.total_count ?? start + arr.length;

  const items = arr
    .map((it): Tf2Tool | null => {
      const name = it.asset_description?.market_hash_name ?? it.strHash ?? "";
      const price = parsePriceString(it.strMinSellSubtotal ?? "");
      const icon = it.asset_description?.icon_url ?? null;
      const listings = it.cSellOrders ?? 0;

      // if (!name || price <= 0 || price < MIN_PRICE_RUB) return null;
      if (!name || price <= 0) return null;

      if (/\([^()]+\)$/.test(name)) return null;

      return {
        name,
        marketHashName: name,
        imageUrl: icon
          ? `https://community.cloudflare.steamstatic.com/economy/image/${icon}`
          : null,
        steamPriceRub: price,
        listings,
      };
    })
    .filter((it): it is Tf2Tool => it !== null);

  const result = { total, items };
  toolsCache.set(cacheKey, { data: result, at: Date.now() });

  return result;
};

const getSeriesMap = async (): Promise<Map<string, number>> => {
  if (seriesCache && Date.now() - seriesCache.at < SERIES_TTL_MS) {
    return seriesCache.map;
  }

  const map = new Map<string, number>();
  const pages = [
    "Mann_Co._Supply_Crate/Active_series",
    "Mann_Co._Supply_Crate/Retired_case_series",
  ];

  for (const page of pages) {
    try {
      const res = await fetch(
        `https://wiki.teamfortress.com/w/api.php?action=parse&page=${encodeURIComponent(page)}&prop=text&format=json&formatversion=2`,
        { headers: { "User-Agent": UA } },
      );
      if (!res.ok) continue;
      const data = (await res.json()) as { parse?: { text?: string } };
      const html = data.parse?.text ?? "";
      const text = html
        .replace(/<[^>]+>/g, "\n")
        .replace(/&nbsp;|&#160;/g, " ")
        .replace(/&ndash;|&#8211;/g, "\u2013")
        .replace(/&mdash;|&#8212;/g, "\u2014")
        .replace(/&amp;/g, "&")
        .replace(/&#039;|&apos;/g, "'")
        .replace(/&quot;/g, '"');

      for (const rawLine of text.split("\n")) {
        const m = /Series\s*#(\d+)\s*[–—-]+\s*(.+)/.exec(rawLine.trim());
        if (!m) continue;
        const key = m[2].trim().toLowerCase();
        if (key) map.set(key, Number(m[1]));
      }
    } catch {
      continue;
    }
  }

  if (map.size > 0) seriesCache = { map, at: Date.now() };
  return map;
};

export const getBpBuyRef = async (name: string): Promise<number | null> => {
  let bpName = name.replace(/\sSeries\s#(\d+)$/i, " #$1");

  if (!/\s#\d+$/.test(bpName)) {
    const series = (await getSeriesMap()).get(bpName.toLowerCase());
    if (series != null) bpName = `${bpName} #${series}`;
  }

  const cached = bpCache.get(bpName);
  if (cached) {
    const ttl = cached.value === null ? BP_FAIL_CACHE_TTL_MS : BP_CACHE_TTL_MS;
    if (Date.now() - cached.at < ttl) return cached.value;
  }

  const rate = await getRefRate();

  const toRef = (l: {
    currencies?: { keys?: number; metal?: number };
    price?: number;
  }): number =>
    l.currencies
      ? (l.currencies.keys ?? 0) * rate.keyPriceInRef +
        (l.currencies.metal ?? 0)
      : (l.price ?? 0);

  const url =
    `https://backpack.tf/api/classifieds/listings/snapshot` +
    `?appid=440&intent=buy&sku=${encodeURIComponent(bpName)}` +
    `&token=${encodeURIComponent(process.env.BP_TOKEN ?? "")}`;

  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      await bpThrottle();

      const res = await fetch(url, { headers: { "User-Agent": UA } });

      if (res.status === 429) {
        await sleep(5000 * (attempt + 1));
        continue;
      }

      if (!res.ok) {
        console.error(
          `bptf snapshot ${res.status} для "${bpName}": ${await res.text()}`,
        );
        throw new Error(`bptf snapshot: status=${res.status}`);
      }

      const data = (await res.json()) as { listings?: BpListing[] };

      if (!Array.isArray(data.listings)) {
        console.warn(
          `bptf: нет listings для "${bpName}" — имя не совпадает с бптф`,
        );
        bpCache.set(bpName, { value: null, at: Date.now() });
        return null;
      }

      let max: number | null = null;
      for (const l of data.listings) {
        if (l.intent !== "buy") continue;
        const ref = toRef(l);
        if (ref > 0 && (max === null || ref > max)) max = ref;
      }

      bpCache.set(bpName, { value: max, at: Date.now() });
      return max;
    }

    throw new Error("bptf snapshot: не дождались после 429");
  } catch (e) {
    console.error(`bptf ${bpName}:`, e);
    return null;
  }
};
