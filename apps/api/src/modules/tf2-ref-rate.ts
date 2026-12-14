import { getActiveSteamSession } from "../services/steam-session";
import type { ITf2RefRate } from "./tf2-ref-rate-store";

const KEY_NAME = "Mann Co. Supply Crate Key";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const TTL_MS = 60 * 60 * 1000;
let cache: ITf2RefRate | null = null;
let cacheAt = 0;

const parseRub = (raw: string): number => {
  const match = raw.replace(/\s/g, "").match(/(\d+[.,]\d{2})/);
  return match ? parseFloat(match[1].replace(",", ".")) : 0;
};

export const getRefRate = async (): Promise<ITf2RefRate> => {
  if (cache && Date.now() - cacheAt < TTL_MS) {
    return cache;
  }
  try {
    const rate = await computeRefRate();
    cache = rate;
    cacheAt = Date.now();
    return rate;
  } catch (e) {
    if (cache) return cache;
    throw e;
  }
};

export const computeRefRate = async (): Promise<ITf2RefRate> => {
  const session = getActiveSteamSession();
  if (!session) {
    throw new Error("Steam session not found");
  }

  const steamRes = await fetch(
    `https://steamcommunity.com/market/priceoverview/?appid=440&currency=5&market_hash_name=${encodeURIComponent(KEY_NAME)}`,
    {
      headers: {
        "User-Agent": UA,
        Accept: "application/json, text/javascript, */*; q=0.01",
        "Accept-Language": "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7",
        "Sec-Fetch-Site": "same-site",
        "Sec-Fetch-Mode": "cors",
        "Sec-Fetch-Dest": "empty",
        Cookie: `steamLoginSecure=${session.steamLoginSecure}; steamCurrencyId=5`,
      },
    },
  );

  const raw = await steamRes.text();
  if (!raw || raw === "null") {
    throw new Error(
      `steam priceoverview: status=${steamRes.status} empty body`,
    );
  }

  const steam = JSON.parse(raw) as {
    success: boolean;
    lowest_price: string;
  };

  if (!steam.success) {
    throw new Error("steam price fetch failed");
  }

  const bpRes = await fetch(
    `https://backpack.tf/api/classifieds/listings/snapshot?appid=440&sku=${encodeURIComponent(KEY_NAME)}&intent=buy`,
    {
      headers: {
        "X-Auth-Token": process.env.BP_TOKEN ?? "",
      },
    },
  );

  const bpRaw = await bpRes.text();
  const bp = JSON.parse(bpRaw) as {
    listings?: Array<{ intent: string; price: number }>;
  };

  const buys = (bp.listings ?? []).filter((l) => l.intent === "buy");

  const bestBuyPrice = buys.reduce<number | null>(
    (max, l) => (max === null || l.price > max ? l.price : max),
    null,
  );

  if (bestBuyPrice === null) {
    throw new Error(
      `ref rate fetch failed: no buy listings (status=${bpRes.status}, body=${bpRaw.slice(0, 200)})`,
    );
  }

  const keyPriceRub = parseRub(steam.lowest_price);
  const keyPriceInRef = bestBuyPrice;

  return {
    keyPriceRub,
    keyPriceInRef,
    refRateRub: Number((keyPriceRub / keyPriceInRef).toFixed(4)),
    updatedAt: new Date().toISOString(),
  };
};
