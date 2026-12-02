import { describe, expect, it } from 'vitest';
import { getGitHubAppInstallUrl } from './ProfileSettings';

describe('GitHub App account chooser', () => {
  it('builds the official account and repository installation chooser URL', () => {
    expect(getGitHubAppInstallUrl('rfof-network-example'))
      .toBe('https://github.com/apps/rfof-network-example/installations/new');
  });

  it('rejects URL injection and missing app slugs', () => {
    expect(getGitHubAppInstallUrl('')).toBeNull();
    expect(getGitHubAppInstallUrl('https://attacker.example')).toBeNull();
    expect(getGitHubAppInstallUrl('owner/app?redirect=evil')).toBeNull();
  });
});
