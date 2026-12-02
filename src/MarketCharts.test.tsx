import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MarketCharts } from './MarketCharts';

describe('market chart availability', () => {
  it('distinguishes labels from real separate assets and pools', () => {
    const html = renderToStaticMarkup(<MarketCharts />);
    for (const label of ['TON', 'GRAM', 'TON/GRAM', 'GRAM/TON']) {
      expect(html).toContain(`<h3>${label}</h3>`);
    }
    expect(html).toContain('No candles or prices are fabricated');
    expect(html).toContain('1 TON = 1 GRAM by name');
    expect(html).toContain('1 GRAM = 1 TON by name');
    expect(html).toContain('not a market price, trading chart or pool');
    expect(html).toContain('same native asset');
    expect(html).toContain('123|4|5|6(1[0])|6(2[7])|6(3[8])|6(4[9{10}])');
    expect(html).toContain('individual dimensions have not yet been defined');
    expect(html).toContain('not verified claims of ownership');
    expect(html).toContain('a vote renamed Toncoin to Gram');
  });
});
