import 'server-only';

import type {
  ImageCandidate,
  ImageCandidateSource,
  MarketPriceOption,
  Product,
} from '@/types';
import {
  hydrateFromProductPage,
  searchAmazonCandidatesWithQueries,
  type AmazonLookupOptions,
  type AmazonProductData,
} from '@/lib/search/amazonClient';
import { lookupUPC, type UpcData } from '@/lib/search/upcLookup';
import {
  buildEbaySearchUrl,
  describeEbayComps,
  searchEbayProductData,
  type EbayComps,
} from '@/lib/search/ebayComps';
import {
  AUTO_ACCEPT_SCORE,
  rankCandidates,
  type MatchScore,
} from '@/lib/search/matchScore';
import {
  compareProductTypes,
  inferProductTypeFromText,
  packQuantityFromTitle,
} from '@/utils/productType';
import { getMtgJsonSealedProducts } from '@/lib/search/mtgJsonCatalog';

function uniqueUrls(urls: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const url of urls) {
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

function mergeImageUrls(...lists: Array<(string | null | undefined)[] | undefined>): string[] {
  return uniqueUrls(lists.flat().filter(Boolean) as (string | null | undefined)[]);
}

function buildImageCandidates(
  amazonImages: string[],
  upcImages: string[] | undefined,
  ebayImages: string[] = [],
): ImageCandidate[] {
  const candidates: ImageCandidate[] = [];
  const seen = new Set<string>();

  for (const url of amazonImages) {
    if (!url || seen.has(url)) continue;
    seen.add(url);
    candidates.push({ url, source: 'amazon_catalog' satisfies ImageCandidateSource });
  }

  for (const url of upcImages || []) {
    if (!url || seen.has(url)) continue;
    seen.add(url);
    candidates.push({ url, source: 'upc_catalog' satisfies ImageCandidateSource });
  }

  // Marketplace listing photos are useful alternatives for older products,
  // but stay behind catalog images because listings can show a specific copy.
  for (const url of ebayImages) {
    if (!url || seen.has(url)) continue;
    seen.add(url);
    candidates.push({ url, source: 'ebay_catalog' satisfies ImageCandidateSource });
  }

  return candidates;
}

function appendImageCandidates(product: Product, candidates: ImageCandidate[]): void {
  const seen = new Set((product.imageCandidates ?? []).map(candidate => candidate.url));
  product.imageCandidates = [...(product.imageCandidates ?? []), ...candidates.filter(candidate => {
    if (seen.has(candidate.url)) return false;
    seen.add(candidate.url);
    return true;
  })];
}

interface EbayCompsContext {
  comps: EbayComps;
  expectedQuantity: number | null;
}

function buildMarketPriceOptions(
  amazonPrice: number | null,
  amazonUrl: string | null,
  amazonAsin: string | null,
  upcData: UpcData | null,
  ebay: EbayCompsContext | null = null,
): MarketPriceOption[] {
  const options: MarketPriceOption[] = [];

  // eBay comps come first: for sealed MTG they track the secondary market far
  // more closely than Amazon retail, which is often a third-party box price.
  if (ebay) {
    options.push({
      id: 'ebay_active',
      source: 'ebay_active',
      price: ebay.comps.price,
      priceRange: { low: ebay.comps.low, high: ebay.comps.high },
      sampleSize: ebay.comps.count,
      label: 'eBay listings (median)',
      note: describeEbayComps(ebay.comps, ebay.expectedQuantity),
      url: ebay.comps.searchUrl,
    });
  }

  if (amazonPrice != null) {
    options.push({
      id: 'amazon_retail',
      source: 'amazon_retail',
      price: amazonPrice,
      label: 'Amazon',
      url: resolveAmazonUrl(amazonAsin, amazonUrl, ''),
    });
  }

  for (const offer of upcData?.storeOffers ?? []) {
    options.push({
      id: offer.id,
      source: 'upc_store',
      price: offer.price,
      label: offer.merchant,
      url: offer.link,
      updatedAt: offer.updatedAt,
    });
  }

  // Fallback summary when the API returns prices but no per-store rows.
  if (!(upcData?.storeOffers?.length) && upcData?.offerSummary) {
    const summary = upcData.offerSummary;
    options.push({
      id: 'upc_offers',
      source: 'upc_offers',
      price: summary.price,
      priceRange: { low: summary.low, high: summary.high },
      sampleSize: summary.count,
      label: 'UPC catalog median',
      note: `${summary.count} offer${summary.count !== 1 ? 's' : ''}`,
    });
  } else if (!(upcData?.storeOffers?.length) && upcData?.lowestPrice != null) {
    options.push({
      id: 'upc_recorded',
      source: 'upc_recorded',
      price: upcData.lowestPrice,
      priceRange: {
        low: upcData.lowestPrice,
        high: upcData.highestPrice || upcData.lowestPrice,
      },
      label: 'UPC recorded low',
    });
  }

  return options;
}

function applyPrimaryMarketPrice(product: Product, options: MarketPriceOption[]): void {
  product.marketPriceOptions = options;
  if (!options.length) {
    product.marketPrice = undefined;
    product.marketPriceSource = undefined;
    return;
  }

  // eBay comps beat Amazon retail for sealed MTG; the client can still override
  // this per item or via the market-price-source setting.
  const primary =
    options.find(o => o.source === 'ebay_active') ??
    options.find(o => o.source === 'amazon_retail') ??
    options[0]!;
  product.marketPrice = primary.price;
  product.marketPriceSource = primary.source;
  if (primary.priceRange) product.priceRange = primary.priceRange;
}

interface BuildProductInput {
  title?: string | null;
  description?: string;
  brand?: string;
  imageUrls?: string[];
  imageSource?: ImageCandidateSource;
  upc?: string | null;
  asin?: string | null;
  amazonPrice?: number | null;
  amazonUrl?: string | null;
  upcData?: UpcData | null;
  ebay?: EbayCompsContext | null;
  ebayImageUrls?: string[];
  query: string;
}

function resolveAmazonUrl(
  asin: string | null | undefined,
  amazonUrl: string | null | undefined,
  displayTitle: string,
): string {
  const id = asin?.trim();
  if (id) return `https://www.amazon.com/dp/${id}`;
  if (amazonUrl?.trim()) return amazonUrl.trim();
  return `https://www.amazon.com/s?k=${encodeURIComponent(displayTitle)}`;
}

function buildProduct(input: BuildProductInput): Product {
  const displayTitle = input.title?.trim() || input.query;
  const imageUrls = mergeImageUrls(input.imageUrls, input.upcData?.imageUrls);
  const options = buildMarketPriceOptions(
    input.amazonPrice ?? null,
    input.amazonUrl ?? null,
    input.asin ?? null,
    input.upcData ?? null,
    input.ebay ?? null,
  );

  const product: Product = {
    title: displayTitle,
    description: input.description || input.upcData?.description || '',
    brand: input.brand || input.upcData?.brand,
    imageUrls,
    imageCandidates: input.imageSource === 'ebay_catalog'
      ? mergeImageUrls(input.imageUrls).map(url => ({ url, source: 'ebay_catalog' }))
      : buildImageCandidates(input.imageUrls || [], input.upcData?.imageUrls, input.ebayImageUrls),
    upc: input.upc || input.upcData?.upc || undefined,
    asin: input.asin || undefined,
    amazonSearchUrl: resolveAmazonUrl(input.asin, input.amazonUrl, displayTitle),
    // Always present so the user can eyeball comps even when the API returned none.
    ebaySearchUrl: input.ebay?.comps.searchUrl ?? buildEbaySearchUrl(displayTitle),
  };

  applyPrimaryMarketPrice(product, options);
  return product;
}

function productFromAmazon(
  amazon: AmazonProductData,
  upc: string | undefined,
  upcData: UpcData | null,
  searchLabel: string,
  ebay: EbayCompsContext | null = null,
): Product {
  return buildProduct({
    title: amazon.title,
    description: amazon.description || upcData?.description,
    brand: amazon.brand || upcData?.brand,
    imageUrls: amazon.imageUrls,
    upc:
      !upc || !amazon.upc || canonicalBarcode(amazon.upc) === canonicalBarcode(upc)
        ? amazon.upc
        : undefined,
    asin: amazon.asin,
    amazonPrice: amazon.retailPrice,
    amazonUrl: amazon.searchUrl,
    upcData,
    ebay,
    query: searchLabel,
  });
}

function canonicalBarcode(value: string | null | undefined): string | null {
  const digits = (value || '').replace(/\D/g, '');
  if (!/^\d{8,14}$/.test(digits)) return null;
  return digits.padStart(14, '0');
}

/** Prefer barcode/title queries that best identify the sold product on Amazon. */
function amazonQueryCandidates(opts: {
  upc?: string;
  title?: string;
  upcTitle?: string | null;
  sku?: string;
}): string[] {
  const title = opts.title?.trim();
  const relaxedTitle = title
    ?.replace(/\b(?:foil(?:ed)?|promo(?:tional)?)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return [opts.upc, title, relaxedTitle, opts.upcTitle ?? undefined, opts.sku]
    .map(v => v?.trim())
    .filter((v): v is string => Boolean(v));
}

function attachSearchMetadata(result: Record<string, unknown>): Record<string, unknown> {
  if (result.type === 'found') {
    const product = result.product as Product;
    const missingFields = product.imageUrls.length ? [] : ['image'];
    return { ...result, missingFields };
  }

  if (result.type === 'ambiguous') {
    const results = result.results as Product[];
    const missingFields = results.some(p => p.imageUrls.length) ? [] : ['image'];
    return { ...result, missingFields };
  }

  return result;
}

function dedupeProducts(products: Product[]): Product[] {
  const seen = new Set<string>();
  const out: Product[] = [];
  for (const product of products) {
    const key = product.title.toLowerCase().trim();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(product);
  }
  return out;
}

function titlesDiverge(a: string, b: string): boolean {
  const na = a.toLowerCase().trim();
  const nb = b.toLowerCase().trim();
  if (!na || !nb) return false;

  // Checked before the substring escape below: "Foo Booster Box" contains
  // "Foo Booster" as a substring but is a completely different product.
  const conflict = compareProductTypes(
    inferProductTypeFromText(na),
    inferProductTypeFromText(nb),
  );
  if (conflict === 'unit' || conflict === 'subtype') return true;

  const quantityA = packQuantityFromTitle(na);
  const quantityB = packQuantityFromTitle(nb);
  if (quantityA != null && quantityB != null && quantityA !== quantityB) return true;

  if (na.includes(nb) || nb.includes(na)) return false;
  const tokensA = na.split(/[\s/\-_,]+/).filter(t => t.length >= 3);
  const tokensB = new Set(nb.split(/[\s/\-_,]+/).filter(t => t.length >= 3));
  let overlap = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) overlap++;
  }
  return overlap < 2;
}

