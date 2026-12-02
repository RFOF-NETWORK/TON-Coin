import { describe, expect, it } from 'vitest';
import { aggregateCandles, type PoolTrade } from './candles';

const trade = (id: string, timestamp: number, logicalTime: string, baseAmount: string, quoteAmount: string): PoolTrade =>
  ({ id, timestamp, logicalTime, baseAmount, quoteAmount });

describe('candlestick aggregation', () => {
  it('orders trades deterministically, deduplicates and omits empty UTC intervals', () => {
    const a = trade('a', 65, '1', '10', '20');
    const b = trade('b', 65, '2', '10', '30');
    const c = trade('c', 185, '3', '10', '10');
    const candles = aggregateCandles([c, b, a, a], 60, 0, 0);
    expect(candles.map((candle) => candle.start)).toEqual([60, 180]);
    expect(candles[0]).toEqual({
      start: 60, open: { numerator: 20n, denominator: 10n },
      high: { numerator: 30n, denominator: 10n }, low: { numerator: 20n, denominator: 10n },
      close: { numerator: 30n, denominator: 10n }, baseVolume: 20n, quoteVolume: 50n, trades: 2,
    });
  });
  it('compares precise ratios and adjusts different token decimals without floating-point rounding', () => {
    const candles = aggregateCandles([
      trade('a', 1, '1', '100000000000000000000000000000000', '100000000000000000000000000000001'),
      trade('b', 2, '2', '100000000000000000000000000000000', '100000000000000000000000000000002'),
    ], 60, 9, 6);
    expect(candles[0].high).toEqual(candles[0].close);
    expect(candles[0].low).toEqual(candles[0].open);
    expect(candles[0].open.numerator).toBe(100000000000000000000000000000001n * 1000000000n);
  });
  it('rejects conflicting duplicates and malformed values instead of making up prices', () => {
    const a = trade('a', 1, '1', '1', '2');
    expect(() => aggregateCandles([a, { ...a, quoteAmount: '3' }], 60, 9, 9)).toThrow('Conflicting');
    expect(() => aggregateCandles([{ ...a, baseAmount: '0' }], 60, 9, 9)).toThrow('Invalid trade');
    expect(() => aggregateCandles([a], 0, 9, 9)).toThrow();
    expect(aggregateCandles([], 60, 9, 9)).toEqual([]);
  });
});
