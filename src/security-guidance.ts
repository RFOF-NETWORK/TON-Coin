const BASE_GUIDANCE = [
  'Defensive security guidance only: this assistant does not inspect your device or network and cannot verify that a device is clean.',
  'For account/device protection: install OS and app updates from official sources, use a unique password plus phishing-resistant MFA/passkeys, review active sessions and revoke unknown sessions, and avoid sideloaded or untrusted apps.',
  'For MITM risk: use HTTPS with valid certificate warnings taken seriously; avoid installing unknown root certificates or VPN profiles. A browser page cannot reliably detect a compromised device, malicious root CA, or Pegasus-class spyware.',
  'AES is only a component: use authenticated encryption such as AES-256-GCM with unique nonces, keys kept outside source code, rotation and backups. Never encrypt or transmit wallet recovery phrases in this app.',
  'Nmap is not a malware or Pegasus detector. Only scan devices and networks you own or are explicitly authorized to assess; never run scans against public or third-party targets from this chat.',
].join('\n');

export function securityGuidance(topic = ''): string {
  const normalized = topic.trim().toLowerCase();
  if (normalized === 'nmap') {
    return [
      'Nmap is not run by this app and no network scan has occurred.',
      'For a basic, non-version-detecting check of your own computer only, run locally: nmap -sT -Pn --top-ports 20 127.0.0.1',
      'Review the result with your device firewall settings. This checks only loopback TCP listeners; it does not detect backdoors, MITM, or Pegasus. Do not replace 127.0.0.1 with a public or third-party address.',
      BASE_GUIDANCE,
    ].join('\n\n');
  }
  if (normalized === 'aes' || normalized === 'encryption') {
    return [
      'AES protects data only when implemented and keyed correctly. Prefer AES-256-GCM (authenticated encryption), generate a fresh unique 96-bit nonce for every encryption under the same key, authenticate metadata, and keep keys in a server-side secret manager or hardware-backed keystore. Never hard-code keys or treat encryption as a defense against a compromised endpoint.',
      BASE_GUIDANCE,
    ].join('\n\n');
  }
  return BASE_GUIDANCE;
}
