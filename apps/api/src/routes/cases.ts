import { Router } from "express";
import { getSteamSession } from "../services/steam-session";

const router = Router();

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

const MARKET_API_KEY = process.env.MARKET_API_KEY ?? "";
const STEAM_ID64 = process.env.STEAM_ID64 ?? "";
const STEAM_API_KEY = process.env.STEAM_API_KEY ?? "";
const STEAM_VANITY = process.env.STEAM_VANITY ?? "";

const getSteamPrice = async (
  hashName: string,
  currency: string,
): Promise<string | null> => {
  const url = `https://steamcommunity.com/market/priceoverview/?appid=730&currency=${currency}&market_hash_name=${encodeURIComponent(hashName)}`;
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) return null;
  const data = await res.json();
  return data?.success ? (data.lowest_price ?? null) : null;
};

const netOfFee = (lowest: string): string | null => {
  const m = lowest
    .replace(/\u00A0/g, "")
    .replace(",", ".")
    .match(/([\d.]+)/);
  if (!m) return null;
  return `${(Number.parseFloat(m[1]) / 1.15).toFixed(2)} ₽`;
};

type BookRow = { price: string; quantity: number };

type OrderBook = {
  buys: BookRow[];
  sells: BookRow[];
  top: {
    bestBuy: string | null;
    bestSell: string | null;
    totalBuyOrders: number | null;
    totalSellOrders: number | null;
  };
};

const toRows = (flat: unknown): BookRow[] => {
  if (!Array.isArray(flat)) return [];
  const rows: BookRow[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) {
    rows.push({ price: (flat[i] / 100).toFixed(2), quantity: flat[i + 1] });
  }
  return rows.slice(0, 50);
};

const getOrderBook = async (
  hashName: string,
  currency: string,
): Promise<OrderBook> => {
  const url = new URL("https://steamcommunity.com/market/orderbook");
  url.search = new URLSearchParams({
    q: "Load",
    qp: JSON.stringify([730, hashName]),
    cc: "RU",
    l: "russian",
    currency: "5",
  }).toString();

  const res = await fetch(url, {
    headers: {
      "User-Agent": UA,
      Accept: "application/json",
      Referer: `https://steamcommunity.com/market/listings/730/${encodeURIComponent(hashName)}`,
      "x-valve-request-type": "queryAction",
    },
  });

  if (res.status === 429) throw new Error("лимит стима (429)");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const raw = await res.text();
  if (raw.trimStart().startsWith("<"))
    throw new Error("пришел HTML вместо JSON");

  const outer = JSON.parse(raw);
  const payload = "success" in outer ? outer : outer.data;
  if (!payload?.success)
    throw new Error("success=false — проверь имя предмета");

  const d = payload.data;

  return {
    buys: toRows(d.rgCompactBuyOrders),
    sells: toRows(d.rgCompactSellOrders),
    top: {
      bestBuy:
        d.amtMaxBuyOrder != null ? (d.amtMaxBuyOrder / 100).toFixed(2) : null,
      bestSell:
        d.amtMinSellOrder != null ? (d.amtMinSellOrder / 100).toFixed(2) : null,
      totalBuyOrders: d.cBuyOrders ?? null,
      totalSellOrders: d.cSellOrders ?? null,
    },
  };
};

type HistoryEntry = {
  market_hash_name: string | null;
  event: string;
  time: number;
  paid?: string;
};

