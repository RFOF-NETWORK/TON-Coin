import { webcrypto } from 'node:crypto';
import { Address, beginCell, Cell, Dictionary, loadStateInit } from '@ton/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { InternalTransferStep, JettonMinter, MintNewJettons, MinterStorage, TopUpGrams } from '../wrappers-ts/JettonMinter.gen';
import { metadataCell, prepareDeployment, prepareMint, testnetClient } from './jetton-launch';

const admin = new Address(0, Buffer.alloc(32, 1));
const recipient = new Address(0, Buffer.alloc(32, 2));
const metadata = { name: 'Test', symbol: 'TST', decimals: '0' };

beforeAll(() => {
  if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
});

describe('testnet jetton payloads', () => {
  it('encodes on-chain metadata using TEP-64 hash keys and snake data', async () => {
    const root = (await metadataCell(metadata)).beginParse();
    expect(root.loadUint(8)).toBe(0);
    const fields = root.loadDict(Dictionary.Keys.Buffer(32), Dictionary.Values.Cell());
    const key = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('decimals')));
    const content = fields.get(key)!.beginParse();
    expect(content.loadUint(8)).toBe(0);
    expect(content.loadStringTail()).toBe('0');
  });
  it('creates zero-supply state init with the connected admin and correct code', async () => {
    const message = await prepareDeployment(metadata, admin.toRawString());
    const init = loadStateInit(Cell.fromBase64(message.stateInit).beginParse());
    expect(init.code?.hash().equals(JettonMinter.CodeCell.hash())).toBe(true);
    const storage = MinterStorage.fromSlice(init.data!.beginParse());
    expect(storage.totalSupply).toBe(0n);
    expect(storage.adminAddress?.equals(admin)).toBe(true);
    expect(JettonMinter.fromStorage(storage).address.equals(Address.parse(message.address))).toBe(true);
    expect(TopUpGrams.fromSlice(Cell.fromBase64(message.payload).beginParse()).$).toBe('TopUpGrams');
  });
  it('encodes a separate mint matching the Acton starter', () => {
    const message = prepareMint(admin.toRawString(), recipient.toRawString(), '123');
    const mint = MintNewJettons.fromSlice(Cell.fromBase64(message.payload).beginParse());
    const inner = mint.internalTransferMsg.ref;
    expect(mint.mintRecipient.equals(recipient)).toBe(true);
    expect(inner.jettonAmount).toBe(123n);
    expect(inner.sendExcessesTo?.equals(admin)).toBe(true);
    expect(InternalTransferStep.fromSlice(InternalTransferStep.toCell(inner).beginParse()).forwardPayload.$).toBe('PayloadInline');
    expect(message.amount).toBe('95000000');
    expect(() => prepareMint(admin.toRawString(), recipient.toRawString(), '0')).toThrow();
    expect(() => prepareMint(admin.toRawString(), recipient.toRawString(), (1n << 120n).toString())).toThrow();
  });
  it('rejects unsafe endpoint URLs', () => {
    expect(() => testnetClient('http://remote.example/rpc')).toThrow();
    expect(() => testnetClient('https://user:pass@example.com/rpc')).toThrow();
    expect(() => testnetClient('http://localhost:8081/rpc')).not.toThrow();
  });
});
