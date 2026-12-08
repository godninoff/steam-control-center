type SteamGame = { iconUrl?: string };

export type SteamAsset = {
  id?: string;
  unowned_id?: string;
  name?: string;
  market_name?: string;
  market_hash_name?: string;
  type?: string;
  icon_url?: string;
  icon_url_large?: string;
  appid?: number | string;
  market_fee_app?: number | string;
  contextid?: string;
  unowned_contextid?: string;
  classid?: string;
  instanceid?: string;
  descriptions?: Array<{ value?: string; name?: string; type?: string }>;
  asset_properties?: { appid?: number | string };
};

const gamesCache = new Map<string, SteamGame>();
const iconCache = new Map<string, string | undefined>();

export const num = (v: unknown): number => Number(v) || 0;
export const rub = (v: unknown): number => num(v) / 100;

export const iconUrl = (i?: string | null): string | undefined =>
  i
    ? `https://community.cloudflare.steamstatic.com/economy/image/${i}`
    : undefined;

const getFallbackIcon = async (
  name: string,
  appId: string,
): Promise<string | undefined> => {
  if (!name) return undefined;

  const key = `${appId}:${name}`;
  const cached = iconCache.get(key);

  if (cached !== undefined) return cached;

  const appidParam = appId !== "753" ? `&appid=${appId}` : "";

  try {
    const r = await fetch(
      `https://steamcommunity.com/market/search/render/?query=${encodeURIComponent(name)}${appidParam}&norender=1&count=1`,
    );

    if (!r.ok) {
      iconCache.set(key, undefined);
      return undefined;
    }

    const j = (await r.json()) as {
      results?: Array<{ asset_description?: { icon_url?: string } }>;
    };

    const icon = j.results?.[0]?.asset_description?.icon_url;
    iconCache.set(key, icon);
    return icon;
  } catch {
    iconCache.set(key, undefined);
    return undefined;
  }
};

export const getGame = async (appid: string): Promise<SteamGame> => {
  const cached = gamesCache.get(appid);

  if (cached) return cached;

  const fallback: SteamGame = {
    iconUrl: `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`,
  };

  try {
    const r = await fetch(
      `https://store.steampowered.com/api/appdetails?appids=${appid}&l=russian`,
    );

    if (!r.ok) return fallback;

    const j = await r.json();
    const d = j?.[appid]?.data;

    const game: SteamGame = {
      iconUrl:
        d?.header_image ??
        `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`,
    };

    if (d?.name) gamesCache.set(appid, game);

    return game;
  } catch {
    return fallback;
  }
};

export const resolve = async (
  appId: string,
  name: string,
  icon?: string,
): Promise<{ game: SteamGame; imageUrl?: string }> => {
  const game = await getGame(appId);
  const resolved = icon || (await getFallbackIcon(name, appId));

  return { game, imageUrl: iconUrl(resolved) };
};

export const realAppId = (asset?: Record<string, unknown> | null): string => {
  if (!asset) return "753";

  const marketAppId = String(asset.appid ?? "753");

  return marketAppId === "753"
    ? String(asset.market_fee_app ?? 753)
    : marketAppId;
};

export const flatten = (assets: unknown): SteamAsset[] => {
  const out: SteamAsset[] = [];

  const visit = (v: unknown): void => {
    if (Array.isArray(v)) {
      for (const e of v) visit(e);
      return;
    }

    if (!v || typeof v !== "object") return;

    const o = v as Record<string, unknown>;

    if (
      ("id" in o || "unowned_id" in o) &&
      ("icon_url" in o ||
        "market_name" in o ||
        "market_hash_name" in o ||
        "name" in o ||
        "descriptions" in o)
    ) {
      out.push(o as SteamAsset);
      return;
    }

    for (const e of Object.values(o)) visit(e);
  };

  visit(assets);
  return out;
};
