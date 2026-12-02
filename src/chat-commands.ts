export type RepoContext = {
  owner: string;
  name: string;
  branch: string;
  description: string;
  files: string[];
};

const REPO_API = 'https://api.github.com/repos';

export async function fetchRepoContext(input: string): Promise<RepoContext> {
  const repo = input.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Use /repo owner/name.');
  const [owner, name] = repo.split('/');
  const response = await fetch(`${REPO_API}/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`);
  const details = await response.json() as { default_branch?: unknown; description?: unknown; message?: unknown };
  if (!response.ok || typeof details.default_branch !== 'string') {
    throw new Error(typeof details.message === 'string' ? details.message : `GitHub returned HTTP ${response.status}.`);
  }
  const branch = details.default_branch;
  const treeResponse = await fetch(`${REPO_API}/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  const tree = await treeResponse.json() as { truncated?: unknown; tree?: unknown; message?: unknown };
  if (!treeResponse.ok || !Array.isArray(tree.tree)) {
    throw new Error(typeof tree.message === 'string' ? tree.message : `GitHub tree request failed (HTTP ${treeResponse.status}).`);
  }
  if (tree.truncated === true) throw new Error('GitHub truncated the repository file list; choose a smaller repository.');
  const files = tree.tree.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const item = entry as { type?: unknown; path?: unknown };
    return item.type === 'blob' && typeof item.path === 'string' ? [item.path] : [];
  });
  if (files.length > 20000) throw new Error('Repository has too many files to load into chat context.');
  return {
    owner,
    name,
    branch,
    description: typeof details.description === 'string' ? details.description : '',
    files,
  };
}

export async function fetchRepoFile(context: RepoContext, path: string): Promise<string> {
  const normalized = path.trim();
  if (!normalized || normalized.startsWith('/') || normalized.split('/').some((part) => part === '.' || part === '..')) {
    throw new Error('Enter a repository-relative file path.');
  }
  if (!context.files.includes(normalized)) throw new Error(`File is not listed in ${context.owner}/${context.name}: ${normalized}`);
  const encodedPath = normalized.split('/').map(encodeURIComponent).join('/');
  const response = await fetch(`https://raw.githubusercontent.com/${encodeURIComponent(context.owner)}/${encodeURIComponent(context.name)}/${encodeURIComponent(context.branch)}/${encodedPath}`);
  if (!response.ok) throw new Error(`GitHub file request failed (HTTP ${response.status}).`);
  return (await response.text()).slice(0, 3000);
}

export function parseSlashCommand(input: string): { name: string; args: string } | null {
  const match = input.trim().match(/^\/([a-z][a-z0-9_]*)(?:@\w+)?(?:\s+([\s\S]*))?$/i);
  return match ? { name: match[1].toLowerCase(), args: match[2] ?? '' } : null;
}

export function readCustomCommands(): Record<string, string> {
  let value: unknown;
  try {
    value = JSON.parse(window.localStorage.getItem('tgram_custom_cmds') || '{}');
  } catch {
    throw new Error('Saved custom commands are invalid JSON. Clear the browser entry tgram_custom_cmds to repair it.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Saved custom commands have an invalid format.');
  }
  const commands: Record<string, string> = {};
  for (const [name, prompt] of Object.entries(value)) {
    if (/^[a-z][a-z0-9_]{1,30}$/.test(name) && typeof prompt === 'string') commands[name] = prompt;
  }
  return commands;
}

export function saveCustomCommands(commands: Record<string, string>): void {
  window.localStorage.setItem('tgram_custom_cmds', JSON.stringify(commands));
}
