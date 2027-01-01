import 'server-only';

import { serverEnv } from '@/lib/env/server';
import { summarizePrices, type PriceSummary } from './priceStats';
import { resolveRetailerOfferUrl, validHttpUrl } from './retailerUrl';

interface UpcOffer {
  merchant?: string;
  domain?: string;
  title?: string;
  price?: string | number;
  link?: string;
  updated_t?: number;
  condition?: string;
  availability?: string;
}

interface UpcItem {
  title?: string;
  description?: string;
  brand?: string;
  images?: string[];
  upc?: string;
  offers?: UpcOffer[];
  lowest_recorded_price?: number | null;
  highest_recorded_price?: number | null;
}

export interface UpcStoreOffer {
  /** Stable unique id for market-price selection (merchant + domain + price). */
  id: string;
  merchant: string;
  domain: string;
  title: string;
  price: number;
  link?: string;
  updatedAt?: string;
  condition?: string;
  availability?: string;
}

export interface UpcData {
  title: string | null;
  description: string;
  brand: string;
  imageUrls: string[];
  upc: string;
  lowestPrice: number | null;
  highestPrice: number | null;
  /** @deprecated Means are skewed by outliers — use offerSummary.price. */
  avgOfferPrice: number | null;
  /** Median + range of new-condition offers, after discarding outliers. */
  offerSummary: PriceSummary | null;
  /** Individual shopping-info rows from UPC Item DB (eBay, Walmart, etc.). */
  storeOffers: UpcStoreOffer[];
}

export type UpcLookupResult =
  | { type: 'found'; data: UpcData }
  | { type: 'not_found' }
  | { type: 'unavailable'; reason: string };

/**
 * UPC Item DB reports condition free-form ("New", "new", "Brand New", "Used").
 * Blank is treated as new — most shopping-info rows are retail listings.
 */
function isNewCondition(condition: string | undefined): boolean {
  const value = condition?.trim().toLowerCase();
  if (!value) return true;
  if (/\bused\b|\brefurb|\bopen\s*box\b|\bpre-?owned\b/.test(value)) return false;
  return true;
}

function isPurchasable(availability: string | undefined): boolean {
  const value = availability?.trim().toLowerCase();
  if (!value) return true;
  return !/out\s*of\s*stock|unavailable|discontinued/.test(value);
}

function parseOfferPrice(raw: string | number | undefined): number | null {
  if (raw == null || raw === '') return null;
  const value = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/[$,]/g, ''));
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100) / 100;
}

function slugPart(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    || 'store';
}

function buildOfferId(merchant: string, domain: string, price: number, index: number): string {
  // Include merchant + price so Walmart.com vs Walmart Marketplace stay distinct
  // even when they share the same domain.
  return `upc_store:${slugPart(domain)}:${slugPart(merchant)}:${price.toFixed(2)}:${index}`;
}

function normalizeStoreOffer(offer: UpcOffer, index: number): UpcStoreOffer | null {
  const price = parseOfferPrice(offer.price);
  if (price == null) return null;

  const merchant = (offer.merchant || offer.domain || '').trim();
  if (!merchant) return null;

  const domain = (offer.domain || merchant).trim().toLowerCase();
  const link = validHttpUrl(offer.link);
  const updatedAt =
    offer.updated_t && Number.isFinite(offer.updated_t)
      ? new Date(offer.updated_t * 1000).toISOString()
      : undefined;

  return {
    id: buildOfferId(merchant, domain, price, index),
    merchant,
    domain,
    title: (offer.title || '').trim(),
    price,
    link,
    updatedAt,
    condition: offer.condition?.trim() || undefined,
    availability: offer.availability?.trim() || undefined,
  };
}

/** Prefer fresher offers first (matches UPC Item DB "Last Updated" ordering). */
function sortStoreOffers(offers: UpcStoreOffer[]): UpcStoreOffer[] {
  return [...offers].sort((a, b) => {
    const ta = a.updatedAt ? Date.parse(a.updatedAt) : 0;
    const tb = b.updatedAt ? Date.parse(b.updatedAt) : 0;
    return tb - ta;
  });
}

/**
 * Collapse only exact duplicates (same merchant + domain + price).
 * Do NOT collapse by domain alone — Walmart Marketplace and Wal-Mart.com both use walmart.com.
 */
