import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchRepoContext, fetchRepoFile, parseSlashCommand, readCustomCommands, saveCustomCommands } from './chat-commands';

const values = new Map<string, string>();
const storage = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => { values.set(key, value); },
  clear: () => values.clear(),
};

describe('chat command helpers', () => {
  beforeEach(() => {
    values.clear();
    vi.stubGlobal('window', { localStorage: storage });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    storage.clear();
  });

  it('parses bot-style commands and optional arguments', () => {
    expect(parseSlashCommand('/KOSTEN@toncoing_bot hello world')).toEqual({ name: 'kosten', args: 'hello world' });
    expect(parseSlashCommand('ordinary chat')).toBeNull();
  });

  it('loads public repository metadata and file list without writes', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ default_branch: 'main', description: 'Example' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ tree: [{ type: 'blob', path: 'README.md' }] })));
    vi.stubGlobal('fetch', fetchMock);
    const context = await fetchRepoContext('owner/repo');
    expect(context).toEqual({ owner: 'owner', name: 'repo', branch: 'main', description: 'Example', files: ['README.md'] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.every(([, options]) => options === undefined)).toBe(true);
  });

  it('rejects invalid repository paths and files outside the fetched tree', async () => {
    await expect(fetchRepoContext('not-a-repository')).rejects.toThrow('owner/name');
    await expect(fetchRepoFile({ owner: 'o', name: 'r', branch: 'main', description: '', files: [] }, '../secret')).rejects.toThrow('relative');
    await expect(fetchRepoFile({ owner: 'o', name: 'r', branch: 'main', description: '', files: [] }, 'secret')).rejects.toThrow('not listed');
  });

  it('reads and stores bounded local custom commands', () => {
    saveCustomCommands({ greet: 'Say hello' });
    expect(readCustomCommands()).toEqual({ greet: 'Say hello' });
  });
});
