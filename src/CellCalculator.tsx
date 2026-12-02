import { useMemo, useState } from 'react';
import { estimateCellCharge, estimateStorageValue, estimateTgramMessageFee, measureTextCells } from './cells';

export function CellCalculator() {
  const [text, setText] = useState('');
  const [rate, setRate] = useState('');
  const [storageRate, setStorageRate] = useState('');
  const measurement = useMemo(() => measureTextCells(text), [text]);
  const mts = useMemo(() => estimateTgramMessageFee(text), [text]);
  let charge: string | null = null;
  let error = '';
  let storageError = '';
  let storageValue: ReturnType<typeof estimateStorageValue> | null = null;
  if (rate !== '') {
    try {
      charge = estimateCellCharge(measurement.cells, rate).toString();
    } catch (reason) {
      error = reason instanceof Error ? reason.message : 'Invalid rate.';
    }
    if (storageRate !== '') {
      try {
        storageValue = estimateStorageValue(measurement.bytes, storageRate);
      } catch (reason) {
        storageError = reason instanceof Error ? reason.message : 'Invalid storage price.';
      }
    }
  }

  return <section>
    <h2>TON Cell calculator</h2>
    <p>Measure UTF-8 text encoded locally as TON snake cells. Nothing is uploaded or written on-chain.</p>
    <label>Text
      <textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={1000} />
    </label>
    <p aria-live="polite">{measurement.bytes} UTF-8 bytes · {measurement.bits} payload bits · {measurement.cells} cells · {measurement.bocBytes} serialized BOC bytes</p>
    <h3>TGRAM MTS message estimate</h3>
    <p aria-live="polite">{mts.bytes} UTF-8 bytes · {mts.bits} modeled message bits · {mts.cells} modeled cells · {mts.forwardNanoTon.toString()} nanoTON forwarding · {mts.totalWithIllustrativeGas.toString()} nanoTON including illustrative wallet gas</p>
    <p className="notice">Uses the formula and historical basechain parameters documented by TGRAM on 28 November 2026, not live network configuration. The model includes a 32-bit prefix and can differ from the actual serialized message above. Wallet gas is an approximation. This is not a verified contract, transaction, current network quote, or storage fee.</p>
    <label>Optional illustrative rate (nanoTON per payload cell)
      <input value={rate} onChange={(event) => setRate(event.target.value)} inputMode="numeric" placeholder="Not set" />
    </label>
    {charge !== null && <p>Illustrative total: {charge} nanoTON</p>}
    {error && <p role="alert">{error}</p>}
    <p className="notice">The rate is chosen by you, not a network price. This is not a TON fee estimate, charge, transaction, or storage quote. Actual fees depend on network configuration and the complete message or contract.</p>
    <h3>NEC storage-price reference</h3>
    <label>Reference price (euro cents per decimal TB, for a period you choose)
      <input value={storageRate} onChange={(event) => setStorageRate(event.target.value)} inputMode="numeric" placeholder="Not set" />
    </label>
    {storageValue && <p aria-live="polite">
      {storageValue.bytesPerEuroNumerator.toString()} / {storageValue.bytesPerEuroDenominator.toString()} bytes per euro ·
      {' '}{storageValue.valueCentsNumerator.toString()} / {storageValue.valueCentsDenominator.toString()} euro cents for this text at that rate
    </p>}
    {storageError && <p role="alert">{storageError}</p>}
    <p className="notice">Reference calculation from NEC's documented bytes-per-euro formula, using 1 TB = 10¹² bytes. A storage price is a cost reference, not a market valuation, income, credit, conversion to TON, or proof of recycling. It does not account for replication, minimum charges or actual storage.</p>
  </section>;
}
