import type { MarketSellListing } from "../model/types";

type Props = {
  items: MarketSellListing[];
  isFiltered: boolean;
};

const formatPrice = (price: number) =>
  new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(price);

const SteamSellListings = ({ items, isFiltered }: Props) => (
  <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0b1524]">
    <table className="w-full min-w-140 text-left text-sm">
      <thead className="border-b border-slate-800 bg-slate-900/60 text-xs uppercase text-slate-500">
        <tr>
          <th className="px-5 py-4">Предмет</th>
          <th className="px-5 py-4">Игра / приложение</th>
          <th className="px-5 py-4 text-right">Цена</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-800/80">
        {items.map((item) => (
          <tr
            key={item.id}
            onClick={() =>
              item.marketHashName &&
              window.open(
                `https://steamcommunity.com/market/listings/${item.marketAppId}/${encodeURIComponent(item.marketHashName)}`,
                "_blank",
                "noopener,noreferrer",
              )
            }
            className="cursor-pointer transition hover:bg-slate-800/50"
          >
            <td className="px-5 py-4">
              <div className="flex items-center gap-3">
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt=""
                    className="h-10 w-14 rounded object-contain"
                  />
                ) : (
                  <div className="h-10 w-14 rounded bg-slate-800" />
                )}
                <span className="font-medium text-slate-200">{item.item}</span>
              </div>
            </td>
            <td className="px-5 py-4">
              {item.game && (
                <img
                  src={item.game}
                  alt={item.item}
                  className="h-8 w-auto rounded"
                />
              )}
            </td>

            <td className="px-5 py-4 text-right">
              <div className="flex flex-col items-end gap-1">
                <span className="text-base font-bold tabular-nums text-slate-400">
                  {formatPrice(item.price)}
                </span>
                <span className="text-xs tabular-nums text-emerald-400">
                  {formatPrice(item.sellerPrice)}
                </span>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>

    {items.length === 0 && (
      <div className="px-5 py-12 text-center text-sm text-slate-500">
        {isFiltered
          ? "По этому запросу ничего не найдено"
          : "Активных лотов на продажу нет"}
      </div>
    )}
  </div>
);

export default SteamSellListings;
