export function validHttpUrl(raw: string | null | undefined): string | undefined {
  try {
    const parsed = new URL(raw?.trim() || '');
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

export async function resolveRetailerOfferUrl(
  raw: string | null | undefined,
  fetcher: typeof fetch = fetch,
): Promise<string | undefined> {
  const safeUrl = validHttpUrl(raw);
  if (!safeUrl) return undefined;
  const initial = new URL(safeUrl);
  const isUpcRedirect = /(^|\.)upcitemdb\.com$/i.test(initial.hostname) && /\/norob\/alink\//i.test(initial.pathname);
  if (!isUpcRedirect) return safeUrl;

  try {
    const response = await fetcher(safeUrl, {
      method: 'HEAD',
      redirect: 'follow',
      cache: 'no-store',
      signal: AbortSignal.timeout(2500),
    });
    const finalUrl = validHttpUrl(response.url);
    if (!response.ok || !finalUrl) return safeUrl;
    const finalHost = new URL(finalUrl).hostname;
    if (/(^|\.)upcitemdb\.com$/i.test(finalHost)) return safeUrl;
    return finalUrl;
  } catch {
    return safeUrl;
  }
}
