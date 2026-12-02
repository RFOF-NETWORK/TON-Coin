import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createLocalAI, MAX_PROMPT_LENGTH, type ChatMessage } from './local-ai';
import { MessageCells } from './MessageCells';
import { getTelegramInitData, requestTgramReply, type TgramReply } from './tgram-copilot';

type LocalAIEngine = Awaited<ReturnType<typeof createLocalAI>>;

export function LocalAI({ walletAddress }: { walletAddress: string }) {
  const engine = useRef<LocalAIEngine | null>(null);
  const mounted = useRef(true);
  const [phase, setPhase] = useState<'idle' | 'loading' | 'ready' | 'answering'>('idle');
  const [status, setStatus] = useState('');
  const [prompt, setPrompt] = useState('');
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [shareWallet, setShareWallet] = useState(false);
  const [useTgram, setUseTgram] = useState(false);
  const [remoteBusy, setRemoteBusy] = useState(false);
  const [remoteDetails, setRemoteDetails] = useState<TgramReply | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      engine.current?.close();
      engine.current = null;
    };
  }, []);

  async function load() {
    if (phase !== 'idle') return;
    setPhase('loading');
    setStatus('Loading model…');
    try {
      const loaded = await createLocalAI((text) => {
        if (mounted.current) setStatus(text);
      });
      if (!mounted.current) {
        loaded.close();
        return;
      }
      engine.current = loaded;
      setPhase('ready');
      setStatus('Model ready on this device.');
    } catch (error) {
      if (mounted.current) {
        setStatus(error instanceof Error ? error.message : 'Model could not be loaded.');
        setPhase('idle');
      }
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = prompt.trim();
    if (useTgram) {
      if (remoteBusy || !text) return;
      if (/^\/loeschen\s+ja$/i.test(text) && !window.confirm('Das löscht alle in TGRAM gespeicherten Nutzerdaten. Wirklich fortfahren?')) return;
      setRemoteBusy(true);
      setStatus('Sending to TGRAM. Remote AI requests may consume TGRAM credits.');
      setRemoteDetails(null);
      try {
        const reply = await requestTgramReply(text, getTelegramInitData());
        if (mounted.current) {
          const messages: ChatMessage[] = [{ role: 'user', content: text }, { role: 'assistant', content: reply.text }];
          setHistory((previous) => [...previous, ...messages].slice(-20));
          setRemoteDetails(reply);
          setPrompt('');
          setStatus('');
        }
      } catch (error) {
        if (mounted.current) setStatus(error instanceof Error ? error.message : 'TGRAM request failed.');
      } finally {
        if (mounted.current) setRemoteBusy(false);
      }
      return;
    }
    if (phase !== 'ready' || !engine.current || !text) return;
    setPhase('answering');
    setStatus('Generating response on this device…');
    try {
      const answer = await engine.current.reply(history, text, shareWallet && walletAddress ? walletAddress : undefined);
      if (mounted.current) {
        const messages: ChatMessage[] = [{ role: 'user', content: text }, { role: 'assistant', content: answer }];
        setHistory((previous) => [...previous, ...messages].slice(-20));
        setPrompt('');
        setStatus('');
      }
    } catch (error) {
      if (mounted.current) setStatus(error instanceof Error ? error.message : 'Could not generate a response.');
    } finally {
      if (mounted.current) setPhase('ready');
    }
  }

  return <section>
    <h2>TON-Coin local AI</h2>
    <p>A small third-party open model runs on your device, inspired by TGRAM Copilot. It is not a custom-trained TON-Coin model and cannot control your wallet or access live chain data.</p>
    <p>Loading local mode requires WebGPU, a compatible device and a large download from external model hosts. In local mode, prompts stay on this device. When TGRAM mode is enabled, submitted prompts go to TGRAM's API and AI requests may consume credits. Do not enter recovery phrases or private keys.</p>
    <p className="notice">Bot-paid transactions are not connected to this local chat. <a href="https://t.me/toncoing_bot" target="_blank" rel="noopener noreferrer">Open the TGRAM bot</a> separately; its availability and transaction status depend on TGRAM. Opening it does not send this chat or link its messages to a transaction.</p>
    <label>
      <span><input type="checkbox" checked={useTgram} disabled={remoteBusy} onChange={(event) => {
        setUseTgram(event.target.checked);
        setHistory([]);
        setRemoteDetails(null);
      }} /> Use TGRAM Copilot and bot commands</span>
    </label>
    <p className="notice">When enabled, each submitted message is sent to TGRAM over HTTPS. AI requests may use TGRAM credits. Personal commands require Telegram Mini App initData; they may be unavailable outside Telegram. The TGRAM Copilot API does not prove that a reply was paid by the Guardian bot. Chat history is cleared when switching modes.</p>
    {phase === 'idle' && <button type="button" onClick={load}>Load local model</button>}
    <label>
      <span><input type="checkbox" checked={shareWallet && !!walletAddress} disabled={!walletAddress || phase === 'answering'} onChange={(event) => {
        setShareWallet(event.target.checked);
        setHistory([]);
      }} /> Share my connected public wallet address with the local AI</span>
    </label>
    <p className="notice">Optional, off by default. The address stays on this device and is not proof of ownership. Changing this choice clears the chat; changing or disconnecting the wallet resets the AI session.</p>
    <p role="status" aria-live="polite">{status}</p>
    {history.length > 0 && <div aria-label="Chat history">
      {history.map((message, index) => <div key={index}>
        <p><strong>{message.role === 'user' ? 'You' : 'AI'}:</strong> {message.content}</p>
        <MessageCells text={message.content} />
      </div>)}
    </div>}
    <form onSubmit={send}>
      <label>Message
        <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} maxLength={MAX_PROMPT_LENGTH} disabled={useTgram ? remoteBusy : phase !== 'ready'} required />
      </label>
      <button type="submit" disabled={useTgram ? remoteBusy || !prompt.trim() : phase !== 'ready' || !prompt.trim()}>{remoteBusy ? 'Waiting for TGRAM…' : 'Send'}</button>
      <button type="button" onClick={() => { setHistory([]); setRemoteDetails(null); }} disabled={remoteBusy || (!useTgram && phase !== 'ready') || history.length === 0}>Clear chat</button>
    </form>
    {prompt.trim() && <MessageCells text={prompt.trim()} />}
    {remoteDetails && <div aria-label="TGRAM response details">
      {remoteDetails.links.map((link) => <p key={link.url}><a href={link.url} target="_blank" rel="noopener noreferrer">{link.text}</a></p>)}
      {remoteDetails.invoice && <p><a href={remoteDetails.invoice} target="_blank" rel="noopener noreferrer">Open Telegram invoice</a></p>}
      {remoteDetails.transactionLinks.length > 0 && <>
        <p className="notice">TGRAM returned the account's latest transaction links. They are not proof that this chat reply caused or paid for a transaction.</p>
        {remoteDetails.transactionLinks.map((link) => <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer">{link.label} </a>)}
      </>}
    </div>}
    <p className="notice">Chat remains in this page's memory until cleared or closed; no shared account, owner authentication, TON Cell storage, or persistent quota is provided. AI answers can be incorrect.</p>
  </section>;
}
