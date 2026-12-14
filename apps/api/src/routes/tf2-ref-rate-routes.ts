import express from "express";
import { getRefRate } from "../modules/tf2-ref-rate";
import { saveRefRate } from "../modules/tf2-ref-rate-store";

const router = express.Router();

router.get("/tf2/ref-rate", async (_req, res) => {
  try {
    const rate = await getRefRate();
    await saveRefRate(rate);
    res.json(rate);
  } catch (err) {
    console.error("ref rate error:", err);
    res
      .status(500)
      .json({ error: "ref rate unavailable", message: String(err) });
  }
});

export default router;
