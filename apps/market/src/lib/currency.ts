import { useEffect, useState } from "react";

type Rates = { usd: number; uah: number };

let cached: Rates | null = null;

const fetchRates = (): Promise<Rates | null> =>
  fetch("https://www.cbr-xml-daily.ru/daily_json.js")
    .then((r) => r.json())
    .then((data) => {
      const usd = data.Valute?.USD;
      const uah = data.Valute?.UAH;
      if (!usd?.Value || !uah?.Value || !usd.Nominal || !uah.Nominal) {
        return null;
      }

      const next: Rates = {
        usd: usd.Value / usd.Nominal,
        uah: uah.Value / uah.Nominal,
      };
      cached = next;
      return next;
    })
    .catch(() => null);

export const useRates = (): Rates => {
  const [rates, setRates] = useState<Rates>(
    () => cached ?? { usd: 88, uah: 2.9 },
  );

  useEffect(() => {
    let alive = true;

    void fetchRates().then((next) => {
      if (next && alive) setRates(next);
    });

    return () => {
      alive = false;
    };
  }, []);

  return rates;
};

export const useCurrency = () => {
  const rates = useRates();

  return {
    isUah: true,
    toRub: (n: number) => n * rates.uah,
  };
};
