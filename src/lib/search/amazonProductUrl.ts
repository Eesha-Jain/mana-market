const ASIN_RE = /^[A-Z0-9]{10}$/i;

export function isValidAmazonAsin(value: string | null | undefined): boolean {
  return ASIN_RE.test(value?.trim() ?? '');
}

export function amazonProductPageUrl(
  asin: string | null | undefined,
  fallbackLink?: string | null,
): string | undefined {
  const id = asin?.trim();
  if (id && isValidAmazonAsin(id)) return `https://www.amazon.com/dp/${id.toUpperCase()}`;
  return fallbackLink?.trim() || undefined;
}
