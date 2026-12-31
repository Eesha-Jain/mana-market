import { requireApiAuth } from '@/lib/auth/server';
import { searchAmazonCandidates } from '@/lib/search/amazonClient';
import { searchEbayProductData } from '@/lib/search/ebayComps';
import { lookupUPC } from '@/lib/search/upcLookup';
import { rankCandidates, scoreTitleMatch } from '@/lib/search/matchScore';
import type { ImageCandidate } from '@/types';

export async function POST(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth instanceof Response) return auth;

  const body = await request.json().catch(() => null);
  const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 300) : '';
  const upc = typeof body?.upc === 'string' ? body.upc.replace(/\D/g, '') : '';
  if (!title && !/^\d{8,14}$/.test(upc)) {
    return Response.json({ error: 'Provide a title or barcode.' }, { status: 400 });
  }

  const [amazon, barcode, ebay] = await Promise.allSettled([
    searchAmazonCandidates(title || upc, 8, { forceRefresh: true }),
    /^\d{8,14}$/.test(upc) ? lookupUPC(upc, { forceRefresh: true }) : Promise.resolve(null),
    searchEbayProductData(title || upc, { forceRefresh: true, limit: 20 }),
  ]);
  const candidates: ImageCandidate[] = [];
  const add = (urls: string[], source: ImageCandidate['source']) => {
    for (const url of urls) {
      if (/^https?:\/\//i.test(url) && !candidates.some(candidate => candidate.url === url)) {
        candidates.push({ url, source });
      }
    }
  };
  const matches = (name: string) => {
    if (!title) return true;
    const match = scoreTitleMatch(title, name);
    return match.score >= 0.6 && match.typeConflict === 'none' && !match.quantityConflict;
  };
  if (amazon.status === 'fulfilled') {
    for (const entry of rankCandidates(amazon.value, title || upc, item => item.title)) {
      if (matches(entry.candidate.title)) add(entry.candidate.imageUrls, 'amazon_catalog');
      if (candidates.length >= 8) break;
    }
  }
  if (barcode.status === 'fulfilled' && barcode.value?.type === 'found') {
    const data = barcode.value.data;
    if (!data.title || matches(data.title)) add(data.imageUrls, 'upc_catalog');
  }
  if (ebay.status === 'fulfilled') {
    for (const entry of rankCandidates(ebay.value.candidates, title || upc, item => item.title)) {
      if (matches(entry.candidate.title)) add(entry.candidate.imageUrls, 'ebay_catalog');
      if (candidates.length >= 12) break;
    }
  }
  return Response.json({
    candidates: candidates.slice(0, 12),
    unavailable: [amazon, barcode, ebay].some(result => result.status === 'rejected') ||
      (barcode.status === 'fulfilled' && barcode.value?.type === 'unavailable'),
  });
}
