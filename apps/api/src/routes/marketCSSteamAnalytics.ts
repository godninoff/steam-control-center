import { Router } from "express";
import { getSteamSession } from "../services/steam-session";

type ItemAnalytics = {
  profit: number | null;
  buyCount: number;
  stats: {
    marketMin7d: number | null;
    marketMedian30d: number | null;
    steamMedian30d: number | null;
    cheapSales7d: number[];
  } | null;
  sparkline: {
    market: number[];
    marketMin: number[];
    steam: number[];
    steamNet: number[];
  };
};

type DayAgg = { avg: number; min: number; vol: number };
type RawRow = { t: number; price: number };

const router = Router();

const DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const BUY_SHARE = 0.05;
const STEAM_FEE = 0.15;
const STEAM_FEE_DIVISOR = 1.15;
const STEAM_FEE_MIN_RUB = 0.83;
const STEAM_REQUEST_GAP = 3000;

const cache = new Map<string, { at: number; data: ItemAnalytics }>();
const refreshing = new Set<string>();

const STEAM_WALLET_CURRENCY: string = "UAH";

let walletToRub = 2.9;

const refreshRate = async () => {
  const data = await fetch("https://www.cbr-xml-daily.ru/daily_json.js").then(
    (r) => r.json(),
  );
  if (STEAM_WALLET_CURRENCY === "RUB") {
    walletToRub = 1;
    return;
  }
  const v = data?.Valute?.[STEAM_WALLET_CURRENCY];
  if (v?.Value && v.Nominal) walletToRub = v.Value / v.Nominal;
};

refreshRate();
setInterval(refreshRate, 6 * 60 * 60 * 1000);

let steamNext = 0;

const steamSlot = async () => {
  const wait = steamNext - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  steamNext = Math.max(steamNext, Date.now()) + STEAM_REQUEST_GAP;
};

const steamNet = (price: number): number => {
  let net = price / STEAM_FEE_DIVISOR;

  for (let i = 0; i < 3; i++) {
    const steamFee = Math.max(Math.floor(net * 5) / 100, STEAM_FEE_MIN_RUB);
    const gameFee = Math.max(Math.floor(net * 10) / 100, STEAM_FEE_MIN_RUB);
    net = price - steamFee - gameFee;
  }

  return Math.max(0, net);
};

const groupByDay = (rows: RawRow[]): DayAgg[] => {
  const cutoff = Date.now() - DAYS * DAY_MS;
  const buckets = new Map<number, { sum: number; n: number; min: number }>();

  for (const { t, price } of rows) {
    if (t < cutoff || price <= 0) continue;
    const day = Math.floor(t / DAY_MS);
    const b = buckets.get(day) ?? { sum: 0, n: 0, min: Infinity };
    b.sum += price;
    b.n += 1;
    b.min = Math.min(b.min, price);
    buckets.set(day, b);
  }

  const out: DayAgg[] = [];
  for (let i = DAYS - 1; i >= 0; i--) {
    const b = buckets.get(Math.floor((Date.now() - i * DAY_MS) / DAY_MS));
    out.push(
      b
        ? { avg: b.sum / b.n, min: b.min, vol: b.n }
        : { avg: NaN, min: NaN, vol: 0 },
    );
  }
  return out;
};

