import { describe, expect, it } from 'vitest';
import { beginCell, Cell } from '@ton/core';
import { estimateCellCharge, estimateStorageValue, estimateTgramMessageFee, measureTextCells } from './cells';

describe('text cell calculator', () => {
  it.each([
    ['', 0, 0, 1],
    ['a'.repeat(127), 127, 1016, 1],
    ['a'.repeat(128), 128, 1024, 2],
    ['ä🙂', 6, 48, 1],
    ['a'.repeat(254), 254, 2032, 2],
    ['a'.repeat(255), 255, 2040, 3],
  ])('measures UTF-8 and snake cells', (text, bytes, bits, cells) => {
    expect(measureTextCells(text)).toEqual({
      bytes, bits, cells, bocBytes: beginCell().storeStringTail(text).endCell().toBoc().length,
    });
  });

  it('calculates only the user-specified hypothetical per-cell rate', () => {
    expect(estimateCellCharge(3, '100')).toBe(300n);
    expect(estimateCellCharge(1, '0')).toBe(0n);
    for (const invalid of ['', '-1', '1.5', '01', '1e3', '1'.repeat(19)]) {
      expect(() => estimateCellCharge(1, invalid)).toThrow();
    }
  });

  it('calculates NEC storage-price references exactly without creating a balance', () => {
    expect(estimateStorageValue(1_000_000_000_000, '300')).toEqual({
      bytesPerEuroNumerator: 100_000_000_000_000n,
      bytesPerEuroDenominator: 300n,
      valueCentsNumerator: 300_000_000_000_000n,
      valueCentsDenominator: 1_000_000_000_000n,
    });
    expect(estimateStorageValue(6, '300').valueCentsNumerator).toBe(1800n);
    for (const invalid of ['0', '-1', '3.00', '01', '1e3', '1'.repeat(19)]) {
      expect(() => estimateStorageValue(6, invalid)).toThrow();
    }
    expect(() => estimateStorageValue(-1, '300')).toThrow();
  });

  it('reproduces the TGRAM MTS formula with exact integer rounding', () => {
    expect(estimateTgramMessageFee('')).toEqual({
      bytes: 0, bits: 32, cells: 1, forwardNanoTon: 75468n, totalWithIllustrativeGas: 2575468n,
    });
    expect(estimateTgramMessageFee('a'.repeat(100))).toEqual({
      bytes: 100, bits: 832, cells: 1, forwardNanoTon: 128801n, totalWithIllustrativeGas: 2628801n,
    });
    expect(estimateTgramMessageFee('a'.repeat(124)).cells).toBe(2);
    expect(estimateTgramMessageFee('🙂').bytes).toBe(4);
  });

  it.each(['', 'a'.repeat(123), 'a'.repeat(124), 'a'.repeat(250), 'a'.repeat(251), 'ä🙂'.repeat(40)])(
    'matches a serialized 32-bit-prefixed snake body for %s',
    (text) => {
      const body = beginCell().storeUint(0, 32).storeStringTail(text).endCell();
      const restored = Cell.fromBoc(body.toBoc())[0];
      const parsed = restored.beginParse();
      expect(parsed.loadUint(32)).toBe(0);
      expect(parsed.loadStringTail()).toBe(text);
      let current = restored;
      let bits = 0;
      let cells = 0;
      for (;;) {
        bits += current.bits.length;
        cells++;
        if (!current.refs.length) break;
        current = current.refs[0];
      }
      const modeled = estimateTgramMessageFee(text);
      expect({ bits, cells }).toEqual({ bits: modeled.bits, cells: modeled.cells });
    },
  );
});
