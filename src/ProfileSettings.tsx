import { useState } from 'react';
import { disconnectGitHub, finishGitHubConnection, getGitHubConnection, getGitHubRepos, getTgramSession, startGitHubConnection, type GitHubConnection, type GitHubDevice, type GitHubRepo } from './github-connect';

type ProfileRecord = {
  ok: true;
  profile: Record<string, unknown>;
  updatedAt: string | null;
  storage: string;
  repository: string;
  repositories?: string[];
  path: string;
  revision?: string;
};

function trustedEndpoint(value: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function getGitHubAppInstallUrl(slug: string): string | null {
  const normalized = slug.trim();
  if (!/^[a-z0-9-]{1,100}$/i.test(normalized)) return null;
  return `https://github.com/apps/${encodeURIComponent(normalized)}/installations/new`;
}

export function ProfileSettings({ apiUrl, githubAppSlug }: { apiUrl: string; githubAppSlug: string }) {
  const endpoint = trustedEndpoint(apiUrl);
  const githubInstallUrl = getGitHubAppInstallUrl(githubAppSlug);
  const [profileJson, setProfileJson] = useState('');
  const [record, setRecord] = useState<ProfileRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [githubStatus, setGithubStatus] = useState('');
  const [githubBusy, setGithubBusy] = useState(false);
  const [github, setGithub] = useState<GitHubConnection | null>(null);
  const [device, setDevice] = useState<GitHubDevice | null>(null);
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [selectedRepo, setSelectedRepo] = useState('');

  async function githubAction(action: 'status' | 'connect' | 'finish' | 'repos' | 'logout') {
    if (githubBusy) return;
    setGithubBusy(true);
    setGithubStatus('');
    try {
      if (action === 'status') {
        const result = await getGitHubConnection();
        setGithub(result);
        setRepos([]);
        setSelectedRepo('');
      }
      if (action === 'connect') {
        setDevice(await startGitHubConnection());
        setGithubStatus('Öffne GitHub, gib den Code ein und bestätige anschließend hier.');
      }
      if (action === 'finish') {
        const result = await finishGitHubConnection();
        setGithub(result);
        setRepos([]);
        setSelectedRepo('');
        if (result.connected) { setDevice(null); setGithubStatus('GitHub-Konto verbunden. Lade jetzt deine Repositories.'); }
      }
      if (action === 'repos') {
        const result = await getGitHubRepos();
        setRepos(result);
        setSelectedRepo('');
        setGithubStatus(result.length ? 'Repository für diese Ansicht auswählen.' : 'Keine Repositories in der TGRAM-Antwort.');
      }
      if (action === 'logout') {
        await disconnectGitHub();
        setGithub({ connected: false, login: null });
        setDevice(null);
        setRepos([]);
        setSelectedRepo('');
        setGithubStatus('TGRAM-GitHub-Verbindung getrennt.');
      }
    } catch (error) {
      setGithubStatus(error instanceof Error ? error.message : 'GitHub-Anfrage fehlgeschlagen.');
    } finally {
      setGithubBusy(false);
    }
  }

  async function request(action: 'read' | 'save', profile?: Record<string, unknown>) {
    if (!endpoint) {
      setStatus('Der globale Profil-Endpunkt ist nicht konfiguriert oder keine gültige HTTPS-Adresse.');
      return;
    }
    const initData = getTgramSession();
    if (!initData) {
      setStatus('Für den globalen Abruf ist eine verifizierbare Telegram-Mini-App-Sitzung erforderlich. Öffne TON-Coin innerhalb von TGRAM.');
      return;
    }
    setBusy(true);
    setStatus(action === 'read' ? 'Lade global gespeichertes Profil…' : 'Speichere Profil global…');
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action, initData,
          ...(profile ? { profile } : {}),
          ...(action === 'save' && record?.revision ? { revision: record.revision } : {}),
        }),
      });
      const result = await response.json() as Partial<ProfileRecord> & { error?: string };
      if (!response.ok || result.ok !== true || !result.profile || typeof result.profile !== 'object') {
        throw new Error(result.error || `HTTP ${response.status}`);
      }
      const next = result as ProfileRecord;
      setRecord(next);
      setProfileJson(JSON.stringify(next.profile, null, 2));
      const location = next.repositories ? `allen ${next.repositories.length} GitHub-Spiegeln` : 'dem globalen GitHub-JSON';
      setStatus(action === 'read' ? `Profil aus ${location} geladen.` : `Profil in ${location} gespeichert.`);
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (action === 'save' || code === 'profile_mirror_conflict') {
        setRecord(null);
      }
      const message = code === 'profile_mirror_conflict'
        ? 'Die Spiegel stimmen nicht überein. Speichern ist gesperrt; ein Betreiber muss den Konflikt prüfen.'
        : code === 'profile_mirror_write_incomplete'
          ? 'Die Speicherung ist möglicherweise nur teilweise erfolgt. Nicht erneut speichern; ein Betreiber muss alle Spiegel prüfen.'
          : code === 'global_profile_conflict'
            ? 'Das Profil wurde zwischenzeitlich geändert. Bitte erneut laden, bevor du speicherst.'
            : action === 'save'
              ? `Die Speicherung konnte nicht bestätigt werden und könnte teilweise erfolgt sein. Bitte Speicher vor erneutem Versuch prüfen. ${code}`
              : code;
      setStatus(message ? `Globaler Profilzugriff fehlgeschlagen: ${message}` : 'Globaler Profilzugriff fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }

  function save() {
    let profile: unknown;
    try {
      profile = JSON.parse(profileJson);
    } catch {
      setStatus('Ungültiges JSON: Bitte ein JSON-Objekt eingeben.');
      return;
    }
    if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
      setStatus('Das Profil muss ein JSON-Objekt sein.');
      return;
    }
    void request('save', profile as Record<string, unknown>);
  }

  return (
    <section>
      <h2>Globales Profil und Settings</h2>
      <p>Profil-JSON wird ausschließlich nach erfolgreicher Serverbestätigung als global gespeichert angezeigt. Es gibt keinen Browser-LocalStorage-Fallback. Anmeldung und Datenzugriff sind an die verifizierte Telegram-Identität gebunden.</p>
      <p className="notice">Speichere keine Passwörter, privaten Schlüssel, Seed-/Recovery-Phrasen, Tokens oder Zugangsdaten. Das Backend weist entsprechend benannte Felder zurück.</p>
      <h3>GitHub Connect</h3>
      <p>Der TGRAM-Geräte-Login verbindet dein GitHub-Konto nach Bestätigung bei GitHub. Der GitHub-Zugang bleibt auf TGRAMs Server, nicht in diesem Browser.</p>
      <div className="button-row">
        <button type="button" disabled={githubBusy} onClick={() => void githubAction('status')}>Kontostatus laden</button>
        <button type="button" disabled={githubBusy} onClick={() => void githubAction('connect')}>GitHub Connect</button>
        <button type="button" disabled={githubBusy || !github?.connected} onClick={() => void githubAction('repos')}>Repositories laden</button>
        <button type="button" disabled={githubBusy || !github?.connected} onClick={() => void githubAction('logout')}>GitHub trennen</button>
      </div>
      {github && <p>{github.connected ? `Verbunden: ${github.login ?? 'GitHub-Konto'}` : 'Kein GitHub-Konto verbunden.'}</p>}
      {device && <div>
        <p>Code: <strong>{device.code}</strong></p>
        <a href={device.url} target="_blank" rel="noopener noreferrer">GitHub-Geräteanmeldung öffnen</a>{' '}
        <button type="button" disabled={githubBusy} onClick={() => void githubAction('finish')}>Bei GitHub bestätigt</button>
      </div>}
      {repos.length > 0 && <label>Repository für diese Ansicht
        <select value={selectedRepo} onChange={(event) => setSelectedRepo(event.target.value)}>
          <option value="">Repository auswählen</option>
          {repos.map((repo) => <option key={repo.name} value={repo.name}>{repo.name} · {repo.private ? 'privat' : 'öffentlich'}</option>)}
        </select>
      </label>}
      {selectedRepo && <p><a href={repos.find((repo) => repo.name === selectedRepo)?.url} target="_blank" rel="noopener noreferrer">{selectedRepo} auf GitHub öffnen</a></p>}
      <p className="notice">Die Repo-Auswahl gilt nur für diese Ansicht und ist keine Änderung des globalen Profilspeichers. TGRAM liefert derzeit höchstens 50 Repositories.</p>
      {githubInstallUrl && <p><a href={githubInstallUrl} target="_blank" rel="noopener noreferrer">Optional: GitHub-App installieren und Berechtigungen auswählen</a></p>}
      <p role="status" aria-live="polite">{githubStatus}</p>
      {!endpoint && <p className="notice">Kein gültiger HTTPS-Profil-Endpunkt konfiguriert. Laden und Speichern sind deaktiviert; Profiländerungen werden nicht lokal abgelegt.</p>}
      {endpoint && <p>Globaler Speicher: {record ? `${(record.repositories ?? [record.repository]).join(', ')} / ${record.path}` : 'GitHub-JSON (nach dem Laden werden die konkreten Ziele angezeigt)'}</p>}
      {record?.updatedAt && <p>Global aktualisiert: <time dateTime={record.updatedAt}>{record.updatedAt}</time></p>}
      {!record && <p className="notice">Lade zuerst das globale Profil. Nicht geladene lokale Eingaben können nicht gespeichert werden.</p>}
      <label>Profil-JSON
        <textarea
          aria-label="Profil-JSON"
          value={profileJson}
          onChange={(event) => setProfileJson(event.target.value)}
          rows={12}
          spellCheck={false}
          disabled={!record || busy}
          placeholder="Nach dem globalen Laden erscheint hier das Profil-JSON."
        />
      </label>
      <div className="button-row">
        <button type="button" onClick={() => void request('read')} disabled={busy || !endpoint}>Global laden</button>
        <button type="button" onClick={save} disabled={busy || !record}>Global speichern</button>
      </div>
      <p role="status" aria-live="polite">{status}</p>
    </section>
  );
}
