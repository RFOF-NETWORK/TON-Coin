import { Address, beginCell, Cell, Dictionary, storeStateInit, toNano } from '@ton/core';
import { TonClient } from '@ton/ton';
import { JettonMinter, PayloadInline, TopUpGrams } from '../wrappers-ts/JettonMinter.gen';
import type { prepareLaunch } from './launchpad';

type Metadata = ReturnType<typeof prepareLaunch>['metadata'];

export async function metadataCell(metadata: Metadata): Promise<Cell> {
  const dict = Dictionary.empty(Dictionary.Keys.Buffer(32), Dictionary.Values.Cell());
  for (const [key, value] of Object.entries(metadata)) {
    const hash = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
    dict.set(hash, beginCell().storeUint(0, 8).storeStringTail(value).endCell());
  }
  return beginCell().storeUint(0, 8).storeDict(dict).endCell();
}

export async function prepareDeployment(metadata: Metadata, adminAddress: string) {
  const admin = Address.parse(adminAddress);
  if (admin.workChain !== 0) throw new Error('The starter contract requires a basechain admin address.');
  const minter = JettonMinter.fromStorage({
    totalSupply: 0n,
    adminAddress: admin,
    nextAdminAddress: null,
    metadata: await metadataCell(metadata),
  });
  if (!minter.init) throw new Error('Contract initialization is unavailable.');
  const stateInit = beginCell().store(storeStateInit(minter.init)).endCell().toBoc().toString('base64');
  return {
    admin: admin.toRawString(),
    address: minter.address.toString({ testOnly: true }),
    amount: toNano('0.05').toString(),
    stateInit,
    payload: TopUpGrams.toCell(TopUpGrams.create()).toBoc().toString('base64'),
  };
}

export function prepareMint(minterAddress: string, recipientAddress: string, baseUnits: string) {
  const minter = Address.parse(minterAddress);
  const recipient = Address.parse(recipientAddress);
  if (minter.workChain !== 0 || recipient.workChain !== 0) throw new Error('Minter and recipient must be basechain addresses.');
  if (!/^[1-9]\d{0,35}$/.test(baseUnits) || BigInt(baseUnits) >= 1n << 120n) {
    throw new Error('Mint amount must be positive and fit the TON coin serialization limit.');
  }
  const body = JettonMinter.createCellOfMintNewJettons({
    queryId: 0n,
    mintRecipient: recipient,
    tonAmount: toNano('0.08'),
    internalTransferMsg: { ref: {
      $: 'InternalTransferStep',
      queryId: 0n,
      jettonAmount: BigInt(baseUnits),
      transferInitiator: null,
      sendExcessesTo: minter,
      forwardTonAmount: 1n,
      forwardPayload: PayloadInline.create({ value: beginCell().endCell().beginParse() }),
    } },
  });
  return {
    address: minter.toString({ testOnly: true }),
    amount: toNano('0.095').toString(),
    payload: body.toBoc().toString('base64'),
  };
}

export function testnetClient(endpoint: string) {
  let url: URL;
  try { url = new URL(endpoint); } catch { throw new Error('Enter a valid self-hosted testnet TON JSON-RPC endpoint.'); }
  if (url.username || url.password || (url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))) {
    throw new Error('Use HTTPS or localhost HTTP, without credentials in the URL.');
  }
  return new TonClient({ endpoint: url.toString(), timeout: 15000 });
}

export async function inspectMinter(endpoint: string, minterAddress: string) {
  const client = testnetClient(endpoint);
  const address = Address.parse(minterAddress);
  const state = await client.getContractState(address);
  if (state.state !== 'active' || !state.code) throw new Error('Minter is not active according to the configured endpoint.');
  const code = Cell.fromBoc(state.code)[0];
  if (!code || !code.hash().equals(JettonMinter.CodeCell.hash())) throw new Error('Active contract code does not match the starter minter.');
  return client.open(JettonMinter.fromAddress(address)).getJettonData();
}
