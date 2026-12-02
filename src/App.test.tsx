import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

const walletState = vi.hoisted(() => ({ connected: false }));

vi.mock('@tonconnect/ui-react', () => ({
  TonConnectButton: () => null,
  useTonAddress: () => walletState.connected ? 'connected-address' : '',
  useTonWallet: () => walletState.connected ? { account: { address: 'connected-address', chain: '-3' } } : null,
  useTonConnectUI: () => [{ disconnect: vi.fn(), sendTransaction: vi.fn() }],
}));

describe('wallet controls', () => {
  beforeEach(() => {
    walletState.connected = false;
  });

  it('disables disconnect and transfer without a wallet', () => {
    const html = renderToStaticMarkup(<App />);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Disconnect wallet<\/button>/);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Review in wallet<\/button>/);
    expect(html).toContain('does not verify an owner');
    expect(html).toContain('https://rfof-network.github.io/TGRAM/app/index.html');
    expect(html).toContain('https://rfof-network.github.io/rfof-network.github.ton/');
    expect(html).toContain('TON-Coin Blockchain Cloud');
    expect(html).toContain('sessions are not shared automatically');
    expect(html).toContain('GitHub Connect · Konto auswählen');
    expect(html).toContain('GitHub App slug fehlt');
    expect(html).toContain('actual contract transactions pay network fees in the native currency');
    expect(html).toContain('None guarantees demand, rewards, or a rising price');
    expect(html).toContain('does not automatically create liquidity, stake, or spend funds');
  });

  it('enables disconnect when a wallet is connected', () => {
    walletState.connected = true;
    const html = renderToStaticMarkup(<App />);
    expect(html).toContain('Connected: connected-address');
    expect(html).toMatch(/<button type="button">Disconnect wallet<\/button>/);
  });
});
