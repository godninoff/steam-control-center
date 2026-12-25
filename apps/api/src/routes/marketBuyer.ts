import {
  startBuyer,
  stopBuyer,
  addItem,
  removeItem,
  getStatus,
  updateItem,
} from "../services/marketBuyer";
import { Router } from "express";

const router = Router();

router.post("/buyer/items", (req, res) => {
  const { hashName, maxPriceRub, count } = req.body ?? {};

  const price = Number(maxPriceRub);
  const qty = Number(count);

  if (
    !hashName ||
    !Number.isFinite(price) ||
    price <= 0 ||
    !Number.isInteger(qty) ||
    qty < 1
  )
    return res.status(400).json({
      error: "hashName, maxPriceRub (>0) and integer count (>=1) required",
    });

  addItem({ hashName, maxPriceRub: price, count: qty });
  res.json({ success: true });
});

router.delete("/buyer/items/:hashName", (req, res) => {
  removeItem(decodeURIComponent(req.params.hashName));
  res.json({ success: true });
});

router.post("/buyer/start", (req, res) => {
  startBuyer();
  res.json({ success: true });
});

router.post("/buyer/stop", (req, res) => {
  stopBuyer();
  res.json({ success: true });
});

router.get("/buyer/status", (req, res) => {
  res.json(getStatus());
});

router.patch("/buyer/items/:hashName", (req, res) => {
  const patch: {
    maxPriceRub?: number;
    count?: number;
    paused?: boolean;
    reset?: boolean;
  } = {};

  if (req.body?.reset === true) {
    patch.reset = true;
  }

  if (req.body?.maxPriceRub != null) {
    const price = Number(req.body.maxPriceRub);
    if (!Number.isFinite(price) || price <= 0) {
      return res.status(400).json({ error: "maxPriceRub must be > 0" });
    }
    patch.maxPriceRub = price;
  }

  if (req.body?.count != null) {
    const qty = Number(req.body.count);
    if (!Number.isInteger(qty) || qty < 1) {
      return res.status(400).json({ error: "count must be integer >= 1" });
    }
    patch.count = qty;
  }

  if (typeof req.body?.paused === "boolean") {
    patch.paused = req.body.paused;
  }

  const ok = updateItem(decodeURIComponent(req.params.hashName), patch);
  if (!ok) return res.status(404).json({ error: "not found" });
  res.json({ success: true });
});

export default router;
