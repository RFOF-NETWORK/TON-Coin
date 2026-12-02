import { afterEach, describe, expect, it, vi } from 'vitest';
import { helpText, requestTgramReply, TGRAM_COPILOT_URL } from './tgram-copilot';

describe('TGRAM Copilot bridge', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('handles /help locally without sending a request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const reply = await requestTgramReply('/help', '');
    expect(reply.text).toBe(helpText());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends allowed bot command input with Telegram initData when available', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      ok: true, text: 'Credits: 4', links: [], tx: null,
    }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(requestTgramReply('/credits', 'signed-init-data')).resolves.toMatchObject({ text: 'Credits: 4' });
    expect(fetchMock).toHaveBeenCalledWith(TGRAM_COPILOT_URL, expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ initData: 'signed-init-data', kind: 'bot', command: 'credits', arg: '' }),
    }));
  });

  it('sends normal prompts to the remote AI explicitly as AI requests', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, answer: 'Remote response' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(requestTgramReply('Hello', '')).resolves.toMatchObject({ text: 'Remote response' });
    expect(fetchMock).toHaveBeenCalledWith(TGRAM_COPILOT_URL, expect.objectContaining({
      body: JSON.stringify({ kind: 'ai', prompt: 'Hello' }),
    }));
  });

  it('filters untrusted links and labels tx links as server-provided', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      ok: true,
      text: 'Buy',
      links: [{ text: 'safe', url: 'https://tonviewer.com/abc' }, { text: 'bad', url: 'javascript:alert(1)' }],
      tx: { links: { tonviewer: 'https://tonviewer.com/def', tonscan: 'https://evil.example/tx' } },
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(requestTgramReply('/buy', '')).resolves.toEqual({
      text: 'Buy',
      links: [{ text: 'safe', url: 'https://tonviewer.com/abc' }],
      invoice: undefined,
      transactionLinks: [{ label: 'Tonviewer', url: 'https://tonviewer.com/def' }],
    });
  });

  it('surfaces errors and never accepts oversized input', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"error":"insufficient_credits"}', { status: 402 })));
    await expect(requestTgramReply('Hello', '')).resolves.toMatchObject({ text: 'TGRAM request failed: insufficient credits' });
    await expect(requestTgramReply('x'.repeat(1001), '')).rejects.toThrow('at most 1000');
  });
});
