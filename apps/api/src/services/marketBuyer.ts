import fs from "fs";
import path from "path";
import {
  csgoMarketPriceAlarmItems,
  updateCsgoMarketMinPrice,
} from "./csgo-market-price-alarm-store";

const DB_FILE = path.join(process.cwd(), "buyer-state.json");

const MARKET_API_KEY = process.env.MARKET_API_KEY ?? "";
const POLL_INTERVAL_MS = Number(process.env.BUYER_POLL_MS ?? 15000);

export type WatchItem = {
  hashName: string;
  maxPriceRub: number;
  count: number;
  bought: number;
  paused: boolean;
  lastMinPriceRub?: number | null;
  lastMinCount?: number | null;
  lastMinCountCapped?: boolean;
};

export type BuyLogEntry = {
  time: number;
  hashName: string;
  lotId: number;
  priceRub: number;
  ok: boolean;
  message?: string;
};

const items = new Map<string, WatchItem>();
const logs: BuyLogEntry[] = [];
const seenLots = new Set<string>();
let running = false;
let balanceRub: number | null = null;

let alarmRunning = false;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const getBalance = async (): Promise<number | null> => {
  const res = await fetch(
    `https://market.csgo.com/api/v2/get-money?key=${MARKET_API_KEY}`,
  );
  if (!res.ok) return null;
  const data = await res.json();
  return data.success ? Number(data.money ?? 0) : null;
};

type Lot = { id: number; price: number };

const searchLots = async (hashName: string): Promise<Lot[]> => {
  const res = await fetch(
    `https://market.csgo.com/api/v2/search-list-items-by-hash-name-all?key=${MARKET_API_KEY}&list_hash_name[]=${encodeURIComponent(hashName)}&extended=1`,
  );
  if (!res.ok) throw new Error(`search HTTP ${res.status}`);
  const data = await res.json();
  if (!data.success)
    throw new Error(`search: success=false (${data.error ?? "no error"})`);
  const lotsRaw = data.data?.[hashName] ?? [];
  return lotsRaw.map((d: any) => ({
    id: Number(d.id),
    price: Number(d.price),
  }));
};

const buyLot = async (lotId: number, priceKop: number, hashName: string) => {
  const customId = `${lotId}:${Date.now()}`;

  const url = new URL("https://market.csgo.com/api/v2/buy");
  url.search = new URLSearchParams({
    key: MARKET_API_KEY,
    id: String(lotId),
    price: String(priceKop),
    custom_id: customId,
  }).toString();

  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));

  return {
    ok: Boolean(data.success),
    error: (data.error as string) ?? null,
    newBalance: data.money != null ? Number(data.money) : null,
  };
};

const pollItem = async (item: WatchItem) => {
  if (item.paused) return;

  const remaining = item.count - item.bought;
  if (remaining <= 0) return;

  const lots = await searchLots(item.hashName);

  const minKop = lots.length ? Math.min(...lots.map((l) => l.price)) : null;
  const minPriceRub = minKop != null ? minKop / 100 : null;
  const minCount =
    minKop != null ? lots.filter((l) => l.price === minKop).length : null;

  const prevMin = item.lastMinPriceRub ?? null;
  const prevCount = item.lastMinCount ?? null;
  const prevCapped = item.lastMinCountCapped ?? null;
  item.lastMinPriceRub = minPriceRub;
  item.lastMinCount = minCount;
  item.lastMinCountCapped = minCount != null && lots.length >= 500;
  if (
    prevMin !== minPriceRub ||
    prevCount !== minCount ||
    prevCapped !== item.lastMinCountCapped
  )
    saveState();

  const thresholdKop = Math.round(item.maxPriceRub * 100);
  const cheap = lots
    .filter((l) => l.price <= thresholdKop && !seenLots.has(String(l.id)))
    .sort((a, b) => a.price - b.price)
    .slice(0, remaining);

  for (const lot of cheap) {
    seenLots.add(String(lot.id));

    const r = await buyLot(lot.id, lot.price, item.hashName);

    if (r.newBalance != null) balanceRub = r.newBalance;

    logs.unshift({
      time: Date.now(),
      hashName: item.hashName,
      lotId: lot.id,
      priceRub: lot.price / 100,
      ok: r.ok,
      message: r.error ?? undefined,
    });

    if (r.ok) {
      item.bought += 1;
      saveState();
    }
    if (item.bought >= item.count) break;
    await sleep(1200);
  }
};