function dedupeExactOffers(offers: UpcStoreOffer[]): UpcStoreOffer[] {
  const seen = new Set<string>();
  const out: UpcStoreOffer[] = [];
  for (const offer of offers) {
    const key = `${offer.domain}|${offer.merchant.toLowerCase()}|${offer.price.toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(offer);
  }
  return out;
}

async function fetchUpcLookup(
  upc: string,
  forceRefresh = false,
): Promise<{ type: 'response'; data: { items?: UpcItem[] } } | { type: 'unavailable'; reason: string }> {
  const apiKey = serverEnv('UPCITEMDB_API_KEY');
  // Paid plans use /prod/v1 with user_key; free trial returns a subset of shopping-info rows.
  const url = apiKey
    ? `https://api.upcitemdb.com/prod/v1/lookup?upc=${encodeURIComponent(upc)}`
    : `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(upc)}`;

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (apiKey) {
    headers.user_key = apiKey;
    headers.key_type = '3scale';
  }

  try {
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(8_000),
      ...(forceRefresh ? { cache: 'no-store' as RequestCache } : { next: { revalidate: 21_600 } }),
    });
    if (!res.ok) {
      return { type: 'unavailable', reason: `UPC catalog returned HTTP ${res.status}` };
    }
    return { type: 'response', data: (await res.json()) as { items?: UpcItem[] } };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'UPC catalog request failed';
    return { type: 'unavailable', reason };
  }
}

async function lookupUPCUncached(upc: string, forceRefresh: boolean): Promise<UpcLookupResult> {
  if (!upc || !/^\d{8,14}$/.test(upc)) return { type: 'not_found' };
  const response = await fetchUpcLookup(upc, forceRefresh);
  if (response.type === 'unavailable') return response;
  const data = response.data;
  if (!data.items?.length) return { type: 'not_found' };
  const item = data.items[0]!;

  const allOffers = dedupeExactOffers(
    sortStoreOffers(
      (item.offers || [])
        .map((offer, index) => normalizeStoreOffer(offer, index))
        .filter((o): o is UpcStoreOffer => o != null),
    ),
  );

  // Used and out-of-stock rows would drag the reference price below retail.
  const sellable = allOffers.filter(
    o => isNewCondition(o.condition) && isPurchasable(o.availability),
  );
  const storeOffers = await Promise.all((sellable.length ? sellable : allOffers).map(async offer => ({
    ...offer,
    link: await resolveRetailerOfferUrl(offer.link),
  })));

  const offerSummary = summarizePrices(storeOffers.map(o => o.price));

  return {
    type: 'found',
    data: {
      title: item.title || null,
      description: item.description || '',
      brand: item.brand || '',
      imageUrls: item.images || [],
      upc: item.upc || upc,
      lowestPrice: item.lowest_recorded_price ?? null,
      highestPrice: item.highest_recorded_price ?? null,
      avgOfferPrice: offerSummary?.price ?? null,
      offerSummary,
      storeOffers,
    },
  };
}

const UPC_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const UPC_UNAVAILABLE_TTL_MS = 30 * 1000;
const UPC_CACHE_LIMIT = 5_000;
const upcLookupCache = new Map<string, { expiresAt: number; value: Promise<UpcLookupResult> }>();

/** Cache normalized barcode lookups and coalesce concurrent requests. */
export async function lookupUPC(
  upc: string,
  options: { forceRefresh?: boolean } = {},
): Promise<UpcLookupResult> {
  const normalized = upc.replace(/\D/g, '');
  if (options.forceRefresh) {
    const result = await lookupUPCUncached(normalized, true);
    upcLookupCache.set(normalized, {
      expiresAt: Date.now() + (result.type === 'unavailable' ? UPC_UNAVAILABLE_TTL_MS : UPC_CACHE_TTL_MS),
      value: Promise.resolve(result),
    });
    return result;
  }

  const now = Date.now();
  const cached = upcLookupCache.get(normalized);
  if (cached && cached.expiresAt > now) return cached.value;
  if (cached) upcLookupCache.delete(normalized);

  const value = lookupUPCUncached(normalized, false);
  const entry = { expiresAt: now + UPC_CACHE_TTL_MS, value };
  upcLookupCache.set(normalized, entry);
  if (upcLookupCache.size > UPC_CACHE_LIMIT) {
    const oldest = upcLookupCache.keys().next().value;
    if (oldest) upcLookupCache.delete(oldest);
  }

  const result = await value;
  if (result.type === 'unavailable') {
    entry.expiresAt = Date.now() + UPC_UNAVAILABLE_TTL_MS;
  }
  return result;
}
