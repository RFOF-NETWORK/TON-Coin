import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { disconnectGitHub, finishGitHubConnection, getGitHubConnection, getGitHubRepos, getTgramSession, startGitHubConnection } from './github-connect';

describe('TGRAM GitHub device connection', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('window', { Telegram: { WebApp: { initData: 'signed-data' } } });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('starts GitHub device login with Telegram authentication', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, code: 'ABCD-1234', url: 'https://github.com/login/device' })));
    await expect(startGitHubConnection()).resolves.toEqual({ code: 'ABCD-1234', url: 'https://github.com/login/device' });
    expect(fetchMock).toHaveBeenCalledWith('https://tgram-tau.vercel.app/api/settings', expect.objectContaining({
      body: JSON.stringify({ initData: 'signed-data', action: 'github_connect' }),
    }));
  });

  it('never sends authentication data to a returned login URL', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, code: 'ABCD-1234', url: 'https://evil.example/login/device' })));
    await expect(startGitHubConnection()).rejects.toThrow('Ungültige GitHub-Geräteanmeldung');
  });

  it('reports pending authorization instead of treating it as success', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: false, msg: 'Noch nicht bestätigt.' })));
    await expect(finishGitHubConnection()).rejects.toThrow('Noch nicht bestätigt.');
  });

  it('loads the verified account and authorized repository list', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, github: { connected: true, login: 'alice' } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, connected: true, repos: [{ name: 'alice/repo', private: true, branch: 'main', url: 'https://github.com/alice/repo' }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true })));
    await expect(getGitHubConnection()).resolves.toEqual({ connected: true, login: 'alice' });
    await expect(getGitHubRepos()).resolves.toEqual([{ name: 'alice/repo', private: true, branch: 'main', url: 'https://github.com/alice/repo' }]);
    await expect(disconnectGitHub()).resolves.toBeUndefined();
  });

  it('rejects spoofed repository links and missing Telegram identity', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, connected: true, repos: [{ name: 'alice/repo', private: true, branch: 'main', url: 'https://evil.example/' }] })));
    await expect(getGitHubRepos()).rejects.toThrow('Ungültiges Repository');
    vi.stubGlobal('window', { parent: undefined });
    await expect(getGitHubConnection()).rejects.toThrow('Telegram-Anmeldung fehlt');
  });

  it('only reads Telegram data from the expected same-origin TGRAM parent', () => {
    const parent = {
      location: { origin: 'https://rfof-network.github.io', pathname: '/TGRAM/app/index.html' },
      Telegram: { WebApp: { initData: 'parent-signed-data' } },
    };
    vi.stubGlobal('window', { location: { origin: 'https://rfof-network.github.io' }, parent });
    expect(getTgramSession()).toBe('parent-signed-data');
    parent.location.pathname = '/other/index.html';
    expect(getTgramSession()).toBe('');
    parent.location.pathname = '/TGRAM/app/index.html';
    parent.location.origin = 'https://other.example';
    expect(getTgramSession()).toBe('');
  });
});
