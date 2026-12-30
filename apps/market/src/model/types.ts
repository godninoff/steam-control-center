export type MarketHistoryItem = {
  id: string;
  date: string;
  item: string;
  game: string;
  gameIconUrl: string;
  type: "buy" | "sell";
  price: number;
  fee: number;
  received: number;
  paidAmount?: number;
  paidFee?: number;
  currencyId?: string;
  receivedAmount?: number;
  receivedCurrencyId?: string;
  imageUrl?: string;
  appId: string;
  marketHashName: string;
  marketAppId: string;
};

export type BuyOrder = {
  id: string;
  item: string;
  game: string;
  iconUrl?: string;
  marketAppId: string;
  marketHashName: string;
  price: number;
  quantity: number;
  total: number;
};

export type MarketSellListing = {
  id: string;
  item: string;
  game: string;
  price: number;
  sellerPrice: number;
  imageUrl?: string;
  appId: string;
  marketAppId: string;
  marketHashName: string;
};

export type ItemAnalytics = {
  profit: number | null;
  buyCount: number;
  stats: {
    marketMin7d: number | null;
    marketMedian30d: number | null;
    steamMedian30d: number | null;
    cheapSales7d: number[];
  } | null;
  sparkline: {
    market: number[];
    marketMin: number[];
    steam: number[];
    steamNet: number[];
  };
};

export type MarketItem = {
  marketHashName: string;
  imageUrl: string | null;
  steamPriceRub: number | null;
  marketPriceRub: number;
  marketBuyOrderRub: number | null;
  sales7d: number | null;
};

export type SteamSellOrder = { price: number; quantity: number };
