import { Fragment, useEffect, useState } from "react";

import { fmtPct, parsePrice, pct } from "./format";
import "./cases.css";

const API = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

type OrderRow = {
  price: string;
  quantity: number;
};

type PriceRow = {
  hashName: string;
  steam: string | null;
  book: {
    buys: OrderRow[];
    sells: OrderRow[];
  } | null;
};

type InventoryItem = {
  id: string;
  hashName: string;
  count: number;
  buyPrice: number;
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
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [prices, setPrices] = useState<Record<string, PriceRow>>({});
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const [currency, setCurrency] = useState(
    () => localStorage.getItem("cur") ?? "5",
  );

  const [rate, setRate] = useState(() => localStorage.getItem("rate") ?? "1");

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

        if (uah?.Value && uah.Nominal) {
          setRate(String(uah.Value / uah.Nominal));
        }
      })
      .catch(() => {});
  }, [isUah]);

  const refresh = async () => {
    setLoading(true);

    try {
      // Получаем актуальное содержимое инвентаря.
      const invRes = await fetch(`${API}/api/cases/inventory-counts`);

      if (!invRes.ok) {
        throw new Error(`Ошибка загрузки инвентаря: HTTP ${invRes.status}`);
      }

      const { counts } = (await invRes.json()) as {
        counts: Record<string, number>;
      };

      const inventory = Object.entries(counts).filter(([, count]) => count > 0);

      // Получаем среднюю цену последних покупок каждого предмета.
      const buyPriceResults = await Promise.all(
        inventory.map(async ([hashName, count]) => {
          try {
            const res = await fetch(
              `${API}/api/cases/avg-buy-price?name=${encodeURIComponent(hashName)}&limit=${count}`,
            );

            if (!res.ok) return null;

            const data = (await res.json()) as {
              avgPrice: number | null;
            };

            if (data.avgPrice == null) return null;

            return {
              id: hashName,
              hashName,
              count,
              buyPrice: data.avgPrice,
            };
          } catch {
            return null;
          }
        }),
      );

      // Оставляем только предметы с найденными покупками.
      const validItems = buyPriceResults.filter(
        (item): item is InventoryItem => item != null,
      );

      setItems(validItems);

      // Если покупок нет, рыночные цены тоже не запрашиваем.
      if (validItems.length === 0) {
        setPrices({});
        setOpenId(null);
        return;
      }

      // Загружаем Steam-цены и стаканы только для отображаемых предметов.
      const names = validItems.map((item) => item.hashName).join(",");

      const pricesRes = await fetch(
        `${API}/api/cases/prices?names=${encodeURIComponent(names)}&currency=${currency}&book=1`,
      );

      if (pricesRes.ok) {
        const data = (await pricesRes.json()) as {
          items: PriceRow[];
        };

        setPrices(
          Object.fromEntries(data.items.map((item) => [item.hashName, item])),
        );
      } else {
        setPrices({});
      }

      setOpenId(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currency]);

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

  return (
    <div className="cases-wrap">
      <div className="cases-head">
        <h2>Инвентарь</h2>

        <button
          className="btn-refresh"
          onClick={() => void refresh()}
          disabled={loading}
        >
          {loading ? "Обновляю…" : "⟳ Обновить"}
        </button>
      </div>

      <div className="cases-form">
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
      </div>

      <table className="cases-table">
        <thead>
          <tr>
            <th>Предмет</th>
            <th>В инвентаре</th>
            <th>
              Покупка
              <span className="th-sub">market csgo, средняя</span>
            </th>
            <th>Steam цена</th>
            <th>Профит</th>
          </tr>
        </thead>

        <tbody>
          {items.map((item) => {
            const p = prices[item.hashName];
            const isOpen = openId === item.id;

            const bookFirstRub = parsePrice(p?.book?.sells[0]?.price ?? null);

            const steamNum = parsePrice(p?.steam ?? null);

            const priceRub = steamNum != null ? toRub(steamNum) : bookFirstRub;

            const netRub = priceRub != null ? priceRub / 1.15 : null;

            const steamDisplay =
              p?.steam ??
              (bookFirstRub != null
                ? `${toDisplay(bookFirstRub).toFixed(2)} ${symbol}`
                : null);

            const profit = profitOf(netRub, item.buyPrice);
            const profitUp = profit != null && profit >= 0;

            return (
              <Fragment key={item.id}>
                <tr
                  className={`case-row ${isOpen ? "open" : ""}`}
                  onClick={() => onToggle(item.id)}
                >
                  <td className="case-name">
                    <a
                      href={steamUrl(item.hashName)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {item.hashName}
                    </a>
                  </td>

                  <td>{item.count}</td>

                  <td>
                    <span className="buy-price">
                      {toDisplay(item.buyPrice).toFixed(2)} {symbol}
                    </span>
                  </td>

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
                                buyPrice={item.buyPrice}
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
                                buyPrice={item.buyPrice}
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

          {!loading && items.length === 0 && (
            <tr>
              <td className="cases-empty" colSpan={5}>
                Нет предметов с покупками на market.csgo
              </td>
            </tr>
          )}

          {loading && items.length === 0 && (
            <tr>
              <td className="cases-empty" colSpan={5}>
                Загружаю инвентарь…
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};

export default CasesPage;
