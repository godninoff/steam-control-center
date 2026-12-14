import * as fs from "fs";
import * as path from "path";

const STORE_PATH = path.resolve("./data/tf2-ref-rate.json");

export interface ITf2RefRate {
  keyPriceRub: number;
  keyPriceInRef: number;
  refRateRub: number;
  updatedAt: string;
}

export const saveRefRate = async (rate: ITf2RefRate): Promise<void> => {
  const dir = path.dirname(STORE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(rate, null, 2));
};

export const loadRefRate = async (): Promise<ITf2RefRate | null> => {
  try {
    return JSON.parse(fs.readFileSync(STORE_PATH, "utf-8")) as ITf2RefRate;
  } catch {
    return null;
  }
};
