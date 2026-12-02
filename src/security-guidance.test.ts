import { describe, expect, it } from 'vitest';
import { securityGuidance } from './security-guidance';

describe('security assistant guidance', () => {
  it('states that Nmap does not run and scopes the example to loopback', () => {
    const guidance = securityGuidance('nmap');
    expect(guidance).toContain('Nmap is not run by this app');
    expect(guidance).toContain('127.0.0.1');
    expect(guidance).toContain('does not detect backdoors');
  });

  it('explains AES-GCM key and nonce hygiene without promising device protection', () => {
    const guidance = securityGuidance('aes');
    expect(guidance).toContain('AES-256-GCM');
    expect(guidance).toContain('fresh unique 96-bit nonce');
    expect(guidance).toContain('compromised endpoint');
  });
});
