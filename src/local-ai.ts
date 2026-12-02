import type { ChatCompletionMessageParam } from '@mlc-ai/web-llm';

export const MODEL = 'Qwen2.5-0.5B-Instruct-q4f32_1-MLC';
export const MAX_PROMPT_LENGTH = 1000;

export type ChatMessage = { role: 'user' | 'assistant'; content: string };

const SYSTEM = 'You are TON-Coin Assistant, inspired by TGRAM Copilot. Answer in the user’s language. You have no live blockchain data, wallet access, transaction execution, device inspection, or owner verification. Never ask for private keys or recovery phrases. Explain uncertainty and do not invent balances or transactions. For security topics, provide defensive guidance only; never claim this app can detect Pegasus, backdoors, or a compromised device. Nmap is not executed here; only discuss manual scans of systems the user owns or is authorized to assess, and prefer loopback examples. Explain AES authenticated-encryption key and nonce hygiene and its endpoint-compromise limitations.';

export function buildMessages(history: ChatMessage[], prompt: string, walletAddress?: string): ChatCompletionMessageParam[] {
  const text = prompt.trim();
  if (!text || text.length > MAX_PROMPT_LENGTH) throw new Error('Enter a message of at most 1000 characters.');
  return [
    { role: 'system', content: walletAddress ? `${SYSTEM}\nThe user explicitly shared this public connected wallet address for this conversation: ${walletAddress}. This address alone does not prove ownership.` : SYSTEM },
    ...history.slice(-6),
    { role: 'user', content: text },
  ];
}

export async function createLocalAI(onProgress: (text: string) => void) {
  if (!('gpu' in navigator)) throw new Error('WebGPU is not available in this browser or device.');
  if (!await navigator.gpu.requestAdapter()) throw new Error('No compatible WebGPU adapter is available on this device.');
  const { CreateWebWorkerMLCEngine } = await import('@mlc-ai/web-llm');
  const worker = new Worker(new URL('./ai-worker.ts', import.meta.url), { type: 'module' });
  try {
    const engine = await CreateWebWorkerMLCEngine(worker, MODEL, {
      initProgressCallback: (progress) => onProgress(progress.text),
    });
    return {
      async reply(history: ChatMessage[], prompt: string, walletAddress?: string) {
        const response = await engine.chat.completions.create({
          messages: buildMessages(history, prompt, walletAddress),
          max_tokens: 256,
        });
        const answer = response.choices[0]?.message.content?.trim();
        if (!answer) throw new Error('The model returned an empty response.');
        return answer;
      },
      close() {
        worker.terminate();
      },
    };
  } catch (error) {
    worker.terminate();
    throw error;
  }
}
