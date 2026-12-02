export function MarketCharts() {
  return <section>
    <h2>TON / GRAM</h2>
    <p>Toncoin and Gram are names for the same native TON currency. No market data source is configured.</p>
    <h3>Project dimensions and naming</h3>
    <p>Project notation: <code>123|4|5|6(1[0])|6(2[7])|6(3[8])|6(4[9{'{'}10{'}'}])</code>. This is a project-specific expression; its individual dimensions have not yet been defined here.</p>
    <p>The project associates the name Gram with Pavel Durov and its TON-Coin identity with Satoramy. These are project descriptions, not verified claims of ownership of the native currency, exclusive naming rights, or authority over TON.</p>
    <p>According to the <a href="https://docs.ton.org/foundations/whitepapers/overview">TON documentation</a>, a vote renamed Toncoin to Gram. Any future name change would depend on the relevant governance process; it cannot be promised by this app.</p>
    <div role="group" aria-label="Market chart availability">
      <h3>TON</h3>
      <p>Unavailable: a verified market, quote currency and self-hosted indexer are required.</p>
      <h3>GRAM</h3>
      <p>Unavailable: this is the same native asset as TON, not a separate price series.</p>
      <h3>TON/GRAM</h3>
      <p>1 TON = 1 GRAM by name. This is not a market price, trading chart or pool.</p>
      <h3>GRAM/TON</h3>
      <p>1 GRAM = 1 TON by name. This is not a market price, trading chart or pool.</p>
    </div>
    <p>No candles or prices are fabricated. A separately issued Jetton with a similar name is a different asset.</p>
  </section>;
}
