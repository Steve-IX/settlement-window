/**
 * Exchange symbols for the spot feeds the Deribit recorder listens to
 * (Coinbase and Binance), from a bare asset name such as `btc`.
 */

export function coinbaseProduct(asset: string): string {
  return `${asset.toUpperCase()}-USD`;
}

export function binanceSymbol(asset: string): string {
  return `${asset.toLowerCase()}usdt`;
}