const median = (arr: number[]) => {
  const s = arr.slice().sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const medianOf = (rows: RawRow[] | null): number | null => {
  const prices = (rows ?? [])
    .map((r) => r.price)
    .filter((p) => Number.isFinite(p) && p > 0);
  return prices.length ? median(prices) : null;
};

let historyIndex: Record<string, number> = {};
let historyIndexAt = 0;
const HISTORY_TTL = 60 * 60 * 1000;

const getHistoryIndex = async (): Promise<Record<string, number>> => {
  if (Date.now() - historyIndexAt < HISTORY_TTL) return historyIndex;
  const data = await fetch(
    "https://market.csgo.com/api/v2/full-history/all.json",
  ).then((r) => r.json());
  historyIndex = data?.history ?? {};
  historyIndexAt = Date.now();
  return historyIndex;
};

const fetchMarketHistory = async (name: string): Promise<RawRow[] | null> => {
  const index = await getHistoryIndex();
  const id = index[name];
  if (!id) return null;

  const hist = await fetch(
    `https://market.csgo.com/api/v2/full-history/${id}.json`,
  ).then((r) => r.json());

  const cutoff = Date.now() - DAYS * DAY_MS;

  return (hist?.data?.history ?? [])
    .map((h: any) => ({ t: h[0] * 1000, price: h[1] }))
    .filter((r: RawRow) => Number.isFinite(r.t) && r.t > cutoff && r.price > 0);
};

const fetchSteamHistory = async (
  steamId: string,
  name: string,
): Promise<RawRow[] | null> => {
  const steamLoginSecure = getSteamSession(steamId);
  if (!steamLoginSecure) return null;

  await steamSlot();

  const res = await fetch(
    `https://steamcommunity.com/market/pricehistory/?appid=730&market_hash_name=${encodeURIComponent(name)}`,
    {
      headers: {
        Cookie: `steamLoginSecure=${steamLoginSecure}`,
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36",
      },
    },
  );
  if (!res.ok) return null;

  const data = await res.json();
  const cutoff = Date.now() - DAYS * DAY_MS;

  return (data?.prices ?? [])
    .map((p: any[]) => ({
      t: Date.parse(p[0]),
      price: Number(p[1]) * walletToRub,
    }))

    .filter((r: RawRow) => Number.isFinite(r.t) && r.t > cutoff && r.price > 0);
};

const buildAnalytics = (
  market: RawRow[] | null,
  steam: RawRow[] | null,
): ItemAnalytics => {
  const marketDays = groupByDay(market ?? []);
  const steamDays = groupByDay(steam ?? []);

  const fin = (v: number) => Number.isFinite(v) && v > 0;
  const round2 = (v: number) => Math.round(v * 100) / 100;

  const sparkMarket = marketDays.map((d) => (fin(d.avg) ? round2(d.avg) : 0));
  const sparkMarketMin = marketDays.map((d) =>
    fin(d.min) ? round2(d.min) : 0,
  );
  const sparkSteam = steamDays.map((d) => (fin(d.avg) ? round2(d.avg) : 0));
  const sparkSteamNet = steamDays.map((d) =>
    fin(d.avg) ? round2(steamNet(d.avg)) : 0,
  );

  const weekPrices = (market ?? [])
    .filter((r) => r.t > Date.now() - WEEK_MS && r.price > 0)
    .map((r) => r.price)
    .sort((a, b) => a - b);

  let stats: ItemAnalytics["stats"] = null;
  if (market || steam) {
    stats = {
      marketMin7d: weekPrices[0] ?? null,
      marketMedian30d: medianOf(market),
      steamMedian30d: medianOf(steam),
      cheapSales7d: weekPrices.slice(0, 10),
    };
  }

  let profit: number | null = null;
  let buyCount = 0;

  if (market && steam) {
    const week = market.filter((r) => r.t > Date.now() - WEEK_MS);
    const k = Math.max(1, Math.ceil(week.length * BUY_SHARE));

    if (week.length > 0) {
      const buyPrice = week.map((r) => r.price).sort((a, b) => a - b)[k - 1];

      const sMed = median(
        steamDays.filter((d) => Number.isFinite(d.avg)).map((d) => d.avg),
      );

      if (Number.isFinite(sMed) && buyPrice > 0) {
        profit = (sMed / (1 + STEAM_FEE) / buyPrice - 1) * 100;
        buyCount = k;
      }
    }
  }

  return {
    profit,
    buyCount,
    stats,
    sparkline: {
      market: sparkMarket,
      marketMin: sparkMarketMin,
      steam: sparkSteam,
      steamNet: sparkSteamNet,
    },
  };
};

const runQueue = async (queue: string[], steamId: string) => {
  const worker = async () => {
    while (queue.length) {
      const name = queue.shift()!;
      try {
        const [m, s] = await Promise.all([
          fetchMarketHistory(name).catch((e) => {
            console.error("[analytics] market error", name, e);
            return null;
          }),
          fetchSteamHistory(steamId, name).catch((e) => {
            console.error("[analytics] steam error", name, e);
            return null;
          }),
        ]);

        cache.set(name, { at: Date.now(), data: buildAnalytics(m, s) });
      } catch {}
      refreshing.delete(name);
    }
  };

  await Promise.all(Array.from({ length: 3 }, worker));
};

router.post("/analytics-batch", async (req, res) => {
  const names: string[] = req.body?.names ?? [];
  const steamId: string = req.body?.steamId ?? "";
  const out: Record<string, ItemAnalytics> = {};
  const queue: string[] = [];
  const ttl = 24 * 60 * 60 * 1000;

  for (const n of names) {
    const c = cache.get(n);
    if (c && Date.now() - c.at <= ttl) {
      out[n] = c.data;
    } else {
      queue.push(n);
    }
  }

  const fresh = queue.filter((n) => !refreshing.has(n));
  for (const n of fresh) refreshing.add(n);

  if (fresh.length > 0) void runQueue([...fresh], steamId);

  const pendingCount = queue.length;

  res.json({
    items: out,
    pending: pendingCount > 0,
    total: names.length,
    done: names.length - pendingCount,
  });
});

router.post("/analytics-clear", (_req, res) => {
  cache.clear();
  res.json({ ok: true });
});

export default router;
