import 'server-only';

import {
  EBAY_MTG_CATEGORY_ID,
  getEbayApiBaseUrl,
} from '@/lib/marketplaces/ebay/config';
import { getEbayApplicationToken } from '@/lib/marketplaces/ebay/oauth';
import { summarizePrices } from './priceStats';
import { describePackQuantity, packQuantityFromTitle } from '@/utils/productType';

/**
 * eBay comparable listings.
 *
 * These are ACTIVE fixed-price listings, not completed sales — eBay only exposes
 * sold prices through the limited-release Marketplace Insights API. Asking prices
 * run above realized prices, but they track the MTG secondary market far more
 * closely than Amazon retail does. `soldCount` is intentionally left unset so it
 * cannot be mistaken for sold-listing data; when Marketplace Insights access
 * lands, only `fetchEbayComps` needs to change.
 */
export interface EbayComps {
  /** Median asking price of comparable active listings. */
  price: number;
  low: number;
  high: number;
  /** Listings that contributed to the median. */
  count: number;
  /** Browse search page so the user can eyeball the same listings. */
  searchUrl: string;
}

interface BrowseItemSummary {
  title?: string;
  price?: { value?: string; currency?: string };
  condition?: string;
  itemWebUrl?: string;
}

interface BrowseSearchResponse {
  itemSummaries?: BrowseItemSummary[];
  total?: number;
}

function parsePrice(raw: string | undefined): number | null {
  if (!raw) return null;
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  return value;
}

export function buildEbaySearchUrl(query: string): string {
  const params = new URLSearchParams({
    _nkw: query,
    _sacat: EBAY_MTG_CATEGORY_ID,
    LH_BIN: '1',
    LH_ItemCondition: '1000',
  });
  return `https://www.ebay.com/sch/i.html?${params}`;
}

/**
 * Keep only comps that describe the same unit as the query. Without this a
 * single-pack lookup happily averages in 36-pack display boxes.
 */
function matchesQuantity(title: string, expectedQuantity: number | null): boolean {
  if (expectedQuantity == null) return true;
  const listingQuantity = packQuantityFromTitle(title);
  if (listingQuantity == null) return expectedQuantity === 1;
  return listingQuantity === expectedQuantity;
}

export interface EbayCompsOptions {
  /** Expected pack count so multi-pack listings can be filtered out. */
  expectedQuantity?: number | null;
  forceRefresh?: boolean;
  limit?: number;
}

/**
 * Median asking price of comparable new, fixed-price eBay listings.
 * Returns null when eBay is not configured or nothing comparable is listed.
 */
export async function fetchEbayComps(
  query: string,
  options: EbayCompsOptions = {},
): Promise<EbayComps | null> {
  const trimmed = query.trim();
  if (!trimmed) return null;

  const token = await getEbayApplicationToken();
  if (!token) return null;

  const params = new URLSearchParams({
    q: trimmed,
    category_ids: EBAY_MTG_CATEGORY_ID,
    filter: 'conditions:{NEW},buyingOptions:{FIXED_PRICE}',
    limit: String(options.limit ?? 50),
  });

  try {
    const response = await fetch(
      `${getEbayApiBaseUrl()}/buy/browse/v1/item_summary/search?${params}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US',
        },
        ...(options.forceRefresh
          ? { cache: 'no-store' as RequestCache }
          : { next: { revalidate: 3600 } }),
      },
    );
    if (!response.ok) return null;

    const body = (await response.json()) as BrowseSearchResponse;
    const summaries = body.itemSummaries ?? [];
    if (!summaries.length) return null;

    const expectedQuantity = options.expectedQuantity ?? null;
    const prices = summaries
      .filter(item => matchesQuantity(item.title ?? '', expectedQuantity))
      .map(item => parsePrice(item.price?.value))
      .filter((v): v is number => v != null);

    const summary = summarizePrices(prices);
    if (!summary) return null;

    return {
      price: summary.price,
      low: summary.low,
      high: summary.high,
      count: summary.count,
      searchUrl: buildEbaySearchUrl(trimmed),
    };
  } catch {
    return null;
  }
}

/** Human-readable note for the comps label, e.g. "12 listings · single pack". */
export function describeEbayComps(
  comps: EbayComps,
  expectedQuantity: number | null,
): string {
  const unit = describePackQuantity(expectedQuantity);
  const listings = `${comps.count} listing${comps.count !== 1 ? 's' : ''}`;
  return unit ? `${listings} · ${unit}` : listings;
}
