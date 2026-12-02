export type PoolTrade = {
  id: string;
  timestamp: number;
  logicalTime: string;
  baseAmount: string;
  quoteAmount: string;
};

export type Price = { numerator: bigint; denominator: bigint };
export type Candle = {
  start: number;
  open: Price;
  high: Price;
  low: Price;
  close: Price;
  baseVolume: bigint;
  quoteVolume: bigint;
  trades: number;
};

function comparePrice(a: Price, b: Price): number {
  const difference = a.numerator * b.denominator - b.numerator * a.denominator;
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

function positiveInteger(value: string): boolean {
  return /^[1-9]\d{0,35}$/.test(value) && BigInt(value) < (1n << 120n);
}

/**
 * Aggregates already verified, single-pool finalized trades. Source verification
 * is the adapter's responsibility; this function cannot establish provenance.
 */
export function aggregateCandles(
  input: readonly PoolTrade[],
  intervalSeconds: number,
  baseDecimals: number,
  quoteDecimals: number,
): Candle[] {
  if (!Number.isSafeInteger(intervalSeconds) || intervalSeconds <= 0 ||
      !Number.isInteger(baseDecimals) || baseDecimals < 0 || baseDecimals > 18 ||
      !Number.isInteger(quoteDecimals) || quoteDecimals < 0 || quoteDecimals > 18) {
    throw new Error('Invalid candle interval or asset decimals.');
  }
  if (input.length > 100_000) throw new Error('Too many trades.');
  const unique = new Map<string, PoolTrade>();
  for (const trade of input) {
    if (!/^[A-Za-z0-9_+/=-]{1,128}$/.test(trade.id) ||
        !Number.isSafeInteger(trade.timestamp) || trade.timestamp < 0 ||
        !/^(?:0|[1-9]\d{0,19})$/.test(trade.logicalTime) ||
        BigInt(trade.logicalTime) >= 1n << 64n ||
        !positiveInteger(trade.baseAmount) || !positiveInteger(trade.quoteAmount)) {
      throw new Error('Invalid trade.');
    }
    const previous = unique.get(trade.id);
    if (previous && (previous.timestamp !== trade.timestamp || previous.logicalTime !== trade.logicalTime ||
        previous.baseAmount !== trade.baseAmount || previous.quoteAmount !== trade.quoteAmount)) {
      throw new Error('Conflicting duplicate trade.');
    }
    unique.set(trade.id, trade);
  }
  const trades = [...unique.values()].sort((a, b) => {
    if (a.timestamp !== b.timestamp) return a.timestamp - b.timestamp;
    const ltA = BigInt(a.logicalTime);
    const ltB = BigInt(b.logicalTime);
    return ltA < ltB ? -1 : ltA > ltB ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  const candles: Candle[] = [];
  for (const trade of trades) {
    const start = Math.floor(trade.timestamp / intervalSeconds) * intervalSeconds;
    const base = BigInt(trade.baseAmount);
    const quote = BigInt(trade.quoteAmount);
    const price = { numerator: quote * 10n ** BigInt(baseDecimals), denominator: base * 10n ** BigInt(quoteDecimals) };
    const candle = candles.at(-1);
    if (!candle || candle.start !== start) {
      candles.push({ start, open: price, high: price, low: price, close: price, baseVolume: base, quoteVolume: quote, trades: 1 });
    } else {
      if (comparePrice(price, candle.high) > 0) candle.high = price;
      if (comparePrice(price, candle.low) < 0) candle.low = price;
      candle.close = price;
      candle.baseVolume += base;
      candle.quoteVolume += quote;
      candle.trades += 1;
    }
  }
  return candles;
}
