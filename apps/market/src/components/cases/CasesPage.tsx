import { Fragment, useEffect, useState } from "react";
import {
  addCase,
  loadCases,
  removeCase,
  setBuyPrice as applyBuyPrice,
  type CaseEntry,
} from "../../lib/cases";

import { fmtPct, parsePrice, pct } from "./format";
import "./cases.css";

const API = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

type OrderRow = { price: string; quantity: number };

type PriceRow = {
  hashName: string;
  steam: string | null;
  book: { buys: OrderRow[]; sells: OrderRow[] } | null;
};

const steamUrl = (hashName: string) =>
  `https://steamcommunity.com/market/listings/730/${encodeURIComponent(hashName)}`;

const profitOf = (net: number | null, buyPrice: number | null) =>
  net != null && buyPrice != null && buyPrice > 0
    ? ((net - buyPrice) / buyPrice) * 100
    : null;

type OrderListProps = {
  rows: OrderRow[];
  buyPrice: number | null;
  symbol: string;
  toDisplay: (n: number) => number;
};

const OrderList = ({ rows, buyPrice, symbol, toDisplay }: OrderListProps) => {
  if (rows.length === 0) return <div className="book-empty">—</div>;

  return (
    <div className="book-list">
      {rows.map((o, i) => {
        const priceRub = parsePrice(o.price) ?? 0;
        const net = priceRub / 1.15;
        const netDisplay = toDisplay(net);
        const colored = buyPrice != null ? fmtPct(pct(net, buyPrice)) : null;

        return (
          <div className="book-row" key={i}>
            <span className="book-price">
              {toDisplay(priceRub).toFixed(2)} {symbol}
            </span>
            <span className="book-qty">× {o.quantity}</span>
            {colored && (
              <span className="book-net" style={{ color: colored.color }}>
                → {netDisplay.toFixed(2)} {symbol} ({colored.text})
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
};

const CasesPage = () => {
  const [cases, setCases] = useState<CaseEntry[]>(() => loadCases());
  const [prices, setPrices] = useState<Record<string, PriceRow>>({});
  const [title, setTitle] = useState("");
  const [hashName, setHashName] = useState("");
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [currency, setCurrency] = useState(
    () => localStorage.getItem("cur") ?? "5",
  );
  const [rate, setRate] = useState("1");

  const rateNum = Number.parseFloat(rate) || 1;
  const isUah = currency === "18";
  const symbol = isUah ? "₴" : "₽";
  const toRub = (n: number): number => (isUah ? n * rateNum : n);
  const toDisplay = (n: number): number => (isUah ? n / rateNum : n);

  useEffect(() => {
    if (!isUah) return;
    fetch("https://www.cbr-xml-daily.ru/daily_json.js")
      .then((r) => r.json())
      .then((data) => {
        const uah = data.Valute?.UAH;
        if (uah?.Value && uah.Nominal) setRate(String(uah.Value / uah.Nominal));
      })
      .catch(() => {});
  }, [isUah]);

  const refreshBuyPrices = async () => {
    const invRes = await fetch(`${API}/api/cases/inventory-counts`);
    if (!invRes.ok) return;
    const { counts } = (await invRes.json()) as {
      counts: Record<string, number>;
    };

    const updates = await Promise.all(
      cases.map(async (c) => {
        const count = counts[c.hashName] ?? 0;
        if (count === 0) return null;

        const res = await fetch(
          `${API}/api/cases/avg-buy-price?name=${encodeURIComponent(c.hashName)}&limit=${count}`,
        );
        if (!res.ok) return null;

        const data = (await res.json()) as { avgPrice: number | null };
        return data.avgPrice != null
          ? { id: c.id, avgPrice: data.avgPrice }
          : null;
      }),
    );

    const valid = updates.filter(
      (u): u is { id: string; avgPrice: number } => u != null,
    );
    if (valid.length > 0) {
      setCases((prev) =>
        valid.reduce((acc, u) => applyBuyPrice(acc, u.id, u.avgPrice), prev),
      );
    }
  };

  const refresh = async () => {
    if (cases.length === 0) return;
    setLoading(true);
    try {
      const q = encodeURIComponent(cases.map((c) => c.hashName).join(","));
      const res = await fetch(
        `${API}/api/cases/prices?names=${q}&currency=${currency}&book=1`,
      );
      if (res.ok) {
        const data = (await res.json()) as { items: PriceRow[] };
        setPrices(Object.fromEntries(data.items.map((i) => [i.hashName, i])));
      }
      await refreshBuyPrices();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currency]);

  const onAdd = () => {
    if (!hashName.trim()) return;
    setCases(addCase(title.trim() || hashName.trim(), hashName.trim(), null));
    setTitle("");
    setHashName("");
  };

  const onChangeCurrency = (value: string) => {
    setCurrency(value);
    localStorage.setItem("cur", value);
  };

  const onChangeRate = (value: string) => {
    setRate(value);
    localStorage.setItem("rate", value);
  };

  const onToggle = (id: string) =>
    setOpenId((prev) => (prev === id ? null : id));

  const onRemove = (id: string) => setCases(removeCase(id));

  return (
    <div className="cases-wrap">
      <div className="cases-head">
        <h2>Кейсы</h2>
        <button
          className="btn-refresh"
          onClick={() => refresh()}
          disabled={loading}
        >
          {loading ? "Обновляю…" : "⟳ Обновить"}
        </button>
      </div>

      <div className="cases-form">
        <input
          placeholder="Название"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <input
          placeholder="market_hash_name"
          value={hashName}
          onChange={(e) => setHashName(e.target.value)}
        />
        <select
          value={currency}
          onChange={(e) => onChangeCurrency(e.target.value)}
          className="cur-select"
        >
          <option value="5">₽ RUB</option>
          <option value="18">₴ UAH</option>
        </select>
        <input
          placeholder="1 ₴ = ? ₽"
          value={rate}
          onChange={(e) => onChangeRate(e.target.value)}
          className="rate-input"
          disabled={!isUah}
        />
        <button className="btn-add" onClick={onAdd}>
          + Добавить
        </button>
      </div>

      <table className="cases-table">
        <thead>
          <tr>
            <th>Кейс</th>
            <th>
              Покупка
              <span className="th-sub">market csgo, средняя</span>
            </th>
            <th>Steam цена</th>
            <th>Профит</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {cases.map((c) => {
            const p = prices[c.hashName];
            const isOpen = openId === c.id;

            const bookFirstRub = parsePrice(p?.book?.sells[0]?.price ?? null);
            const steamNum = parsePrice(p?.steam ?? null);

            const priceRub = steamNum != null ? toRub(steamNum) : bookFirstRub;
            const netRub = priceRub != null ? priceRub / 1.15 : null;

            const steamDisplay =
              p?.steam ??
              (bookFirstRub != null
                ? `${toDisplay(bookFirstRub).toFixed(2)} ${symbol}`
                : null);

            const profit = profitOf(netRub, c.buyPrice);
            const profitUp = profit != null && profit >= 0;

            return (
              <Fragment key={c.id}>
                <tr
                  className={`case-row ${isOpen ? "open" : ""}`}
                  onClick={() => onToggle(c.id)}
                >
                  <td className="case-name">
                    <a
                      href={steamUrl(c.hashName)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {c.title}
                    </a>
                  </td>
                  <td>
                    <span className="buy-price">
                      {c.buyPrice != null ? `${c.buyPrice.toFixed(2)} ₽` : "—"}
                    </span>
                  </td>
                  <td>
                    <td>
                      {steamDisplay != null ? (
                        <div className="steam-cell">
                          <span className="steam-gross">
                            {steamDisplay}
                            {netRub != null && (
                              <span className="steam-net">
                                {" "}
                                ({toDisplay(netRub).toFixed(2)} {symbol})
                              </span>
                            )}
                          </span>
                        </div>
                      ) : (
                        <span className="dim">—</span>
                      )}
                    </td>
                  </td>
                  <td>
                    {profit != null ? (
                      <span
                        className={`pill ${profitUp ? "pill-up" : "pill-down"}`}
                      >
                        {profitUp ? "▲" : "▼"} {Math.abs(profit).toFixed(1)}%
                      </span>
                    ) : (
                      <span className="dim">—</span>
                    )}
                  </td>
                  <td>
                    <button
                      className="btn-del"
                      title="Удалить"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemove(c.id);
                      }}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
                {isOpen && (
                  <tr className="book-row-tr">
                    <td colSpan={5}>
                      {p?.book ? (
                        <div className="book-panel">
                          <div className="book-cols">
                            <div>
                              <div className="book-title">
                                Ордера на покупку
                              </div>
                              <OrderList
                                rows={p.book.buys}
                                buyPrice={c.buyPrice}
                                symbol={symbol}
                                toDisplay={toDisplay}
                              />
                            </div>
                            <div>
                              <div className="book-title">
                                Ордера на продажу
                              </div>
                              <OrderList
                                rows={p.book.sells}
                                buyPrice={c.buyPrice}
                                symbol={symbol}
                                toDisplay={toDisplay}
                              />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="cases-empty">
                          Стакан не загружен — нажми «Обновить»
                        </div>
                      )}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          {cases.length === 0 && (
            <tr>
              <td className="cases-empty" colSpan={5}>
                Кейсы не добавлены
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};

export default CasesPage;
