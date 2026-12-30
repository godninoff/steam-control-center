import { Router } from "express";
import {
  getItemImageBatch,
  getMarketCsgoPrices,
  getSales7dBatch,
} from "../services/market-csgo-client";
import { getStoredSteamCatalog } from "../services/catalog";
import { getSteamBuyOrder } from "../services/steam-buy-order";
import type { SteamCurrency } from "../services/steam-buy-order";
import { getActiveSteamSession } from "../services/steam-session";

const router = Router();

const SALES_CHUNK = 100;

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

const RATE_ITEM = "Chroma 2 Case";

let rateCache: { value: number; fetchedAt: number } | null = null;
const RATE_TTL_MS = 60 * 60 * 1000;

async function getSteamRate(): Promise<number | null> {
  if (rateCache && Date.now() - rateCache.fetchedAt < RATE_TTL_MS) {
    return rateCache.value;
  }
  const [rub, uah] = await Promise.all([
    fetchSteamPrice(RATE_ITEM, "5"),
    fetchSteamPrice(RATE_ITEM, "18"),
  ]);
  if (!rub || !uah) return rateCache?.value ?? null;
  rateCache = { value: rub / uah, fetchedAt: Date.now() };
  return rateCache.value;
}

async function fetchSteamPrice(
  hashName: string,
  currency: string,
): Promise<number | null> {
  const url = `https://steamcommunity.com/market/priceoverview/?appid=730&currency=${currency}&market_hash_name=${encodeURIComponent(hashName)}`;
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) return null;
  const data = await res.json();
  if (!data?.success || !data.lowest_price) return null;
  const m = String(data.lowest_price)
    .replace(/\u00A0/g, "")
    .replace(",", ".")
    .match(/([\d.]+)/);
  return m ? parseFloat(m[1]) : null;
}

router.get("/steam-rate", async (_req, res) => {
  try {
    if (rateCache && Date.now() - rateCache.fetchedAt < RATE_TTL_MS) {
      return res.json({ rate: rateCache.value, cached: true });
    }

    const [rub, uah] = await Promise.all([
      fetchSteamPrice(RATE_ITEM, "5"),
      fetchSteamPrice(RATE_ITEM, "18"),
    ]);

    if (!rub || !uah) {
      if (rateCache) {
        return res.json({ rate: rateCache.value, cached: true, stale: true });
      }
      return res.status(502).json({ error: "Не удалось получить курс Стима" });
    }

    const rate = rub / uah;
    rateCache = { value: rate, fetchedAt: Date.now() };

    res.json({ rate, cached: false });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed",
    });
  }
});

type SteamSellOrder = { price: number; quantity: number };

