import test from 'node:test';
import assert from 'node:assert/strict';
import { amazonProductPageUrl, isValidAmazonAsin } from '../src/lib/search/amazonProductUrl.ts';
import { buildEbayBrowseSearchParams } from '../src/lib/search/ebayBrowseQuery.ts';
import { filterComparableEbayListings } from '../src/lib/search/ebayListingMatch.ts';
import { summarizePrices } from '../src/lib/search/priceStats.ts';
import { resolveRetailerOfferUrl, validHttpUrl } from '../src/lib/search/retailerUrl.ts';

test('accepts older ten-character Amazon ASINs and builds a direct product URL', () => {
  assert.equal(isValidAmazonAsin('b001234567'), true);
  assert.equal(amazonProductPageUrl('b001234567'), 'https://www.amazon.com/dp/B001234567');
  assert.equal(isValidAmazonAsin('not-an-asin'), false);
});

test('builds an eBay Browse query with an exact GTIN and the listing filters', () => {
  const params = buildEbayBrowseSearchParams({
    query: '2015 Core Set Booster Pack',
    categoryId: '2552',
    limit: 50,
    gtin: '653-569-898030',
  });
  assert.equal(params.get('q'), '2015 Core Set Booster Pack');
  assert.equal(params.get('gtin'), '653569898030');
  assert.equal(params.get('category_ids'), '2552');
  assert.match(params.get('filter'), /conditions:\{NEW\}/);
  assert.match(params.get('filter'), /buyingOptions:\{FIXED_PRICE\}/);
});

test('omits malformed GTINs from eBay search parameters', () => {
  const params = buildEbayBrowseSearchParams({ query: 'Booster Pack', categoryId: '2552', limit: 50, gtin: 'abc' });
  assert.equal(params.has('gtin'), false);
});

test('eBay price samples exclude weak title matches and conflicting variants', () => {
  const results = filterComparableEbayListings([
    { candidate: 'exact pack', match: { score: 0.8, typeConflict: 'none', quantityConflict: false } },
    { candidate: 'unrelated set', match: { score: 0.2, typeConflict: 'none', quantityConflict: false } },
    { candidate: 'booster box', match: { score: 0.9, typeConflict: 'unit', quantityConflict: true } },
    { candidate: 'same title different quantity', match: { score: 0.7, typeConflict: 'none', quantityConflict: true } },
  ]);
  assert.deepEqual(results, ['exact pack']);
});

test('aggregates valid prices and trims a distant marketplace outlier', () => {
  assert.deepEqual(summarizePrices([5, 5.5, 6, 6.2, 500]), {
    price: 5.75,
    low: 5,
    high: 6.2,
    count: 4,
    trimmed: 1,
  });
  assert.equal(summarizePrices([0, -1, Number.NaN]), null);
});

test('keeps direct retailer links and rejects non-http URLs', async () => {
  const url = 'https://www.walmart.com/ip/example/123';
  assert.equal(validHttpUrl(url), url);
  assert.equal(validHttpUrl('javascript:alert(1)'), undefined);
  assert.equal(await resolveRetailerOfferUrl(url, async () => { throw new Error('must not fetch direct URL'); }), url);
});

test('resolves UPC Item DB redirect links to the final retailer URL', async () => {
  const finalUrl = 'https://www.walmart.com/ip/example/123';
  const response = new Response(null, { status: 200 });
  Object.defineProperty(response, 'url', { value: finalUrl });
  const resolved = await resolveRetailerOfferUrl(
    'https://www.upcitemdb.com/norob/alink/?id=sample',
    async () => response,
  );
  assert.equal(resolved, finalUrl);
});
