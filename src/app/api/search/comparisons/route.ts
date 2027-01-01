import { requireApiAuth } from '@/lib/auth/server';
import { searchEbayProductData } from '@/lib/search/ebayComps';
import { packQuantityFromTitle } from '@/utils/productType';

export async function POST(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth instanceof Response) return auth;
  let body: unknown;
  try { body = await request.json(); }
  catch { return Response.json({ error: 'Invalid request' }, { status: 400 }); }
  const query = body && typeof body === 'object' && 'query' in body && typeof body.query === 'string'
    ? body.query.trim().slice(0, 200) : '';
  if (!query) return Response.json({ error: 'Enter a product name' }, { status: 400 });
  try {
    const result = await searchEbayProductData(query, {
      expectedQuantity: packQuantityFromTitle(query),
      limit: 20,
      forceRefresh: process.env.NODE_ENV !== 'production',
    });
    return Response.json({
      candidates: result.candidates,
      summary: result.comps,
      ...(process.env.NODE_ENV !== 'production' ? { debug: result.debug } : {}),
    });
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('[marketplace comparisons]', error);
      return Response.json({
        error: 'Could not load marketplace comparisons',
        diagnostic: error instanceof Error ? error.message : String(error),
      }, { status: 502 });
    }
    return Response.json({ error: 'Could not load marketplace comparisons' }, { status: 502 });
  }
}
