import { useEffect, type ReactNode } from "react";
import { PriceChart } from "./PriceChart";
import { ProfitBadge } from "./ProfitBadge";
import type { ItemAnalytics, MarketItem } from "../../model/types";
import { steamNet } from "../../lib/steamNet";

type MarketDetailProps = {
  item: MarketItem;
  analytics?: ItemAnalytics;
  onClose: () => void;
};

const rub = (v: number) => v.toLocaleString("ru-RU") + " ₽";

const DetailRow = ({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) => (
  <div className="flex items-center justify-between gap-4 py-1.5 text-sm">
    <span className="shrink-0 text-slate-400">{label}</span>
    <span className="min-w-0 wrap-break-word text-right font-semibold">
      {children}
    </span>
  </div>
);

const EmptyState = ({ text }: { text: string }) => (
  <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-700 px-4 text-center text-sm text-slate-500">
    {text}
  </div>
);

const ChartSection = ({ analytics }: { analytics?: ItemAnalytics }) => {
  const spark = analytics?.sparkline;

  return (
    <section className="rounded-lg border border-slate-700 p-4">
      <h3 className="mb-3 text-sm font-semibold text-slate-300">
        Динамика цен, 30 дней
      </h3>

      {!analytics || analytics.profit == null ? (
        <EmptyState text="Аналитика считается…" />
      ) : (
        <>
          <PriceChart
            market={spark?.market ?? []}
            marketMin={spark?.marketMin ?? []}
            steam={spark?.steam ?? []}
            steamNet={spark?.steamNet ?? []}
            className="h-80 w-full"
          />
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
            <span>
              <span className="text-emerald-400">—</span> маркет
            </span>
            <span>
              <span className="text-emerald-300">- -</span> мин. маркет
            </span>
            <span>
              <span className="text-blue-400">—</span> Steam
            </span>
            <span>
              <span className="text-blue-300">- -</span> Steam без комиссии
            </span>
          </div>
        </>
      )}
    </section>
  );
};

const PricePanel = ({
  item,
  analytics,
}: {
  item: MarketItem;
  analytics?: ItemAnalytics;
}) => {
  const stats = analytics?.stats ?? null;

  const steamRub = item.steamPriceRub ?? null;

  const steamNetRub = steamRub != null ? steamNet(steamRub) : null;

  return (
    <section className="rounded-lg border border-slate-700 p-4">
      <h3 className="mb-2 text-sm font-semibold text-slate-300">Цены</h3>

      <DetailRow label="Маркет">
        {item.marketPriceRub.toLocaleString("ru-RU")} ₽
      </DetailRow>

      {item.marketBuyOrderRub != null && (
        <DetailRow label="Ордер покупки, маркет">
          {item.marketBuyOrderRub.toLocaleString("ru-RU")} ₽
        </DetailRow>
      )}

      {steamRub != null && (
        <DetailRow label="Steam">
          {steamRub.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} ₽
          {steamNetRub != null && (
            <span className="ml-1 text-sm font-normal opacity-60">
              (
              {steamNetRub.toLocaleString("ru-RU", {
                maximumFractionDigits: 2,
              })}{" "}
              ₽)
            </span>
          )}
        </DetailRow>
      )}

      {item.sales7d != null && (
        <DetailRow label="Продаж за неделю">{item.sales7d}</DetailRow>
      )}

      {stats?.marketMin7d != null && (
        <DetailRow label="Мин. продажа, 7 дней">
          {rub(stats.marketMin7d)}
        </DetailRow>
      )}

      {stats?.marketMedian30d != null && (
        <DetailRow label="Медиана маркет, 30 дней">
          {rub(stats.marketMedian30d)}
        </DetailRow>
      )}

      {stats?.steamMedian30d != null && (
        <DetailRow label="Медиана Steam, 30 дней">
          {rub(stats.steamMedian30d)}
          {steamNetRub != null && (
            <span className="ml-1 text-sm font-normal opacity-60">
              (
              {steamNet(stats.steamMedian30d).toLocaleString("ru-RU", {
                maximumFractionDigits: 2,
              })}{" "}
              ₽)
            </span>
          )}
        </DetailRow>
      )}

      {stats?.marketMin7d != null && steamNetRub != null && steamNetRub > 0 && (
        <DetailRow label="Мин. покупка / Steam без ком.">
          {(
            ((steamNetRub - stats.marketMin7d) / stats.marketMin7d) *
            100
          ).toFixed(1)}
          %
        </DetailRow>
      )}

      {stats?.cheapSales7d && stats.cheapSales7d.length > 0 && (
        <>
          <div className="mt-3 text-xs font-semibold text-slate-300">
            Самые дешёвые продажи за неделю:
          </div>
          <div className="mt-1 text-xs leading-relaxed text-slate-400">
            {stats.cheapSales7d
              .slice(0, 10)
              .map((p) => p.toLocaleString("ru-RU"))
              .join(" · ")}{" "}
            ₽
          </div>
        </>
      )}
    </section>
  );
};

export const MarketDetail = ({
  item,
  analytics,
  onClose,
}: MarketDetailProps) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };

    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";

    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[85vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start gap-4 border-b border-slate-700 p-4">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-800">
            {item.imageUrl && (
              <img
                src={item.imageUrl}
                alt=""
                className="h-full w-full object-cover"
              />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="wrap-break-word font-semibold leading-snug">
              {item.marketHashName}
            </div>
            <div className="mt-1">
              <ProfitBadge a={analytics} className="inline-block" />
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="shrink-0 cursor-pointer rounded p-1 text-slate-400 hover:text-slate-200"
            aria-label="Закрыть"
          >
            ✕
          </button>
        </header>

        <div className="grid flex-1 gap-4 overflow-y-auto p-4 md:grid-cols-[1fr_300px]">
          <ChartSection analytics={analytics} />
          <PricePanel item={item} analytics={analytics} />
        </div>
      </div>
    </div>
  );
};
