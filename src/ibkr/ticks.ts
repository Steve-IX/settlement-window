/**
 * IBKR tick type numbers -> names (the TWS API's TickType). Only the fields
 * level-1 index, future and option data actually use are named; anything
 * else is kept as `t<number>` so nothing is lost.
 */
const NAMES: Record<number, string> = {
  0: 'BID_SIZE',
  1: 'BID',
  2: 'ASK',
  3: 'ASK_SIZE',
  4: 'LAST',
  5: 'LAST_SIZE',
  6: 'HIGH',
  7: 'LOW',
  8: 'VOLUME',
  9: 'CLOSE',
  10: 'BID_OPTION',
  11: 'ASK_OPTION',
  12: 'LAST_OPTION',
  13: 'MODEL_OPTION',
  14: 'OPEN',
  22: 'OPEN_INTEREST',
  23: 'OPTION_HISTORICAL_VOL',
  24: 'OPTION_IMPLIED_VOL',
  27: 'OPTION_CALL_OPEN_INTEREST',
  28: 'OPTION_PUT_OPEN_INTEREST',
  29: 'OPTION_CALL_VOLUME',
  30: 'OPTION_PUT_VOLUME',
  32: 'BID_EXCH',
  33: 'ASK_EXCH',
  37: 'MARK_PRICE',
  45: 'LAST_TIMESTAMP',
  49: 'HALTED',
  54: 'TRADE_COUNT',
  55: 'TRADE_RATE',
  56: 'VOLUME_RATE',
  57: 'LAST_RTH_TRADE',
  66: 'DELAYED_BID',
  67: 'DELAYED_ASK',
  68: 'DELAYED_LAST',
  69: 'DELAYED_BID_SIZE',
  70: 'DELAYED_ASK_SIZE',
  71: 'DELAYED_LAST_SIZE',
  72: 'DELAYED_HIGH',
  73: 'DELAYED_LOW',
  74: 'DELAYED_VOLUME',
  75: 'DELAYED_CLOSE',
  76: 'DELAYED_OPEN',
  80: 'DELAYED_BID_OPTION',
  81: 'DELAYED_ASK_OPTION',
  82: 'DELAYED_LAST_OPTION',
  83: 'DELAYED_MODEL_OPTION',
  88: 'DELAYED_LAST_TIMESTAMP',
};

export function tickName(field: number | undefined): string {
  if (field === undefined) return 'tUNKNOWN';
  return NAMES[field] ?? `t${field}`;
}

/** Strips the DELAYED_ prefix, so live and delayed recordings read the same way. */
export function baseTickName(name: string): string {
  return name.startsWith('DELAYED_') ? name.slice('DELAYED_'.length) : name;
}
