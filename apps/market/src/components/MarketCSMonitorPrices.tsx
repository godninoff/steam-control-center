import { useCallback, useEffect, useRef, useState } from "react";

const API_BASE = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

type CsgoMarketPriceAlarmItem = {
  csgoMarketHashName: string;
  alarmIfCsgoMarketPriceBelowRub: number;
  csgoMarketMinPriceRub: number | null;
  bellRingPendingAck: boolean;
};

const ringCsgoMarketPriceAlarmBell = () => {
  const audioContext = new AudioContext();
  if (audioContext.state === "suspended") audioContext.resume();
  const now = audioContext.currentTime;
  [880, 1320].forEach((freq, index) => {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = freq;
    const startTime = now + index * 0.15;
    gain.gain.setValueAtTime(0.5, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 1.2);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(startTime);
    oscillator.stop(startTime + 1.3);
  });
};

const MarketCSMonitorPrices = () => {
  const [csgoMarketHashNameInput, setCsgoMarketHashNameInput] = useState("");
  const [alarmPriceInput, setAlarmPriceInput] = useState("");
  const [alarmItems, setAlarmItems] = useState<CsgoMarketPriceAlarmItem[]>([]);

  const bellTimers = useRef<Map<string, number>>(new Map());

  const loadAlarmItems = useCallback(async () => {
    const response = await fetch(
      `${API_BASE}/api/csgo-market-price-alarm/status`,
    );
    const data = await response.json();
    setAlarmItems(data.items ?? []);
  }, []);

  useEffect(() => {
    loadAlarmItems();
    const intervalId = setInterval(() => {
      if (document.visibilityState !== "hidden") loadAlarmItems();
    }, 60_000);
    return () => clearInterval(intervalId);
  }, [loadAlarmItems]);

  useEffect(() => {
    for (const alarmItem of alarmItems) {
      if (
        alarmItem.bellRingPendingAck &&
        !bellTimers.current.has(alarmItem.csgoMarketHashName)
      ) {
        ringCsgoMarketPriceAlarmBell();
        bellTimers.current.set(
          alarmItem.csgoMarketHashName,
          window.setInterval(ringCsgoMarketPriceAlarmBell, 15 * 60 * 1000),
        );
      }
      if (
        !alarmItem.bellRingPendingAck &&
        bellTimers.current.has(alarmItem.csgoMarketHashName)
      ) {
        clearInterval(bellTimers.current.get(alarmItem.csgoMarketHashName)!);
        bellTimers.current.delete(alarmItem.csgoMarketHashName);
      }
    }
  }, [alarmItems]);

  const addAlarmItem = async () => {
    const alarmPrice = Number(alarmPriceInput.replace(",", "."));
    if (
      !csgoMarketHashNameInput.trim() ||
      !Number.isFinite(alarmPrice) ||
      alarmPrice <= 0
    )
      return;
    await fetch(`${API_BASE}/api/csgo-market-price-alarm/add`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        csgoMarketHashName: csgoMarketHashNameInput.trim(),
        alarmIfCsgoMarketPriceBelowRub: alarmPrice,
      }),
    });
    setCsgoMarketHashNameInput("");
    setAlarmPriceInput("");
    await loadAlarmItems();
  };

  const removeAlarmItem = async (csgoMarketHashName: string) => {
    await fetch(
      `${API_BASE}/api/csgo-market-price-alarm/remove/${encodeURIComponent(csgoMarketHashName)}`,
      { method: "DELETE" },
    );
    await loadAlarmItems();
  };

  const ackAlarmItem = async (csgoMarketHashName: string) => {
    await fetch(
      `${API_BASE}/api/csgo-market-price-alarm/ack/${encodeURIComponent(csgoMarketHashName)}`,
      { method: "POST" },
    );
    await loadAlarmItems();
  };

  return (
    <div className="space-y-6 p-6">
      <div className="rounded-lg border border-slate-700 bg-slate-900 p-4">
        <h3 className="text-sm font-bold text-slate-400 uppercase">
          Слежение за ценой маркета кс го
        </h3>
        <div className="mt-3 grid grid-cols-[1fr_140px_auto] items-end gap-3">
          <input
            placeholder="Spectrum 2 Case"
            value={csgoMarketHashNameInput}
            onChange={(event) => setCsgoMarketHashNameInput(event.target.value)}
            className="rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white"
          />
          <input
            type="number"
            step="0.01"
            placeholder="Порог ₽"
            value={alarmPriceInput}
            onChange={(event) => setAlarmPriceInput(event.target.value)}
            className="w-full rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm tabular-nums text-white"
          />
          <button
            onClick={addAlarmItem}
            className="rounded-md bg-emerald-500 px-4 py-2 text-sm font-bold text-black hover:bg-emerald-400"
          >
            Добавить
          </button>
        </div>
      </div>

      <ul className="divide-y divide-slate-800">
        {alarmItems.map((alarmItem) => (
          <li
            key={alarmItem.csgoMarketHashName}
            className={`flex items-center justify-between gap-4 px-4 py-3 transition ${
              alarmItem.bellRingPendingAck
                ? "border border-amber-500 bg-amber-500/10"
                : ""
            }`}
          >
            <div className="min-w-0">
              <p className="truncate font-medium text-white">
                {alarmItem.csgoMarketHashName}
              </p>
              <p
                className={`text-xs ${
                  alarmItem.csgoMarketMinPriceRub != null &&
                  alarmItem.csgoMarketMinPriceRub <=
                    alarmItem.alarmIfCsgoMarketPriceBelowRub
                    ? "font-bold text-amber-400"
                    : "text-slate-500"
                }`}
              >
                Сейчас:{" "}
                {alarmItem.csgoMarketMinPriceRub != null
                  ? `${alarmItem.csgoMarketMinPriceRub.toFixed(2)} ₽`
                  : "нет данных"}{" "}
                / Звонить при ≤{" "}
                {alarmItem.alarmIfCsgoMarketPriceBelowRub.toFixed(2)} ₽
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              {alarmItem.bellRingPendingAck && (
                <button
                  onClick={() => ackAlarmItem(alarmItem.csgoMarketHashName)}
                  className="rounded bg-amber-500 px-3 py-1.5 text-xs font-bold text-black"
                >
                  Увидел
                </button>
              )}
              <button
                onClick={() => removeAlarmItem(alarmItem.csgoMarketHashName)}
                className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
              >
                Убрать
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default MarketCSMonitorPrices;
