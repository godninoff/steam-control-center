import express from "express";
import { fetchTf2Tools, getBpBuyRef } from "../modules/tf2-arbitrage";

const router = express.Router();

router.get("/tf2/tools", async (req, res) => {
  try {
    const start = Math.max(0, Number(req.query.start) || 0);
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const sort = req.query.sort === "price" ? "price" : "quantity";
    const types = String(req.query.types ?? "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const data = await fetchTf2Tools(start, limit, sort, types);
    res.json(data);
  } catch (err) {
    console.error("tf2 tools error:", err);
    res.status(500).json({ error: String(err) });
  }
});

router.get("/tf2/bp-buy", async (req, res) => {
  const name = String(req.query.name ?? "");
  if (!name) {
    res.status(400).json({ error: "name required" });
    return;
  }

  try {
    const bpBuyRef = await getBpBuyRef(name);
    res.json({ bpBuyRef });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

export default router;
