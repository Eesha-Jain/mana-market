export function buildSerpApiEbaySearchParams(input: {
  query: string;
  apiKey: string;
  categoryId: string;
  limit: number;
  forceRefresh?: boolean;
}): URLSearchParams {
  return new URLSearchParams({
    engine: 'ebay',
    api_key: input.apiKey,
    ebay_domain: 'ebay.com',
    _nkw: input.query,
    category_id: input.categoryId,
    buying_format: 'BIN',
    LH_ItemCondition: '1000',
    _ipg: String(Math.min(200, Math.max(25, input.limit))),
    ...(input.forceRefresh ? { no_cache: 'true' } : {}),
  });
}

export interface SerpApiEbayResult {
  title?: string;
  link?: string;
  condition?: string;
  thumbnail?: string;
  price?: {
    raw?: string;
    extracted?: number;
    from?: { raw?: string; extracted?: number };
    to?: { raw?: string; extracted?: number };
  };
}

export function parseSerpApiEbayPrice(price: SerpApiEbayResult['price']): number | null {
  if (!price) return null;
  if (Number.isFinite(price.extracted) && (price.extracted ?? 0) > 0) return price.extracted!;

  // A from/to range usually represents variations. Do not treat the cheapest
  // variant as the product's market price unless both ends agree.
  const low = price.from?.extracted;
  const high = price.to?.extracted;
  if (Number.isFinite(low) && (low ?? 0) > 0 && (high == null || low === high)) return low!;
  if (price.raw) {
    const value = Number.parseFloat(price.raw.replace(/[^\d.]/g, ''));
    if (Number.isFinite(value) && value > 0) return value;
  }
  return null;
}
