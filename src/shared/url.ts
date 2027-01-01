/** Turn address bar text into a navigable http(s) URL, or '' when empty. */
export function normalizeAddressInput(input: string): string {
  const text = (input ?? '').trim();
  if (!text) return '';
  if (/^(https?:|file|about|chrome|chrome-extension):/i.test(text)) return text;
  // local path or bare domain / IP / localhost
  if (
    !/\s/.test(text) &&
    (/^[^/?#]+\.[a-z]{2,}(?![a-z])/i.test(text) ||
      /^localhost(:\d+)?(\/|$)/i.test(text) ||
      /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/|$)/.test(text) ||
      /^\[[0-9a-f:]+\](:\d+)?(\/|$)/i.test(text))
  ) {
    return `http://${text}`.replace(/^http:\/\/(?=.*\.[a-z]{2,})/i, 'https://');
  }
  return `https://duckduckgo.com/?q=${encodeURIComponent(text)}`;
}

/** Only http(s) URLs may be loaded inside browser panels. */
export function isAllowedNavigationUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

export function isLoopbackOrHttps(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'wss:') return true;
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'ws:') return false;
    const host = parsed.hostname;
    return (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host === '[::1]' ||
      /^127\./.test(host)
    );
  } catch {
    return false;
  }
}