const getMyPurchases = async (
  name: string,
  limit: number,
): Promise<HistoryEntry[]> => {
  const fetchHistoryRange = async (
    dateStart: number,
    dateEnd: number,
  ): Promise<HistoryEntry[]> => {
    const params = new URLSearchParams({
      key: MARKET_API_KEY,
      date: String(dateStart),
      date_end: String(dateEnd),
    });

    const res = await fetch(`https://market.csgo.com/api/v2/history?${params}`);

    if (!res.ok) {
      throw new Error(`market.csgo HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      success: boolean;
      data?: HistoryEntry[];
    };

    if (!data.success) {
      throw new Error("market.csgo: success=false");
    }

    const history = (data.data ?? []).filter((d) => {
      const time = Number(d.time);
      return time >= dateStart && time <= dateEnd;
    });

    // Если достигнут лимит API, делим интервал пополам.
    if (history.length >= 200 && dateEnd - dateStart > 1) {
      const middle = Math.floor((dateStart + dateEnd) / 2);

      const firstPart = await fetchHistoryRange(dateStart, middle);
      const secondPart = await fetchHistoryRange(middle + 1, dateEnd);

      return [...firstPart, ...secondPart];
    }

    return history;
  };

  const history = await fetchHistoryRange(0, Math.floor(Date.now() / 1000));

  const seen = new Set<string>();
  const result: HistoryEntry[] = [];

  for (const d of history) {
    if (d.event !== "buy" || d.market_hash_name !== name) continue;

    const key = `${d.time}_${d.paid ?? ""}`;

    if (seen.has(key)) continue;

    seen.add(key);
    result.push(d);
  }

  console.log(`[AVG PRICE] ${name}:`, {
    historyRecords: history.length,
    purchases: result.length,
  });

  return result.sort((a, b) => Number(b.time) - Number(a.time)).slice(0, limit);
};

router.get("/cases/avg-buy-price", async (req, res) => {
  const name = String(req.query.name ?? "").trim();
  const limit = Math.min(
    Math.max(Math.floor(Number(req.query.limit)) || 17, 1),
    100,
  );

  if (!name) return res.status(400).json({ error: "name required" });

  try {
    const purchases = await getMyPurchases(name, limit);
    if (!purchases.length) {
      return res.json({ avgPrice: null, salesCount: 0 });
    }

    const prices = purchases.map((p) => Number(p.paid ?? 0) / 100);
    const avg = prices.reduce((a, b) => a + b, 0) / prices.length;

    res.json({
      avgPrice: Math.round(avg * 100) / 100,
      salesCount: prices.length,
      minPrice: Math.round(Math.min(...prices) * 100) / 100,
      maxPrice: Math.round(Math.max(...prices) * 100) / 100,
      prices,
    });
  } catch (e: any) {
    res.status(502).json({ error: e?.message ?? String(e) });
  }
});

router.get("/cases/prices", async (req, res) => {
  const names = String(req.query.names ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const withBook = req.query.book === "1";
  const currency = req.query.currency === "18" ? "18" : "5";

  const items = await Promise.all(
    names.map(async (hashName) => {
      const lowest = await getSteamPrice(hashName, currency).catch(() => null);

      let book: OrderBook | null = null;
      let bookError: string | null = null;

      if (withBook) {
        try {
          book = await getOrderBook(hashName, currency);
        } catch (e: any) {
          bookError = `ошибка: ${e?.message ?? e}`;
        }
      }

      return {
        hashName,
        steam: lowest,
        steamNet: lowest ? netOfFee(lowest) : null,
        book,
        bookError,
      };
    }),
  );

  res.json({ items });
});

const resolveSteamId = async (vanity: string): Promise<string | null> => {
  const url = `https://api.steampowered.com/ISteamUser/ResolveVanityURL/v0001/?key=${STEAM_API_KEY}&vanityurl=${encodeURIComponent(vanity)}`;
  const r = await fetch(url);
  if (!r.ok) return null;
  const data = await r.json();
  return data?.response?.steamid ?? null;
};

router.get("/cases/inventory-counts", async (_req, res) => {
  try {
    let steamId = STEAM_ID64;

    if (!steamId) {
      if (!STEAM_API_KEY || !STEAM_VANITY) {
        return res.status(500).json({
          error:
            "задай в .env STEAM_ID64 или пару STEAM_API_KEY + STEAM_VANITY",
        });
      }

      steamId = (await resolveSteamId(STEAM_VANITY)) ?? "";
      if (!steamId) {
        return res
          .status(404)
          .json({ error: `профиль по имени "${STEAM_VANITY}" не найден` });
      }
    }

    const steamLoginSecure = getSteamSession(steamId);

    const url = `https://steamcommunity.com/inventory/${steamId}/730/2?l=english&count=2000`;
    const r = await fetch(url, {
      headers: {
        "User-Agent": UA,
        Accept: "application/json",
        "Accept-Language": "en-US,en;q=0.9",
        Referer: `https://steamcommunity.com/profiles/${steamId}/inventory`,
        ...(steamLoginSecure
          ? { Cookie: `steamLoginSecure=${steamLoginSecure}` }
          : {}),
      },
    });

    if (!r.ok) {
      const body = await r.text().catch(() => "");
      throw new Error(`Steam HTTP ${r.status}: ${body.slice(0, 300)}`);
    }

    const data = await r.json();

    if (!Array.isArray(data.assets) || !Array.isArray(data.descriptions))
      return res.json({ counts: {} });

    const descByName = new Map<string, string>();
    for (const d of data.descriptions as {
      classid: string;
      instanceid: string;
      market_hash_name: string;
    }[]) {
      descByName.set(`${d.classid}_${d.instanceid}`, d.market_hash_name);
    }

    const counts: Record<string, number> = {};
    for (const a of data.assets as { classid: string; instanceid: string }[]) {
      const name = descByName.get(`${a.classid}_${a.instanceid}`);
      if (typeof name === "string") counts[name] = (counts[name] ?? 0) + 1;
    }

    res.json({ counts });
  } catch (e: any) {
    res.status(502).json({ error: e?.message ?? String(e) });
  }
});

export default router;
