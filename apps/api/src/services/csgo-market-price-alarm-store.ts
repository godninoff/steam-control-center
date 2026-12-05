import fs from "fs";

type CsgoMarketPriceAlarmItem = {
  csgoMarketHashName: string;
  alarmIfCsgoMarketPriceBelowRub: number;
  csgoMarketMinPriceRub: number | null;
  bellRingPendingAck: boolean;
};

const CSGO_MARKET_PRICE_ALARM_FILE = "csgo-market-price-alarm-items.json";

const csgoMarketPriceAlarmItems: CsgoMarketPriceAlarmItem[] = fs.existsSync(
  CSGO_MARKET_PRICE_ALARM_FILE,
)
  ? JSON.parse(fs.readFileSync(CSGO_MARKET_PRICE_ALARM_FILE, "utf8"))
  : [];

const saveCsgoMarketPriceAlarmItems = () =>
  fs.writeFileSync(
    CSGO_MARKET_PRICE_ALARM_FILE,
    JSON.stringify(csgoMarketPriceAlarmItems),
  );

export const updateCsgoMarketMinPrice = (
  csgoMarketHashName: string,
  csgoMarketMinPriceRub: number,
) => {
  const alarmItem = csgoMarketPriceAlarmItems.find(
    (item) => item.csgoMarketHashName === csgoMarketHashName,
  );
  if (!alarmItem) return;
  alarmItem.csgoMarketMinPriceRub = csgoMarketMinPriceRub;
  if (csgoMarketMinPriceRub <= alarmItem.alarmIfCsgoMarketPriceBelowRub)
    alarmItem.bellRingPendingAck = true;
  saveCsgoMarketPriceAlarmItems();
};

export { csgoMarketPriceAlarmItems, saveCsgoMarketPriceAlarmItems };
export type { CsgoMarketPriceAlarmItem };
