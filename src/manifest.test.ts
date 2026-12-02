import { describe, expect, it } from 'vitest';
import { manifestUrl } from './manifest';

describe('manifestUrl', () => {
  it('uses the origin for an app hosted at the root', () => {
    expect(manifestUrl('https://example.com', '/')).toBe('https://example.com/tonconnect-manifest.json');
  });

  it('uses the app base path for a GitHub Pages deployment', () => {
    expect(manifestUrl('https://rfof-network.github.io', '/TON-Coin/'))
      .toBe('https://rfof-network.github.io/TON-Coin/tonconnect-manifest.json');
  });
});
