export function manifestUrl(origin: string, base: string): string {
  return new URL(`${base}tonconnect-manifest.json`, origin).href;
}
