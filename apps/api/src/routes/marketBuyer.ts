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
  const ok = updateItem(decodeURIComponent(req.params.hashName), {
    maxPriceRub: req.body?.maxPriceRub,
    count: req.body?.count,
  });
  if (!ok) return res.status(404).json({ error: "not found" });
  res.json({ success: true });
});

export default router;