const alarmLoop = async () => {
  while (alarmRunning) {
    for (const alarmItem of csgoMarketPriceAlarmItems) {
      try {
        const lots = await searchLots(alarmItem.csgoMarketHashName);
        const minKop = lots.length
          ? Math.min(...lots.map((l) => l.price))
          : null;
        if (minKop != null) {
          updateCsgoMarketMinPrice(alarmItem.csgoMarketHashName, minKop / 100);
        }
      } catch (e: any) {
        console.error(
          "alarm price poll failed:",
          alarmItem.csgoMarketHashName,
          e?.message ?? e,
        );
      }
      await sleep(500);
    }
    await sleep(POLL_INTERVAL_MS);
  }
};

const startAlarmMonitor = () => {
  if (alarmRunning) return;
  alarmRunning = true;
  alarmLoop();
};

const loop = async () => {
  while (running) {
    try {
      if (balanceRub == null) balanceRub = await getBalance();

      for (const item of items.values()) {
        if (item.paused || item.bought >= item.count) continue;
        try {
          await pollItem(item);
        } catch (e: any) {
          logs.unshift({
            time: Date.now(),
            hashName: item.hashName,
            lotId: 0,
            priceRub: 0,
            ok: false,
            message: e?.message ?? String(e),
          });
        }
        await sleep(500);
      }

      logs.splice(200);
    } catch {
      // внешний сбой — ждём следующей итерации
    }
    await sleep(POLL_INTERVAL_MS);
  }
};

const startBuyer = () => {
  if (running) return;
  running = true;
  loop();
};

const stopBuyer = () => {
  running = false;
};

const addItem = (w: {
  hashName: string;
  maxPriceRub: number;
  count: number;
}) => {
  items.set(w.hashName, { bought: 0, paused: false, ...w });
  saveState();
};

const removeItem = (hashName: string) => {
  items.delete(hashName);
  saveState();
};

const updateItem = (
  hashName: string,
  patch: { maxPriceRub?: number; count?: number; paused?: boolean },
) => {
  const it = items.get(hashName);
  if (!it) return false;
  if (patch.maxPriceRub != null && patch.maxPriceRub > 0) {
    it.maxPriceRub = patch.maxPriceRub;
  }
  if (patch.count != null && patch.count >= 1) {
    it.count = patch.count;
  }
  if (patch.paused != null) {
    it.paused = patch.paused;
  }
  saveState();
  return true;
};

const getStatus = () => ({
  running,
  balanceRub,
  items: [...items.values()],
  logs: logs.slice(0, 50),
});

const saveState = () => {
  try {
    fs.writeFileSync(
      DB_FILE,
      JSON.stringify({
        items: [...items.values()],
      }),
      "utf-8",
    );
  } catch (e) {
    console.error("save buyer state failed:", e);
  }
};

const loadState = () => {
  try {
    if (!fs.existsSync(DB_FILE)) return;
    const raw = fs.readFileSync(DB_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    for (const it of parsed.items ?? []) {
      items.set(it.hashName, { paused: false, ...it });
    }
    console.log(`buyer: loaded ${items.size} items from disk`);
  } catch (e) {
    console.error("load buyer state failed:", e);
  }
};

loadState();
startAlarmMonitor();

export { startBuyer, stopBuyer, addItem, removeItem, updateItem, getStatus };
