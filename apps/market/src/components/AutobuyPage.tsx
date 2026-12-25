import { useCallback, useEffect, useRef, useState } from "react";

const API = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

type WatchItem = {
  hashName: string;
  maxPriceRub: number;
  count: number;
  bought: number;
  paused: boolean;
  lastMinPriceRub?: number | null;
  lastMinCount?: number | null;
  lastMinCountCapped?: boolean;
};

type LogEntry = {
  time: number;
  hashName: string;
  lotId: number;
  priceRub: number;
  ok: boolean;
  message?: string;
};

type Status = {
  running: boolean;
  balanceRub: number | null;
  items: WatchItem[];
  logs: LogEntry[];
};

const fmtTime = (ts: number) => new Date(ts).toLocaleTimeString("ru-RU");

const fmtPrice = (price: number) =>
  new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(price);

const parsePrice = (raw: string): number | null => {
  const n = Number(raw.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};

const sortItems = (items: WatchItem[]) =>
  [...items].sort((a, b) => Number(a.paused) - Number(b.paused));

const AutobuyPage = () => {
  const [hashName, setHashName] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [count, setCount] = useState("");
  const [status, setStatus] = useState<Status | null>(null);
  const [adding, setAdding] = useState(false);
  const [editingName, setEditingName] = useState<string | null>(null);
  const [editPrice, setEditPrice] = useState("");
  const [editCount, setEditCount] = useState("");
  const [saving, setSaving] = useState(false);
  const [restartName, setRestartName] = useState<string | null>(null);
  const [restartCount, setRestartCount] = useState("");
  const [restarting, setRestarting] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/buyer/status`);
      setStatus(await res.json());
    } catch {}
  }, []);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== "hidden") loadStatus();
    };

    loadStatus();
    const t = setInterval(tick, 10000);

    const onVisible = () => {
      if (document.visibilityState === "visible") loadStatus();
    };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadStatus]);

  const running = status?.running ?? false;

  const onAdd = async () => {
    if (!hashName.trim() || adding) return;

    const price = parsePrice(maxPrice);
    const qty = Number(count);
    if (price == null || !qty || qty < 1) return;

    setAdding(true);
    try {
      await fetch(`${API}/api/buyer/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hashName: hashName.trim(),
          maxPriceRub: price,
          count: qty,
        }),
      });
      setHashName("");
      setMaxPrice("");
      setCount("");
      await loadStatus();
    } finally {
      setAdding(false);
    }
  };

  const onRemove = async (name: string) => {
    await fetch(`${API}/api/buyer/items/${encodeURIComponent(name)}`, {
      method: "DELETE",
    });
    await loadStatus();
  };

  const onTogglePause = async (name: string, currentPaused: boolean) => {
    await fetch(`${API}/api/buyer/items/${encodeURIComponent(name)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paused: !currentPaused }),
    });
    await loadStatus();
  };

  const onEdit = (it: WatchItem) => {
    setEditingName(it.hashName);
    setEditPrice(String(it.maxPriceRub));
    setEditCount(String(it.count));
  };

  const onEditCancel = () => {
    setEditingName(null);
    setEditPrice("");
    setEditCount("");
  };

  const onEditSave = async (name: string) => {
    if (saving) return;

    const price = parsePrice(editPrice);
    const qty = Number(editCount);
    if (price == null || !qty || qty < 1) return;

    setSaving(true);
    try {
      await fetch(`${API}/api/buyer/items/${encodeURIComponent(name)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          maxPriceRub: price,
          count: qty,
        }),
      });
      onEditCancel();
      await loadStatus();
    } finally {
      setSaving(false);
    }
  };

  const onRestart = (it: WatchItem) => {
    setRestartName(it.hashName);
    setRestartCount(String(it.count));
  };

  const onRestartCancel = () => {
    setRestartName(null);
    setRestartCount("");
  };

  const onRestartSave = async (name: string) => {
    if (restarting) return;

    const qty = Number(restartCount);
    if (!Number.isInteger(qty) || qty < 1) return;

    setRestarting(true);
    try {
      await fetch(`${API}/api/buyer/items/${encodeURIComponent(name)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reset: true, count: qty }),
      });
      onRestartCancel();
      await loadStatus();
    } finally {
      setRestarting(false);
    }
  };

  const toggle = async () => {
    await fetch(`${API}/api/buyer/${running ? "stop" : "start"}`, {
      method: "POST",
    });
    await loadStatus();
  };

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [status?.logs.length]);

  const canAdd = hashName.trim() !== "" && maxPrice !== "" && count !== "";
  const items = sortItems(status?.items ?? []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0b1524] p-5">
        <div className="flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-2.5">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                running ? "animate-pulse bg-emerald-400" : "bg-slate-600"
              }`}
            />
            <span
              className={`text-sm font-semibold ${
                running ? "text-emerald-400" : "text-slate-400"
              }`}
            >
              {running ? "Работает" : "Остановлен"}
            </span>
          </div>

          <div>
            <p className="text-xs uppercase tracking-wide text-slate-500">
              Баланс маркета
            </p>
            <p className="text-lg font-bold tabular-nums text-white">
              {status?.balanceRub != null ? fmtPrice(status.balanceRub) : "—"} ₽
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={toggle}
          disabled={!status?.items.length}
          className={`rounded-lg px-6 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
            running
              ? "bg-red-500/90 text-white hover:bg-red-500"
              : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
          }`}
        >
          {running ? "Остановить" : "Запустить"}
        </button>
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#0b1524] p-5">
        <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-400">
          Новое задание
        </h3>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_160px_160px_auto] md:items-end">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs text-slate-500">
              Предмет (market_hash_name)
            </span>
            <input
              value={hashName}
              onChange={(e) => setHashName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && canAdd && onAdd()}
              placeholder="Spectrum 2 Case"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs text-slate-500">Порог, ₽</span>
            <span className="text-[11px] text-slate-600">
              скупать по ≤ порога, включительно
            </span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && canAdd && onAdd()}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm tabular-nums text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs text-slate-500">Количество, шт</span>
            <input
              type="number"
              min="1"
              step="1"
              value={count}
              onChange={(e) => setCount(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && canAdd && onAdd()}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm tabular-nums text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
          </label>

          <button
            type="button"
            onClick={onAdd}
            disabled={!canAdd || adding}
            className="h-10.5 rounded-lg bg-emerald-500 px-5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Добавить
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0b1524]">
        <div className="border-b border-slate-800 px-5 py-4">
          <h3 className="font-semibold text-white">Задания</h3>
        </div>

        {items.length ? (
          <ul className="divide-y divide-slate-800/80">
            {items.map((it) => {
              const done = it.bought >= it.count;
              const pct = Math.min(100, (it.bought / it.count) * 100);
              const isEditing = editingName === it.hashName;
              const isRestarting = restartName === it.hashName;

              if (isRestarting) {
                return (
                  <li key={it.hashName} className="px-5 py-4">
                    <div className="flex flex-wrap items-end gap-4">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-slate-200">
                          {it.hashName}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Цель {it.bought} / {it.count} выполнена — начнётся
                          новый отсчёт
                        </p>
                      </div>

                      <label className="flex w-28 flex-col gap-1.5">
                        <span className="text-xs text-slate-500">
                          Количество, шт
                        </span>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={restartCount}
                          onChange={(e) => setRestartCount(e.target.value)}
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm tabular-nums text-slate-100 focus:border-emerald-500 focus:outline-none"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() => onRestartSave(it.hashName)}
                        disabled={restarting || restartCount === ""}
                        className="h-10 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Начать заново
                      </button>

                      <button
                        type="button"
                        onClick={onRestartCancel}
                        className="h-10 rounded-lg border border-slate-700 px-4 text-sm text-slate-400 transition hover:border-slate-500 hover:text-slate-300"
                      >
                        Отмена
                      </button>
                    </div>
                  </li>
                );
              }

              if (isEditing) {
                return (
                  <li key={it.hashName} className="px-5 py-4">
                    <div className="flex flex-wrap items-end gap-4">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-slate-200">
                          {it.hashName}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Куплено: {it.bought} / {it.count} — правится порог и
                          общее количество
                        </p>
                      </div>

                      <label className="flex w-32 flex-col gap-1.5">
                        <span className="text-xs text-slate-500">Порог, ₽</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={editPrice}
                          onChange={(e) => setEditPrice(e.target.value)}
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm tabular-nums text-slate-100 focus:border-emerald-500 focus:outline-none"
                        />
                      </label>

                      <label className="flex w-28 flex-col gap-1.5">
                        <span className="text-xs text-slate-500">
                          Всего, шт
                        </span>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={editCount}
                          onChange={(e) => setEditCount(e.target.value)}
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm tabular-nums text-slate-100 focus:border-emerald-500 focus:outline-none"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() => onEditSave(it.hashName)}
                        disabled={
                          saving || editPrice === "" || editCount === ""
                        }
                        className="h-10 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Сохранить
                      </button>

                      <button
                        type="button"
                        onClick={onEditCancel}
                        className="h-10 rounded-lg border border-slate-700 px-4 text-sm text-slate-400 transition hover:border-slate-500 hover:text-slate-300"
                      >
                        Отмена
                      </button>
                    </div>
                  </li>
                );
              }

              return (
                <li
                  key={it.hashName}
                  className={`flex flex-wrap items-center gap-4 px-5 py-4 transition hover:bg-slate-800/30 ${
                    it.paused ? "opacity-50" : ""
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <p className="truncate font-medium text-slate-200">
                        {it.hashName}
                      </p>

                      {it.paused && (
                        <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-400">
                          Пауза
                        </span>
                      )}

                      {done && (
                        <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-400">
                          Выполнено
                        </span>
                      )}

                      <a
                        href={`https://market.csgo.com/ru/${encodeURIComponent(it.hashName)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 text-xs text-emerald-400/80 transition hover:text-emerald-400"
                      >
                        на маркете ↗
                      </a>
                    </div>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-slate-500">
                      <span>Порог: ≤ {fmtPrice(it.maxPriceRub)} ₽</span>
                      {it.lastMinPriceRub != null && (
                        <span
                          className={
                            it.lastMinPriceRub <= it.maxPriceRub && !it.paused
                              ? "font-medium text-emerald-400"
                              : "text-slate-400"
                          }
                        >
                          Мин. сейчас: {fmtPrice(it.lastMinPriceRub)} ₽
                          {it.lastMinCount != null && (
                            <span
                              className={`ml-1.5 inline-flex items-center rounded px-1 py-px text-[10px] font-medium tabular-nums ${
                                it.lastMinCountCapped
                                  ? "bg-sky-500/15 text-sky-400"
                                  : "bg-slate-700/50 text-slate-300"
                              }`}
                              title={
                                it.lastMinCountCapped
                                  ? `Не менее ${it.lastMinCount} шт. по этой цене (лимит выдачи)`
                                  : `Ровно ${it.lastMinCount} шт. по этой цене`
                              }
                            >
                              × {it.lastMinCount}
                              {it.lastMinCountCapped ? "+" : ""} шт.
                            </span>
                          )}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="w-40">
                    <div className="mb-1 flex justify-between text-xs tabular-nums">
                      <span
                        className={done ? "text-emerald-400" : "text-slate-300"}
                      >
                        {it.bought} / {it.count}
                      </span>
                      <span className="text-slate-600">{pct.toFixed(0)}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded bg-slate-800">
                      <div
                        className="h-full rounded bg-emerald-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex gap-2">
                    {done ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onRestart(it)}
                          className="rounded-lg bg-emerald-500/90 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
                        >
                          Новый отсчёт
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemove(it.hashName)}
                          className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-400 transition hover:border-red-500/50 hover:text-red-400"
                        >
                          Убрать
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onTogglePause(it.hashName, it.paused)}
                          className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-400 transition hover:border-amber-500/50 hover:text-amber-400"
                        >
                          {it.paused ? "Возобновить" : "Пауза"}
                        </button>

                        <button
                          type="button"
                          onClick={() => onEdit(it)}
                          className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-400 transition hover:border-emerald-500/50 hover:text-emerald-400"
                        >
                          Изменить
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemove(it.hashName)}
                          className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-400 transition hover:border-red-500/50 hover:text-red-400"
                        >
                          Убрать
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            Заданий нет — добавь предмет, порог и количество
          </div>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0b1524]">
        <div className="border-b border-slate-800 px-5 py-4">
          <h3 className="font-semibold text-white">Лог покупок</h3>
        </div>

        <div
          ref={logRef}
          className="max-h-80 overflow-y-auto px-5 py-3 font-mono text-xs"
        >
          {status?.logs.length ? (
            <div className="space-y-1.5">
              {status.logs.map((l, i) => (
                <div
                  key={i}
                  className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5"
                >
                  <span className="text-slate-600">{fmtTime(l.time)}</span>
                  <span
                    className={`w-20 font-semibold ${
                      l.ok ? "text-emerald-400" : "text-red-400"
                    }`}
                  >
                    {l.ok ? "КУПЛЕНО" : "ОШИБКА"}
                  </span>
                  <span className="text-slate-200">{l.hashName}</span>
                  {l.priceRub > 0 && (
                    <span className="tabular-nums text-slate-400">
                      {fmtPrice(l.priceRub)} ₽
                    </span>
                  )}
                  {l.message && (
                    <span className="text-slate-600">— {l.message}</span>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="py-6 text-center text-slate-500">Лог пуст</div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AutobuyPage;
