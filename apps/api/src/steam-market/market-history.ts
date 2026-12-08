import { getQueryAction, getRouteData, sleep } from "./steam-client";
import { num, resolve } from "./market-utils";

const deepEvents = (value: unknown): any[] => {
  const out: any[] = [];

  const visit = (v: unknown): void => {
    if (Array.isArray(v)) {
      if (
        v.length > 0 &&
        v.every(
          (e) =>
            e &&
            typeof e === "object" &&
            "time_event" in (e as Record<string, unknown>),
        )
      ) {
        out.push(...(v as any[]));
        return;
      }
      for (const e of v) visit(e);
      return;
    }

    if (!v || typeof v !== "object") return;

    for (const e of Object.values(v)) visit(e);
  };

  visit(value);
  return out;
};

const keyOf = (ev: any): string =>
  String(
    ev?.listing?.listingid ??
      ev?.purchase?.purchaseid ??
      JSON.stringify(ev).slice(0, 120),
  );

const fetchHistoryPage = async (
  steamId: string,
  start: number,
): Promise<any[]> => {
  const qd = await getRouteData(
    steamId,
    `/market/history/?start=${start}&count=500`,
  );
  const hist = qd?.queries?.find((q: any) => q.queryKey?.[0] === "history");

  if (!hist) return [];

  return deepEvents(hist?.state?.data);
};

const fetchQueryPage = async (
  steamId: string,
  offset: number,
  count: number,
) => {
  const d = await getQueryAction(steamId, "QueryMyHistory", [offset, count]);
  const p = d?.data ?? d;

  return {
    events: (p?.rgEvents ?? []) as any[],
    bMore: p?.bMore ?? false,
  };
};

const mapEv = async (ev: any) => {
  const d = ev.description ?? {};
  const sell = ev.event_type === 3;
  const marketAppId = String(d.appid ?? "753");
  const appId =
    marketAppId === "753" ? String(d.market_fee_app ?? 753) : marketAppId;
  const icon =
    (d.icon_url_large as string | undefined) ||
    (d.icon_url as string | undefined);
  const { game, imageUrl } = await resolve(
    appId,
    String(d.market_hash_name ?? ""),
    icon,
  );

  const amount = sell
    ? num(ev.purchase?.received_amount)
    : num(ev.purchase?.paid_amount) + num(ev.purchase?.paid_fee);

  return {
    id: String(ev.listing?.listingid ?? ""),
    date: new Date(ev.time_event).toLocaleString("ru-RU"),
    item:
      d.market_name ?? d.market_hash_name ?? `Asset ${ev.listing?.listingid}`,
    game,
    type: sell ? ("sell" as const) : ("buy" as const),
    received: amount / 100,
    imageUrl,
    appId,
    marketAppId,
    marketHashName: d.market_hash_name ?? "",
  };
};

export const getMarketHistory = async (steamId: string, start = 0) => {
  const seen = new Set<string>();
  const all: any[] = [];
  let hasMore = false;

  const push = (events: any[]): number => {
    let added = 0;

    for (const ev of events) {
      const k = keyOf(ev);

      if (seen.has(k)) continue;

      seen.add(k);
      all.push(ev);
      added++;
    }

    return added;
  };

  let offset = start;

  for (let i = 0; i < 400; i++) {
    let events: any[] = [];

    try {
      events = await fetchHistoryPage(steamId, offset);
    } catch (e) {
      console.log(
        `[history] routeData: ${e instanceof Error ? e.message : String(e)}`,
      );
      break;
    }

    if (events.length === 0) break;
    if (push(events) === 0) break;

    offset += events.length;
    hasMore = true;
    await sleep(300);
  }

  if (offset <= 50 + start) {
    let queryOffset = offset;
    let used = false;

    for (let i = 0; i < 400; i++) {
      let res;

      try {
        res = await fetchQueryPage(steamId, queryOffset, 500);
      } catch (e) {
        console.log(
          `[history] QueryMyHistory: ${e instanceof Error ? e.message : String(e)}`,
        );
        break;
      }

      used = true;

      if (res.events.length === 0) {
        if (i === 0) hasMore = false;
        break;
      }

      const added = push(res.events);

      if (added === 0 && i === 0) {
        hasMore = false;
        break;
      }

      queryOffset += res.events.length;
      hasMore = res.bMore;

      if (!res.bMore) break;

      await sleep(300);
    }

    if (!used) hasMore = false;
  }

  console.log(`[history] total=${all.length} hasMore=${hasMore}`);

  return {
    items: await Promise.all(all.map(mapEv)),
    nextStart: hasMore && all.length > 0 ? start + all.length : null,
  };
};
