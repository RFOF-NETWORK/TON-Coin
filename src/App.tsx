import { lazy, Suspense, useState, type FormEvent } from 'react';
import { TonConnectButton, useTonAddress, useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { prepareTransfer, type Network } from './transfer';
import { CellCalculator } from './CellCalculator';
import { Launchpad } from './Launchpad';
import { MarketCharts } from './MarketCharts';
import { MessageCells } from './MessageCells';
import { ProfileSettings } from './ProfileSettings';

const Swap = lazy(() => import('./Swap').then(({ Swap }) => ({ default: Swap })));
const LocalAI = lazy(() => import('./LocalAI').then(({ LocalAI }) => ({ default: LocalAI })));

const DEVELOPER_ADDRESS = 'UQDk-1Gqc4YIC22LTAAZLxomhkyp-V52B0yaeHgmk3t9Lli6';

export function App() {
  const wallet = useTonWallet();
  const address = useTonAddress();
  const [tonConnectUI] = useTonConnectUI();
  const [network, setNetwork] = useState<Network>('testnet');
  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [disconnecting, setDisconnecting] = useState(false);
  const [walletStatus, setWalletStatus] = useState('');

  async function disconnect() {
    if (!wallet || busy || disconnecting) return;
    setDisconnecting(true);
    setWalletStatus('');
    try {
      await tonConnectUI.disconnect();
      setWalletStatus('Wallet disconnected.');
    } catch (error) {
      setWalletStatus(error instanceof Error ? error.message : 'Could not disconnect the wallet.');
    } finally {
      setDisconnecting(false);
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || disconnecting) return;
    setStatus('');
    try {
      if (!wallet) throw new Error('Connect a wallet first');
      if (wallet.account.chain !== (network === 'mainnet' ? '-239' : '-3')) {
        throw new Error('Selected network does not match your connected wallet');
      }
      const message = prepareTransfer(recipient, amount, network, comment);
      setBusy(true);
      await tonConnectUI.sendTransaction({
        validUntil: Math.floor(Date.now() / 1000) + 300,
        network: wallet.account.chain,
        from: wallet.account.address,
        messages: [message],
      });
      setStatus('Wallet submitted the request. Check a block explorer for final transaction status.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Wallet request failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <header>
        <div><p className="eyebrow">TON blockchain</p><h1>TON-Coin</h1></div>
        <TonConnectButton />
      </header>
      <section>
        <h2>Wallet</h2>
        <p>{address ? `Connected: ${address}` : 'Connect a TON wallet to prepare a transfer.'}</p>
        <button type="button" onClick={disconnect} disabled={!wallet || busy || disconnecting}>
          {disconnecting ? 'Disconnecting…' : 'Disconnect wallet'}
        </button>
        <p role="status" aria-live="polite">{walletStatus}</p>
        <p>Developer reference address: <span className="address">{DEVELOPER_ADDRESS}</span></p>
        <p className="notice">The developer address is informational; no ownership or authorization is implied.</p>
      </section>
      <section>
        <h2>Settings and security</h2>
        <p>Use Connect Wallet to connect your own wallet in this browser. Disconnect wallet ends this app's connection; other visitors connect their own wallets.</p>
        <p>The developer reference address is public and does not prove ownership or grant access. This app does not verify an owner or restrict access to an owner wallet.</p>
        <p>Transactions require confirmation in your wallet. Check the recipient, amount and network before approving. Never share your recovery phrase or private keys.</p>
        <p className="notice">This project is not audited or production-ready. Disconnecting does not cancel transactions already approved or submitted.</p>
      </section>
      <ProfileSettings
        apiUrl={import.meta.env.VITE_PROFILE_API_URL ?? ''}
        githubAppSlug={import.meta.env.VITE_GITHUB_APP_SLUG ?? ''}
      />
      <section>
        <h2>Three-layer ecosystem</h2>
        <p>The intended roles are shown below; the links open the existing applications, not a shared cloud session.</p>
        <ol>
          <li><a href="https://rfof-network.github.io/rfof-network.github.ton/" target="_blank" rel="noopener noreferrer">InterBOxSpiderWeb / Cell AI Spider-Cloud</a> — root and control layer, represented by rfof-network.github.ton.</li>
          <li><a href="https://rfof-network.github.io/TGRAM/app/index.html" target="_blank" rel="noopener noreferrer">TGRAM Bridge</a> — intended bridge between applications and services. In TGRAM, select Launchpad → TON-Coin dApp to open this page.</li>
          <li><strong>TON-Coin Blockchain Cloud</strong> — this app's wallet interface and TON contracts.</li>
        </ol>
        <p className="notice">These roles describe the intended architecture, not verified security boundaries or deployed shared infrastructure. Wallet, GitHub and chat sessions are not shared automatically. Repository access and pull requests are not available through the local AI.</p>
      </section>
      <section>
        <h2>Send TON</h2>
        <p>Review the recipient and amount carefully. Your wallet must approve the request.</p>
        <form id="send-ton" onSubmit={send}>
          <label>Network
            <select value={network} onChange={(event) => setNetwork(event.target.value as Network)} disabled={busy}>
              <option value="testnet">Testnet</option>
              <option value="mainnet">Mainnet</option>
            </select>
          </label>
          <label>Recipient address
            <input id="send-recipient" value={recipient} onChange={(event) => setRecipient(event.target.value)} required disabled={busy} autoComplete="off" />
          </label>
          <label>Amount in TON
            <input id="send-amount" value={amount} onChange={(event) => setAmount(event.target.value)} required disabled={busy} inputMode="decimal" placeholder="0.1" />
          </label>
          <label>Optional transaction comment
            <input value={comment} onChange={(event) => setComment(event.target.value)} disabled={busy} maxLength={1000} />
          </label>
          {comment && <MessageCells text={comment} />}
          <button type="submit" disabled={!wallet || busy || disconnecting}>{busy ? 'Waiting for wallet…' : 'Review in wallet'}</button>
        </form>
        <p role="status" aria-live="polite">{status}</p>
      </section>
      {import.meta.env.VITE_ENABLE_EXPERIMENTAL_SWAPS === 'true' && <Suspense fallback={<section><p>Loading swap interface...</p></section>}><Swap /></Suspense>}
      <Launchpad key={`${wallet?.account.address ?? 'disconnected'}:${wallet?.account.chain ?? ''}`} />
      <MarketCharts />
      <CellCalculator />
      <Suspense fallback={<section><p>Loading AI interface...</p></section>}><LocalAI key={wallet?.account.address ?? 'disconnected'} walletAddress={address} onPrepareTransfer={(to, value) => {
        setRecipient(to);
        setAmount(value);
        document.getElementById('send-ton')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setStatus('Transfer details prefilled from chat. Review the recipient, amount and comment, then submit and confirm in your wallet.');
      }} /></Suspense>
      <section>
        <h2>Project status</h2>
        <p>The Jetton contracts are an unaudited starter. Launchpad deployment and minting are testnet-only. Staking, mining, and autonomous agent transactions are not implemented.</p>
      </section>
      <section>
        <h2>TON-Connect &amp; Acton resources</h2>
        <p>Install the TON Connect MCP skill in your development environment:</p>
        <pre><code>npx skills add ton-connect/kit/packages/mcp</code></pre>
        <p>Install the Acton CLI on Linux or macOS:</p>
        <pre><code>curl -LsSf https://github.com/ton-blockchain/acton/releases/latest/download/acton-installer.sh | sh</code></pre>
        <p>
          <a href="https://agents.ton.org/getting-started#create-wallet" target="_blank" rel="noreferrer">Create a TON wallet</a>
          {' · '}
          <a href="https://ton-blockchain.github.io/acton/" target="_blank" rel="noreferrer">Acton documentation</a>
          {' · '}
          <a href="https://github.com/ton-connect/kit/tree/main/packages/mcp" target="_blank" rel="noreferrer">TON Connect MCP</a>
        </p>
        <p className="notice">Review downloaded skills before use; they run with full agent permissions. The reference wallet address above is informational only.</p>
      </section>
    </main>
  );
}
