import { describe, expect, it, vi } from 'vitest';
import { buildMessages, createLocalAI, MAX_PROMPT_LENGTH, type ChatMessage } from './local-ai';

const mockEngine = vi.hoisted(() => ({
  create: vi.fn(),
  generate: vi.fn(),
  terminate: vi.fn(),
}));

vi.mock('@mlc-ai/web-llm', () => ({
  CreateWebWorkerMLCEngine: mockEngine.create,
}));

describe('local AI', () => {
  it('sets defensive limits for device security, Nmap, and encryption advice', () => {
    const [system] = buildMessages([], 'How do I protect my device?');
    expect(system.content).toContain('never claim this app can detect Pegasus');
    expect(system.content).toContain('Nmap is not executed here');
    expect(system.content).toContain('AES authenticated-encryption key and nonce hygiene');
  });

  it('limits conversation context and preserves the user message', () => {
    const history: ChatMessage[] = Array.from({ length: 10 }, (_, index) => ({
      role: index % 2 ? 'assistant' : 'user',
      content: `message ${index}`,
    }));
    const messages = buildMessages(history, '  question  ');
    expect(messages).toHaveLength(8);
    expect(messages[0]).toMatchObject({ role: 'system' });
    expect(messages[1]).toEqual(history[4]);
    expect(messages.at(-1)).toEqual({ role: 'user', content: 'question' });
  });

  it('rejects empty or oversized messages', () => {
    expect(() => buildMessages([], '  ')).toThrow();
    expect(() => buildMessages([], 'x'.repeat(MAX_PROMPT_LENGTH + 1))).toThrow();
  });

  it('only includes a wallet address when explicitly supplied', () => {
    expect(JSON.stringify(buildMessages([], 'Hello'))).not.toContain('wallet-123');
    expect(JSON.stringify(buildMessages([], 'Hello', 'wallet-123'))).toContain('wallet-123');
  });

  it('reports unsupported WebGPU before loading the model', async () => {
    vi.stubGlobal('navigator', {});
    try {
      await expect(createLocalAI(() => {})).rejects.toThrow('WebGPU');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reports a missing GPU adapter before downloading the model', async () => {
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => null } });
    try {
      await expect(createLocalAI(() => {})).rejects.toThrow('No compatible WebGPU adapter');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('runs messages through the local worker and releases it', async () => {
    mockEngine.create.mockResolvedValue({
      chat: { completions: { create: mockEngine.generate } },
    });
    mockEngine.generate.mockResolvedValue({ choices: [{ message: { content: ' Local answer ' } }] });
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({}) } });
    vi.stubGlobal('Worker', class { terminate = mockEngine.terminate; });
    try {
      const ai = await createLocalAI(() => {});
      await expect(ai.reply([], 'Hello')).resolves.toBe('Local answer');
      expect(mockEngine.generate).toHaveBeenCalledWith(expect.objectContaining({
        messages: expect.arrayContaining([expect.objectContaining({ role: 'user', content: 'Hello' })]),
        max_tokens: 256,
      }));
      ai.close();
      expect(mockEngine.terminate).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      vi.clearAllMocks();
    }
  });

  it('releases the worker and exposes model loading failures', async () => {
    mockEngine.create.mockRejectedValue(new Error('Model download failed'));
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({}) } });
    vi.stubGlobal('Worker', class { terminate = mockEngine.terminate; });
    try {
      await expect(createLocalAI(() => {})).rejects.toThrow('Model download failed');
      expect(mockEngine.terminate).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      vi.clearAllMocks();
    }
  });
});
