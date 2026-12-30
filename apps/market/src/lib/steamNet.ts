const STEAM_FEE_DIVISOR = 1.15;
const STEAM_FEE_MIN_RUB = 0.83;

export const steamNet = (price: number): number => {
  let net = price / STEAM_FEE_DIVISOR;

  for (let i = 0; i < 3; i++) {
    const steamFee = Math.max(Math.floor(net * 5) / 100, STEAM_FEE_MIN_RUB);
    const gameFee = Math.max(Math.floor(net * 10) / 100, STEAM_FEE_MIN_RUB);
    net = price - steamFee - gameFee;
  }

  return Math.max(0, net);
};
