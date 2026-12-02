import { describe, expect, it } from 'vitest';
import { exportLaunchDraft, importLaunchDraft, prepareLaunch, type LaunchDraft } from './launchpad';

const valid: LaunchDraft = { name: ' Example ', symbol: 'tonc', decimals: '0', description: '', image: '', supply: '10' };

describe('launch draft', () => {
  it('creates metadata without claiming supply was minted', () => {
    expect(prepareLaunch(valid)).toEqual({ metadata: { name: 'Example', symbol: 'TONC', decimals: '0' }, supply: '10', baseUnits: '10' });
    expect(prepareLaunch({ ...valid, decimals: '9' }).baseUnits).toBe('10000000000');
  });
  it('exchanges versioned public drafts locally with validation', () => {
    expect(prepareLaunch(importLaunchDraft(exportLaunchDraft(valid)))).toEqual(prepareLaunch(valid));
    expect(() => importLaunchDraft('{}')).toThrow();
    expect(() => importLaunchDraft('x'.repeat(8193))).toThrow();
    expect(() => importLaunchDraft('{"format":"ton-coin-launch-draft","version":1,"metadata":{"name":"x","symbol":"x","decimals":"0"},"supply":"0"}')).toThrow();
  });
  it('imports the fields in TGRAM TLPFG metadata without importing game information', () => {
    const input = JSON.stringify({ launchpad: 'TGRAM TLPFG', name: 'Example', symbol: 'TONC', decimals: '9', total_supply: '100', description: '', game_url: 'https://example.com', mini_app: 'game' });
    expect(importLaunchDraft(input)).toEqual({ name: 'Example', symbol: 'TONC', decimals: '9', supply: '100', description: '', image: '' });
    expect(() => importLaunchDraft(input.replace('"100"', '"0"'))).toThrow();
  });
  it.each([
    { name: ' ' }, { symbol: '<x>' }, { decimals: '19' }, { decimals: '1.5' },
    { supply: '0' }, { supply: '01' }, { image: 'http://example.com/image' },
    { image: 'https://user:pass@example.com/image' }, { description: 'x'.repeat(301) },
    { supply: (1n << 120n).toString() },
  ])('rejects invalid input %j', (change) => {
    expect(() => prepareLaunch({ ...valid, ...change })).toThrow();
  });
});