const fromOrderbook = async (
  hashName: string,
  appid: number,
): Promise<SteamSellOrder[]> => {
  const url = new URL("https://steamcommunity.com/market/orderbook");
  url.search = new URLSearchParams({
    q: "Load",
    qp: JSON.stringify([appid, hashName]),
    cc: "RU",
    l: "russian",
    currency: "5",
  }).toString();

  const res = await fetch(url, {
    headers: {
      "User-Agent": UA,
      Accept: "application/json",
      Referer: `https://steamcommunity.com/market/listings/${appid}/${encodeURIComponent(hashName)}`,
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
  if (!payload?.success) return [];

  const flat = payload.data?.rgCompactSellOrders;
  if (!Array.isArray(flat)) return [];

  const orders: SteamSellOrder[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) {
    orders.push({ price: flat[i] / 100, quantity: flat[i + 1] });
  }

  return orders.sort((a, b) => a.price - b.price).slice(0, 20);
};

const fromRender = async (
  hashName: string,
  appid: number,
): Promise<SteamSellOrder[]> => {
  const session = getActiveSteamSession();

  const res = await fetch(
    `https://steamcommunity.com/market/listings/${appid}/${encodeURIComponent(hashName)}/render/?start=0&count=10&language=english&format=json`,
    {
      headers: {
        "User-Agent": UA,
        Accept: "application/json",
        Referer: `https://steamcommunity.com/market/listings/${appid}/${encodeURIComponent(hashName)}`,
        ...(session
          ? { Cookie: `steamLoginSecure=${session.steamLoginSecure}` }
          : {}),
      },
    },
  );

  if (res.status === 429) throw new Error("лимит стима (429)");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const raw = await res.text();
  if (raw.trimStart().startsWith("<"))
    throw new Error("пришел HTML вместо JSON");

  const data = JSON.parse(raw) as {
    listinginfo?: Record<
      string,
      { converted_price?: number; converted_fee?: number }
    >;
  };

  const prices = Object.values(data.listinginfo ?? {})
    .map((l) => ((l.converted_price ?? 0) + (l.converted_fee ?? 0)) / 100)
    .filter((p) => p > 0)
    .sort((a, b) => a - b);

  const orders: SteamSellOrder[] = [];
  for (const price of prices) {
    const same = orders.find((o) => o.price === price);
    if (same) same.quantity += 1;
    else orders.push({ price, quantity: 1 });
  }

  return orders.slice(0, 20);
};

const getSteamSellOrdersTop = async (
  hashName: string,
  appid: number = 730,
): Promise<SteamSellOrder[]> => {
  const book = await fromOrderbook(hashName, appid);
  if (book.length > 0) return book;
  return fromRender(hashName, appid);
};

router.get("/market-items", async (req, res) => {
  try {
    const appid = Number(req.query.appid ?? 730);
    const minPrice = Number(req.query.minPrice ?? 0);
    const maxPrice = Number(req.query.maxPrice ?? Number.MAX_SAFE_INTEGER);
    const search = String(req.query.search ?? "")
      .trim()
      .toLowerCase();
    const limit = Math.min(Math.max(Number(req.query.limit ?? 30), 1), 100);
    const offset = Math.max(Number(req.query.offset ?? 0), 0);

    if (!Number.isFinite(minPrice) || !Number.isFinite(maxPrice)) {
      return res
        .status(400)
        .json({ error: "minPrice/maxPrice must be numbers" });
    }

    const [prices, catalog, rate] = await Promise.all([
      getMarketCsgoPrices(),
      getStoredSteamCatalog(appid),
      getSteamRate(),
    ]);

    const steamByName = new Map(
      catalog.map((item) => [item.marketHashName, item]),
    );

    type Row = {
      marketHashName: string;
      imageUrl: string | null;
      steamPriceUah: number | null;
      steamPriceRub: number | null;
      marketPriceRub: number;
      marketBuyOrderRub: number | null;
      sales7d: number | null;
    };

    const rows: Row[] = [];

    for (const [name, market] of prices) {
      if (market.priceRub < minPrice || market.priceRub > maxPrice) continue;
      if (search && !name.toLowerCase().includes(search)) continue;

      const steam = steamByName.get(name);

      rows.push({
        marketHashName: name,
        imageUrl: steam?.imageUrl ?? null,
        steamPriceUah: steam?.sellPrice ?? null,
        steamPriceRub:
          steam?.sellPrice != null && rate ? steam.sellPrice * rate : null,
        marketPriceRub: market.priceRub,
        marketBuyOrderRub: market.buyOrderRub,
        sales7d: null,
      });
    }

    const total = rows.length;

    for (let i = 0; i < rows.length; i += SALES_CHUNK) {
      const chunk = rows.slice(i, i + SALES_CHUNK);
      const sales = await getSales7dBatch(chunk.map((r) => r.marketHashName));
      for (const row of chunk) {
        row.sales7d = sales.get(row.marketHashName) ?? null;
      }
    }

    rows.sort(
      (a, b) =>
        (b.sales7d ?? 0) - (a.sales7d ?? 0) ||
        a.marketPriceRub - b.marketPriceRub,
    );

    const page = rows.slice(offset, offset + limit);

    const images = await getItemImageBatch(page.map((r) => r.marketHashName));

    for (const row of page) {
      const img = images.get(row.marketHashName);

      if (img) row.imageUrl = img;
    }

    res.json({
      total,
      offset,
      limit,
      items: page,
    });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to load items",
    });
  }
});

router.get("/steam-buy-order", async (req, res) => {
  const name = String(req.query.name ?? "");
  const currency: SteamCurrency = req.query.currency === "UAH" ? "UAH" : "RUB";

  if (!name) return res.status(400).json({ error: "name is required" });

  try {
    const book = await getSteamBuyOrder(name, currency);

    res.json({
      marketHashName: name,
      currency,
      buyOrderRub: book.buyOrderRub,
      buyOrders: book.buyOrders,
    });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed",
    });
  }
});

router.get("/steam-sell-orders", async (req, res) => {
  const name = String(req.query.name ?? "");
  const appid = Number(req.query.appid ?? 730);

  if (!name) return res.status(400).json({ error: "name is required" });

  try {
    const sellOrders = await getSteamSellOrdersTop(name, appid);

    res.json({
      marketHashName: name,
      sellOrders,
    });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed",
    });
  }
});

router.post("/market-prices", async (req, res) => {
  try {
    const names: string[] = Array.isArray(req.body?.names)
      ? req.body.names
          .map((n: unknown) => String(n ?? "").trim())
          .filter((n: string) => n.length > 0)
          .slice(0, 500)
      : [];

    if (names.length === 0) {
      return res.status(400).json({ error: "names is required" });
    }

    const prices = await getMarketCsgoPrices();

    const items = names.map((name) => {
      const market = prices.get(name);

      return {
        marketHashName: name,
        marketPriceRub: market?.priceRub ?? null,
        marketBuyOrderRub: market?.buyOrderRub ?? null,
      };
    });

    res.json({ items });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed",
    });
  }
});

export default router;