/** Rank/filter listing titles using a secondary hint (SKU or product name). */
export function narrowProductsByHint(products: Product[], hint: string | undefined): Product[] {
  const needle = (hint || '').trim().toLowerCase();
  if (!needle || !products.length) return products;

  const tokens = needle.split(/[\s/\-_,]+/).filter(t => t.length >= 2);
  const matches = products.filter(p => {
    const title = p.title.toLowerCase();
    if (title.includes(needle)) return true;
    if (!tokens.length) return false;
    return tokens.every(t => title.includes(t));
  });

  return matches.length ? matches : products;
}

import { productToCatalogSnapshot } from '@/utils/items';

export { productToCatalogSnapshot };
// Amazon-first enrichment with UPC catalog fallback.

export interface SearchItemOptions {
  /** Bypass the Amazon response cache — set by an explicit "refresh match". */
  forceRefresh?: boolean;
  /** Product type hint from OCR/parse metadata, used to validate the match. */
  packType?: string;
}

/**
 * Comps for the queried product, keyed on what the user asked for rather than on
 * the matched title — otherwise a wrong Amazon match would also pull the wrong comps.
 */
export async function searchItem(
  query: string,
  upc?: string,
  sku?: string,
  options: SearchItemOptions = {},
): Promise<Record<string, unknown>> {
  const providerTimings: Record<string, number> = {};
  const timed = async <T>(provider: string, task: () => Promise<T>): Promise<T> => {
    const started = Date.now();
    try {
      return await task();
    } finally {
      providerTimings[provider] = (providerTimings[provider] ?? 0) + Date.now() - started;
    }
  };
  const withTimings = (result: Record<string, unknown>) => ({
    ...result,
    providerTimings: { ...providerTimings },
  });
  const title = (query || '').trim();
  const skuTerm = (sku || '').trim();
  const searchLabel = title || skuTerm || upc || '';
  const amazonOptions: AmazonLookupOptions = { forceRefresh: options.forceRefresh };
  const preliminaryQuery = [title, options.packType].filter(Boolean).join(' ');

  const [upcResult, initialSearch, initialEbayData] = await Promise.all([
    upc
      ? timed('upc', () => lookupUPC(upc, { forceRefresh: options.forceRefresh }))
      : Promise.resolve(null),
    timed('amazonSearch', () => searchAmazonCandidatesWithQueries(
      amazonQueryCandidates({ upc, title, sku: skuTerm }), 5, amazonOptions,
    )),
    title || skuTerm
      ? timed('ebaySearch', () => searchEbayProductData(title || skuTerm, {
          expectedQuantity: packQuantityFromTitle(preliminaryQuery),
          forceRefresh: options.forceRefresh,
          gtin: upc,
        }))
      : Promise.resolve({ comps: null, candidates: [] }),
  ]);
  const upcData = upcResult?.type === 'found' ? upcResult.data : null;

  // What the user asked for drives every accuracy check below.
  const intentText = [title, options.packType, upcData?.title].filter(Boolean).join(' ');
  const expectedType = options.packType?.trim() || inferProductTypeFromText(intentText);
  const expectedQuantity = packQuantityFromTitle(intentText);
  const upcTitle = upcData?.title ?? null;
  const ebayData = initialEbayData.comps || initialEbayData.candidates.length
    ? initialEbayData
    : upcTitle
      ? await timed('ebaySearch', () => searchEbayProductData(upcTitle, { expectedQuantity, forceRefresh: options.forceRefresh, gtin: upc }))
      : initialEbayData;
  const initialEbay = ebayData.comps;
  const ebayListings = ebayData.candidates;

  const mtgJsonQuery = title || upcData?.title || skuTerm;
  const [titleSearch, mtgJsonResult] = await Promise.all([
    upcData?.title && upcData.title.toLowerCase() !== title.toLowerCase()
      ? timed('amazonTitleFallback', () => searchAmazonCandidatesWithQueries([upcData.title], 5, amazonOptions))
      : Promise.resolve(null),
    mtgJsonQuery
      ? timed('mtgjson', () => getMtgJsonSealedProducts(mtgJsonQuery))
          .then(products => ({ products, error: null as string | null }))
          .catch(error => ({
            products: [] as AmazonProductData[],
            error: error instanceof Error ? error.message : 'MTGJSON lookup failed',
          }))
      : Promise.resolve({ products: [] as AmazonProductData[], error: null as string | null }),
  ]);
  const candidates = [
    initialSearch?.candidates ?? [],
    titleSearch?.candidates ?? [],
    mtgJsonResult.products,
  ].flat();
  const candidatesByIdentity = new Map<string, AmazonProductData>();
  for (const candidate of candidates) {
    const identity = candidate.asin?.toLowerCase() || candidate.title.toLowerCase().trim();
    if (!candidatesByIdentity.has(identity)) candidatesByIdentity.set(identity, candidate);
  }
  const uniqueCandidates = [...candidatesByIdentity.values()];

  const scoringQuery = title || upcData?.title || searchLabel;
  const rankedAll = uniqueCandidates.length
    ? rankCandidates(uniqueCandidates, scoringQuery, c => c.title, {
        expectedType,
        // A UPC search result is not an exact barcode match unless the provider
        // returns a barcode that agrees with the input.
        upcMatches: candidate =>
          Boolean(upc) && canonicalBarcode(candidate.upc) === canonicalBarcode(upc),
      })
    : [];
  const ranked = rankedAll
    .filter(entry => entry.candidate.catalogSource !== 'mtgjson' || entry.match.score >= 0.35)
    .slice(0, 15);

  const best = ranked[0];
  const rankedEbay = rankCandidates(ebayListings, scoringQuery, candidate => candidate.title, {
    expectedType,
  }).find(entry => entry.match.score >= 0.4 && entry.match.typeConflict === 'none' && !entry.match.quantityConflict);
  const ebayMatch = rankedEbay?.candidate;
  const ebayImageUrls = rankCandidates(ebayListings, scoringQuery, candidate => candidate.title, {
    expectedType,
  })
    .filter(entry => entry.match.score >= 0.4 && entry.match.typeConflict === 'none' && !entry.match.quantityConflict)
    .slice(0, 3)
    .flatMap(entry => entry.candidate.imageUrls);
  const comps = initialEbay ? { comps: initialEbay, expectedQuantity } : null;

  const barcodeConflict = Boolean(
    upc && best?.candidate.upc && canonicalBarcode(best.candidate.upc) !== canonicalBarcode(upc),
  );
  if (best && best.match.score >= AUTO_ACCEPT_SCORE && !barcodeConflict) {
    // Only the accepted candidate pays for a product-page request.
    const hydrated = await timed('amazonHydration', () => hydrateFromProductPage(best.candidate, amazonOptions));
    const product = productFromAmazon(hydrated, upc, upcData, searchLabel, comps);
    product.imageCandidates = buildImageCandidates(
      hydrated.imageUrls,
      upcData?.imageUrls,
      ebayImageUrls,
    );
    if (!product.imageUrls.length && ebayMatch?.imageUrls.length) {
      product.imageUrls = ebayMatch.imageUrls;
    }

    if (upcData?.title && titlesDiverge(product.title, upcData.title)) {
      const upcProduct = buildProduct({
        title: upcData.title,
        description: upcData.description,
        brand: upcData.brand,
        imageUrls: upcData.imageUrls,
        upc: upcData.upc,
        amazonPrice: hydrated.retailPrice,
        amazonUrl: hydrated.searchUrl,
        upcData,
        ebay: comps,
        ebayImageUrls,
        query: searchLabel,
      });
      return withTimings(attachSearchMetadata({
        type: 'ambiguous',
        source: 'amazon+upc',
        reason: 'The Amazon match and the barcode catalog disagree on the product.',
        results: dedupeProducts([product, upcProduct]),
      }));
    }

    return withTimings(attachSearchMetadata({
      type: 'found',
      source: best.candidate.catalogSource === 'mtgjson' ? 'mtgjson' : 'amazon',
      product,
    }));
  }

  // Nothing scored well enough to auto-accept. Offer the plausible candidates so
  // the user picks, rather than silently pricing against the wrong product.
  if (ranked.length) {
    const shortlist = ranked.slice(0, 3);
    const hydrated = await timed('amazonHydration', () => Promise.all(
      shortlist.map(entry => hydrateFromProductPage(entry.candidate, amazonOptions)),
    ));
    const results = hydrated.map(candidate => {
      const product = productFromAmazon(candidate, upc, upcData, searchLabel, comps);
      appendImageCandidates(
        product,
        buildImageCandidates([], undefined, ebayImageUrls),
      );
      return product;
    });

    if (upcData?.title) {
      results.push(
        buildProduct({
          title: upcData.title,
          description: upcData.description,
          brand: upcData.brand,
          imageUrls: upcData.imageUrls,
          upc: upcData.upc,
          amazonPrice: null,
          upcData,
          ebay: comps,
          ebayImageUrls,
          query: searchLabel,
        }),
      );
    }

    const narrowed = skuTerm ? narrowProductsByHint(results, skuTerm) : results;
    const deduped = dedupeProducts(narrowed);

    if (deduped.length === 1) {
      return withTimings(attachSearchMetadata({ type: 'found', source: 'amazon', product: deduped[0]! }));
    }

    return withTimings(attachSearchMetadata({
      type: 'ambiguous',
      source: 'amazon',
      reason: describeMatchDoubt(best?.match),
      results: deduped,
    }));
  }

  if (upcData?.title) {
    const product = buildProduct({
      title: upcData.title,
      description: upcData.description,
      brand: upcData.brand,
      imageUrls: upcData.imageUrls,
      upc: upcData.upc,
      amazonPrice: null,
      upcData,
      ebay: comps,
      ebayImageUrls,
      query: searchLabel,
    });
    return withTimings(attachSearchMetadata({ type: 'found', source: 'upc', product }));
  }

  // eBay Browse results include listing photos. Use a title-matched listing as
  // a useful fallback when Amazon and the UPC catalog have no record.
  if (ebayMatch && searchLabel) {
    const product = buildProduct({
      title: ebayMatch.title,
      imageUrls: ebayMatch.imageUrls,
      imageSource: 'ebay_catalog',
      amazonPrice: null,
      upcData,
      ebay: comps,
      query: searchLabel,
    });
    return withTimings(attachSearchMetadata({ type: 'found', source: 'ebay', product }));
  }

  // No product match, but comps alone are still worth showing.
  if (comps && searchLabel) {
    const product = buildProduct({
      title: searchLabel,
      amazonPrice: null,
      upcData,
      ebay: comps,
      query: searchLabel,
    });
    return withTimings(attachSearchMetadata({ type: 'found', source: 'ebay', product }));
  }

  if (!searchLabel) {
    return withTimings({ type: 'not_found', missingFields: ['title', 'image'] });
  }

  if (mtgJsonResult.error && upcResult?.type === 'unavailable') {
    return withTimings({
      type: 'unavailable',
      reason: `UPC catalog unavailable; MTGJSON unavailable: ${mtgJsonResult.error}`,
    });
  }
  if (upcResult?.type === 'unavailable') {
    return withTimings({ type: 'unavailable', reason: upcResult.reason });
  }

  const missingFields = ['image', 'market_price'];
  return withTimings({ type: 'not_found', query: searchLabel, missingFields });
}

function describeMatchDoubt(match: MatchScore | undefined): string {
  if (match?.reasons.length) return match.reasons[0]!;
  return 'No match was confident enough to pick automatically.';
}
