import express from "express";
import {
  csgoMarketPriceAlarmItems,
  saveCsgoMarketPriceAlarmItems,
} from "../services/csgo-market-price-alarm-store";

const csgoMarketPriceAlarmRouter = express.Router();

csgoMarketPriceAlarmRouter.get("/status", (_req, res) => {
  res.json({ items: csgoMarketPriceAlarmItems });
});

csgoMarketPriceAlarmRouter.post("/add", (req, res) => {
  const csgoMarketHashName = String(req.body?.csgoMarketHashName ?? "").trim();
  const alarmIfCsgoMarketPriceBelowRub = Number(
    req.body?.alarmIfCsgoMarketPriceBelowRub,
  );
  if (
    !csgoMarketHashName ||
    !Number.isFinite(alarmIfCsgoMarketPriceBelowRub) ||
    alarmIfCsgoMarketPriceBelowRub <= 0
  ) {
    return res.status(400).json({ error: "bad payload" });
  }
  const existing = csgoMarketPriceAlarmItems.find(
    (item) => item.csgoMarketHashName === csgoMarketHashName,
  );
  if (existing) {
    existing.alarmIfCsgoMarketPriceBelowRub = alarmIfCsgoMarketPriceBelowRub;
  } else {
    csgoMarketPriceAlarmItems.push({
      csgoMarketHashName,
      alarmIfCsgoMarketPriceBelowRub,
      csgoMarketMinPriceRub: null,
      bellRingPendingAck: false,
    });
  }
  saveCsgoMarketPriceAlarmItems();
  res.json({ ok: true });
});

csgoMarketPriceAlarmRouter.delete("/remove/:csgoMarketHashName", (req, res) => {
  const idx = csgoMarketPriceAlarmItems.findIndex(
    (item) => item.csgoMarketHashName === req.params.csgoMarketHashName,
  );
  if (idx >= 0) csgoMarketPriceAlarmItems.splice(idx, 1);
  saveCsgoMarketPriceAlarmItems();
  res.json({ ok: true });
});

csgoMarketPriceAlarmRouter.post("/ack/:csgoMarketHashName", (req, res) => {
  const alarmItem = csgoMarketPriceAlarmItems.find(
    (item) => item.csgoMarketHashName === req.params.csgoMarketHashName,
  );
  if (alarmItem) {
    alarmItem.bellRingPendingAck = false;
    saveCsgoMarketPriceAlarmItems();
  }
  res.json({ ok: true });
});

export default csgoMarketPriceAlarmRouter;
