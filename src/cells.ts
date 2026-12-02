import { beginCell } from '@ton/core';

export function measureTextCells(text: string) {
  const root = beginCell().storeStringTail(text).endCell();
  let cell = root;
  let cells = 0;
  let bits = 0;
  while (true) {
    cells++;
    bits += cell.bits.length;
    if (cell.refs.length === 0) break;
    cell = cell.refs[0];
  }
  return {
    bytes: Buffer.byteLength(text, 'utf8'),
    bits,
    cells,
    bocBytes: root.toBoc().length,
  };
}

export function estimateCellCharge(cells: number, nanoTonPerCell: string): bigint {
  if (!/^(0|[1-9]\d{0,17})$/.test(nanoTonPerCell)) {
    throw new Error('Enter a non-negative whole-number rate of up to 18 digits.');
  }
  return BigInt(cells) * BigInt(nanoTonPerCell);
}

export function estimateTgramMessageFee(text: string) {
  const bytes = Buffer.byteLength(text, 'utf8');
  const bits = 32 + 8 * bytes;
  const cells = Math.max(1, Math.ceil((bytes + 4) / 127));
  const weighted = 4369067n * BigInt(bits) + 436906667n * BigInt(cells);
  const forwardNanoTon = 66667n + (weighted + 65535n) / 65536n;
  return { bytes, bits, cells, forwardNanoTon, totalWithIllustrativeGas: forwardNanoTon + 2500000n };
}

export function estimateStorageValue(bytes: number, centsPerTerabyte: string) {
  if (!Number.isSafeInteger(bytes) || bytes < 0) throw new Error('Byte count must be a non-negative safe integer.');
  if (!/^[1-9]\d{0,17}$/.test(centsPerTerabyte)) {
    throw new Error('Enter a positive whole-number price in euro cents per TB, up to 18 digits.');
  }
  const cents = BigInt(centsPerTerabyte);
  return {
    bytesPerEuroNumerator: 100_000_000_000_000n,
    bytesPerEuroDenominator: cents,
    valueCentsNumerator: BigInt(bytes) * cents,
    valueCentsDenominator: 1_000_000_000_000n,
  };
}
