import { useMemo, useState } from "react";

type ImageItem = {
  marketHashName: string;
  imageUrl: string | null;
};

const ItemImage = ({ item }: { item: ImageItem }) => {
  const candidates = useMemo(
    () =>
      [
        item.imageUrl,
        `https://cdn.csgo.com/item/${item.marketHashName.replaceAll(" ", "+")}/150.png`,
        `https://cdn.csgo.com/item/${encodeURIComponent(item.marketHashName)}/150.png`,
      ].filter((src): src is string => src != null && src !== ""),
    [item.marketHashName, item.imageUrl],
  );

  const [idx, setIdx] = useState(0);
  const src = candidates[Math.min(idx, candidates.length - 1)];

  return (
    <div className="mb-2 flex h-32 items-center justify-center">
      {src ? (
        <img
          src={src}
          alt={item.marketHashName}
          loading="lazy"
          className="h-full w-full object-contain"
          onError={() => setIdx((p) => p + 1)}
        />
      ) : (
        <span className="text-sm opacity-40">нет картинки</span>
      )}
    </div>
  );
};

export default ItemImage;
