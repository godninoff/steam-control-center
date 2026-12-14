import { useEffect, useState } from "react";

interface Tf2RefRate {
  keyPriceRub: number;
  keyPriceInRef: number;
  refRateRub: number;
  updatedAt: string;
}

const fetchRefRate = async (): Promise<Tf2RefRate> => {
  const res = await fetch("http://localhost:4000/api/tf2/ref-rate");
  if (!res.ok) throw new Error("failed to load ref rate");
  return res.json();
};

export const Tf2RefRatePage = () => {
  const [rate, setRate] = useState<Tf2RefRate | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;

    const load = async () => {
      try {
        const data = await fetchRefRate();
        if (alive) {
          setRate(data);
          setError(null);
        }
      } catch {
        if (alive) setError("нет данных");
      }
    };

    load();
    const timer = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <div className="p-6 space-y-4">
      <h2 className="text-2xl font-bold">Курс рефа</h2>
      {error && <p className="text-red-500">{error}</p>}
      {!error && !rate && <p>Загрузка...</p>}
      {rate && (
        <div className="grid grid-cols-3 gap-4">
          <div className="rounded-lg bg-neutral-800 p-4">
            <div className="text-sm text-neutral-400">Ключ (Steam)</div>
            <div className="text-2xl font-semibold">
              {rate.keyPriceRub.toFixed(2)} ₽
            </div>
          </div>
          <div className="rounded-lg bg-neutral-800 p-4">
            <div className="text-sm text-neutral-400">Ключ (BP buy)</div>
            <div className="text-2xl font-semibold">
              {rate.keyPriceInRef.toFixed(2)} ref
            </div>
          </div>
          <div className="rounded-lg bg-neutral-800 p-4">
            <div className="text-sm text-neutral-400">Курс</div>
            <div className="text-2xl font-semibold">
              {rate.refRateRub} ₽/ref
            </div>
          </div>
        </div>
      )}
      {rate && (
        <p className="text-xs text-neutral-500">
          обновлено: {new Date(rate.updatedAt).toLocaleTimeString()}
        </p>
      )}
    </div>
  );
};
