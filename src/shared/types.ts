/**
 * Shared event types. They were first written for an engine on Polymarket's
 * crypto Up/Down markets (a 60-second-average settlement, the project's first
 * venue); the Deribit recorder still writes its spot-feed events in this format.
 *
 * EngineEvent is both the live input format and the on-disk recording format,
 * so a recorded session can be replayed through the exact same code.
 */

export type Side = 'UP' | 'DOWN';

export interface PriceLevel {
  price: number;
  size: number;
}

export interface BookChange {
  side: 'bid' | 'ask';
  price: number;
  /** New aggregate size at this level (0 removes the level). */
  size: number;
}

/** Static description of one Up/Down market window. */
export interface WindowSpec {
  slug: string;
  asset: string;
  durationSec: number;
  startMs: number;
  endMs: number;
  conditionId: string;
  upTokenId: string;
  downTokenId: string;
  tickSize: number;
  minOrderSize: number;
  /** Taker fee coefficient: fee per share = feeRate * p * (1 - p). */
  feeRate: number;
  /** TWAP lookback used for resolution; 0 means point-in-time price. */
  twapLookbackSec: number;
  acceptingOrders: boolean;
}

export type StrikeSource = 'twap-stream' | 'crypto-price-api' | 'gamma';

export type EngineEvent =
  /** Chainlink reference data: per-second spot samples or the official TWAP. */
  | { type: 'ref'; recv: number; kind: 'spot' | 'twap'; ts: number; value: number }
  /** Fast exchange price used as a leading indicator for Chainlink. */
  | { type: 'lead'; recv: number; source: string; ts: number; price: number }
  | { type: 'book'; recv: number; tokenId: string; ts: number; bids: PriceLevel[]; asks: PriceLevel[] }
  | { type: 'bookDelta'; recv: number; tokenId: string; ts: number; changes: BookChange[] }
  | { type: 'tickSize'; recv: number; tokenId: string; tickSize: number }
  | { type: 'window'; recv: number; window: WindowSpec }
  | { type: 'strike'; recv: number; slug: string; value: number; source: StrikeSource }
  | { type: 'resolution'; recv: number; slug: string; finalPrice: number | null; winner: Side; source: string }
  | { type: 'feedStatus'; recv: number; feed: string; connected: boolean }
  /** Prior for volatility (per-second variance, $^2/s) from longer history, e.g. exchange candles. */
  | { type: 'volSeed'; recv: number; variancePerSec: number; source: string };

export type EngineEventType = EngineEvent['type'];

export type OrderAction = 'buy' | 'sell';
export type TimeInForce = 'FAK' | 'FOK';

export interface OrderIntent {
  id: string;
  slug: string;
  tokenId: string;
  side: Side;
  action: OrderAction;
  /** Worst acceptable price (buy: max, sell: min), on tick. */
  limitPrice: number;
  /** Target shares. */
  shares: number;
  /**
   * Exact USDC value of the walked book levels, excluding fees
   * (sum of shares x level price). For buys this is the amount the market
   * order spends; sizing buys by it (not shares x limit) keeps FOK legs
   * fillable when they span several levels.
   */
  notionalUsd: number;
  /** Estimated cash (buy: cost incl. fee, sell: proceeds net of fee). */
  usd: number;
  tif: TimeInForce;
  createdAt: number;
  strategy: 'sniper' | 'pair-arb' | 'exit';
  /** Model probability that this side wins when the intent was created. */
  prob: number;
  /** Expected edge per share at the worst accepted level, net of fees. */
  edge: number;
  pairId?: string;
  reason: string;
}

export type ExecStatus = 'filled' | 'partial' | 'rejected' | 'error' | 'unknown';

export interface ExecResult {
  intent: OrderIntent;
  status: ExecStatus;
  shares: number;
  avgPrice: number;
  fee: number;
  /** Decision-to-acknowledgement latency. */
  latencyMs: number;
  orderId?: string;
  error?: string;
}
