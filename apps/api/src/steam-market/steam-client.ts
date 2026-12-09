import { getSteamSession, getSteamSessionId } from "../services/steam-session";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";

export const sleep = (ms: number) =>
  new Promise<void>((r) => setTimeout(r, ms));

const requireSession = (steamId: string) => {
  const steamLoginSecure = getSteamSession(steamId);

  if (!steamLoginSecure) {
    throw new Error("Steam session not found");
  }

  return { steamLoginSecure, sessionId: getSteamSessionId(steamId) };
};

const parseQueryData = (raw: string, label: string) => {
  const m = raw.match(/"queryData"\s*:\s*"((?:[^"\\]|\\.)*)"/);

  if (!m) throw new Error(`${label}: queryData not found`);

  let str = m[1];

  for (let i = 0; i < 3; i++) {
    try {
      return JSON.parse(str);
    } catch {
      str = str.replace(/\\(["\\])/g, "$1");
    }
  }

  throw new Error(`${label}: queryData unparseable`);
};

const json = (raw: string, label: string) => {
  try {
    return JSON.parse(raw);
  } catch {
    return parseQueryData(raw, label);
  }
};

export const getRouteData = async (steamId: string, path: string) => {
  const { steamLoginSecure } = requireSession(steamId);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);

  try {
    const res = await fetch(`https://steamcommunity.com${path}`, {
      headers: {
        Cookie: `steamLoginSecure=${steamLoginSecure}`,
        "x-valve-request-type": "routeData",
        Referer: `https://steamcommunity.com${path}`,
        "User-Agent": UA,
      },
      signal: ctrl.signal,
    });

    if (!res.ok) throw new Error(`routeData ${path}: status=${res.status}`);

    return json(await res.text(), `routeData ${path}`);
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") {
      throw new Error(`routeData ${path}: timeout`);
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
};

export const getQueryAction = async (
  steamId: string,
  query: string,
  qp: unknown[],
  opts: { withSessionId?: boolean; referer?: string } = {},
) => {
  const { steamLoginSecure, sessionId } = requireSession(steamId);
  const path = `/market/actions?q=${query}&qp=${encodeURIComponent(JSON.stringify(qp))}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);

  try {
    const res = await fetch(`https://steamcommunity.com${path}`, {
      headers: {
        Accept: "*/*",
        "X-Requested-With": "XMLHttpRequest",
        "x-valve-request-type": "queryAction",
        Referer: opts.referer ?? "https://steamcommunity.com/market",
        "User-Agent": UA,
        Cookie: opts.withSessionId
          ? `sessionid=${sessionId ?? ""}; steamLoginSecure=${steamLoginSecure}; steamCurrencyId=5`
          : `steamLoginSecure=${steamLoginSecure}`,
      },
      signal: ctrl.signal,
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(
        `queryAction ${query}: status=${res.status} ${body.slice(0, 200)}`,
      );
    }

    const raw = await res.text();

    if (raw.trimStart().startsWith("<")) {
      throw new Error(`queryAction ${query}: html instead of json`);
    }

    return json(raw, `queryAction ${query}`);
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") {
      throw new Error(`queryAction ${query}: timeout`);
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
};

export const postMutation = async (
  steamId: string,
  method: string,
  params: unknown[],
) => {
  const { steamLoginSecure } = requireSession(steamId);
  const sessionId = getSteamSessionId(steamId);

  if (!sessionId) throw new Error("Steam session id not found");

  const res = await fetch("https://steamcommunity.com/market/actions", {
    method: "POST",
    headers: {
      Cookie: `steamLoginSecure=${steamLoginSecure}; sessionid=${sessionId}`,
      "Content-Type": "application/json; charset=utf-8",
      Origin: "https://steamcommunity.com",
      Referer: "https://steamcommunity.com/market",
      "X-Requested-With": "XMLHttpRequest",
      "x-valve-request-type": "mutationAction",
      "User-Agent": UA,
    },
    body: JSON.stringify({ m: method, mp: params }),
  });

  const raw = await res.text();

  const data = json(raw, `mutation ${method}`);

  if (data?.success !== 1) {
    throw new Error(`${method}: ${JSON.stringify(data).slice(0, 300)}`);
  }

  return data;
};

export const getMyHistoryPage = async (
  steamId: string,
  start: number,
  count: number,
) => {
  const { steamLoginSecure, sessionId } = requireSession(steamId);

  if (!sessionId) throw new Error("Steam session id not found");

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);

  const qs = new URLSearchParams({
    query: "",
    start: String(start),
    count: String(count),
  });

  try {
    const res = await fetch(
      `https://steamcommunity.com/market/myhistory/?${qs}`,
      {
        redirect: "manual",
        headers: {
          Accept: "application/json, text/javascript, */*; q=0.01",
          "X-Requested-With": "XMLHttpRequest",
          Referer: "https://steamcommunity.com/market/history/",
          "User-Agent": UA,
          Cookie: `sessionid=${sessionId}; steamLoginSecure=${steamLoginSecure}; steamCurrencyId=5`,
        },
        signal: ctrl.signal,
      },
    );

    if (!res.ok) {
      const body = await res.text().catch(() => "");

      throw new Error(`myhistory: status=${res.status} ${body.slice(0, 200)}`);
    }

    return json(await res.text(), "myhistory");
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") {
      throw new Error("myhistory: timeout");
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
};

export const getMyListingsPage = async (
  steamId: string,
  start: number,
  count: number,
) => {
  const { steamLoginSecure, sessionId } = requireSession(steamId);

  if (!sessionId) throw new Error("Steam session id not found");

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);

  const qs = new URLSearchParams({
    query: "",
    start: String(start),
    count: String(count),
  });

  try {
    const res = await fetch(
      `https://steamcommunity.com/market/mylistings/?${qs}`,
      {
        redirect: "manual",
        headers: {
          Accept: "application/json, text/javascript, */*; q=0.01",
          "X-Requested-With": "XMLHttpRequest",
          Referer: "https://steamcommunity.com/market/mylistings/",
          "User-Agent": UA,
          Cookie: `sessionid=${sessionId}; steamLoginSecure=${steamLoginSecure}; steamCurrencyId=5`,
        },
        signal: ctrl.signal,
      },
    );

    if (!res.ok) {
      const body = await res.text().catch(() => "");

      throw new Error(`mylistings: status=${res.status} ${body.slice(0, 200)}`);
    }

    return json(await res.text(), "mylistings");
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") {
      throw new Error("mylistings: timeout");
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
};
