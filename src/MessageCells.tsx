import { estimateTgramMessageFee, measureTextCells } from './cells';

export function MessageCells({ text }: { text: string }) {
  const payload = measureTextCells(text);
  const mts = estimateTgramMessageFee(text);

  return <details>
    <summary>Local cell and MTS preview</summary>
    <p>{payload.bytes} UTF-8 bytes · {payload.bits} payload bits · {payload.cells} snake cells · {payload.bocBytes} BOC bytes</p>
    <p>Modeled comment body: {mts.bits} bits · {mts.cells} cells · {mts.forwardNanoTon.toString()} nanoTON forwarding · {mts.totalWithIllustrativeGas.toString()} nanoTON including illustrative wallet gas</p>
    <p className="notice">Historical TGRAM MTS parameters, not a live quote. This preview does not send, store, sign or charge anything. Actual fees depend on the complete transaction and current network configuration.</p>
  </details>;
}
