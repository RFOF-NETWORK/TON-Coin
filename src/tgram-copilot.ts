export const TGRAM_COPILOT_URL = 'https://tgram-tau.vercel.app/api/copilot';

export type TgramReply = {
  text: string;
  links: { text: string; url: string }[];
  invoice?: string;
  transactionLinks: { label: string; url: string }[];
};

export const TGRAM_BOT_COMMANDS = [
  'price', 'kosten', 'buy', 'credits', 'meinedaten', 'speichern', 'laden',
  'loeschen', 'admin', 'settings', 'stars', 'axf',
];

type TgramResponse = {
  ok?: boolean;
  answer?: unknown;
  text?: unknown;
  error?: unknown;
  links?: unknown;
  invoice?: unknown;
  pay?: unknown;
  tx?: unknown;
};

export function getTelegramInitData(): string {
  const telegram = (window as Window & {
    Telegram?: { WebApp?: { initData?: string } };
  }).Telegram;
  return telegram?.WebApp?.initData ?? '';
}

function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return null;
    if (!['t.me', 'tonviewer.com', 'testnet.tonviewer.com', 'tonscan.org', 'testnet.tonscan.org'].includes(url.hostname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function safeLinks(value: unknown): TgramReply['links'] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const item = entry as { text?: unknown; url?: unknown };
    const url = safeHttpsUrl(item.url);
    if (!url || typeof item.text !== 'string') return [];
    return [{ text: item.text.slice(0, 100), url }];
  });
}

export function helpText(): string {
  return [
    `TGRAM-Befehle: ${TGRAM_BOT_COMMANDS.map((name) => `/${name}`).join(', ')}.`,
    'TON-Coin Chat: /balance, /send TON <Adresse> <Betrag>, /receive, /swap, /verlauf, /mining, /launch, /github, /repos, /repo owner/name, /file <Pfad> [Frage], /cmd list|add|remove, /security [aes|nmap], /ask <Frage>, /clear, /app.',
    'Persönliche und Admin-Befehle benötigen eine von Telegram verifizierte Mini-App-Sitzung. /loeschen ja löscht TGRAM-Nutzerdaten.',
    'Nicht implementierte Ansichten werden als nicht verfügbar angezeigt. Transaktionen werden niemals allein durch einen Chat-Befehl gesendet.',
  ].join('\n');
}

export async function requestTgramReply(input: string, initData: string): Promise<TgramReply> {
  const text = input.trim();
  if (!text) throw new Error('Enter a message.');
  if (text.length > 1000) throw new Error('Enter a message of at most 1000 characters.');

  if (/^\/help(?:@\w+)?$/i.test(text)) {
    return { text: helpText(), links: [], transactionLinks: [] };
  }

  const command = text.match(/^\/([a-z][a-z0-9_]*)(?:@\w+)?(?:\s+([\s\S]*))?$/i);
  const body: Record<string, string> = initData ? { initData } : {};
  if (command) {
    body.kind = 'bot';
    body.command = command[1].toLowerCase();
    body.arg = command[2] ?? '';
  } else {
    body.kind = 'ai';
    body.prompt = text;
  }

  const response = await fetch(TGRAM_COPILOT_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  let payload: TgramResponse;
  try {
    payload = await response.json() as TgramResponse;
  } catch {
    throw new Error(`TGRAM returned an unreadable response (HTTP ${response.status}).`);
  }
  if (!response.ok || payload.ok === false) {
    const detail = typeof payload.error === 'string' ? payload.error.replaceAll('_', ' ') : `HTTP ${response.status}`;
    const payLink = safeHttpsUrl(payload.pay);
    return {
      text: `TGRAM request failed: ${detail}`,
      links: payLink ? [{ text: 'TGRAM payment information', url: payLink }] : [],
      transactionLinks: [],
    };
  }

  const invoice = safeHttpsUrl(payload.invoice) ?? undefined;
  const tx = payload.tx && typeof payload.tx === 'object' ? payload.tx as { links?: unknown } : null;
  const rawTxLinks = tx?.links && typeof tx.links === 'object'
    ? tx.links as Record<string, unknown>
    : {};
  const transactionLinks = [
    { key: 'tonviewer', label: 'Tonviewer' },
    { key: 'tonscan', label: 'Tonscan' },
  ].flatMap(({ key, label }) => {
    const url = safeHttpsUrl(rawTxLinks[key]);
    return url ? [{ label, url }] : [];
  });
  return {
    text: typeof payload.answer === 'string' ? payload.answer : typeof payload.text === 'string' ? payload.text : 'TGRAM returned no message.',
    links: safeLinks(payload.links),
    invoice,
    transactionLinks,
  };
}
