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
  fetchEbayComps,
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

  return candidates;
}

interface EbayCompsContext {
  comps: EbayComps;
  expectedQuantity: number | null;
}

function buildMarketPriceOptions(
  amazonPrice: number | null,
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
  upc?: string | null;
  asin?: string | null;
  amazonPrice?: number | null;
  amazonUrl?: string | null;
  upcData?: UpcData | null;
  ebay?: EbayCompsContext | null;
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
    input.upcData ?? null,
    input.ebay ?? null,
  );

  const product: Product = {
    title: displayTitle,
    description: input.description || input.upcData?.description || '',
    brand: input.brand || input.upcData?.brand,
    imageUrls,
    imageCandidates: buildImageCandidates(input.imageUrls || [], input.upcData?.imageUrls),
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
    upc: upc || upcData?.upc,
    asin: amazon.asin,
    amazonPrice: amazon.retailPrice,
    amazonUrl: amazon.searchUrl,
    upcData,
    ebay,
    query: searchLabel,
  });
}

/** Prefer barcode/title queries that best identify the sold product on Amazon. */
function amazonQueryCandidates(opts: {
  upc?: string;
  title?: string;
  upcTitle?: string | null;
  sku?: string;
}): string[] {
  return [opts.upc, opts.title, opts.upcTitle ?? undefined, opts.sku]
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
async function resolveEbayComps(
  compQuery: string,
  expectedQuantity: number | null,
  amazonOptions: AmazonLookupOptions,
): Promise<EbayCompsContext | null> {
  const comps = await fetchEbayComps(compQuery, {
    expectedQuantity,
    forceRefresh: amazonOptions.forceRefresh,
  });
  return comps ? { comps, expectedQuantity } : null;
}

export async function searchItem(
  query: string,
  upc?: string,
  sku?: string,
  options: SearchItemOptions = {},
): Promise<Record<string, unknown>> {
  const title = (query || '').trim();
  const skuTerm = (sku || '').trim();
  const searchLabel = title || skuTerm || upc || '';
  const amazonOptions: AmazonLookupOptions = { forceRefresh: options.forceRefresh };

  const upcData = upc ? await lookupUPC(upc) : null;

  // What the user asked for drives every accuracy check below.
  const intentText = [title, options.packType, upcData?.title].filter(Boolean).join(' ');
  const expectedType = options.packType?.trim() || inferProductTypeFromText(intentText);
  const expectedQuantity = packQuantityFromTitle(intentText);

  const amazonQueries = amazonQueryCandidates({
    upc,
    title,
    upcTitle: upcData?.title,
    sku: skuTerm,
  });

  const compQuery = title || upcData?.title || skuTerm || upc || '';
  const [search, ebay] = await Promise.all([
    searchAmazonCandidatesWithQueries(amazonQueries, 5, amazonOptions),
    resolveEbayComps(compQuery, expectedQuantity, amazonOptions),
  ]);

  const scoringQuery = title || upcData?.title || searchLabel;
  const ranked = search
    ? rankCandidates(search.candidates, scoringQuery, c => c.title, {
        expectedType,
        // An exact barcode query hitting Amazon is the strongest signal we get.
        upcMatches: () => Boolean(upc) && search.query === upc,
      })
    : [];

  const best = ranked[0];

  if (best && best.match.score >= AUTO_ACCEPT_SCORE) {
    // Only the accepted candidate pays for a product-page request.
    const hydrated = await hydrateFromProductPage(best.candidate, amazonOptions);
    const product = productFromAmazon(hydrated, upc, upcData, searchLabel, ebay);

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
        ebay,
        query: searchLabel,
      });
      return attachSearchMetadata({
        type: 'ambiguous',
        source: 'amazon+upc',
        reason: 'The Amazon match and the barcode catalog disagree on the product.',
        results: dedupeProducts([product, upcProduct]),
      });
    }

    return attachSearchMetadata({ type: 'found', source: 'amazon', product });
  }

  // Nothing scored well enough to auto-accept. Offer the plausible candidates so
  // the user picks, rather than silently pricing against the wrong product.
  if (ranked.length) {
    const shortlist = ranked.slice(0, 5);
    const hydrated = await Promise.all(
      shortlist.map(entry => hydrateFromProductPage(entry.candidate, amazonOptions)),
    );
    const results = hydrated.map(candidate =>
      productFromAmazon(candidate, upc, upcData, searchLabel, ebay),
    );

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
          ebay,
          query: searchLabel,
        }),
      );
    }

    const narrowed = skuTerm ? narrowProductsByHint(results, skuTerm) : results;
    const deduped = dedupeProducts(narrowed);

    if (deduped.length === 1) {
      return attachSearchMetadata({ type: 'found', source: 'amazon', product: deduped[0]! });
    }

    return attachSearchMetadata({
      type: 'ambiguous',
      source: 'amazon',
      reason: describeMatchDoubt(best?.match),
      results: deduped,
    });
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
      ebay,
      query: searchLabel,
    });
    return attachSearchMetadata({ type: 'found', source: 'upc', product });
  }

  // No product match, but comps alone are still worth showing.
  if (ebay && searchLabel) {
    const product = buildProduct({
      title: searchLabel,
      amazonPrice: null,
      upcData,
      ebay,
      query: searchLabel,
    });
    return attachSearchMetadata({ type: 'found', source: 'ebay', product });
  }

  if (!searchLabel) {
    return { type: 'not_found', missingFields: ['title', 'image'] };
  }

  const missingFields = ['image', 'market_price'];
  return { type: 'not_found', query: searchLabel, missingFields };
}

function describeMatchDoubt(match: MatchScore | undefined): string {
  if (match?.reasons.length) return match.reasons[0]!;
  return 'No match was confident enough to pick automatically.';
}
