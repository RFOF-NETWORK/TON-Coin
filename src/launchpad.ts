export type LaunchDraft = {
  name: string;
  symbol: string;
  decimals: string;
  description: string;
  image: string;
  supply: string;
};

export function exportLaunchDraft(draft: LaunchDraft): string {
  const prepared = prepareLaunch(draft);
  return JSON.stringify({ format: 'ton-coin-launch-draft', version: 1, metadata: prepared.metadata, supply: prepared.supply }, null, 2);
}

export function importLaunchDraft(text: string): LaunchDraft {
  if (text.length > 8192) throw new Error('Draft is too large.');
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error('Draft is not valid JSON.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid draft.');
  const record = value as Record<string, unknown>;
  const isTgram = record.launchpad === 'TGRAM TLPFG';
  let metadata: Record<string, unknown>;
  let supply: unknown;
  if (isTgram) {
    metadata = record;
    supply = record.total_supply;
  } else {
    if (record.format !== 'ton-coin-launch-draft' || record.version !== 1 ||
        !record.metadata || typeof record.metadata !== 'object' || Array.isArray(record.metadata)) {
      throw new Error('Unsupported draft format.');
    }
    metadata = record.metadata as Record<string, unknown>;
    supply = record.supply;
  }
  if (typeof metadata.name !== 'string' || typeof metadata.symbol !== 'string' ||
      typeof metadata.decimals !== 'string' ||
      (metadata.description !== undefined && typeof metadata.description !== 'string') ||
      (metadata.image !== undefined && typeof metadata.image !== 'string') || typeof supply !== 'string') {
    throw new Error('Invalid draft metadata.');
  }
  const draft: LaunchDraft = {
    name: metadata.name, symbol: metadata.symbol, decimals: metadata.decimals,
    description: metadata.description ?? '', image: metadata.image ?? '', supply,
  };
  prepareLaunch(draft);
  return draft;
}

export function prepareLaunch(draft: LaunchDraft) {
  const name = draft.name.trim();
  const symbol = draft.symbol.trim().toUpperCase();
  const description = draft.description.trim();
  const image = draft.image.trim();
  if (!name || name.length > 40) throw new Error('Enter a token name of up to 40 characters.');
  if (!/^[A-Z0-9]{1,8}$/.test(symbol)) throw new Error('Symbol must contain 1–8 ASCII letters or numbers.');
  if (!/^(?:[0-9]|1[0-8])$/.test(draft.decimals)) throw new Error('Decimals must be a whole number between 0 and 18.');
  if (!/^[1-9]\d{0,35}$/.test(draft.supply)) throw new Error('Supply must be a positive whole number of at most 36 digits.');
  if (description.length > 300) throw new Error('Description must be at most 300 characters.');
  if (image) {
    let url: URL;
    try {
      url = new URL(image);
    } catch {
      throw new Error('Enter a valid HTTPS image URL.');
    }
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Enter a valid HTTPS image URL without credentials.');
  }
  const baseUnits = BigInt(draft.supply) * 10n ** BigInt(draft.decimals);
  if (baseUnits >= 1n << 120n) throw new Error('Supply exceeds the TON coin serialization limit.');
  return {
    metadata: {
      name, symbol, decimals: draft.decimals,
      ...(description ? { description } : {}),
      ...(image ? { image } : {}),
    },
    supply: draft.supply,
    baseUnits: baseUnits.toString(),
  };
}
