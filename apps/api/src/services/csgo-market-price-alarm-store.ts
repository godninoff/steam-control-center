import fs from "fs";
import path from "path";

const DB_FILE = path.join(process.cwd(), "csgo-market-price-alarm-state.json");

export type CsgoMarketPriceAlarmItem = {
  csgoMarketHashName: string;
  alarmIfCsgoMarketPriceBelowRub: number;
  csgoMarketMinPriceRub: number | null;
  bellRingPendingAck: boolean;
};

const items: CsgoMarketPriceAlarmItem[] = [];

export const csgoMarketPriceAlarmItems = items;

export const saveCsgoMarketPriceAlarmItems = () => {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify({ items }), "utf-8");
  } catch (e) {
    console.error("save alarm state failed:", e);
  }
};

const loadState = () => {
  try {
    if (!fs.existsSync(DB_FILE)) return;
    const raw = fs.readFileSync(DB_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    for (const it of parsed.items ?? []) items.push(it);
    console.log(`alarm: loaded ${items.length} items from disk`);
  } catch (e) {
    console.error("load alarm state failed:", e);
  }
};

export const updateCsgoMarketMinPrice = (
  csgoMarketHashName: string,
  priceRub: number,
) => {
  const it = items.find((x) => x.csgoMarketHashName === csgoMarketHashName);
  if (!it) return;

  const prevPrice = it.csgoMarketMinPriceRub;
  const threshold = it.alarmIfCsgoMarketPriceBelowRub;

  if (prevPrice != null && prevPrice < threshold && priceRub >= threshold) {
    it.bellRingPendingAck = true;
    saveCsgoMarketPriceAlarmItems();
  }

  it.csgoMarketMinPriceRub = priceRub;
};

loadState();
