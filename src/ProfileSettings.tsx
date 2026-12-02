import { useState } from 'react';
import { getTelegramInitData } from './tgram-copilot';

type ProfileRecord = {
  ok: true;
  profile: Record<string, unknown>;
  updatedAt: string | null;
  storage: string;
  repository: string;
  path: string;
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

  function connectGitHub() {
    if (!githubInstallUrl) {
      setGithubStatus('GitHub Connect ist nicht konfiguriert. Betreiber muss die öffentliche GitHub-App-Kennung setzen.');
      return;
    }
    window.open(githubInstallUrl, '_blank', 'noopener,noreferrer');
    setGithubStatus('GitHub-App-Installationsauswahl geöffnet. Wähle dort ein Konto und die erlaubten Repositories. Eine Installation ist noch keine Anmeldung in TON-Coin und verbindet allein keine Profil-API.');
  }

  async function request(action: 'read' | 'save', profile?: Record<string, unknown>) {
    if (!endpoint) {
      setStatus('Der globale Profil-Endpunkt ist nicht konfiguriert oder keine gültige HTTPS-Adresse.');
      return;
    }
    const initData = getTelegramInitData();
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
        body: JSON.stringify({ action, initData, ...(profile ? { profile } : {}) }),
      });
      const result = await response.json() as Partial<ProfileRecord> & { error?: string };
      if (!response.ok || result.ok !== true || !result.profile || typeof result.profile !== 'object') {
        throw new Error(result.error || `HTTP ${response.status}`);
      }
      const next = result as ProfileRecord;
      setRecord(next);
      setProfileJson(JSON.stringify(next.profile, null, 2));
      setStatus(action === 'read' ? 'Profil aus dem globalen GitHub-JSON geladen.' : 'Profil im globalen GitHub-JSON gespeichert.');
    } catch (error) {
      setStatus(error instanceof Error ? `Globaler Profilzugriff fehlgeschlagen: ${error.message}` : 'Globaler Profilzugriff fehlgeschlagen.');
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
      <h3>GitHub-App verbinden</h3>
      <p>GitHub öffnet den offiziellen Installationsdialog zur Konto- und Repository-Auswahl. Prüfe vor dem Installieren Eigentümer und Berechtigungen der App.</p>
      <button type="button" onClick={connectGitHub}>GitHub Connect · Konto auswählen</button>
      {!githubInstallUrl && <p className="notice">GitHub App slug fehlt: der Auswahl-Dialog kann erst mit einer eingerichteten GitHub App geöffnet werden.</p>}
      <p role="status" aria-live="polite">{githubStatus}</p>
      {!endpoint && <p className="notice">Kein gültiger HTTPS-Profil-Endpunkt konfiguriert. Laden und Speichern sind deaktiviert; Profiländerungen werden nicht lokal abgelegt.</p>}
      {endpoint && <p>Globaler Speicher: {record ? `${record.repository}/${record.path}` : 'GitHub-JSON (nach dem Laden wird der konkrete Pfad angezeigt)'}</p>}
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
