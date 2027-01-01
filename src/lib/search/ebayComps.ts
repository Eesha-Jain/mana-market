import 'server-only';

import {
  EBAY_MTG_CATEGORY_ID,
  getEbayApiBaseUrl,
} from '@/lib/marketplaces/ebay/config';
import { getEbayApplicationToken } from '@/lib/marketplaces/ebay/oauth';
import { summarizePrices } from './priceStats';
import { rankCandidates } from './matchScore';
import { buildEbayBrowseSearchParams } from './ebayBrowseQuery';
import { filterComparableEbayListings } from './ebayListingMatch';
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
  image?: { imageUrl?: string };
  thumbnailImages?: Array<{ imageUrl?: string }>;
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
  /** Prefer exact product lookup when a UPC/GTIN is available. */
  gtin?: string;
}

export interface EbayProductCandidate {
  title: string;
  imageUrls: string[];
  url?: string;
  price: number | null;
}

async function searchEbayListings(query: string, limit: number, forceRefresh?: boolean, gtin?: string): Promise<BrowseItemSummary[]> {
  const token = await getEbayApplicationToken();
  if (!token) throw new Error('eBay credentials are missing');
  const params = buildEbayBrowseSearchParams({
    query,
    limit,
    gtin,
  });
  try {
    const response = await fetch(
      `${getEbayApiBaseUrl()}/buy/browse/v1/item_summary/search?${params}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US',
        },
        ...(forceRefresh ? { cache: 'no-store' as RequestCache } : { next: { revalidate: 3600 } }),
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!response.ok) {
      const details = await response.text();
      throw new Error(`eBay Browse request failed (${response.status}): ${details.slice(0, 500)}`);
    }
    const body = (await response.json()) as BrowseSearchResponse;
    return body.itemSummaries ?? [];
  } catch (error) {
    if (error instanceof Error) throw error;
    throw new Error('eBay Browse request failed');
  }
}

export interface EbaySearchData {
  comps: EbayComps | null;
  candidates: EbayProductCandidate[];
  debug?: { rawCount: number; comparableCount: number };
}

/** Fetch eBay once, then derive both listing candidates and price comps. */
export async function searchEbayProductData(
  query: string,
  options: EbayCompsOptions = {},
): Promise<EbaySearchData> {
  const trimmed = query.trim();
  if (!trimmed) return { comps: null, candidates: [] };
  const limit = options.limit ?? 50;
  const expectedQuantity = options.expectedQuantity ?? null;
  let rawCount = 0;
  let comparableCount = 0;
  const rank = (summaries: BrowseItemSummary[]) => {
    rawCount += summaries.length;
    const ranked = rankCandidates(
      summaries.filter(item => item.title && matchesQuantity(item.title, expectedQuantity)),
      trimmed,
      item => item.title ?? '',
    );
    comparableCount += ranked.filter(item => item.match.score >= 0.4 && item.match.typeConflict === 'none' && !item.match.quantityConflict).length;
    return filterComparableEbayListings(ranked);
  };
  let ranked = rank(await searchEbayListings(trimmed, limit, options.forceRefresh, options.gtin));
  // Some GTIN indexes are sparse. Keep the exact-identifier pass first, then
  // retry the product title when it yields no credible listing.
  if (!ranked.length && options.gtin) {
    ranked = rank(await searchEbayListings(trimmed, limit, options.forceRefresh));
  }
  const comparable = ranked;
  const candidates = comparable
    .slice(0, 10)
    .map(item => ({
      title: item.title!.trim(),
      imageUrls: [item.image?.imageUrl, ...(item.thumbnailImages ?? []).map(image => image.imageUrl)]
        .filter((url): url is string => Boolean(url)),
      url: item.itemWebUrl,
      price: parsePrice(item.price?.value),
    }));
  const priceSummary = summarizePrices(
    comparable.map(item => parsePrice(item.price?.value)).filter((value): value is number => value != null),
  );
  return {
    candidates,
    debug: { rawCount, comparableCount },
    comps: priceSummary
      ? {
          price: priceSummary.price,
          low: priceSummary.low,
          high: priceSummary.high,
          count: priceSummary.count,
          searchUrl: buildEbaySearchUrl(trimmed),
        }
      : null,
  };
}

/** Listing thumbnails can supply useful product photos when a title has no UPC. */
export async function fetchEbayProductCandidates(
  query: string,
  options: EbayCompsOptions = {},
): Promise<EbayProductCandidate[]> {
  return (await searchEbayProductData(query, options)).candidates;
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

  return (await searchEbayProductData(trimmed, options)).comps;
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
