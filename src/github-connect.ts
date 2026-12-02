import { getTelegramInitData } from './tgram-copilot';

const SETTINGS_URL = 'https://tgram-tau.vercel.app/api/settings';
const REPO_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export type GitHubRepo = { name: string; private: boolean; branch: string; url: string };
export type GitHubConnection = { connected: boolean; login: string | null };
export type GitHubDevice = { code: string; url: string };

export function getTgramSession(): string {
  const own = getTelegramInitData();
  if (own) return own;
  try {
    if (window.parent === window || window.parent.location.origin !== window.location.origin ||
        window.parent.location.pathname !== '/TGRAM/app/index.html') return '';
    const parent = window.parent as Window & { Telegram?: { WebApp?: { initData?: string } } };
    return parent.Telegram?.WebApp?.initData ?? '';
  } catch {
    return '';
  }
}

async function settings(action: string, extra: Record<string, string> = {}): Promise<Record<string, unknown>> {
  const initData = getTgramSession();
  if (!initData) throw new Error('Telegram-Anmeldung fehlt. Öffne TON-Coin in der TGRAM Mini App in Telegram.');
  const response = await fetch(SETTINGS_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ initData, action, ...extra }),
  });
  let data: unknown;
  try { data = await response.json(); } catch { throw new Error(`TGRAM antwortete nicht mit JSON (HTTP ${response.status}).`); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Ungültige TGRAM-Antwort.');
  const result = data as Record<string, unknown>;
  if (!response.ok || result.ok === false) {
    const detail = typeof result.msg === 'string' ? result.msg : typeof result.error === 'string' ? result.error : `HTTP ${response.status}`;
    throw new Error(`GitHub-Verbindung: ${detail}`);
  }
  if (result.ok !== true) throw new Error('Ungültige TGRAM-Antwort.');
  return result;
}

function connection(value: unknown): GitHubConnection {
  if (!value || typeof value !== 'object') throw new Error('GitHub-Kontostatus fehlt.');
  const item = value as Record<string, unknown>;
  if (typeof item.connected !== 'boolean' || (item.login !== null && typeof item.login !== 'string')) {
    throw new Error('Ungültiger GitHub-Kontostatus.');
  }
  return { connected: item.connected, login: item.login };
}

export async function getGitHubConnection(): Promise<GitHubConnection> {
  return connection((await settings('overview')).github);
}

export async function startGitHubConnection(): Promise<GitHubDevice> {
  const result = await settings('github_connect');
  if (typeof result.code !== 'string' || !/^[A-Z0-9-]{4,16}$/.test(result.code) ||
      typeof result.url !== 'string' || result.url !== 'https://github.com/login/device') {
    throw new Error('Ungültige GitHub-Geräteanmeldung.');
  }
  return { code: result.code, url: result.url };
}

export async function finishGitHubConnection(): Promise<GitHubConnection> {
  return connection((await settings('github_finish')).github);
}

export async function disconnectGitHub(): Promise<void> {
  await settings('github_logout');
}

export async function getGitHubRepos(): Promise<GitHubRepo[]> {
  const result = await settings('github_repos', { scope: 'local' });
  if (result.connected !== true || !Array.isArray(result.repos)) throw new Error('GitHub ist nicht verbunden oder die Repository-Liste ist ungültig.');
  return result.repos.map((value: unknown) => {
    if (!value || typeof value !== 'object') throw new Error('Ungültiges Repository in TGRAM-Antwort.');
    const item = value as Record<string, unknown>;
    if (typeof item.name !== 'string' || !REPO_NAME.test(item.name) ||
        typeof item.private !== 'boolean' || typeof item.branch !== 'string' || typeof item.url !== 'string' ||
        item.url !== `https://github.com/${item.name}`) throw new Error('Ungültiges Repository in TGRAM-Antwort.');
    return { name: item.name, private: item.private, branch: item.branch, url: item.url };
  });
}
