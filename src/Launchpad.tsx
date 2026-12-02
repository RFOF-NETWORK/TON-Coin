import { useRef, useState, type FormEvent } from 'react';
import { Address } from '@ton/core';
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { exportLaunchDraft, importLaunchDraft, prepareLaunch, type LaunchDraft } from './launchpad';
import { inspectMinter, prepareDeployment, prepareMint, testnetClient } from './jetton-launch';

const initial: LaunchDraft = { name: '', symbol: '', decimals: '9', supply: '', description: '', image: '' };

export function Launchpad() {
  const [draft, setDraft] = useState(initial);
  const [result, setResult] = useState<ReturnType<typeof prepareLaunch> | null>(null);
  const [error, setError] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [deployment, setDeployment] = useState<Awaited<ReturnType<typeof prepareDeployment>> | null>(null);
  const [recipient, setRecipient] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [exchange, setExchange] = useState('');
  const pending = useRef(false);
  const wallet = useTonWallet();
  const [tonConnectUI] = useTonConnectUI();
  const update = (key: keyof LaunchDraft, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setResult(null);
    setDeployment(null);
    setError('');
    setStatus('');
  };
  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      setResult(prepareLaunch(draft));
      setError('');
    } catch (reason) {
      setResult(null);
      setError(reason instanceof Error ? reason.message : 'Could not prepare metadata.');
    }
  }
    function currentTestnetWallet() {
      const account = tonConnectUI.account;
      if (!account || account.chain !== '-3') throw new Error('Connect a testnet wallet first.');
      return account.address;
    }
    async function reviewDeployment() {
      if (!result || pending.current) return;
      pending.current = true;
      setBusy(true);
      setError('');
      setStatus('');
      try {
        const admin = currentTestnetWallet();
        testnetClient(endpoint);
        const next = await prepareDeployment(result.metadata, admin);
        if (currentTestnetWallet() !== admin) throw new Error('Wallet changed; prepare again.');
        const state = await testnetClient(endpoint).getContractState(Address.parse(next.address));
        if (state.state === 'frozen') throw new Error('The minter address is frozen.');
        if (state.state === 'active') {
          const data = await inspectMinter(endpoint, next.address);
          if (!data.adminAddress?.equals(Address.parse(admin))) throw new Error('Connected wallet is not the current minter admin.');
        }
        if (currentTestnetWallet() !== admin) throw new Error('Wallet changed; prepare again.');
        setDeployment(next);
        setRecipient(admin);
      } catch (reason) {
        setDeployment(null);
        setError(reason instanceof Error ? reason.message : 'Could not prepare deployment.');
      } finally { pending.current = false; setBusy(false); }
    }
    async function deploy() {
      if (!deployment || pending.current) return;
      pending.current = true;
      setBusy(true);
      setError('');
      setStatus('');
      try {
        const admin = currentTestnetWallet();
        if (!Address.parse(admin).equals(Address.parse(deployment.admin))) throw new Error('Wallet changed; prepare again.');
        const state = await testnetClient(endpoint).getContractState(Address.parse(deployment.address));
        if (state.state !== 'uninitialized') throw new Error(`Address is ${state.state}; deployment stopped.`);
        if (currentTestnetWallet() !== admin) throw new Error('Wallet changed; prepare again.');
        const { admin: _admin, ...message } = deployment;
        await tonConnectUI.sendTransaction({
          validUntil: Math.floor(Date.now() / 1000) + 300,
          network: '-3', from: admin, messages: [message],
        });
        setStatus('Wallet submitted deployment. This is not confirmation; check the minter status below.');
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Deployment request failed.');
      } finally { pending.current = false; setBusy(false); }
    }
    async function checkMinter() {
      if (!deployment || pending.current) return;
      pending.current = true;
      setBusy(true);
      setError('');
      try {
        const admin = currentTestnetWallet();
        const data = await inspectMinter(endpoint, deployment.address);
        if (currentTestnetWallet() !== admin) throw new Error('Wallet changed; check again.');
        if (!data.adminAddress?.equals(Address.parse(admin))) throw new Error('Connected wallet is not the current minter admin.');
        setStatus(`Configured endpoint reports active starter code, admin ${admin}, supply ${data.totalSupply} base units. This is not proof of a particular transaction.`);
      } catch (reason) {
        setStatus('');
        setError(reason instanceof Error ? reason.message : 'Could not check minter.');
      } finally { pending.current = false; setBusy(false); }
    }
    async function mint() {
      if (!deployment || !result || pending.current) return;
      pending.current = true;
      setBusy(true);
      setError('');
      setStatus('');
      try {
        const admin = currentTestnetWallet();
        const message = prepareMint(deployment.address, recipient, result.baseUnits);
        const data = await inspectMinter(endpoint, deployment.address);
        if (!data.adminAddress?.equals(Address.parse(admin))) throw new Error('Connected wallet is not the current minter admin.');
        if (currentTestnetWallet() !== admin) throw new Error('Wallet changed; review again.');
        await tonConnectUI.sendTransaction({
          validUntil: Math.floor(Date.now() / 1000) + 300,
          network: '-3', from: admin, messages: [message],
        });
        setStatus('Wallet submitted mint. This is not confirmation; inspect the full transaction trace and recipient balance.');
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Mint request failed.');
      } finally { pending.current = false; setBusy(false); }
    }
  function download() {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(result.metadata, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${result.metadata.symbol.toLowerCase()}-metadata.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function importDraft() {
    try {
      const imported = importLaunchDraft(exchange);
      setDraft(imported);
      setResult(prepareLaunch(imported));
      setDeployment(null);
      setStatus('');
      setError('');
    } catch (reason) {
      setResult(null);
      setDeployment(null);
      setStatus('');
      setError(reason instanceof Error ? reason.message : 'Could not import draft.');
    }
  }

  return <section id="launchpad">
    <h2>Jetton launchpad</h2>
    <p>Prepare metadata locally and optionally deploy the unaudited starter on testnet. Deployment and minting require separate wallet approvals. No pool or registration is created.</p>
    <h3>Building on TON</h3>
    <p>A Jetton is a token implemented by smart contracts on TON; it is separate from the network's native currency, Gram (also called Toncoin or TON). The network lets your Jetton operate, and actual contract transactions pay network fees in the native currency.</p>
    <p>Supporting the network can mean creating useful applications, using contracts, voluntarily providing liquidity to a real Jetton/TON pool, or participating in staking. Liquidity provision and staking involve risks, including losses and contract failures. None guarantees demand, rewards, or a rising price.</p>
    <p>Review every transaction and approve it in your own wallet. This launchpad does not automatically create liquidity, stake, or spend funds to support the network.</p>
    <form onSubmit={prepare}>
      <label>Token name<input value={draft.name} onChange={(e) => update('name', e.target.value)} maxLength={40} required disabled={busy} /></label>
      <label>Symbol<input value={draft.symbol} onChange={(e) => update('symbol', e.target.value)} maxLength={8} required disabled={busy} /></label>
      <label>Decimals<input value={draft.decimals} onChange={(e) => update('decimals', e.target.value)} inputMode="numeric" required disabled={busy} /></label>
      <label>Planned supply in whole tokens<input value={draft.supply} onChange={(e) => update('supply', e.target.value)} inputMode="numeric" required disabled={busy} /></label>
      <label>Description<textarea value={draft.description} onChange={(e) => update('description', e.target.value)} maxLength={300} disabled={busy} /></label>
      <label>Public HTTPS image URL (optional)<input value={draft.image} onChange={(e) => update('image', e.target.value)} type="url" disabled={busy} /></label>
      <button type="submit" disabled={busy}>Prepare draft</button>
    </form>
    {error && <p role="alert">{error}</p>}
    <label>Local draft exchange JSON<textarea value={exchange} onChange={(e) => setExchange(e.target.value)} maxLength={8192} disabled={busy} /></label>
    <button type="button" disabled={!result || busy} onClick={() => setExchange(exportLaunchDraft(draft))}>Show draft exchange JSON</button>
    <button type="button" disabled={!exchange || busy} onClick={importDraft}>Import draft JSON</button>
    <p>Copy and paste manually; no data is sent to TGRAM. This accepts TON-Coin drafts and TGRAM TLPFG metadata JSON; game URL and mini-app fields are not imported. This is not a synchronization. Do not include private keys.</p>
    {result && <div>
      <p>Planned supply: {result.supply} {result.metadata.symbol} ({result.baseUnits} base units). The supply is not included in the metadata or minted automatically.</p>
      <button type="button" onClick={download}>Download metadata JSON</button>
      <label>Self-hosted testnet TON JSON-RPC endpoint<input value={endpoint} onChange={(e) => { setEndpoint(e.target.value); setDeployment(null); setStatus(''); }} disabled={busy} placeholder="http://localhost:8080/jsonRPC" /></label>
      <p>The endpoint is trusted to be testnet and may see your addresses. It must support the TON JSON-RPC v2 API and browser CORS. No endpoint is provided automatically.</p>
      <button type="button" disabled={busy || !wallet || wallet.account.chain !== '-3'} onClick={reviewDeployment}>Prepare testnet deployment</button>
      {deployment && <div>
        <p>Testnet minter: {deployment.address}. Initial admin: {deployment.admin}. Initial supply: 0. Attached amount: 0.05 TON; wallet/network fees are additional. Admin can mint, change metadata and upgrade code.</p>
        <button type="button" disabled={busy} onClick={deploy}>Review deployment in wallet</button>
        <button type="button" disabled={busy} onClick={checkMinter}>Check minter status</button>
        <label>Mint recipient<input value={recipient} onChange={(e) => setRecipient(e.target.value)} disabled={busy} /></label>
        <p>Separate mint: {result.baseUnits} base units, attached 0.095 TON; wallet/network fees are additional. Every approval can mint this amount again. Verify the recipient before approving.</p>
        <button type="button" disabled={busy} onClick={mint}>Review mint in wallet</button>
      </div>}
      <p role="status" aria-live="polite">{status}</p>
    </div>}
    <p>See the <a href="https://github.com/RFOF-NETWORK/TON-Coin#acton-workspace" target="_blank" rel="noopener noreferrer">Acton workspace instructions</a>. Verify the contract, admin, supply and costs before approving any transaction. The starter contracts are unaudited.</p>
    <p><a href="https://rfof-network.github.io/TGRAM/app/index.html" target="_blank" rel="noopener noreferrer">Open TGRAM Launchpad</a> for its separate workflow. Drafts and registrations are not synchronized.</p>
  </section>;
}
