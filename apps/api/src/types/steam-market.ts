export interface SteamAsset {
  id?: string;
  appid?: number | string;
  contextid?: string;
  assetid?: string;
  classid?: string;
  instanceid?: string;
  amount?: string;
  market_hash_name?: string;
  market_name?: string;
  name?: string;
  icon_url?: string;
  icon_url_large?: string;
  market_fee_app?: string | number;
}

export interface SteamListing {
  listingid?: string;
  price?: string | number;
  fee?: string | number;
  converted_price?: string | number;
  converted_fee?: string | number;
  time_created?: number;
  asset?: SteamAsset;
}

export interface SteamPurchase {
  purchaseid?: string;
  paid_amount?: string;
  paid_fee?: string;
  received_amount?: string;
  received_currencyid?: string;
  asset?: SteamAsset;
}

export interface SteamDescription {
  appid?: number;
  classid?: string;
  instanceid?: string;
  name?: string;
  market_hash_name?: string;
  market_name?: string;
  icon_url?: string;
  icon_url_large?: string;
  market_fee_app?: number;
  marketable?: boolean;
  type?: string;
  color?: string;
}

export interface SteamMarketEvent {
  event_type?: 1 | 3;
  time_event?: number;
  time_listing?: number;
  listing?: SteamListing;
  purchase?: SteamPurchase;
  description?: SteamDescription;
}

export interface SteamHistoryPage {
  eResult: number;
  rgItems: SteamMarketEvent[];
  cTotal: number;
}

export interface SteamQuery {
  queryKey: unknown[];
  state: {
    data?: SteamHistoryPage;
  };
}

export interface SteamRouteData {
  queries?: SteamQuery[];
}

export interface QueryMyHistoryData {
  eResult?: number;
  total_count?: number;
  cTotal?: number;
  rgItems?: SteamMarketEvent[];
  events?: SteamMarketEvent[];
  assets?: Record<string, Record<string, Record<string, SteamAsset>>>;
  descriptions?: SteamDescription[];
}

export interface QueryMyHistoryResponse {
  data?: QueryMyHistoryData;
}

export interface QueryMyListingsData {
  rgItems?: SteamMarketEvent[];
  rgListings?: SteamMarketEvent[];
  bMore?: boolean;
  cTotal?: number;
}

export interface QueryMyListingsResponse {
  data?: QueryMyListingsData;
}

export interface QueryOrdersData {
  rgBuyOrders?: RawBuyOrder[];
  rgItems?: RawBuyOrder[];
  bMore?: boolean;
  cTotal?: number;
}

export interface QueryOrdersResponse {
  data?: QueryOrdersData;
}

export interface CreateBuyOrderResponse {
  data?: { buy_orderid?: string };
  buy_orderid?: string;
}

export interface RawBuyOrderInner {
  buy_orderid?: string;
  price?: string | number;
  quantity?: string | number;
  quantity_remaining?: string | number;
  appid?: number;
  hash_name?: string;
}

export interface RawBuyOrder {
  id?: string;
  appid?: number;
  hash_name?: string;
  price?: string | number;
  quantity?: string | number;
  quantity_remaining?: string | number;
  buy_orderid?: string;
  buy_order?: RawBuyOrderInner;
  description?: SteamDescription;
}

export interface MarketPage {
  listings?: SteamMarketEvent[];
  buy_orders?: RawBuyOrder[];
}

export interface MarketRouteQuery {
  queryKey?: unknown[];
  state?: { data?: { pages?: MarketPage[] } };
}

export interface ListingRow {
  listingid: string;
  price: string | number;
  fee: string | number;
  converted_price: string | number;
  converted_fee: string | number;
  market_hash_name?: string;
  market_name?: string;
  name?: string;
  asset: SteamAsset;
}

export interface SteamMarketListingData {
  listings: ListingRow[];
  buy_orders: RawBuyOrder[];
  assets: Record<string, Record<string, SteamAsset>>;
}

export interface HistoryPage {
  events: SteamMarketEvent[];
  total: number;
  hasMore: boolean;
}

export type HistoryEventType = "sell" | "buy";

export interface MarketHistoryItem {
  id: string;
  date: string;
  item: string;
  game: string;
  gameIconUrl: string;
  type: "buy" | "sell";
  received: number;
  imageUrl: string;
  appId: string;
  marketAppId: string;
  marketHashName: string;
}

export interface MarketHistoryResult {
  items: MarketHistoryItem[];
  total: number;
  nextStart: number | null;
}

export type MarketBuyOrder = {
  id: string;
  item: string;
  game: string;
  price: number;
  quantity: number;
  total: number;
  marketAppId: string;
  marketHashName: string;
};

export interface MarketSellListing {
  id: string;
  item: string;
  game: string;
  price: number;
  sellerPrice?: number;
  imageUrl?: string;
  appId: string;
  marketAppId: string;
  marketHashName: string;
}
